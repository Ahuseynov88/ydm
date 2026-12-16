// HESABATLAR — satış (ödəniş növü üzrə), yanacaq satışı, pul əməliyyatları, növbə xərcləri.
// Hər hesabatda: tarix və saat aralığı, filtrlər, söz ilə axtarış, qruplar üzrə cəmlər, sonda ümumi cəm, Excel.
// Bütün hesablama bazada aparılır (api_report).
import { rpc } from "../api.js";
import { esc, notice, emptyBox, busy, $, loadScript } from "../ui.js";
import { fmtNum, fmtMoney, fmtPrice, fmtDateTime, subtract } from "../format.js";

const TYPES = [
  ["sales", "Satış — ödəniş növü üzrə"],
  ["fuel_sales", "Yanacaq satışı (sayğac)"],
  ["finance", "Pul əməliyyatları"],
  ["expenses", "Növbə xərcləri"],
];
const SALE_TYPE = { CASH: "Nağd (növbə)", CARD: "Kart (POS)", COUPON_QR: "QR talon", COUPON: "Talon (əl ilə)", CREDIT: "Nisyə", VEHICLE: "Avtomobil kartı", WHOLESALE: "Topdan satış" };
const PURPOSE = { CATEGORY: "Xərc kateqoriyası", ADVANCE: "İşçiyə avans", CUSTOMER: "Müştəriyə ödəniş", SUPPLIER: "Təchizatçıya ödəniş", HANDOVER: "Kassaya təhvil", LEGACY: "Köhnə qeyd" };
const TX = { OPENING: "İlkin qalıq", INCOME: "Gəlir", EXPENSE: "Xərc", TRANSFER: "Köçürmə", CUSTOMER_RECEIPT: "Müştəridən", SUPPLIER_PAYMENT: "Təchizatçıya" };
const METHOD = { BANK: "Bank", POS: "POS terminal", CASH: "Nağd" };
const STATUS = { PENDING: "Təsdiq gözləyir", APPROVED: "Təsdiqlənib", REJECTED: "Rədd edilib", CANCELLED: "Ləğv edilib" };
const EXP_STATUS = { PENDING: "Gözləyir", APPROVED: "Təsdiqlənib", REJECTED: "Rədd edilib" };

const local = (d) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Baku", dateStyle: "short", timeStyle: "short" }).format(d).replace(" ", "T");
const toIso = (l, end) => (l ? l + (end ? ":59.999" : ":00") + "+04:00" : "");
const today = () => local(new Date()).slice(0, 10);
const PRESETS = {
  today: () => [today() + "T00:00", today() + "T23:59"],
  yesterday: () => { const d = local(new Date(Date.now() - 864e5)).slice(0, 10); return [d + "T00:00", d + "T23:59"]; },
  month: () => [today().slice(0, 8) + "01T00:00", today() + "T23:59"],
  last_month: () => {
    const [y, m] = today().split("-").map(Number); const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
    const last = new Date(Date.UTC(py, pm, 0)).getUTCDate(); const mm = String(pm).padStart(2, "0");
    return [`${py}-${mm}-01T00:00`, `${py}-${mm}-${last}T23:59`];
  },
};

let state = { type: "sales", from: "", to: "", f: {} };
let meta = null;

