// XƏZİNƏ — kassa, bank, POS (banka düşməmiş pul), ƏDV depozit; gəlir, xərc, köçürmə; müştəri və təchizatçı ödənişləri;
// təsdiq; hesabat. Pul çıxışı (xərc, təchizatçıya ödəniş) təsdiqə qədər qalıqdan çıxılmır.
import { rpc } from "../api.js";
import { esc, notice, emptyBox, openModal, toast, busy, icon, $, formData, loadScript } from "../ui.js";
import { fmtNum, fmtMoney, fmtDateTime, isNeg, isZero, mul, subtract, add } from "../format.js";
import { canDelete, askDelete } from "../actions.js";

// Rəhbər düzəlişi rejimi: dialoq köhnə əməliyyatın məlumatı ilə açılır, yadda saxlayanda köhnəsi ləğv olunur, yenisi yazılır
let CORR = null;
const isoToLocal = (iso) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Baku", dateStyle: "short", timeStyle: "short" }).format(new Date(iso)).replace(" ", "T");
async function send(fn, args) {
  if (!CORR) return rpc(fn, args);
  const reason = $("[name=correct_reason]", CORR.body)?.value ?? "";
  const data = { ...args.p_data }; delete data.correct_reason;
  const r = await rpc("api_fin_correct", { p_group: CORR.group, p_reason: reason, p_kind: { api_fin_entry: "ENTRY", api_customer_receipt: "CUSTOMER_RECEIPT", api_supplier_payment: "SUPPLIER_PAYMENT" }[fn], p_data: data });
  CORR = null;
  return r;
}
const DLG = { INCOME: "income", EXPENSE: "expense", TRANSFER: "transfer", CUSTOMER_RECEIPT: "customer", SUPPLIER_PAYMENT: "supplier" };

let tab = "accounts";
let filter = { account: "", from: "", to: "" };
const KIND = { CASH: "Kassa", BANK: "Bank", POS_TRANSIT: "POS (yolda)", VAT_DEPOSIT: "ƏDV depozit" };
const TX = { OPENING: "İlkin qalıq", INCOME: "Gəlir", EXPENSE: "Xərc", TRANSFER: "Köçürmə", CUSTOMER_RECEIPT: "Müştəridən", SUPPLIER_PAYMENT: "Təchizatçıya" };
const STATUS = { PENDING: ["Təsdiq gözləyir", "warn"], APPROVED: ["Təsdiqlənib", "ok"], REJECTED: ["Rədd edilib", "off"], CANCELLED: ["Ləğv edilib", "off"] };
const localNow = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Baku", dateStyle: "short", timeStyle: "short" }).format(new Date()).replace(" ", "T");
const toIso = (l, end) => (l ? l + (end ? ":59.999" : ":00") + "+04:00" : "");
const dayEnd = () => localNow().slice(0, 11) + "23:59";
const monthStart = () => localNow().slice(0, 8) + "01T00:00";

export async function render(root, ctx) {
  const d = await rpc("api_finance", { p_station: ctx.station.id });
  const T = [["accounts", "Hesablar"], ["pending", `Təsdiq gözləyənlər${d.pending.length ? ` (${d.pending.length})` : ""}`], ["list", "Əməliyyatlar"], ["report", "Hesabat"], ["categories", "Kateqoriyalar"]];
  root.innerHTML = `
    <div class="page-head"><div><h1>Xəzinə</h1><p>${esc(ctx.station.name)} · kassa, bank, POS, ƏDV depozit · pul çıxışı təsdiqdən sonra qalıqdan çıxılır</p></div></div>
    ${d.can_manage ? `<div class="row" style="margin-bottom:16px">
      <button class="btn" data-do="income">${icon("plus", "ic sm")} Gəlir</button>
      <button class="btn" data-do="expense">${icon("plus", "ic sm")} Xərc</button>
      <button class="btn ghost" data-do="transfer">Hesablar arası köçürmə</button>
      <button class="btn ghost" data-do="customer">Müştəridən ödəniş</button>
      <button class="btn ghost" data-do="supplier">Təchizatçıya ödəniş</button>
      <button class="btn ghost" data-do="pos">POS → bank</button>
    </div>` : ""}
    <div class="tabs">${T.map(([k, l]) => `<button class="btn ${tab === k ? "" : "ghost"}" data-tab="${k}">${l}</button>`).join("")}</div>
    <div id="body"></div>`;
  root.querySelectorAll("[data-tab]").forEach((b) => b.onclick = () => { tab = b.dataset.tab; render(root, ctx); });
  const done = (msg) => { toast(msg); render(root, ctx); };
  root.querySelectorAll("[data-do]").forEach((b) => b.onclick = () => { CORR = null; DIALOGS[b.dataset.do](d, ctx, done); });
  const body = $("#body", root);
  if (tab === "accounts") return accountsView(body, d, ctx, done, root);
  if (tab === "pending") return pendingView(body, d, ctx, done);
  if (tab === "list") return listView(body, d, ctx, done, root);
  if (tab === "report") return reportView(body, d, ctx, root);
  return categoriesView(body, d, ctx, done);
}

