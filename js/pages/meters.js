// SAYĞACLAR — sistemin əsas bölməsi.
// Növbə yoxdursa: başlanğıc göstəricilər (son göstərici ilə doldurulur) → Hesabla → Növbəni aç.
// Növbə açıqdırsa: son göstəricilər → Hesabla (bazaya yazmır) → Təsdiqlə və növbəni bağla.
import { rpc } from "../api.js";
import { esc, notice, emptyBox, openModal, toast, busy, $, formData, icon } from "../ui.js";
import { fmtNum, fmtMoney, fmtDateTime, subtract, isNeg, isZero } from "../format.js";
import { readingGridHtml, bindReadingGrid } from "../reading-grid.js";

export async function render(root, ctx) {
  const b = await rpc("api_meter_board", { p_station: ctx.station.id });
  const open = b.open;
  const mode = open ? "close" : "open";
  const values = {};
  const emps = new Set();
  const nozzles = b.nozzles.map((n) => ({
    ...n,
    base: mode === "close"
      ? (n.opening ? { electronic: n.opening.electronic, manual: n.opening.manual, label: "Açılış", is_correction: n.opening.is_correction } : null)
      : (n.last ? { electronic: n.last.electronic, manual: n.last.manual, label: "Son göstərici", at: n.last.at } : null),
  }));
  // Xanalar həmişə boş açılır (köhnə rəqəm yuxarıda arayış kimi görünür); istəsəniz bir düymə ilə son göstəricilərlə doldurulur

  root.innerHTML = `
    <div class="page-head"><div><h1>Sayğaclar</h1><p>${open
      ? `Növbə açıqdır: ${fmtDateTime(open.opened_at)}-dən · Satış dövrü #${open.seq} (${fmtDateTime(open.period_started_at)}-dən) · ${esc((open.employees ?? []).join(", "))}`
      : "Açıq növbə yoxdur. Növbəni açmaq üçün başlanğıc göstəricilərini təsdiqləyin."}</p></div></div>
    ${!nozzles.length ? emptyBox('Aktiv tapança yoxdur. "Avadanlıq" bölməsində çən, kalonka və tapança əlavə edin.') : `
    ${mode === "open" ? `
      <div class="card pad" style="margin-bottom:8px">
        <div class="bold" style="margin-bottom:8px">Növbədəki işçilər</div>
        ${b.employees.length ? `<div class="row" id="emps">${b.employees.map((e) => `<button type="button" class="chip" data-emp="${e.id}">${esc(e.name)}${e.key ? " · " + esc(e.key) : ""}</button>`).join("")}</div>`
          : notice("warn", 'Aktiv işçi yoxdur. "İşçilər" bölməsində əlavə edin.')}
      </div>` : ""}
    ${mode === "open" && nozzles.some((n) => n.last) ? `<div class="row" style="margin:4px 0 8px"><button type="button" class="btn ghost sm" id="fill-last">Son göstəricilərlə doldur</button>
      <span class="small muted">Sayğacları yoxlayıb yazın; dəyişməyibsə bu düymə ilə doldurun.</span></div>` : ""}
    <div id="grid">${readingGridHtml(nozzles, values, {
      newLabel: mode === "open" ? "Başlanğıc göstərici" : "Son göstərici",
      extra: mode === "close" && b.can_correct ? (n) => `<button class="link" data-fix="${n.id}">Açılışı düzəlt</button>` : null,
    })}</div>
    <div class="card pad" style="margin-top:16px">
      <label class="field"><span class="label">Növbə üzrə qeyd (istəyə görə)</span><input class="input" id="note"></label>
    </div>
    <div class="card pad action-bar" style="margin-top:12px">
      <div id="msg"></div>
      <div class="row" style="margin-top:4px">
        <button class="btn" id="calc">${icon("calc", "ic sm")} Hesabla</button>
        <button class="btn success hidden" id="commit">${mode === "open" ? "Növbəni aç" : "Təsdiqlə və növbəni bağla"}</button>
        ${!b.can_manage_shift ? `<span class="small muted">Növbə açmaq/bağlamaq üçün "Növbə rəisi" və ya yuxarı rol lazımdır.</span>` : ""}
      </div>
    </div>
    <div id="result" style="margin-top:16px"></div>`}`;
  if (!nozzles.length) return;

  const grid = $("#grid", root), msg = $("#msg", root), result = $("#result", root), commit = $("#commit", root);
  const reset = () => { commit.classList.add("hidden"); result.innerHTML = ""; msg.innerHTML = ""; };
  bindReadingGrid(grid, nozzles, values, reset);
  $("#fill-last", root)?.addEventListener("click", () => {
    nozzles.forEach((n) => { if (!n.last) return;
      for (const k of ["electronic", "manual"]) {
        const inp = grid.querySelector(`input[data-id="${n.id}"][data-k="${k}"]`);
        if (inp && !inp.value) { inp.value = trim(n.last[k]); inp.dispatchEvent(new Event("input")); }
      } });
  });
  root.querySelectorAll("[data-emp]").forEach((btn) => btn.addEventListener("click", () => {
    const id = btn.dataset.emp; emps.has(id) ? emps.delete(id) : emps.add(id);
    btn.classList.toggle("on", emps.has(id));
  }));
  root.querySelectorAll("[data-fix]").forEach((btn) => btn.addEventListener("click", () => correct(ctx, nozzles.find((n) => n.id === btn.dataset.fix))));

  // ── Növbənin açılışı ──
  if (mode === "open") {
    let reasonNeeded = false;
    $("#calc", root).onclick = () => {
      msg.innerHTML = "";
      const rows = nozzles.map((n) => {
        const v = values[n.id] ?? {};
        const gEl = n.last ? subtract(v.electronic, n.last.electronic) : "0";
        const gMan = n.last ? subtract(v.manual, n.last.manual) : "0";
        return { name: `${n.dispenser_name} / ${n.name}`, gEl, gMan, bad: gEl === null || gMan === null, dec: isNeg(gEl) || isNeg(gMan) };
      });
      if (rows.some((r) => r.bad)) { msg.innerHTML = notice("error", "Bütün tapançalar üçün göstərici düzgün yazılmalıdır"); return; }
      const gaps = rows.filter((r) => !isZero(r.gEl) || !isZero(r.gMan));
      reasonNeeded = gaps.some((g) => g.dec);
      result.innerHTML = `<div class="card pad">${!gaps.length
        ? notice("success", "Bütün başlanğıc göstəricilər əvvəlki növbənin son göstəricisi ilə üst-üstə düşür.")
        : `${notice(reasonNeeded ? "error" : "warn", reasonNeeded
              ? "Bəzi göstəricilər əvvəlkindən aşağıdır. Yalnız səlahiyyətli istifadəçi səbəb yazaraq növbəni aça bilər."
              : "Növbələr arasında sayğac hərəkəti var (uçota düşməmiş satış ola bilər). Fərq audit jurnalına yazılacaq.")}
          <div class="table-wrap"><table class="tbl" style="margin-top:8px"><thead><tr><th>Tapança</th><th class="num">Elektron fərq</th><th class="num">Manual fərq</th></tr></thead>
          <tbody>${gaps.map((g) => `<tr style="${g.dec ? "color:var(--err)" : ""}"><td>${esc(g.name)}</td><td class="num">${fmtNum(g.gEl, 3)}</td><td class="num">${fmtNum(g.gMan, 3)}</td></tr>`).join("")}</tbody></table></div>
          <label class="field" style="margin-top:12px"><span class="label">Səbəb / izahat</span><input class="input" id="reason" placeholder="Məs.: sayğac dəyişdirildi"></label>`}</div>`;
      if (b.can_manage_shift) commit.classList.remove("hidden");
    };
    commit.onclick = () => busy(commit, async () => {
      msg.innerHTML = "";
      if (!emps.size) { msg.innerHTML = notice("error", "Növbəyə ən azı 1 işçi seçin"); return; }
      const reason = $("#reason", root)?.value ?? "";
      if (reasonNeeded && !reason.trim()) { msg.innerHTML = notice("error", "Səbəb yazılmalıdır"); return; }
      try {
        await rpc("api_shift_open", { p_station: ctx.station.id, p_employee_ids: [...emps], p_openings: values, p_reason: reason, p_note: $("#note", root).value });
        toast("Növbə açıldı");
        ctx.refresh();
      } catch (e) { msg.innerHTML = notice("error", e.message); }
    });
    return;
  }

  // ── Bağlanış ──
  $("#calc", root).onclick = (ev) => busy(ev.currentTarget, async () => {
    msg.innerHTML = "";
    try {
      const p = await rpc("api_period_preview", { p_station: ctx.station.id, p_closings: values });
      result.innerHTML = previewHtml(p);
      if (!p.blocking && b.can_manage_shift) commit.classList.remove("hidden");
    } catch (e) { msg.innerHTML = notice("error", e.message); result.innerHTML = ""; }
  });
  commit.onclick = () => {
    if (!confirm("Növbə bağlansın? Bağlandıqdan sonra satış qeydləri dəyişdirilə bilməz.")) return;
    busy(commit, async () => {
      try {
        const r = await rpc("api_shift_close", { p_station: ctx.station.id, p_closings: values, p_note: $("#note", root).value });
        toast(`Növbə bağlandı. Satış: ${fmtNum(r.total.liters, 3)} L · ${fmtMoney(r.total.amount)}`);
        location.hash = `#/novbeler/${r.shift_id}`;
      } catch (e) { msg.innerHTML = notice("error", e.message); }
    });
  };
}

