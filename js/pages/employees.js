// İŞÇİLƏR — fərdi açar nömrələri satışın işçi üzrə bölgüsü üçün istifadə olunur.
import { rpc } from "../api.js";
import { esc, notice, badge, emptyBox, openModal, toast, busy, icon, $, formData } from "../ui.js";
import { fmtDate, fmtMoney, isZero, isNeg } from "../format.js";
import { canDelete, askDelete } from "../actions.js";

export async function render(root, ctx) {
  const list = await rpc("api_employees", { p_station: ctx.station.id });
  const canManage = ctx.can("employees.manage");
  root.innerHTML = `
    <div class="page-head"><div><h1>İşçilər</h1><p>${esc(ctx.station.name)} · fərdi açar nömrəsi təkrarlana bilməz</p></div></div>
    <div class="row" style="margin-bottom:16px">
      <input class="input" id="q" placeholder="Axtar: ad, açar, telefon" style="max-width:280px">
      ${canManage ? `<button class="btn" id="new">${icon("plus", "ic sm")} İşçi</button>` : ""}
    </div>
    <div id="list"></div>`;
  const draw = () => {
    const q = $("#q", root).value.toLowerCase();
    const rows = list.filter((r) => `${r.first_name} ${r.last_name} ${r.key_number ?? ""} ${r.phone ?? ""}`.toLowerCase().includes(q));
    $("#list", root).innerHTML = !rows.length ? emptyBox("İşçi yoxdur.") : `<div class="grid g3">${rows.map((r) => `
      <button class="card pad click ${r.active ? "" : "dim"}" data-id="${r.id}" ${canManage ? "" : "disabled"}>
        <div class="row" style="gap:12px">
          <div class="avatar">${esc(r.first_name[0] ?? "")}${esc(r.last_name[0] ?? "")}</div>
          <div style="flex:1"><div class="bold">${esc(r.first_name)} ${esc(r.last_name)}</div><div class="small muted">${esc(r.phone || "Telefon yoxdur")}</div></div>
          ${badge(r.active)}
        </div>
        <div class="grid" style="grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px;font-size:12px">
          <div><div class="faint">Açar</div><div class="mono bold">${esc(r.key_number || "—")}</div></div>
          <div><div class="faint">İşə başlama</div><div>${fmtDate(r.hire_date)}</div></div>
          <div><div class="faint">Növbə sayı</div><div class="bold">${r.shift_count}</div></div>
          <div><div class="faint">Davamiyyət PIN</div><div>${r.has_pin ? "✓ təyin edilib" : `<span style="color:var(--warn)">yoxdur</span>`}</div></div>
          <div style="grid-column:span 2"><div class="faint">Kəsir / artıq qalığı</div>
            <div class="mono bold" style="color:${isZero(r.balance) ? "var(--muted)" : isNeg(r.balance) ? "var(--err)" : "var(--warn)"}">${fmtMoney(r.balance)}</div></div>
        </div>
      </button>`).join("")}</div>`;
    root.querySelectorAll("[data-id]").forEach((b) => b.onclick = () => edit(list.find((x) => x.id === b.dataset.id)));
  };
  $("#q", root).oninput = draw;
  $("#new", root)?.addEventListener("click", () => edit(null));
  draw();

  function edit(row) {
    const v = (k) => esc(row?.[k] ?? "");
    openModal(row ? `${row.first_name} ${row.last_name}` : "Yeni işçi", `
      <form id="f">
        <input type="hidden" name="station_id" value="${ctx.station.id}">
        <div class="form-grid">
          <label class="field"><span class="label">Ad</span><input class="input" name="first_name" value="${v("first_name")}" required></label>
          <label class="field"><span class="label">Soyad</span><input class="input" name="last_name" value="${v("last_name")}" required></label>
        </div>
        <label class="field"><span class="label">Telefon</span><input class="input" name="phone" inputmode="tel" value="${v("phone")}" placeholder="+994 50 000 00 00"></label>
        <div class="form-grid">
          <label class="field"><span class="label">İşə başlama tarixi</span><input class="input" type="date" name="hire_date" value="${v("hire_date")}"></label>
          <label class="field"><span class="label">Fərdi açar nömrəsi</span><input class="input mono" name="key_number" value="${v("key_number")}"></label>
        </div>
        <label class="field"><span class="label">Davamiyyət PIN-i (4–6 rəqəm)</span><input class="input mono" name="pin" inputmode="numeric" maxlength="6" autocomplete="off"
          placeholder="${row?.has_pin ? "Təyin edilib — dəyişmək üçün yeni PIN yazın" : "QR ilə gəliş-gediş üçün"}"><span class="hint">İşçi QR kodu oxudanda bu PIN-i yazır. PIN-i işçiyə şəxsən bildirin.</span></label>
        <div class="form-grid">
          <label class="field"><span class="label">Maaş qaydası</span><select class="input" name="pay_type">
            <option value="">— təyin edilməyib —</option>
            <option value="SHIFT" ${row?.pay_type === "SHIFT" ? "selected" : ""}>Növbə sayı × növbə haqqı</option>
            <option value="MONTHLY" ${row?.pay_type === "MONTHLY" ? "selected" : ""}>Aylıq sabit maaş</option></select></label>
          <label class="field" data-pay="SHIFT"><span class="label">Bir növbənin haqqı (₼)</span><input class="input num mono" name="shift_rate" inputmode="decimal" value="${v("shift_rate")}"></label>
          <label class="field" data-pay="MONTHLY"><span class="label">Aylıq maaş (₼)</span><input class="input num mono" name="monthly_salary" inputmode="decimal" value="${v("monthly_salary")}"></label>
        </div>
        <label class="field"><span class="label">Qeyd (maaş haqqında)</span><input class="input" name="salary_rule" value="${v("salary_rule")}"></label>
        <div id="fmsg"></div>
        <button class="btn block">Yadda saxla</button>
        ${row ? `<button type="button" class="btn ghost block" id="tog">${row.active ? "Deaktiv et" : "Aktiv et"}</button>` : ""}
        ${row && canDelete() ? `<button type="button" class="btn ghost block" id="del">Sil</button>` : ""}
      </form>`, {
      onMount: (body, close) => {
        const f = $("#f", body), m = $("#fmsg", body);
        const syncPay = () => body.querySelectorAll("[data-pay]").forEach((el) => el.classList.toggle("hidden", el.dataset.pay !== f.pay_type.value));
        f.pay_type.onchange = syncPay; syncPay();
        $("#del", body)?.addEventListener("click", async () => { if (await askDelete("employee", row.id, `${row.first_name} ${row.last_name}`)) { close(); render(root, ctx); } });
        f.onsubmit = (e) => {
          e.preventDefault();
          busy(f.querySelector("button"), async () => {
            try {
              const v = formData(f); const pin = v.pin; delete v.pin;
              const id = await rpc("api_save_employee", { p_id: row?.id ?? null, p_data: v });
              if (pin) await rpc("api_employee_pin", { p_employee: id, p_pin: pin });
              close(); toast("Yadda saxlanıldı"); render(root, ctx);
            }
            catch (err) { m.innerHTML = notice("error", err.message); }
          });
        };
        $("#tog", body)?.addEventListener("click", (e) => busy(e.currentTarget, async () => {
          try { await rpc("api_set_active", { p_entity: "employee", p_id: row.id, p_active: !row.active }); close(); render(root, ctx); }
          catch (err) { m.innerHTML = notice("error", err.message); }
        }));
      },
    });
  }
}