export async function render(root, ctx) {
  if (!meta || meta._station !== ctx.station.id) { meta = await rpc("api_report_meta", { p_station: ctx.station.id }); meta._station = ctx.station.id; }
  if (!state.from) [state.from, state.to] = PRESETS.month();
  const types = TYPES.filter(([k]) => k !== "finance" || meta.can_finance);
  root.innerHTML = `
    <div class="page-head"><div><h1>Hesabatlar</h1><p>${esc(ctx.station.name)} · istənilən dövr, filtr və axtarış üzrə; sonda cəmlər</p></div></div>
    <div class="tabs">${types.map(([k, l]) => `<button class="btn ${state.type === k ? "" : "ghost"}" data-type="${k}">${l}</button>`).join("")}</div>
    <div class="card pad" style="margin-bottom:12px">
      <div class="row" style="margin-bottom:8px">
        <input class="input" type="datetime-local" id="from" value="${state.from}" style="max-width:210px">
        <input class="input" type="datetime-local" id="to" value="${state.to}" style="max-width:210px">
        <button class="btn ghost sm" data-preset="today">Bu gün</button><button class="btn ghost sm" data-preset="yesterday">Dünən</button>
        <button class="btn ghost sm" data-preset="month">Bu ay</button><button class="btn ghost sm" data-preset="last_month">Keçən ay</button>
      </div>
      <div class="row">${filters()}
        <input class="input" id="q" placeholder="Söz ilə axtarış…" value="${esc(state.f.q ?? "")}" style="max-width:240px">
        <button class="btn" id="go">Göstər</button><button class="btn ghost" id="xls">Excel</button>
      </div>
    </div>
    <div id="out"><div class="spinner">Yüklənir…</div></div>`;
  root.querySelectorAll("[data-type]").forEach((b) => b.onclick = () => { state.type = b.dataset.type; state.f = {}; render(root, ctx); });
  root.querySelectorAll("[data-preset]").forEach((b) => b.onclick = () => { [state.from, state.to] = PRESETS[b.dataset.preset](); $("#from", root).value = state.from; $("#to", root).value = state.to; load(); });
  const read = () => {
    state.from = $("#from", root).value; state.to = $("#to", root).value;
    state.f = { q: $("#q", root).value };
    root.querySelectorAll("[data-f]").forEach((el) => { if (el.value) state.f[el.dataset.f] = el.value; });
  };
  let last = null;
  const load = () => busy($("#go", root), async () => {
    read();
    const out = $("#out", root);
    try {
      last = await rpc("api_report", { p_station: ctx.station.id, p_type: state.type, p_from: toIso(state.from), p_to: toIso(state.to, true), p_f: state.f });
      out.innerHTML = view(last);
    } catch (e) { out.innerHTML = notice("error", e.message); }
  });
  $("#go", root).onclick = load;
  root.querySelectorAll("[data-f]").forEach((el) => el.onchange = load);
  let t; $("#q", root).oninput = () => { clearTimeout(t); t = setTimeout(load, 500); };
  $("#q", root).onkeydown = (e) => { if (e.key === "Enter") { clearTimeout(t); load(); } };
  $("#xls", root).onclick = (e) => busy(e.currentTarget, async () => { if (!last) return; await exportXls(ctx, last); });
  load();
}