// "12900.000" → "12900" (yalnız vergüldən sonrakı sıfırlar silinir)
const trim = (s) => { s = s ?? ""; return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s; };

export function previewHtml(p) {
  return `<div class="card" style="overflow:hidden">
    <div class="stats3">
      <div class="card" style="border:0;border-radius:0;padding:16px"><div class="stat-label">Satılan litr</div><div class="stat-value mono">${fmtNum(p.total.liters, 3)} L</div></div>
      <div class="card" style="border:0;border-radius:0;padding:16px"><div class="stat-label">Satış məbləği</div><div class="stat-value mono">${fmtMoney(p.total.amount)}</div></div>
      <div class="card" style="border:0;border-radius:0;padding:16px"><div class="stat-label">Tapança sayı</div><div class="stat-value mono">${p.rows.length}</div></div>
    </div>
    ${p.blocking ? `<div style="padding:12px 16px 0">${notice("error", "Son göstərici açılışdan aşağı olan tapança var. Rəqəmləri yoxlayın.")}</div>` : ""}
    <div class="table-wrap" style="padding:8px"><table class="tbl" style="min-width:760px">
      <thead><tr><th>Tapança</th><th>Yanacaq</th><th class="num">Açılış</th><th class="num">Son</th><th class="num">Elektron L</th><th class="num">Manual L</th><th class="num">Fərq</th><th class="num">Qiymət</th><th class="num">Məbləğ</th></tr></thead>
      <tbody>${p.rows.map((r) => `<tr class="${r.issues.length ? "warn-row" : ""}">
        <td>${esc(r.name)}${r.issues.map((i) => `<div class="small" style="color:var(--warn)">${esc(i)}</div>`).join("")}</td><td>${esc(r.fuel_name)}</td>
        <td class="num mono">${fmtNum(r.open_el, 3)}</td><td class="num mono">${fmtNum(r.close_el, 3)}</td>
        <td class="num mono bold">${fmtNum(r.liters_el, 3)}</td><td class="num mono">${fmtNum(r.liters_man, 3)}</td>
        <td class="num mono">${fmtNum(r.diff, 3)}</td><td class="num mono">${fmtNum(r.price, 2)}</td><td class="num mono bold">${fmtNum(r.amount, 2)}</td></tr>`).join("")}</tbody>
      <tfoot>${p.by_fuel.map((f) => `<tr><td colspan="4">${esc(f.fuel_name)} cəmi</td><td class="num mono">${fmtNum(f.liters, 3)}</td><td colspan="2"></td><td class="num mono">${fmtNum(f.price, 2)}</td><td class="num mono">${fmtNum(f.amount, 2)}</td></tr>`).join("")}</tfoot>
    </table></div>
    <p class="small muted" style="padding:0 16px 12px;margin:0">Hesablama hələ saxlanılmayıb. Növbə bağlanandan sonra işçi üzrə nağd/kart/talon/nisyə bölgüsü "Hesablaşma" bölməsində aparılır.</p>
  </div>`;
}