// ── Hesablar ──
function accountsView(body, d, ctx, done, root) {
  const tot = (kinds) => add(d.accounts.filter((a) => kinds.includes(a.kind) && a.active).map((a) => a.balance));
  body.innerHTML = `
    <div class="grid g4" style="margin-bottom:16px">
      <div class="card pad"><div class="stat-label">Nağd (kassalar)</div><div class="stat-value mono">${fmtMoney(tot(["CASH"]))}</div></div>
      <div class="card pad"><div class="stat-label">Bank hesabları</div><div class="stat-value mono">${fmtMoney(tot(["BANK"]))}</div></div>
      <div class="card pad"><div class="stat-label">POS — banka düşməmiş</div><div class="stat-value mono">${fmtMoney(tot(["POS_TRANSIT"]))}</div></div>
      <div class="card pad"><div class="stat-label">ƏDV depozit</div><div class="stat-value mono">${fmtMoney(tot(["VAT_DEPOSIT"]))}</div></div>
    </div>
    ${!d.accounts.some((a) => a.kind === "BANK") ? notice("warn", "Bank hesabı əlavə edilməyib — köçürmələr və POS üçün lazımdır.") : ""}
    <div class="grid g3" style="margin-top:12px">${d.accounts.map((a) => `
      <div class="card pad ${a.active ? "" : "dim"}">
        <div class="row"><span class="bold" style="flex:1">${esc(a.name)}</span><span class="badge off">${KIND[a.kind]}</span></div>
        ${a.iban ? `<div class="small muted mono">${esc(a.bank_name ?? "")} · ${esc(a.iban)}</div>` : ""}
        <div class="stat-value mono" style="color:${isNeg(a.balance) ? "var(--err)" : "var(--text)"}">${fmtMoney(a.balance)}</div>
        ${!isZero(a.pending_out) ? `<div class="small" style="color:var(--warn)">Təsdiq gözləyən çıxış: ${fmtMoney(a.pending_out)}</div>` : ""}
        <div class="row" style="margin-top:10px">
          <button class="btn ghost sm" data-stmt="${a.id}">Çıxarış</button>
          ${d.can_approve && !a.has_opening ? `<button class="btn ghost sm" data-open="${a.id}">İlkin qalıq</button>` : ""}
          ${d.can_approve && (a.kind === "CASH" || a.kind === "BANK") ? `<button class="btn ghost sm" data-edit="${a.id}">Redaktə</button>` : ""}
        </div>
      </div>`).join("")}</div>
    ${d.can_approve ? `<div class="row" style="margin-top:16px"><button class="btn ghost" data-new="BANK">${icon("plus", "ic sm")} Bank hesabı</button>
      <button class="btn ghost" data-new="CASH">${icon("plus", "ic sm")} Kassa</button></div>` : ""}`;
  body.querySelectorAll("[data-stmt]").forEach((b) => b.onclick = () => { filter.account = b.dataset.stmt; tab = "list"; render(root, ctx); });
  body.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => {
    const a = d.accounts.find((x) => x.id === b.dataset.open);
    form(`İlkin qalıq — ${a.name}`, `${notice("info", "Sistemə keçdiyiniz anda hesabdakı pul. Hər hesab üçün bir dəfə yazılır.")}
      ${field("Məbləğ (₼)", `<input class="input num mono" name="amount" inputmode="decimal" required>`)}`,
      async (v, close) => { await rpc("api_fin_entry", { p_station: ctx.station.id, p_data: { kind: "OPENING", account_id: a.id, amount: v.amount } }); close(); done("İlkin qalıq yazıldı"); }, { correctable: false });
  });
  const accForm = (a, kind) => form(a ? a.name : kind === "BANK" ? "Yeni bank hesabı" : "Yeni kassa", `
    ${field("Ad", `<input class="input" name="name" value="${esc(a?.name ?? "")}" required>`)}
    ${(a?.kind ?? kind) === "BANK" ? `${field("Bank", `<input class="input" name="bank_name" value="${esc(a?.bank_name ?? "")}">`)}
      ${field("IBAN", `<input class="input mono" name="iban" value="${esc(a?.iban ?? "")}" placeholder="AZ00XXXX00000000000000000000">`)}` : ""}
    ${a && !a.is_default ? `<label class="row" style="gap:8px"><input type="checkbox" name="active" value="true" ${a.active ? "checked" : ""}> Aktiv</label>` : ""}
    ${a && canDelete() && !(a.is_default && a.kind !== "BANK") ? `<button type="button" class="btn ghost block" id="delx" style="margin-bottom:8px">Sil (əməliyyatı yoxdursa)</button>` : ""}`,
    async (v, close) => {
      await rpc("api_fin_account_save", { p_station: ctx.station.id, p_id: a?.id ?? null, p_data: { kind, ...v, active: a && !a.is_default ? v.active === "true" : undefined } });
      close(); done("Yadda saxlanıldı");
    }, { correctable: false, onMount: (b, close) => $("#delx", b)?.addEventListener("click", async () => { if (await askDelete("fin_account", a.id, a.name)) { close(); done("Silindi"); } }) });
  body.querySelectorAll("[data-new]").forEach((b) => b.onclick = () => accForm(null, b.dataset.new));
  body.querySelectorAll("[data-edit]").forEach((b) => b.onclick = () => accForm(d.accounts.find((x) => x.id === b.dataset.edit)));
}