function sel(key, label, list, all = "Hamısı") {
  return `<select class="input" data-f="${key}" style="max-width:200px" title="${esc(label)}"><option value="">${esc(label)}: ${all}</option>
    ${list.map(([v, l]) => `<option value="${esc(v)}" ${state.f[key] === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
}
const idList = (rows) => rows.map((x) => [x.id, x.name]);
function filters() {
  if (state.type === "sales") return sel("type", "Ödəniş növü", Object.entries(SALE_TYPE)) + sel("fuel_type_id", "Yanacaq", idList(meta.fuels))
    + sel("customer_id", "Müştəri", idList(meta.customers)) + sel("employee_id", "İşçi", idList(meta.employees));
  if (state.type === "fuel_sales") return sel("fuel_type_id", "Yanacaq", idList(meta.fuels));
  if (state.type === "finance") return sel("kind", "Növ", Object.entries(TX)) + sel("category_id", "Kateqoriya", meta.categories.map((c) => [c.id, (c.kind === "INCOME" ? "Gəlir · " : "Xərc · ") + c.name]))
    + sel("account_id", "Hesab", idList(meta.accounts)) + sel("type", "Ödəniş üsulu", Object.entries(METHOD))
    + sel("customer_id", "Müştəri", idList(meta.customers)) + sel("supplier_id", "Təchizatçı", idList(meta.suppliers))
    + sel("employee_id", "İşçi", idList(meta.employees)) + sel("status", "Status", Object.entries(STATUS));
  return sel("purpose", "Təyinat", Object.entries(PURPOSE)) + sel("employee_id", "İşçi", idList(meta.employees))
    + sel("category_id", "Kateqoriya", meta.categories.filter((c) => c.kind === "EXPENSE").map((c) => [c.id, c.name]))
    + sel("customer_id", "Müştəri", idList(meta.customers)) + sel("supplier_id", "Təchizatçı", idList(meta.suppliers)) + sel("status", "Status", Object.entries(EXP_STATUS));
}

const card = (label, value, sub = "") => `<div class="card pad"><div class="stat-label">${esc(label)}</div><div class="stat-value mono" style="font-size:18px">${value}</div>${sub ? `<div class="small muted">${sub}</div>` : ""}</div>`;
const n = (v, dp = 2) => (v === null || v === undefined || v === "" ? "" : fmtNum(v, dp));

function view(r) {
  if (!r.rows.length) return emptyBox("Seçilmiş dövr və şərtlərə uyğun qeyd yoxdur.");
  const more = r.truncated ? notice("warn", "İlk 5000 qeyd göstərilir — cəmlər bütün qeydlər üzrədir. Dövrü və ya filtri daraldın.") : "";
  const T = r.totals;
  if (state.type === "sales") return `${more}
    <div class="grid g4" style="margin-bottom:12px">${r.groups.map((g) => card(SALE_TYPE[g.key] ?? g.key, fmtMoney(g.amount), `${g.count} qeyd${g.liters ? ` · ${fmtNum(g.liters, 3)} L` : ""}`)).join("")}</div>
    <div class="half" style="margin-bottom:12px">
      <div class="card"><h2 style="padding:16px 16px 0">Yanacaq üzrə (nağdsız və topdan)</h2><table class="tbl"><tbody>${T.by_fuel.map((x) => `<tr><td>${esc(x.key)}</td><td class="num mono">${x.liters ? n(x.liters, 3) + " L" : ""}</td><td class="num mono">${fmtMoney(x.amount)}</td></tr>`).join("") || `<tr><td class="muted">—</td></tr>`}</tbody></table></div>
      <div class="card"><h2 style="padding:16px 16px 0">Müştərilər üzrə</h2><table class="tbl"><tbody>${T.by_customer.map((x) => `<tr><td>${esc(x.key)}</td><td class="num mono">${x.liters ? n(x.liters, 3) + " L" : ""}</td><td class="num mono">${fmtMoney(x.amount)}</td></tr>`).join("") || `<tr><td class="muted">—</td></tr>`}</tbody></table></div>
    </div>
    ${table(["Tarix və saat", "Növ", "Müştəri", "Yanacaq", "Litr", "Qiymət", "Məbləğ", "İşçi", "Ətraflı", "Yazıb", "Limit təsdiqi"], r.rows.map((x) => [
      fmtDateTime(x.at), esc(SALE_TYPE[x.type] ?? x.type), esc(x.customer ?? ""), esc(x.fuel ?? ""), [n(x.liters, 3), "num"], [x.price ? fmtPrice(x.price) : "", "num"], [fmtNum(x.amount, 2), "num bold"],
      esc(x.employee ?? ""), esc(x.details ?? ""), esc(x.created_by ?? ""), esc(x.limit_by ?? "")]),
      [`Cəmi: ${T.count} qeyd`, "", "", "", [fmtNum(T.liters, 3), "num"], "", [fmtMoney(T.amount), "num"], "", "", "", ""])}`;
  if (state.type === "fuel_sales") return `${more}
    <div class="grid g4" style="margin-bottom:12px">${r.groups.map((g) => card(g.key, `${fmtNum(g.liters, 3)} L`, `${fmtMoney(g.amount)} · qiymət: ${g.prices.map((p) => fmtPrice(p)).join(" / ")}`)).join("")}
      ${card("Cəmi", fmtMoney(T.amount), `${fmtNum(T.liters, 3)} L`)}</div>
    ${table(["Dövr bağlanıb", "Növbə açılıb", "Dövr", "Yanacaq", "Litr", "Qiymət", "Məbləğ"], r.rows.map((x) => [
      fmtDateTime(x.at), fmtDateTime(x.shift_opened), "#" + x.period, `<span class="dot" style="background:${esc(x.color)}"></span>${esc(x.fuel)}`, [fmtNum(x.liters, 3), "num"], [fmtPrice(x.price), "num"], [fmtNum(x.amount, 2), "num bold"]]),
      [`Cəmi: ${T.count} sətir`, "", "", "", [fmtNum(T.liters, 3), "num"], "", [fmtMoney(T.amount), "num"]])}`;
  if (state.type === "finance") return `${more}
    <div class="grid g4" style="margin-bottom:12px">${card("Daxil olub", fmtMoney(T.amount_in))}${card("Çıxıb", fmtMoney(T.amount_out))}${card("Fərq", fmtMoney(subtract(T.amount_in, T.amount_out, 2)))}
      ${card("Köçürmə / gözləyən", fmtMoney(T.amount_tr), `gözləyən: ${fmtMoney(T.pending)}`)}</div>
    <div class="card" style="margin-bottom:12px"><h2 style="padding:16px 16px 0">Kateqoriyalar üzrə (təsdiqlənmiş)</h2><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Kateqoriya</th><th class="num">Daxil olub</th><th class="num">Çıxıb</th><th class="num">Qeyd</th></tr></thead>
      <tbody>${r.groups.map((g) => `<tr><td>${esc(g.key)}</td><td class="num mono">${n(g.amount_in)}</td><td class="num mono">${n(g.amount_out)}</td><td class="num mono">${g.count}</td></tr>`).join("")}</tbody></table></div></div>
    ${table(["Tarix və saat", "Növ", "Kateqoriya", "Haradan → hara", "Tərəf", "Təsvir", "Daxil", "Çıxış", "Status", "Yazıb", "Təsdiqləyib"], r.rows.map((x) => [
      fmtDateTime(x.at), esc(TX[x.kind] ?? x.kind), esc(x.category ?? ""), esc([x.from, x.to].filter(Boolean).join(" → ")), esc(x.counterparty ?? ""),
      esc([x.description, x.document_no].filter(Boolean).join(" · ")), [n(x.amount_in), "num"], [n(x.amount_out), "num"], esc(STATUS[x.status] ?? x.status), esc(x.created_by ?? ""), esc(x.decided_by ?? "")]),
      [`Cəmi: ${T.count} qeyd (təsdiqlənmiş)`, "", "", "", "", "", [fmtMoney(T.amount_in), "num"], [fmtMoney(T.amount_out), "num"], "", "", ""])}`;
  return `${more}
    <div class="grid g4" style="margin-bottom:12px">${T.by_purpose.map((g) => card(PURPOSE[g.key] ?? g.key, fmtMoney(g.amount))).join("")}${card("Cəmi (təsdiqlənmiş)", fmtMoney(T.amount), `gözləyən: ${fmtMoney(T.pending)}`)}</div>
    <div class="card" style="margin-bottom:12px"><h2 style="padding:16px 16px 0">Təyinatlar üzrə</h2><table class="tbl"><tbody>${r.groups.map((g) => `<tr><td>${esc(g.key)}</td><td class="num mono">${g.count} qeyd</td><td class="num mono bold">${fmtMoney(g.amount)}</td></tr>`).join("")}</tbody></table></div>
    ${table(["Yazılıb", "Növbə", "İşçi", "Təyinat", "Ətraflı", "Məbləğ", "Status", "Yazıb", "Təsdiqləyib / rədd edib"], r.rows.map((x) => [
      fmtDateTime(x.at), fmtDateTime(x.shift_opened), esc(x.employee), esc(PURPOSE[x.purpose] ?? x.purpose), esc([x.label, x.note].filter(Boolean).join(" · ")), [fmtNum(x.amount, 2), "num bold"],
      esc(EXP_STATUS[x.status] ?? x.status), esc(x.created_by ?? ""), esc(x.decided_by ? `${x.decided_by} · ${fmtDateTime(x.decided_at)}` : "")]),
      [`Cəmi: ${T.count} qeyd`, "", "", "", "", [fmtMoney(T.amount), "num"], "", "", ""])}`;
}

function table(head, rows, foot) {
  const td = (c) => Array.isArray(c) ? `<td class="${c[1].includes("num") ? "num mono" : ""} ${c[1].includes("bold") ? "bold" : ""}" style="white-space:nowrap">${c[0]}</td>` : `<td class="small">${c}</td>`;
  return `<div class="card"><div class="table-wrap"><table class="tbl" style="min-width:${Math.max(800, head.length * 105)}px">
    <thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map(td).join("")}</tr>`).join("")}</tbody>
    <tfoot><tr>${foot.map((c) => Array.isArray(c) ? `<td class="num mono">${c[0]}</td>` : `<td>${c}</td>`).join("")}</tr></tfoot>
  </table></div></div>`;
}

async function exportXls(ctx, r) {
  await loadScript("js/vendor/xlsx.mini.min.js"); const X = window.XLSX; const wb = X.utils.book_new();
  const d = (v) => (v ? fmtDateTime(v) : ""), num = (v) => (v === null || v === undefined || v === "" ? "" : +v);
  let rows;
  if (state.type === "sales") rows = [["Tarix və saat", "Növ", "Müştəri", "Yanacaq", "Litr", "Qiymət", "Məbləğ", "İşçi", "Ətraflı", "Yazıb", "Limit təsdiqi"],
    ...r.rows.map((x) => [d(x.at), SALE_TYPE[x.type] ?? x.type, x.customer ?? "", x.fuel ?? "", num(x.liters), num(x.price), num(x.amount), x.employee ?? "", x.details ?? "", x.created_by ?? "", x.limit_by ?? ""]),
    ["Cəmi", "", "", "", num(r.totals.liters), "", num(r.totals.amount)]];
  else if (state.type === "fuel_sales") rows = [["Dövr bağlanıb", "Növbə açılıb", "Dövr", "Yanacaq", "Litr", "Qiymət", "Məbləğ"],
    ...r.rows.map((x) => [d(x.at), d(x.shift_opened), x.period, x.fuel, num(x.liters), num(x.price), num(x.amount)]), ["Cəmi", "", "", "", num(r.totals.liters), "", num(r.totals.amount)]];
  else if (state.type === "finance") rows = [["Tarix və saat", "Növ", "Kateqoriya", "Haradan", "Hara", "Tərəf", "Təsvir", "Sənəd", "Daxil", "Çıxış", "Status", "Yazıb", "Təsdiqləyib"],
    ...r.rows.map((x) => [d(x.at), TX[x.kind] ?? x.kind, x.category ?? "", x.from ?? "", x.to ?? "", x.counterparty ?? "", x.description ?? "", x.document_no ?? "", num(x.amount_in), num(x.amount_out), STATUS[x.status] ?? x.status, x.created_by ?? "", x.decided_by ?? ""]),
    ["Cəmi (təsdiqlənmiş)", "", "", "", "", "", "", "", num(r.totals.amount_in), num(r.totals.amount_out)]];
  else rows = [["Yazılıb", "Növbə", "İşçi", "Təyinat", "Ətraflı", "Qeyd", "Məbləğ", "Status", "Yazıb", "Təsdiqləyib", "Təsdiq vaxtı"],
    ...r.rows.map((x) => [d(x.at), d(x.shift_opened), x.employee, PURPOSE[x.purpose] ?? x.purpose, x.label ?? "", x.note ?? "", num(x.amount), EXP_STATUS[x.status] ?? x.status, x.created_by ?? "", x.decided_by ?? "", d(x.decided_at)]),
    ["Cəmi (təsdiqlənmiş)", "", "", "", "", "", num(r.totals.amount)]];
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(rows), "Hesabat");
  X.writeFile(wb, `Hesabat-${state.type}-${state.from.slice(0, 10)}-${state.to.slice(0, 10)}.xlsx`);
}