function correct(ctx, n) {
  openModal(`Açılış göstəricisinin düzəlişi — ${n.name}`, `
    <form id="fix">
      ${notice("warn", "Düzəliş audit jurnalına əvvəlki və yeni dəyərlə birlikdə yazılır.")}
      <div class="form-grid">
        <label class="field"><span class="label">Elektron</span><input class="input num mono" name="electronic" value="${esc(n.opening.electronic)}" required></label>
        <label class="field"><span class="label">Manual</span><input class="input num mono" name="manual" value="${esc(n.opening.manual)}" required></label>
      </div>
      <label class="field"><span class="label">Səbəb (məcburi)</span><input class="input" name="reason" required></label>
      <div id="fix-msg"></div>
      <button class="btn danger block">Düzəlişi yadda saxla</button>
    </form>`, {
    onMount: (body, close) => {
      const f = $("#fix", body);
      f.onsubmit = (e) => {
        e.preventDefault(); const v = formData(f);
        busy(f.querySelector("button"), async () => {
          try {
            await rpc("api_opening_correct", { p_station: ctx.station.id, p_nozzle: n.id, p_electronic: v.electronic, p_manual: v.manual, p_reason: v.reason });
            close(); toast("Açılış göstəricisi düzəldildi"); ctx.refresh();
          } catch (err) { $("#fix-msg", body).innerHTML = notice("error", err.message); }
        });
      };
    },
  });
}