// ── Təsdiq gözləyənlər ──
function pendingView(body, d, ctx, done) {
  body.innerHTML = !d.pending.length ? emptyBox("Təsdiq gözləyən əməliyyat yoxdur.") : `<div class="grid g2">${d.pending.map((p) => `
    <div class="card pad">
      <div class="row"><span class="bold" style="flex:1">${esc(TX[p.kind])}${p.supplier ? " · " + esc(p.supplier) : ""}${p.category && p.kind === "EXPENSE" ? " · " + esc(p.category) : ""}</span>
        <span class="mono bold" style="font-size:18px">${fmtMoney(p.amount)}</span></div>
      <div class="small muted">${esc(p.description ?? "")}${p.document_no ? " · sənəd " + esc(p.document_no) : ""}</div>
      ${p.parts.map((x) => `<div class="kv"><span>${esc(x.account)}${x.part === "VAT" ? " (ƏDV)" : x.part === "NET_AND_ROAD_TAX" ? " (əsas + yol vergisi)" : ""}</span><span class="mono">${fmtMoney(x.amount)}</span></div>`).join("")}
      <div class="small faint">Yazıb: ${esc(p.created_by ?? "")} · ${fmtDateTime(p.created_at)} · əməliyyat tarixi ${fmtDateTime(p.at)}</div>
      ${d.can_approve ? `<div class="row" style="margin-top:10px"><button class="btn success sm" data-ok="${p.group_id}">Təsdiqlə</button>
        <button class="btn ghost sm" data-no="${p.group_id}">Rədd et</button></div>` : `<div class="small muted" style="margin-top:8px">Rəhbər və ya baş mühasib təsdiqləməlidir</div>`}
    </div>`).join("")}</div>`;
  const decide = (g, ok, btn) => busy(btn, async () => {
    try { await rpc("api_fin_decide", { p_group: g, p_approve: ok }); done(ok ? "Təsdiqləndi" : "Rədd edildi"); } catch (e) { toast(e.message, "error"); }
  });
  body.querySelectorAll("[data-ok]").forEach((b) => b.onclick = () => { if (confirm("Təsdiqlənsin? Məbləğ hesabdan çıxılacaq.")) decide(b.dataset.ok, true, b); });
  body.querySelectorAll("[data-no]").forEach((b) => b.onclick = () => decide(b.dataset.no, false, b));
}

