// MAAŞ — sistem hər işçi üçün təklif hazırlayır (növbə / aylıq maaş, qayıb, kəsir-artıq, avans),
// rəhbər hər sətri dəyişir, çıxarır, cərimə / mükafat əlavə edir, sonra təsdiqləyir və ödəyir.
import { rpc } from "../api.js";
import { esc, notice, emptyBox, openModal, toast, busy, icon, $, formData, loadScript, printDoc } from "../ui.js";
import { fmtNum, fmtMoney, fmtDateTime, isNeg } from "../format.js";

const KIND = { SHIFTS: "Növbələr", BASE: "Aylıq maaş", ABSENCE: "İcazəsiz qayıb", SETTLEMENT: "Kəsir / artıq", ADVANCE: "Avans", FINE: "Cərimə", BONUS: "Mükafat", OTHER: "Digər" };
const STATUS = { DRAFT: ["Qaralama — dəyişmək olar", "warn"], APPROVED: ["Təsdiqlənib — ödənilməyib", "ok"], PAID: ["Ödənilib", "ok"] };
const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "İyun", "İyul", "Avqust", "Sentyabr", "Oktyabr", "Noyabr", "Dekabr"];
const thisMonth = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Baku" }).format(new Date()).slice(0, 7);
const monthName = (m) => `${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
const localNow = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Baku", dateStyle: "short", timeStyle: "short" }).format(new Date()).replace(" ", "T");
let month = thisMonth();

export async function render(root, ctx) {
  const d = await rpc("api_payroll", { p_station: ctx.station.id, p_month: month });
  const r = d.run, draft = r?.status === "DRAFT";
  const reload = () => render(root, ctx);
  root.innerHTML = `
    <div class="page-head"><div><h1>Maaş</h1><p>${esc(ctx.station.name)} · hesablama avtomatikdir, rəhbər hər sətri yoxlayıb təsdiqləyir</p></div>
      <div class="row"><input class="input" type="month" id="m" value="${month}" max="${thisMonth()}" style="max-width:180px">
        ${ctx.can("finance.manage") ? `<button class="btn ghost" id="adv">${icon("wallet", "ic sm")} Avans ver</button>` : ""}</div></div>
    ${!r ? `<div class="card pad-l stack" style="max-width:640px">
        <h2>${monthName(month)} üçün maaş cədvəli yoxdur</h2>
        <p class="muted">Sistem hər işçi üçün hesablayacaq: növbə sayı × növbə haqqı və ya aylıq maaş, icazəsiz qayıb günləri, kəsir / artıq qalığı, verilmiş avanslar. Sonra hər sətri dəyişə bilərsiniz.</p>
        <button class="btn" id="build">${icon("calc", "ic sm")} Hesabla</button></div>` : `
    <div class="card pad row" style="margin-bottom:16px;gap:12px">
      <span class="badge ${STATUS[r.status][1]}">${STATUS[r.status][0]}</span>
      <span class="small muted">${r.approved_at ? `Təsdiq: ${esc(r.approved_by ?? "")} · ${fmtDateTime(r.approved_at)}` : `Hesablanıb: ${fmtDateTime(r.created_at)}`}${r.paid_at ? ` · Ödəniş: ${esc(r.paid_by ?? "")} · ${fmtDateTime(r.paid_at)}` : ""}</span>
      <span style="flex:1"></span>
      <span class="bold">Cəmi ödəniləcək: <span class="mono">${fmtMoney(d.total)}</span></span>
    </div>
    <div class="row" style="margin-bottom:16px">
      ${draft ? `<button class="btn ghost" id="rebuild">${icon("calc", "ic sm")} Yenidən hesabla</button>` : ""}
      ${draft && d.can_approve ? `<button class="btn success" id="approve">Təsdiqlə</button>` : ""}
      ${r.status === "APPROVED" && d.can_approve ? `<button class="btn success" id="pay">${icon("wallet", "ic sm")} Maaşı ödə</button><button class="btn ghost" id="reopen">Təsdiqi geri al</button>` : ""}
      ${r.status === "PAID" && d.can_approve ? `<button class="btn ghost" id="unpay">Ödənişi geri al</button>` : ""}
      <button class="btn ghost" id="print">${icon("print", "ic sm")} Maaş vərəqələri</button>
      <button class="btn ghost" id="xls">Excel</button>
    </div>
    ${draft ? notice("info", "Sətrin qarşısındakı işarəni götürsəniz, o məbləğ bu ay nəzərə alınmır (kəsir/avans növbəti aya keçir). Məbləği dəyişə bilərsiniz — sistemin təklifi yanında görünür.") : ""}
    ${!d.employees.length ? emptyBox("İşçi yoxdur.") : `<div class="grid g2" style="margin-top:12px">${d.employees.map((e) => `
      <div class="card pad">
        <div class="row"><span class="bold" style="flex:1;font-size:16px">${esc(e.name)}</span>
          <span class="small muted">${e.pay_type === "SHIFT" ? `növbə ${fmtMoney(e.shift_rate)}` : e.pay_type === "MONTHLY" ? `aylıq ${fmtMoney(e.monthly_salary)}` : "qayda yoxdur"}</span></div>
        <table class="tbl" style="margin-top:8px"><tbody>${e.lines.map((l) => `<tr style="${l.included ? "" : "opacity:.5"}">
          <td style="width:28px">${draft ? `<input type="checkbox" data-inc="${l.id}" ${l.included ? "checked" : ""} aria-label="Daxil et">` : l.included ? "✓" : ""}</td>
          <td><div>${esc(KIND[l.kind])}${l.auto ? "" : ` <span class="badge off">əl ilə</span>`}</div>
            <div class="small muted">${esc(l.description ?? "")}${l.quantity && l.rate ? ` · ${fmtNum(l.quantity, 0)} × ${fmtMoney(l.rate)}` : ""}${l.edited && l.auto ? ` · təklif: ${fmtMoney(l.suggested)}` : ""}</div></td>
          <td class="num" style="width:130px">${draft ? `<input class="input num mono" data-amt="${l.id}" value="${esc(l.amount)}" inputmode="decimal" style="padding:6px 8px">`
            : `<span class="mono" style="color:${isNeg(l.amount) ? "var(--err)" : "var(--text)"}">${fmtNum(l.amount, 2)}</span>`}</td>
          <td style="width:20px">${draft && !l.auto ? `<button class="link muted" data-del="${l.id}" title="Sil">✕</button>` : ""}</td></tr>`).join("")}</tbody>
          <tfoot><tr><td></td><td>Yekun</td><td class="num mono bold">${fmtMoney(e.total)}</td><td></td></tr></tfoot></table>
        ${!isNeg(e.paid) && Number(e.paid) > 0 ? `<div class="small" style="color:var(--ok)">Ödənilib: ${fmtMoney(e.paid)}</div>` : ""}
        ${isNeg(e.total) ? `<div class="small" style="color:var(--err)">Yekun mənfidir — işçi bu məbləği borcludur, ödəniş edilmir.</div>` : ""}
        ${draft ? `<div class="row" style="margin-top:8px"><button class="btn ghost sm" data-add="${e.id}" data-kind="FINE">+ Cərimə</button><button class="btn ghost sm" data-add="${e.id}" data-kind="BONUS">+ Mükafat</button></div>` : ""}
      </div>`).join("")}</div>`}`}`;

  $("#m", root).onchange = (e) => { if (e.target.value) { month = e.target.value; reload(); } };
  const act = (btn, fn, msg) => busy(btn, async () => { try { await fn(); if (msg) toast(msg); reload(); } catch (e) { toast(e.message, "error"); } });
  $("#build", root)?.addEventListener("click", (e) => act(e.currentTarget, () => rpc("api_payroll_build", { p_station: ctx.station.id, p_month: month }), "Hesablandı — yoxlayın"));
  $("#rebuild", root)?.addEventListener("click", (e) => {
    if (!confirm("Avtomatik sətirlər yenidən hesablansın? Onlarda etdiyiniz dəyişikliklər silinəcək, əl ilə əlavə etdiyiniz cərimə və mükafatlar qalacaq.")) return;
    act(e.currentTarget, () => rpc("api_payroll_build", { p_station: ctx.station.id, p_month: month }), "Yenidən hesablandı");
  });
  const status = (btn, action, data = {}, msg) => act(btn, () => rpc("api_payroll_status", { p_run: r.id, p_action: action, p_data: data }), msg);
  $("#approve", root)?.addEventListener("click", (e) => { if (confirm(`${monthName(month)} maaş cədvəli təsdiqlənsin? Cəmi: ${fmtMoney(d.total)}`)) status(e.currentTarget, "APPROVE", {}, "Təsdiqləndi"); });
  $("#reopen", root)?.addEventListener("click", (e) => status(e.currentTarget, "REOPEN", {}, "Cədvəl yenidən açıldı"));
  $("#unpay", root)?.addEventListener("click", (e) => { const reason = prompt("Ödəniş niyə geri alınır? Pul hesaba qaytarılacaq."); if (reason) status(e.currentTarget, "UNPAY", { reason }, "Ödəniş geri alındı"); });
  $("#pay", root)?.addEventListener("click", () => openModal("Maaşı ödə", `<form id="f">
      <div class="kv bold" style="font-size:16px;color:var(--text)"><span>Cəmi</span><span class="mono">${fmtMoney(d.total)}</span></div>
      <label class="field"><span class="label">Hansı hesabdan</span><select class="input" name="account_id" required>${d.accounts.map((a) => `<option value="${a.id}">${esc(a.name)} — ${fmtMoney(a.balance)}</option>`).join("")}</select></label>
      <label class="field"><span class="label">Tarix və saat</span><input class="input" type="datetime-local" name="at" value="${localNow()}"></label>
      ${notice("info", "Hər işçinin maaşı Xəzinəyə «Maaş» xərci kimi yazılır. Yekunu mənfi olan işçiyə ödəniş edilmir.")}
      <div id="fmsg"></div><button class="btn block">Ödə</button></form>`, {
    onMount: (body, close) => { const f = $("#f", body); f.onsubmit = (e) => { e.preventDefault(); const v = formData(f); busy(f.querySelector(".btn.block"), async () => {
      try { await rpc("api_payroll_status", { p_run: r.id, p_action: "PAY", p_data: { account_id: v.account_id, at: v.at ? v.at + ":00+04:00" : null } }); close(); toast("Maaş ödənildi"); reload(); }
      catch (err) { $("#fmsg", body).innerHTML = notice("error", err.message); } }); }; },
  }));
  root.querySelectorAll("[data-inc]").forEach((c) => c.onchange = () => rpc("api_payroll_line_save", { p_run: r.id, p_id: c.dataset.inc, p_data: { included: c.checked } }).then(reload, (e) => toast(e.message, "error")));
  root.querySelectorAll("[data-amt]").forEach((i) => i.onchange = () => rpc("api_payroll_line_save", { p_run: r.id, p_id: i.dataset.amt, p_data: { amount: i.value } }).then(reload, (e) => toast(e.message, "error")));
  root.querySelectorAll("[data-del]").forEach((b) => b.onclick = () => rpc("api_payroll_line_delete", { p_id: b.dataset.del }).then(reload, (e) => toast(e.message, "error")));
  root.querySelectorAll("[data-add]").forEach((b) => b.onclick = () => openModal(`${KIND[b.dataset.kind]} — ${d.employees.find((x) => x.id === b.dataset.add).name}`, `<form id="f">
      <label class="field"><span class="label">Məbləğ (₼)</span><input class="input num mono" name="amount" inputmode="decimal" required></label>
      <label class="field"><span class="label">Səbəb</span><input class="input" name="description" required></label>
      <div id="fmsg"></div><button class="btn block">Əlavə et</button></form>`, {
    onMount: (body, close) => { const f = $("#f", body); f.onsubmit = (e) => { e.preventDefault(); busy(f.querySelector(".btn.block"), async () => {
      try { await rpc("api_payroll_line_save", { p_run: r.id, p_id: null, p_data: { ...formData(f), employee_id: b.dataset.add, kind: b.dataset.kind } }); close(); reload(); }
      catch (err) { $("#fmsg", body).innerHTML = notice("error", err.message); } }); }; },
  }));
  $("#adv", root)?.addEventListener("click", () => openModal("Avans ver", `<form id="f">
      <label class="field"><span class="label">İşçi</span><select class="input" name="employee_id" required><option value="">— seçin —</option>${d.staff.map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join("")}</select></label>
      <label class="field"><span class="label">Məbləğ (₼)</span><input class="input num mono" name="amount" inputmode="decimal" required></label>
      <label class="field"><span class="label">Hansı hesabdan</span><select class="input" name="account_id" required>${d.accounts.map((a) => `<option value="${a.id}">${esc(a.name)} — ${fmtMoney(a.balance)}</option>`).join("")}</select></label>
      <label class="field"><span class="label">Qeyd</span><input class="input" name="description" value="Avans"></label>
      ${notice("info", "Avans rəhbər və ya baş mühasib təsdiqləyəndən sonra kassadan çıxılır və ay sonu maaş cədvəlində avtomatik tutulma kimi görünür.")}
      <div id="fmsg"></div><button class="btn block">Yaz</button></form>`, {
    onMount: (body, close) => { const f = $("#f", body); f.onsubmit = (e) => { e.preventDefault(); busy(f.querySelector(".btn.block"), async () => {
      try { await rpc("api_fin_entry", { p_station: ctx.station.id, p_data: { ...formData(f), kind: "EXPENSE", category_id: d.advance_category } }); close(); toast("Avans yazıldı — Xəzinədə təsdiq gözləyir"); }
      catch (err) { $("#fmsg", body).innerHTML = notice("error", err.message); } }); }; },
  }));
  $("#print", root)?.addEventListener("click", () => printDoc(`Maaş — ${monthName(month)}`, d.employees.map((e) => `
    <div style="break-inside:avoid;page-break-inside:avoid;border:1px solid #94a3b8;padding:10px;margin-bottom:12px">
      <div style="display:flex;justify-content:space-between"><b>${esc(e.name)}</b><span>${esc(ctx.station.name)} · ${monthName(month)}</span></div>
      <table style="margin-top:6px"><tbody>${e.lines.filter((l) => l.included).map((l) => `<tr><td>${esc(KIND[l.kind])}</td><td>${esc(l.description ?? "")}${l.quantity && l.rate ? ` (${fmtNum(l.quantity, 0)} × ${fmtNum(l.rate, 2)})` : ""}</td><td class="num">${fmtNum(l.amount, 2)}</td></tr>`).join("")}</tbody>
        <tfoot><tr class="bold"><td colspan="2">Ödəniləcək</td><td class="num">${fmtMoney(e.total)}</td></tr></tfoot></table>
      <div style="margin-top:18px">İmza: ____________________</div></div>`).join("")));
  $("#xls", root)?.addEventListener("click", async () => {
    await loadScript("js/vendor/xlsx.mini.min.js"); const X = window.XLSX;
    const rows = [["İşçi", "Növ", "İzah", "Say", "Dərəcə", "Məbləğ", "Daxil"]];
    d.employees.forEach((e) => { e.lines.forEach((l) => rows.push([e.name, KIND[l.kind], l.description ?? "", l.quantity ? +l.quantity : "", l.rate ? +l.rate : "", +l.amount, l.included ? "bəli" : "xeyr"])); rows.push([e.name, "YEKUN", "", "", "", +e.total, ""]); });
    const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(rows), "Maaş");
    X.writeFile(wb, `Maas-${month}.xlsx`);
  });
}
