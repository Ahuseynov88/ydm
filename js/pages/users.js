// İSTİFADƏÇİLƏR VƏ ROLLAR — hər rolun icazələri ayrıca tənzimlənir.
import { rpc } from "../api.js";
import { esc, notice, badge, openModal, toast, busy, icon, $, formData } from "../ui.js";
import { canDelete, askDelete } from "../actions.js";
import { fmtDateTime } from "../format.js";

let tab = "users";

export async function render(root, ctx) {
  const d = await rpc("api_users");
  const roleName = (id) => d.roles.find((r) => r.id === id)?.name ?? "—";
  root.innerHTML = `
    <div class="page-head"><div><h1>İstifadəçilər və rollar</h1><p>Bütün dəyişikliklər audit jurnalına yazılır.</p></div></div>
    <div class="tabs">
      <button class="btn ${tab === "users" ? "" : "ghost"}" data-tab="users">İstifadəçilər</button>
      <button class="btn ${tab === "roles" ? "" : "ghost"}" data-tab="roles">Rol icazələri</button>
    </div>
    <div id="msg" style="margin-bottom:12px"></div>
    ${tab === "users" ? `
      <button class="btn" id="new">${icon("plus", "ic sm")} İstifadəçi</button>
      <div class="grid g3" style="margin-top:16px">${d.users.map((u) => `
        <button class="card pad click ${u.active ? "" : "dim"}" data-id="${u.id}">
          <div class="row"><span class="bold" style="flex:1">${esc(u.full_name)}</span>${badge(u.active)}</div>
          <div class="small muted">@${esc(u.username)} · ${esc(roleName(u.role_id))}</div>
          <div class="small faint" style="margin-top:8px">Son giriş: ${fmtDateTime(u.last_login_at)}</div>
        </button>`).join("")}</div>` : `
      <div class="card"><div class="table-wrap"><table class="tbl" style="min-width:900px">
        <thead><tr><th>İcazə</th>${d.roles.map((r) => `<th style="text-align:center">${esc(r.name)}</th>`).join("")}</tr></thead>
        <tbody>${d.permissions.map((p) => `<tr><td>${esc(p.label)}<div class="mono faint" style="font-size:11px">${esc(p.key)}</div></td>
          ${d.roles.map((r) => `<td style="text-align:center"><input type="checkbox" data-role="${r.id}" data-perm="${esc(p.key)}" ${r.perms.includes(p.key) ? "checked" : ""} style="width:16px;height:16px"></td>`).join("")}</tr>`).join("")}</tbody>
      </table></div>
      <div style="padding:16px"><button class="btn" id="save-perms">İcazələri yadda saxla</button></div></div>`}`;

  const msg = $("#msg", root);
  root.querySelectorAll("[data-tab]").forEach((b) => b.onclick = () => { tab = b.dataset.tab; render(root, ctx); });
  $("#new", root)?.addEventListener("click", () => edit(null));
  root.querySelectorAll("[data-id]").forEach((b) => b.onclick = () => edit(d.users.find((u) => u.id === b.dataset.id)));
  $("#save-perms", root)?.addEventListener("click", (e) => busy(e.currentTarget, async () => {
    msg.innerHTML = "";
    for (const r of d.roles) {
      const perms = [...root.querySelectorAll(`[data-role="${r.id}"]:checked`)].map((c) => c.dataset.perm);
      if ([...perms].sort().join() === [...r.perms].sort().join()) continue;
      try { await rpc("api_role_permissions", { p_role: r.id, p_perms: perms }); }
      catch (err) { msg.innerHTML = notice("error", `${r.name}: ${err.message}`); return; }
    }
    toast("Rol icazələri yadda saxlanıldı");
    render(root, ctx);
  }));

  function edit(u) {
    openModal(u ? u.full_name : "Yeni istifadəçi", `
      <form id="f">
        ${u ? "" : `<label class="field"><span class="label">İstifadəçi adı (giriş üçün)</span><input class="input" name="username" autocapitalize="none" required><span class="hint">Kiçik latın hərfləri, rəqəm, nöqtə, tire</span></label>`}
        <label class="field"><span class="label">Ad soyad</span><input class="input" name="full_name" value="${esc(u?.full_name ?? "")}" required></label>
        <label class="field"><span class="label">Rol</span><select class="input" name="role_id" required>
          ${d.roles.map((r) => `<option value="${r.id}" ${r.id === u?.role_id ? "selected" : ""}>${esc(r.name)}</option>`).join("")}</select></label>
        <label class="field"><span class="label">Bağlı işçi (istəyə görə)</span><select class="input" name="employee_id"><option value="">—</option>
          ${d.employees.map((e) => `<option value="${e.id}" ${e.id === u?.employee_id ? "selected" : ""}>${esc(e.name)}</option>`).join("")}</select></label>
        ${u ? "" : `<label class="field"><span class="label">Şifrə (ən az 8 simvol)</span><input class="input" type="password" name="password" minlength="8" autocomplete="new-password" required></label>`}
        <div id="fmsg"></div>
        <button class="btn block">Yadda saxla</button>
        ${u ? `<div class="form-grid"><button type="button" class="btn ghost" id="pw">Şifrəni yenilə</button>
          <button type="button" class="btn ghost" id="tog" ${u.id === d.me ? "disabled" : ""}>${u.active ? "Deaktiv et" : "Aktiv et"}</button></div>
          ${canDelete() && u.id !== d.me ? `<button type="button" class="btn ghost block" id="del">Sil (heç vaxt daxil olmayıbsa)</button>` : ""}` : ""}
      </form>`, {
      onMount: (body, close) => {
        const f = $("#f", body), m = $("#fmsg", body);
        const done = (t) => { close(); toast(t); render(root, ctx); };
        f.onsubmit = (e) => {
          e.preventDefault();
          busy(f.querySelector("button"), async () => {
            try { await rpc("api_save_user", { p_id: u?.id ?? null, p_data: formData(f) }); done("Yadda saxlanıldı"); }
            catch (err) { m.innerHTML = notice("error", err.message); }
          });
        };
        $("#del", body)?.addEventListener("click", async () => { if (await askDelete("user", u.id, u.username)) { close(); render(root, ctx); } });
        $("#pw", body)?.addEventListener("click", () => {
          const pw = prompt("Yeni şifrə (ən az 8 simvol):");
          if (pw) rpc("api_reset_password", { p_id: u.id, p_password: pw }).then(() => done("Şifrə yeniləndi, istifadəçinin sessiyaları bağlandı"), (err) => (m.innerHTML = notice("error", err.message)));
        });
        $("#tog", body)?.addEventListener("click", () =>
          rpc("api_set_active", { p_entity: "user", p_id: u.id, p_active: !u.active }).then(() => done(u.active ? "Deaktiv edildi" : "Aktiv edildi"), (err) => (m.innerHTML = notice("error", err.message))));
      },
    });
  }
}