// ── Əməliyyatlar / çıxarış ──
async function listView(body, d, ctx, done, root) {
  filter.from ||= monthStart(); filter.to ||= dayEnd();
  const r = await rpc("api_fin_list", { p_station: ctx.station.id, p_account: filter.account || null, p_from: toIso(filter.from), p_to: toIso(filter.to, true) });
  body.innerHTML = `
    <div class="row" style="margin-bottom:12px">
      <select class="input" id="acc" style="max-width:240px"><option value="">Bütün hesablar</option>${d.accounts.map((a) => `<option value="${a.id}" ${filter.account === a.id ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select>
      <input class="input" type="datetime-local" id="from" value="${filter.from}" style="max-width:220px">
      <input class="input" type="datetime-local" id="to" value="${filter.to}" style="max-width:220px">
      <button class="btn ghost" id="go">Göstər</button>
    </div>
    ${r.opening !== null ? `<div class="grid g3" style="margin-bottom:12px">
      <div class="card pad"><div class="stat-label">Dövrün əvvəlinə</div><div class="stat-value mono" style="font-size:18px">${fmtMoney(r.opening)}</div></div>
      <div class="card pad"><div class="stat-label">Dövrün sonuna</div><div class="stat-value mono" style="font-size:18px">${fmtMoney(r.closing)}</div></div></div>` : ""}
    <div class="card"><div class="table-wrap"><table class="tbl" style="min-width:960px">
      <thead><tr><th>Tarix və saat</th><th>Növ</th><th>Haradan → hara</th><th>Kateqoriya / tərəf</th><th>Təsvir</th><th class="num">Məbləğ</th><th>Status</th><th></th></tr></thead>
      <tbody>${r.rows.map((x) => `<tr style="${x.status === "CANCELLED" || x.status === "REJECTED" ? "opacity:.55" : ""}">
        <td style="white-space:nowrap">${fmtDateTime(x.at)}</td><td>${TX[x.kind]}</td>
        <td class="small">${esc(x.from ?? "")}${x.from && x.to ? " → " : ""}${esc(x.to ?? "")}</td>
        <td class="small">${esc(x.category ?? "")}${x.counterparty ? `<div>${esc(x.counterparty)}</div>` : ""}</td>
        <td class="small">${esc(x.description ?? "")}${x.document_no ? ` · ${esc(x.document_no)}` : ""}${x.split ? splitLine(x.split) : ""}${x.cancel_reason ? `<div>Ləğv: ${esc(x.cancel_reason)}</div>` : ""}</td>
        <td class="num mono bold" style="color:${x.sign === 1 ? "var(--ok)" : x.sign === -1 ? "var(--err)" : "var(--text)"}">${x.sign === -1 ? "−" : x.sign === 1 ? "+" : ""}${fmtNum(x.amount, 2)}</td>
        <td><span class="badge ${STATUS[x.status][1]}">${STATUS[x.status][0]}</span></td>
        <td style="white-space:nowrap">${d.can_approve && !x.is_system && (x.status === "APPROVED" || x.status === "PENDING") ? `${DLG[x.kind] ? `<button class="link" data-fix="${x.group_id}">düzəlt</button> · ` : ""}<button class="link" data-cancel="${x.group_id}">ləğv</button>` : ""}</td></tr>`).join("")
        || `<tr><td colspan="8" class="muted" style="text-align:center">Bu dövrdə əməliyyat yoxdur</td></tr>`}</tbody>
    </table></div></div>`;
  $("#go", body).onclick = () => { filter = { account: $("#acc", body).value, from: $("#from", body).value, to: $("#to", body).value }; render(root, ctx); };
  $("#acc", body).onchange = () => $("#go", body).click();
  body.querySelectorAll("[data-fix]").forEach((b) => b.onclick = async () => {
    try {
      const g = await rpc("api_fin_group", { p_group: b.dataset.fix });
      const pre = { ...g, at: isoToLocal(g.at) };
      if (g.kind === "SUPPLIER_PAYMENT" && g.method === "CASH") pre.cash_account_id = g.account_id;
      CORR = { group: g.group_id, pre };
      DIALOGS[DLG[g.kind]](d, ctx, () => done("Düzəliş edildi — köhnə qeyd ləğv olundu, yenisi yazıldı"));
    } catch (e) { toast(e.message, "error"); }
  });
  body.querySelectorAll("[data-cancel]").forEach((b) => b.onclick = () => {
    const reason = prompt("Ləğv səbəbi (bütün hissələri ilə birlikdə ləğv olunur):"); if (!reason) return;
    rpc("api_fin_cancel", { p_group: b.dataset.cancel, p_reason: reason }).then(() => done("Ləğv edildi"), (e) => toast(e.message, "error"));
  });
}
const splitLine = (s) => `<div class="faint">${fmtNum(s.liters, 3)} L × ${fmtNum(s.road_tax_rate, 2)} = yol vergisi ${fmtNum(s.road_tax, 2)} · əsas ${fmtNum(s.net, 2)} · ƏDV ${fmtNum(s.vat, 2)}${
  s.vat_from_bank && !isZero(s.vat_from_bank) ? ` (bankdan ${fmtNum(s.vat_from_bank, 2)}${s.vat_from_deposit && !isZero(s.vat_from_deposit) ? `, depozitdən ${fmtNum(s.vat_from_deposit, 2)}` : ""})` : ""}</div>`;

// ── Hesabat ──
async function reportView(body, d, ctx, root) {
  filter.from ||= monthStart(); filter.to ||= dayEnd();
  const r = await rpc("api_fin_report", { p_station: ctx.station.id, p_from: toIso(filter.from), p_to: toIso(filter.to, true) });
  const ins = r.by_category.filter((x) => x.direction === "IN"), outs = r.by_category.filter((x) => x.direction === "OUT");
  const sum = (a) => add(a.map((x) => x.amount));
  body.innerHTML = `
    <div class="row" style="margin-bottom:12px">
      <input class="input" type="datetime-local" id="from" value="${filter.from}" style="max-width:220px">
      <input class="input" type="datetime-local" id="to" value="${filter.to}" style="max-width:220px">
      <button class="btn ghost" id="go">Göstər</button><button class="btn ghost" id="xls">Excel-ə ixrac</button>
    </div>
    <div class="card"><h2 style="padding:16px 16px 0">Hesablar üzrə dövriyyə</h2><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Hesab</th><th class="num">Əvvələ</th><th class="num">Daxil olub</th><th class="num">Çıxıb</th><th class="num">Sona</th></tr></thead>
      <tbody>${r.accounts.map((a) => `<tr><td>${esc(a.name)}</td><td class="num mono">${fmtNum(a.opening, 2)}</td><td class="num mono" style="color:var(--ok)">${fmtNum(a.inflow, 2)}</td>
        <td class="num mono" style="color:var(--err)">${fmtNum(a.outflow, 2)}</td><td class="num mono bold">${fmtNum(a.closing, 2)}</td></tr>`).join("")}</tbody></table></div></div>
    <div class="half" style="margin-top:16px">
      <div class="card"><h2 style="padding:16px 16px 0">Daxilolmalar</h2><table class="tbl"><tbody>${ins.map((x) => `<tr><td>${esc(x.category)}</td><td class="num mono">${fmtNum(x.amount, 2)}</td></tr>`).join("") || `<tr><td class="muted">—</td></tr>`}</tbody>
        <tfoot><tr><td>Cəmi</td><td class="num mono">${fmtMoney(sum(ins))}</td></tr></tfoot></table></div>
      <div class="card"><h2 style="padding:16px 16px 0">Çıxışlar</h2><table class="tbl"><tbody>${outs.map((x) => `<tr><td>${esc(x.category)}</td><td class="num mono">${fmtNum(x.amount, 2)}</td></tr>`).join("") || `<tr><td class="muted">—</td></tr>`}</tbody>
        <tfoot><tr><td>Cəmi</td><td class="num mono">${fmtMoney(sum(outs))}</td></tr></tfoot></table></div>
    </div>
    <div class="half" style="margin-top:16px">
      <div class="card"><h2 style="padding:16px 16px 0">Təchizatçılara borc</h2><table class="tbl"><tbody>${r.suppliers.map((x) => `<tr><td>${esc(x.name)}</td>
        <td class="num mono bold" style="color:${isNeg(x.debt) ? "var(--ok)" : "var(--err)"}">${fmtMoney(x.debt)}${isNeg(x.debt) ? " (avans)" : ""}</td></tr>`).join("") || `<tr><td class="muted">Borc yoxdur</td></tr>`}</tbody></table></div>
      <div class="card"><h2 style="padding:16px 16px 0">Müştərilərin balansı</h2><table class="tbl"><tbody>${r.customers.map((x) => `<tr><td>${esc(x.name)}</td>
        <td class="num mono bold" style="color:${isNeg(x.balance) ? "var(--err)" : "var(--ok)"}">${fmtMoney(x.balance)} ${isNeg(x.balance) ? "borc" : "avans"}</td></tr>`).join("") || `<tr><td class="muted">—</td></tr>`}</tbody></table></div>
    </div>
    <p class="small faint" style="margin-top:12px">Bu, pul axını hesabatıdır (daxil olan / çıxan pul). Mənfəət-zərər hesabatı (maya dəyəri ilə) sonrakı mərhələdə.</p>`;
  $("#go", body).onclick = () => { filter.from = $("#from", body).value; filter.to = $("#to", body).value; render(root, ctx); };
  $("#xls", body).onclick = async () => {
    await loadScript("js/vendor/xlsx.mini.min.js"); const X = window.XLSX; const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([["Hesab", "Əvvələ", "Daxil olub", "Çıxıb", "Sona"], ...r.accounts.map((a) => [a.name, +a.opening, +a.inflow, +a.outflow, +a.closing])]), "Hesablar");
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([["İstiqamət", "Kateqoriya", "Məbləğ"], ...r.by_category.map((c) => [c.direction === "IN" ? "Daxilolma" : "Çıxış", c.category, +c.amount])]), "Kateqoriyalar");
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([["Təchizatçı", "Borc"], ...r.suppliers.map((s) => [s.name, +s.debt])]), "Təchizatçılar");
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([["Müştəri", "Balans (+avans / −borc)"], ...r.customers.map((c) => [c.name, +c.balance])]), "Müştərilər");
    X.writeFile(wb, `Xezine-${ctx.station.name}-${filter.from.slice(0, 10)}-${filter.to.slice(0, 10)}.xlsx`);
  };
}

// ── Kateqoriyalar ──
function categoriesView(body, d, ctx, done) {
  const list = (kind) => d.categories.filter((c) => c.kind === kind).map((c) => `<div class="kv" style="font-size:14px;color:var(--text)"><span>${esc(c.name)}${c.system ? ` <span class="badge off">avtomatik</span>` : ""}</span>
    ${d.can_approve ? `<button class="link" data-cat="${c.id}">redaktə</button>` : ""}</div>`).join("");
  body.innerHTML = `<div class="half">
    <div class="card pad-l"><h2>Gəlir kateqoriyaları</h2>${list("INCOME")}${d.can_approve ? `<button class="btn ghost sm" style="margin-top:10px" data-newcat="INCOME">${icon("plus", "ic sm")} Kateqoriya</button>` : ""}</div>
    <div class="card pad-l"><h2>Xərc kateqoriyaları</h2>${list("EXPENSE")}${d.can_approve ? `<button class="btn ghost sm" style="margin-top:10px" data-newcat="EXPENSE">${icon("plus", "ic sm")} Kateqoriya</button>` : ""}</div></div>`;
  const edit = (c, kind) => form(c ? c.name : "Yeni kateqoriya", `${field("Ad", `<input class="input" name="name" value="${esc(c?.name ?? "")}" required>`)}
    ${c && !c.system ? `<label class="row" style="gap:8px"><input type="checkbox" name="active" value="true" checked> Aktiv (söndürsəniz siyahıdan çıxar)</label>` : ""}
    ${c && !c.system && canDelete() ? `<button type="button" class="btn ghost block" id="delx" style="margin-bottom:8px">Sil (istifadə olunmayıbsa)</button>` : ""}`,
    async (v, close) => { await rpc("api_fin_category_save", { p_id: c?.id ?? null, p_data: { kind, name: v.name, active: c && !c.system ? v.active === "true" : undefined } }); close(); done("Yadda saxlanıldı"); },
    { correctable: false, onMount: (b, close) => $("#delx", b)?.addEventListener("click", async () => { if (await askDelete("fin_category", c.id, c.name)) { close(); done("Silindi"); } }) });
  body.querySelectorAll("[data-cat]").forEach((b) => b.onclick = () => edit(d.categories.find((c) => c.id === b.dataset.cat)));
  body.querySelectorAll("[data-newcat]").forEach((b) => b.onclick = () => edit(null, b.dataset.newcat));
}

// ── Dialoqlar ──
const field = (label, input, hint) => `<label class="field"><span class="label">${label}</span>${input}${hint ? `<span class="hint">${hint}</span>` : ""}</label>`;
function form(title, html, submit, opts = {}) {
  const corr = CORR && opts.correctable !== false;
  if (corr) {
    title = "Düzəliş — " + title;
    html = notice("warn", "Rəhbər düzəlişi: yadda saxlayanda köhnə qeyd ləğv olunur, düzgün qeyd yazılır. Hər ikisi tarixçədə qalır.") + html
      + field("Düzəlişin səbəbi", `<input class="input" name="correct_reason" required placeholder="Məs.: məbləğ səhv yazılıb">`);
  }
  openModal(title, `<form id="f">${html}<div id="fmsg"></div><button class="btn block">${corr ? "Düzəlişi yadda saxla" : opts.button ?? "Yadda saxla"}</button></form>`, {
    onMount: (body, close) => {
      const f = $("#f", body); opts.onMount?.(body, close);
      if (corr) {
        CORR.body = body;
        for (const k of ["method", "supplier_id", "invoice_id", "customer_id", "category_id", "account_id", "cash_account_id", "to_account_id", "employee_id", "amount", "price", "vat_source", "at", "description", "document_no"]) {
          const el = f.elements[k], v = CORR.pre[k];
          if (!el || v === null || v === undefined || v === "") continue;
          el.value = k === "price" || k === "amount" ? String(v).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "") : v;
          el.dispatchEvent(new Event("change")); el.dispatchEvent(new Event("input"));
        }
      }
      f.onsubmit = (e) => { e.preventDefault(); busy(f.querySelector(".btn.block"), async () => { try { await submit(formData(f), close, body); } catch (err) { $("#fmsg", body).innerHTML = notice("error", err.message); } }); };
    },
  });
}
const accOpts = (d, kinds, sel) => d.accounts.filter((a) => a.active && kinds.includes(a.kind)).map((a) => `<option value="${a.id}" ${a.id === sel ? "selected" : ""}>${esc(a.name)} — ${fmtMoney(a.balance)}</option>`).join("");
const dateField = () => field("Tarix və saat", `<input class="input" type="datetime-local" name="at" value="${localNow()}">`);

// ƏDV depozitdə təchizatçıya ödəniş üçün istifadə oluna bilən pul (qalıq − təsdiq gözləyən çıxış)
const vatAvail = (d) => {
  const a = d.accounts.find((x) => x.kind === "VAT_DEPOSIT" && x.active);
  if (!a) return "0";
  const v = subtract(a.balance, a.pending_out ?? "0", 2);
  return isNeg(v) ? "0" : v;
};
const minDec = (a, b) => (isNeg(subtract(a, b, 2)) ? a : b);

// Köçürmə bölgüsünün canlı önbaxışı (hesab bazada aparılır). opts.supplier — təchizatçı ödənişi: ƏDV mənbəyi seçilir
function splitPreview(body, opts = {}) {
  let timer;
  const run = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const f = $("#f", body), box = $("#split", body); if (!box) return;
      const v = formData(f);
      if (v.method && v.method !== "BANK") { box.innerHTML = ""; return; }
      if (!v.amount || !v.price) { box.innerHTML = ""; return; }
      try {
        const s = await rpc("api_split_preview", { p_amount: v.amount, p_price: v.price });
        let vatLines;
        if (opts.supplier) {
          const avail = vatAvail(opts.d), src = v.vat_source || "AUTO";
          const dep = src === "BANK" ? "0" : src === "DEPOSIT" ? s.to_vat_deposit : minDec(s.to_vat_deposit, avail);
          const bank = subtract(s.to_vat_deposit, dep, 2);
          const short = src === "DEPOSIT" && isNeg(subtract(avail, s.to_vat_deposit, 2));
          vatLines = `
            <div class="kv bold" style="color:var(--text)"><span>→ Bank hesabından: əsas + yol vergisi</span><span class="mono">${fmtMoney(s.to_bank)}</span></div>
            ${!isZero(bank) ? `<div class="kv bold" style="color:var(--text)"><span>→ Bank hesabından: ƏDV</span><span class="mono">${fmtMoney(bank)}</span></div>` : ""}
            ${!isZero(dep) ? `<div class="kv bold" style="color:var(--text)"><span>→ ƏDV depozit hesabından: ƏDV</span><span class="mono">${fmtMoney(dep)}</span></div>` : ""}
            <div class="kv"><span>Bank hesabından cəmi</span><span class="mono">${fmtMoney(add([s.to_bank, bank]))}</span></div>
            ${short ? notice("error", `ƏDV depozitdə kifayət qədər pul yoxdur (istifadə oluna bilən: ${fmtMoney(avail)}). «Bank hesabından» və ya «Avtomatik» seçin.`) : ""}`;
        } else {
          vatLines = `
            <div class="kv bold" style="color:var(--text)"><span>→ Bank hesabı (əsas + yol vergisi)</span><span class="mono">${fmtMoney(s.to_bank)}</span></div>
            <div class="kv bold" style="color:var(--text)"><span>→ ƏDV depozit hesabı</span><span class="mono">${fmtMoney(s.to_vat_deposit)}</span></div>`;
        }
        box.innerHTML = `<div class="card pad" style="background:var(--bg)">
          <div class="kv"><span>Litr = ${fmtNum(s.amount, 2)} / ${fmtNum(s.price, 2)}</span><span class="mono">${fmtNum(s.liters, 3)} L</span></div>
          <div class="kv"><span>Yol vergisi = litr × ${fmtNum(s.road_tax_rate, 2)}</span><span class="mono">${fmtMoney(s.road_tax)}</span></div>
          <div class="kv"><span>Əsas məbləğ = (${fmtNum(s.after_road_tax, 2)}) / ${fmtNum(1 + Number(s.vat_rate), 2)}</span><span class="mono">${fmtMoney(s.net)}</span></div>
          <div class="kv"><span>ƏDV</span><span class="mono">${fmtMoney(s.vat)}</span></div>
          ${vatLines}</div>`;
      } catch (e) { box.innerHTML = notice("error", e.message); }
    }, 350);
  };
  body.querySelectorAll("input,select").forEach((el) => { el.addEventListener("input", run); el.addEventListener("change", run); });
  run();
}
const toggleMethod = (body) => {
  const sync = () => { const m = $("[name=method]", body).value; body.querySelectorAll("[data-m]").forEach((el) => el.classList.toggle("hidden", el.dataset.m !== m)); };
  $("[name=method]", body).addEventListener("change", sync); sync();
};

const DIALOGS = {
  income: (d, ctx, done) => entry(d, ctx, done, "INCOME"),
  expense: (d, ctx, done) => entry(d, ctx, done, "EXPENSE"),
  transfer: (d, ctx, done) => form("Hesablar arası köçürmə", `
    ${field("Hansı hesabdan", `<select class="input" name="account_id" required>${accOpts(d, ["CASH", "BANK"])}</select>`)}
    ${field("Hansı hesaba", `<select class="input" name="to_account_id" required>${accOpts(d, ["BANK", "CASH"])}</select>`)}
    ${field("Məbləğ (₼)", `<input class="input num mono" name="amount" inputmode="decimal" required>`)}
    ${dateField()}${field("Təsvir", `<input class="input" name="description" placeholder="Məs.: kassadan banka mədaxil">`)}`,
    async (v, close) => { await send("api_fin_entry", { p_station: ctx.station.id, p_data: { kind: "TRANSFER", ...v, at: toIso(v.at) } }); close(); done("Köçürüldü"); }),
  customer: (d, ctx, done) => form("Müştəridən ödəniş", `
    ${field("Müştəri", `<select class="input" name="customer_id" required><option value="">— seçin —</option>${d.customers.map((c) => `<option value="${c.id}">${esc(c.name)}${c.voen ? " · " + esc(c.voen) : ""} (${isNeg(c.balance) ? "borc " : "avans "}${fmtMoney(c.balance)})</option>`).join("")}</select>`,
      d.customers.length ? "" : "Müştəri hələ yoxdur — Hesablaşma bölməsində nisyə/talon yazanda əlavə olunur")}
    ${field("Üsul", `<select class="input" name="method"><option value="BANK">Bank köçürməsi (bölgü ilə)</option><option value="CASH">Nağd</option></select>`)}
    <div data-m="BANK">${field("Bank hesabı", `<select class="input" name="account_id">${accOpts(d, ["BANK"])}</select>`)}</div>
    ${field("Məbləğ (₼)", `<input class="input num mono" name="amount" inputmode="decimal" required>`)}
    <div data-m="BANK">${field("Litr qiyməti (pərakəndə)", `<input class="input num mono" name="price" inputmode="decimal" list="prices">
      <datalist id="prices">${d.fuel_prices.map((p) => `<option value="${p.price.replace(/0+$/, "").replace(/\.$/, "")}">${esc(p.fuel_name)}</option>`).join("")}</datalist>`, "Qüvvədə olan qiymətlərdən seçin və ya yazın")}</div>
    <div id="split"></div>
    ${dateField()}${field("Sənəd nömrəsi (ödəniş tapşırığı)", `<input class="input" name="document_no">`)}`,
    async (v, close) => {
      const data = { ...v, at: toIso(v.at) }; if (v.method === "CASH") { delete data.account_id; delete data.price; }
      const r = await send("api_customer_receipt", { p_station: ctx.station.id, p_data: data });
      close(); done(`Ödəniş yazıldı. Müştərinin balansı: ${fmtMoney(r.balance)}`);
    }, { onMount: (b) => { toggleMethod(b); splitPreview(b); } }),
  supplier: (d, ctx, done) => form("Təchizatçıya ödəniş", `
    ${notice("info", "Ödəniş rəhbər və ya baş mühasib təsdiqləyəndən sonra hesabdan çıxılır və borc azalır.")}
    ${field("Təchizatçı", `<select class="input" name="supplier_id" id="sup" required><option value="">— seçin —</option>${d.suppliers.map((s) => `<option value="${s.id}">${esc(s.name)} (borc ${fmtMoney(s.debt)})</option>`).join("")}</select>`)}
    ${field("Qaimə (istəyə görə)", `<select class="input" name="invoice_id" id="invsel"><option value="">—</option></select>`)}
    ${field("Üsul", `<select class="input" name="method"><option value="BANK">Bank köçürməsi (bölgü ilə)</option><option value="CASH">Nağd</option></select>`)}
    <div data-m="BANK">${field("Bank hesabı", `<select class="input" name="account_id">${accOpts(d, ["BANK"])}</select>`)}</div>
    <div data-m="CASH">${field("Kassa", `<select class="input" name="cash_account_id">${accOpts(d, ["CASH"])}</select>`)}</div>
    ${field("Məbləğ (₼)", `<input class="input num mono" name="amount" id="amt" inputmode="decimal" required>`)}
    <div data-m="BANK">${field("Litr qiyməti", `<input class="input num mono" name="price" id="price" inputmode="decimal" list="prices2">
      <datalist id="prices2">${d.fuel_prices.map((p) => `<option value="${p.price.replace(/0+$/, "").replace(/\.$/, "")}">${esc(p.fuel_name)} (pərakəndə)</option>`).join("")}</datalist>`, "Qaimə seçilibsə qaimədəki qiymət (ƏDV-li) avtomatik yazılır")}
      ${field("ƏDV hansı hesabdan ödənilir", `<select class="input" name="vat_source">
        <option value="AUTO">Avtomatik — depozitdə olan qədər depozitdən, çatmayanı bankdan</option>
        <option value="DEPOSIT">ƏDV depozit hesabından</option>
        <option value="BANK">Bank hesabından (birbaşa)</option></select>`, `ƏDV depozitdə istifadə oluna bilən: ${fmtMoney(vatAvail(d))}`)}</div>
    <div id="split"></div>
    ${dateField()}${field("Sənəd nömrəsi", `<input class="input" name="document_no">`)}`,
    async (v, close) => {
      const data = { ...v, at: toIso(v.at), account_id: v.method === "CASH" ? v.cash_account_id : v.account_id };
      await send("api_supplier_payment", { p_station: ctx.station.id, p_data: data });
      close(); done("Ödəniş yazıldı — təsdiq gözləyir");
    }, {
      onMount: (b) => {
        toggleMethod(b);
        $("#sup", b).onchange = (e) => {
          const list = d.open_invoices.filter((i) => i.supplier_id === e.target.value);
          $("#invsel", b).innerHTML = `<option value="">—</option>` + list.map((i) => `<option value="${i.id}">${esc(i.number)} · ${fmtDateTime(i.invoice_at)} · ${fmtMoney(i.total)}</option>`).join("");
        };
        $("#invsel", b).onchange = (e) => {
          const i = d.open_invoices.find((x) => x.id === e.target.value);
          if (i) { $("#amt", b).value = i.total; if (i.price) $("#price", b).value = i.price.replace(/0+$/, "").replace(/\.$/, ""); $("#amt", b).dispatchEvent(new Event("input")); }
        };
        splitPreview(b, { supplier: true, d });
      },
    }),
  pos: (d, ctx, done) => {
    const pos = d.accounts.find((a) => a.kind === "POS_TRANSIT");
    const rate = d.settings.pos_commission_rate;
    form("POS pulu banka düşdü", `
      <div class="kv" style="font-size:14px;color:var(--text)"><span>POS hesabında (banka düşməmiş)</span><span class="mono bold">${fmtMoney(pos?.balance ?? 0)}</span></div>
      ${field("Bank hesabı", `<select class="input" name="account_id" required>${accOpts(d, ["BANK"])}</select>`)}
      ${field("Banka düşən POS məbləği (komissiyadan əvvəl, ₼)", `<input class="input num mono" name="amount" id="pamt" inputmode="decimal" value="${esc(pos?.balance ?? "")}" required>`)}
      ${field(`Bank xidmət haqqı (₼) — ${fmtNum(Number(rate) * 100, 2)}%`, `<input class="input num mono" name="fee" id="pfee" inputmode="decimal">`,
        isZero(rate) ? "Faiz Tənzimləmələrdə təyin edilməyib (0%). Bankın faktiki tutduğu məbləği yazın." : "Avtomatik hesablanır; bank çıxarışında fərqlidirsə düzəldin")}
      <div class="kv bold" id="pnet" style="color:var(--text)"></div>
      ${dateField()}${field("Bank çıxarışı / sənəd", `<input class="input" name="document_no">`)}`,
      async (v, close) => {
        const r = await rpc("api_pos_to_bank", { p_station: ctx.station.id, p_data: { ...v, at: toIso(v.at) } });
        close(); done(`Banka ${fmtMoney(r.net)} yazıldı, xidmət haqqı ${fmtMoney(r.fee)} xərcə düşdü`);
      }, {
        onMount: (b) => {
          const a = $("#pamt", b), f = $("#pfee", b), n = $("#pnet", b);
          let touched = false;
          const upd = () => {
            if (!touched) f.value = mul(a.value, rate, 2) ?? "";
            const net = a.value && f.value ? subtract(a.value, f.value) : null;
            n.innerHTML = net === null ? "" : `<span>Banka düşən xalis məbləğ</span><span class="mono">${fmtMoney(net)}</span>`;
          };
          a.addEventListener("input", upd); f.addEventListener("input", () => { touched = true; upd(); }); upd();
        },
      });
  },
};

function entry(d, ctx, done, kind) {
  // Adi kateqoriyalar əvvəl, «İşçiyə avans» sonda (seçiləndə işçi məcburidir)
  const cats = d.categories.filter((c) => c.kind === kind && !c.system).concat(d.categories.filter((c) => c.kind === kind && c.code === "EMPLOYEE_ADVANCE"));
  form(kind === "INCOME" ? "Gəlir" : "Xərc", `
    ${kind === "EXPENSE" ? notice("info", "Xərc rəhbər və ya baş mühasib təsdiqləyəndən sonra hesabdan çıxılır.") : ""}
    ${field("Kateqoriya", `<select class="input" name="category_id" required>${cats.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>`)}
    ${field(kind === "INCOME" ? "Hansı hesaba" : "Hansı hesabdan", `<select class="input" name="account_id" required>${accOpts(d, ["CASH", "BANK"])}</select>`)}
    ${field("Məbləğ (₼)", `<input class="input num mono" name="amount" inputmode="decimal" required>`)}
    ${kind === "EXPENSE" ? field("İşçi (avans üçün məcburi)", `<select class="input" name="employee_id"><option value="">—</option>${d.employees.map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join("")}</select>`) : ""}
    ${dateField()}${field("Təsvir", `<input class="input" name="description" required>`)}${field("Sənəd nömrəsi", `<input class="input" name="document_no">`)}`,
    async (v, close) => {
      const r = await send("api_fin_entry", { p_station: ctx.station.id, p_data: { kind, ...v, at: toIso(v.at) } });
      close(); done(r.status === "PENDING" ? "Xərc yazıldı — təsdiq gözləyir" : "Gəlir yazıldı");
    });
}
