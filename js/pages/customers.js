// MÜŞTƏRİLƏR — korporativ müştərilər, avans / nisyə, avtomobillər (QR kart), talonlar, satış qaimələri, üzləşmə aktı.
// Müştəri yanacağı götürdüyü anda borclanır: avtomobil kartı, QR talonun istifadəsi, əl ilə nisyə, çəndən topdan satış.
import { rpc } from "../api.js";
import { esc, notice, emptyBox, openModal, toast, busy, icon, $, formData, loadScript } from "../ui.js";
import { fmtNum, fmtMoney, fmtPrice, fmtDateTime, isNeg, add } from "../format.js";
import { PAY_MODE } from "../labels.js";
import { printVehicleCards, printInvoice, printAct } from "../docs.js";
import { batchDialog, batchView } from "./coupons.js";
import { canDelete, askDelete } from "../actions.js";

const localNow = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Baku", dateStyle: "short", timeStyle: "short" }).format(new Date()).replace(" ", "T");
const toIso = (l, end) => (l ? l + (end ? ":59.999" : ":00") + "+04:00" : null);
const monthStart = () => localNow().slice(0, 8) + "01T00:00";
const prevMonth = () => {
  const [y, m] = localNow().slice(0, 7).split("-").map(Number);
  const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1, last = new Date(Date.UTC(py, pm, 0)).getUTCDate();
  const p = (n) => String(n).padStart(2, "0");
  return [`${py}-${p(pm)}-01T00:00`, `${py}-${p(pm)}-${p(last)}T23:59`];
};
const balHtml = (v) => `<span class="mono bold" style="color:${isNeg(v) ? "var(--err)" : "var(--ok)"}">${fmtMoney(v)}</span>`;
const trimL = (v) => fmtNum(v, 3).replace(/,?0+$/, "");

export async function render(root, ctx, path) {
  const id = path.split("/")[2];
  return id ? detail(root, ctx, id) : list(root, ctx);
}

async function list(root, ctx) {
  const d = await rpc("api_customers");
  let q = "";
  const draw = () => {
    const rows = d.rows.filter((c) => !q || (c.name + " " + (c.voen ?? "")).toLowerCase().includes(q));
    $("#tb", root).innerHTML = rows.map((c) => `<tr class="click" data-id="${c.id}" style="${c.active ? "" : "opacity:.55"}">
      <td><div class="bold">${esc(c.name)}</div><div class="small muted">${esc(c.voen ?? "")}${c.contract_no ? " · müq. " + esc(c.contract_no) : ""}</div></td>
      <td>${PAY_MODE[c.payment_mode]}${c.payment_mode === "CREDIT" ? `<div class="small muted">${c.credit_limit ? "limit " + fmtMoney(c.credit_limit) : "limitsiz"}</div>` : ""}
        <div>${c.is_coupon !== false ? `<span class="badge off">talon</span> ` : ""}${c.is_credit !== false ? `<span class="badge off">nisyə</span>` : ""}</div></td>
      <td class="num">${balHtml(c.balance)}</td><td class="num">${c.vehicles}</td><td class="num">${c.coupons_active}</td>
      <td class="small">${c.last_at ? fmtDateTime(c.last_at) : "—"}</td></tr>`).join("") || `<tr><td colspan="6" class="muted" style="text-align:center">Tapılmadı</td></tr>`;
    root.querySelectorAll("[data-id]").forEach((tr) => tr.onclick = () => ctx.go("/musteriler/" + tr.dataset.id));
  };
  const debt = add(d.rows.filter((c) => isNeg(c.balance)).map((c) => c.balance.slice(1)));
  const adv = add(d.rows.filter((c) => !isNeg(c.balance)).map((c) => c.balance));
  root.innerHTML = `
    <div class="page-head"><div><h1>Müştərilər</h1><p>Korporativ müştərilər, avtomobil kartları, talonlar, qaimələr</p></div>
      <div class="row">${ctx.can("tank.manage") ? `<a class="btn ghost" href="#/topdan">${icon("truck", "ic sm")} Topdan satış</a>` : ""}
      ${d.can_manage ? `<button class="btn" id="new">${icon("plus", "ic sm")} Müştəri</button>` : ""}</div></div>
    <div class="grid g3" style="margin-bottom:16px">
      <div class="card pad"><div class="stat-label">Müştərilərin borcu</div><div class="stat-value mono" style="color:var(--err)">${fmtMoney(debt)}</div></div>
      <div class="card pad"><div class="stat-label">Müştərilərin avansı</div><div class="stat-value mono" style="color:var(--ok)">${fmtMoney(adv)}</div></div>
      <div class="card pad"><div class="stat-label">Aktiv müştəri</div><div class="stat-value mono">${d.rows.filter((c) => c.active).length}</div></div>
    </div>
    <input class="input" id="q" placeholder="Ad və ya VÖEN ilə axtar" style="max-width:360px;margin-bottom:12px">
    ${!d.rows.length ? emptyBox("Hələ müştəri yoxdur.") : `<div class="card"><div class="table-wrap"><table class="tbl" style="min-width:760px">
      <thead><tr><th>Müştəri</th><th>Ödəniş qaydası</th><th class="num">Balans (+ avans / − borc)</th><th class="num">Avtomobil</th><th class="num">Aktiv talon</th><th>Son satış</th></tr></thead>
      <tbody id="tb"></tbody></table></div></div>`}`;
  if (d.rows.length) { draw(); $("#q", root).oninput = (e) => { q = e.target.value.toLowerCase(); draw(); }; }
  $("#new", root)?.addEventListener("click", () => customerForm(null, (id) => ctx.go("/musteriler/" + id)));
}

function customerForm(c, done) {
  openModal(c ? c.name : "Yeni müştəri", `<form id="f">
    <label class="field"><span class="label">Ad (şirkət və ya şəxs)</span><input class="input" name="name" value="${esc(c?.name ?? "")}" required></label>
    <div class="form-grid">
      <label class="field"><span class="label">VÖEN</span><input class="input mono" name="voen" value="${esc(c?.voen ?? "")}" inputmode="numeric"></label>
      <label class="field"><span class="label">Telefon</span><input class="input" name="phone" value="${esc(c?.phone ?? "")}"></label>
      <label class="field"><span class="label">Müqavilə №</span><input class="input" name="contract_no" value="${esc(c?.contract_no ?? "")}"></label>
      <label class="field"><span class="label">E-poçt</span><input class="input" name="email" value="${esc(c?.email ?? "")}"></label>
    </div>
    <label class="field"><span class="label">Ünvan</span><input class="input" name="address" value="${esc(c?.address ?? "")}"></label>
    <div class="form-grid">
      <label class="field"><span class="label">Ödəniş qaydası</span><select class="input" name="payment_mode">
        <option value="PREPAID" ${c?.payment_mode === "PREPAID" ? "selected" : ""}>Avans — əvvəl ödəyir, balans bitəndə verilmir</option>
        <option value="CREDIT" ${c && c.payment_mode !== "PREPAID" ? "selected" : ""}>Nisyə — sonra ödəyir, borc limiti ilə</option></select></label>
      <label class="field" id="lim"><span class="label">Borc limiti (₼)</span><input class="input num mono" name="credit_limit" value="${esc(c?.credit_limit ?? "")}" inputmode="decimal" placeholder="boş — limitsiz"></label>
      <div class="field"><span class="label">Növbədə hansı siyahılarda görünsün</span>
        <label class="row" style="gap:8px;cursor:pointer"><input type="checkbox" name="is_coupon" ${c?.is_coupon === false ? "" : "checked"}> Talon müştərisi (Hesablaşma → Talon, QR talon dəsti)</label>
        <label class="row" style="gap:8px;cursor:pointer"><input type="checkbox" name="is_credit" ${c?.is_credit === false ? "" : "checked"}> Nisyə müştərisi (Hesablaşma → Nisyə)</label></div>
    </div>
    <label class="field"><span class="label">Qeyd</span><input class="input" name="note" value="${esc(c?.note ?? "")}"></label>
    <div id="fmsg"></div><button class="btn block">Yadda saxla</button></form>`, {
    onMount: (body, close) => {
      const f = $("#f", body);
      const sync = () => $("#lim", body).classList.toggle("hidden", f.payment_mode.value !== "CREDIT");
      if (!c) f.payment_mode.value = "PREPAID";
      f.payment_mode.onchange = sync; sync();
      f.onsubmit = (e) => { e.preventDefault(); busy(f.querySelector(".btn.block"), async () => {
        try {
          const id = await rpc("api_customer_upsert", { p_id: c?.id ?? null, p_data: { ...formData(f), is_coupon: f.is_coupon.checked, is_credit: f.is_credit.checked } });
          close(); toast("Yadda saxlanıldı"); done(id);
        }
        catch (err) { $("#fmsg", body).innerHTML = notice("error", err.message); }
      }); };
    },
  });
}

let tab = "vehicles";
async function detail(root, ctx, id) {
  const d = await rpc("api_customer", { p_id: id });
  const c = d.customer;
  const T = [["vehicles", `Avtomobillər (${d.vehicles.filter((v) => v.active).length})`], ["coupons", "QR talonlar"], ["sales", "Götürmələr"], ["invoices", "Satış qaimələri"], ["act", "Üzləşmə aktı"]];
  const reload = () => detail(root, ctx, id);
  root.innerHTML = `
    <div class="page-head"><div><h1>${esc(c.name)}</h1><p>${c.voen ? "VÖEN " + esc(c.voen) + " · " : ""}${PAY_MODE[c.payment_mode]}${c.payment_mode === "CREDIT" ? (c.credit_limit ? ` · limit ${fmtMoney(c.credit_limit)}` : " · limitsiz") : ""}${c.active ? "" : " · <b>deaktiv</b>"}</p></div>
      <div class="row">${d.can_manage ? `<button class="btn ghost" id="edit">Redaktə</button><button class="btn ghost" id="act-toggle">${c.active ? "Deaktiv et" : "Aktiv et"}</button>` : ""}
        ${canDelete() ? `<button class="btn ghost" id="del">Sil</button>` : ""}
        <a class="btn ghost" href="#/musteriler">← Geri</a></div></div>
    <div class="grid g4" style="margin-bottom:16px">
      <div class="card pad"><div class="stat-label">Balans</div><div class="stat-value">${balHtml(c.balance)}</div><div class="small muted">${isNeg(c.balance) ? "müştərinin borcu" : "müştərinin avansı"}</div></div>
      <div class="card pad"><div class="stat-label">Əlaqə</div><div class="small">${esc(c.phone ?? "—")}<br>${esc(c.email ?? "")}</div></div>
      <div class="card pad"><div class="stat-label">Müqavilə</div><div class="small">${esc(c.contract_no ?? "—")}<br>${esc(c.address ?? "")}</div></div>
      <div class="card pad"><div class="stat-label">Ödəniş qəbulu</div><div class="small muted">Xəzinə → «Müştəridən ödəniş» (bank köçürməsi bölgü ilə və ya nağd)</div>
        ${ctx.can("finance.manage") ? `<a class="small bold" href="#/xezine">Xəzinəyə keç →</a>` : ""}</div>
    </div>
    <div class="tabs">${T.map(([k, l]) => `<button class="btn ${tab === k ? "" : "ghost"}" data-tab="${k}">${l}</button>`).join("")}</div>
    <div id="body"></div>`;
  root.querySelectorAll("[data-tab]").forEach((b) => b.onclick = () => { tab = b.dataset.tab; reload(); });
  $("#edit", root)?.addEventListener("click", () => customerForm(c, reload));
  $("#del", root)?.addEventListener("click", async () => { if (await askDelete("customer", id, c.name)) ctx.go("/musteriler"); });
  $("#act-toggle", root)?.addEventListener("click", () => {
    if (!confirm(c.active ? "Müştəri deaktiv edilsin? Kartları və talonları ilə yanacaq verilməyəcək." : "Müştəri aktiv edilsin?")) return;
    rpc("api_set_active", { p_entity: "customer", p_id: id, p_active: !c.active }).then(reload, (e) => toast(e.message, "error"));
  });
  const body = $("#body", root);
  if (tab === "vehicles") return vehiclesTab(body, ctx, d, reload);
  if (tab === "coupons") return couponsTab(body, ctx, d, reload);
  if (tab === "sales") return salesTab(body, ctx, d);
  if (tab === "invoices") return invoicesTab(body, ctx, d, reload);
  return actTab(body, ctx, d);
}

function vehiclesTab(body, ctx, d, reload) {
  const vs = d.vehicles;
  body.innerHTML = `
    ${d.can_manage ? `<div class="row" style="margin-bottom:12px"><button class="btn" id="addv">${icon("plus", "ic sm")} Avtomobil</button>
      ${vs.some((v) => v.active) ? `<button class="btn ghost" id="printall">${icon("print", "ic sm")} Bütün kartları çap et</button>` : ""}</div>` : ""}
    ${!vs.length ? emptyBox("Avtomobil yoxdur. Avtomobil əlavə edin — sistem ona QR kart yaradacaq.") : `<div class="grid g3">${vs.map((v) => `
      <div class="card pad" style="${v.active ? "" : "opacity:.55"}">
        <div class="row"><span class="bold mono" style="font-size:18px;flex:1">${icon("car", "ic sm")} ${esc(v.plate)}</span><span class="badge off">${esc(v.fuel_name)}</span></div>
        <div class="small muted">${esc(v.model ?? "")} · kart <span class="mono">${esc(v.card_code)}</span>${v.active ? "" : " · deaktiv"}</div>
        <div class="kv"><span>Bu gün</span><span class="mono">${fmtNum(v.day_l, 2)}${v.daily_limit_l ? " / " + trimL(v.daily_limit_l) : ""} L</span></div>
        <div class="kv"><span>Bu ay</span><span class="mono">${fmtNum(v.month_l, 2)}${v.monthly_limit_l ? " / " + trimL(v.monthly_limit_l) : ""} L</span></div>
        ${d.can_manage ? `<div class="row" style="margin-top:8px">
          ${v.active ? `<button class="btn ghost sm" data-print="${v.id}">${icon("print", "ic sm")} Kart</button>` : ""}
          <button class="btn ghost sm" data-edit="${v.id}">Redaktə</button>
          ${v.active ? `<button class="btn ghost sm" data-renew="${v.id}">Kartı yenilə</button>` : ""}
          <button class="btn ghost sm" data-tog="${v.id}">${v.active ? "Deaktiv" : "Aktiv et"}</button>
          ${canDelete() ? `<button class="btn ghost sm" data-delv="${v.id}">Sil</button>` : ""}</div>` : ""}
      </div>`).join("")}</div>`}
    <p class="small muted" style="margin-top:12px">Kart itərsə «Kartı yenilə» basın — köhnə kart dərhal işləməz olur, yenisini çap edin. Limit boşdursa — limitsiz.</p>`;
  const station = ctx.station.name;
  $("#addv", body)?.addEventListener("click", () => vehicleForm(d, null, reload));
  $("#printall", body)?.addEventListener("click", () => printVehicleCards(d.customer.name, vs.filter((v) => v.active), station));
  body.querySelectorAll("[data-print]").forEach((b) => b.onclick = () => printVehicleCards(d.customer.name, vs.filter((v) => v.id === b.dataset.print), station));
  body.querySelectorAll("[data-edit]").forEach((b) => b.onclick = () => vehicleForm(d, vs.find((v) => v.id === b.dataset.edit), reload));
  body.querySelectorAll("[data-renew]").forEach((b) => b.onclick = () => {
    if (!confirm("Kart yenilənsin? Köhnə kart dərhal işləməyəcək, yeni kartı çap etməlisiniz.")) return;
    rpc("api_vehicle_card_renew", { p_id: b.dataset.renew }).then(() => { toast("Yeni kart yaradıldı — çap edin"); reload(); }, (e) => toast(e.message, "error"));
  });
  body.querySelectorAll("[data-delv]").forEach((b) => b.onclick = async () => {
    const v = vs.find((x) => x.id === b.dataset.delv); if (await askDelete("vehicle", v.id, v.plate)) reload();
  });
  body.querySelectorAll("[data-tog]").forEach((b) => b.onclick = () => {
    const v = vs.find((x) => x.id === b.dataset.tog);
    rpc("api_set_active", { p_entity: "vehicle", p_id: v.id, p_active: !v.active }).then(reload, (e) => toast(e.message, "error"));
  });
}

function vehicleForm(d, v, done) {
  openModal(v ? v.plate : "Yeni avtomobil", `<form id="f">
    <div class="form-grid">
      <label class="field"><span class="label">Dövlət nömrəsi</span><input class="input mono" name="plate" value="${esc(v?.plate ?? "")}" placeholder="10-AB-123" required autocapitalize="characters"></label>
      <label class="field"><span class="label">Marka / model</span><input class="input" name="model" value="${esc(v?.model ?? "")}"></label>
    </div>
    <label class="field"><span class="label">Yanacaq</span><select class="input" name="fuel_type_id" required>
      ${d.fuels.map((f) => `<option value="${f.id}" ${f.id === v?.fuel_type_id ? "selected" : ""}>${esc(f.name)}</option>`).join("")}</select></label>
    <div class="form-grid">
      <label class="field"><span class="label">Gündəlik limit (L)</span><input class="input num mono" name="daily_limit_l" value="${esc(v?.daily_limit_l ? trimL(v.daily_limit_l).replace(/\s/g, "") : "")}" placeholder="limitsiz" inputmode="decimal"></label>
      <label class="field"><span class="label">Aylıq limit (L)</span><input class="input num mono" name="monthly_limit_l" value="${esc(v?.monthly_limit_l ? trimL(v.monthly_limit_l).replace(/\s/g, "") : "")}" placeholder="limitsiz" inputmode="decimal"></label>
    </div>
    <label class="field"><span class="label">Qeyd</span><input class="input" name="note" value="${esc(v?.note ?? "")}"></label>
    <div id="fmsg"></div><button class="btn block">Yadda saxla</button></form>`, {
    onMount: (body, close) => {
      const f = $("#f", body);
      f.onsubmit = (e) => { e.preventDefault(); busy(f.querySelector(".btn.block"), async () => {
        try { await rpc("api_vehicle_save", { p_id: v?.id ?? null, p_data: { ...formData(f), customer_id: d.customer.id } }); close(); toast(v ? "Yadda saxlanıldı" : "Avtomobil əlavə edildi — kartı çap edin"); done(); }
        catch (err) { $("#fmsg", body).innerHTML = notice("error", err.message); }
      }); };
    },
  });
}

function couponsTab(body, ctx, d, reload) {
  const s = d.coupon_summary ?? {};
  body.innerHTML = `
    <div class="grid g4" style="margin-bottom:12px">
      <div class="card pad"><div class="stat-label">Verilib</div><div class="stat-value mono">${s.total ?? 0}</div></div>
      <div class="card pad"><div class="stat-label">İstifadə olunub</div><div class="stat-value mono">${s.used ?? 0}</div></div>
      <div class="card pad"><div class="stat-label">Qalır (etibarlı)</div><div class="stat-value mono" style="color:var(--ok)">${s.active ?? 0}</div><div class="small muted">${fmtNum(s.active_liters ?? 0, 0)} L</div></div>
      <div class="card pad"><div class="stat-label">Ləğv / müddəti bitib</div><div class="stat-value mono">${s.void ?? 0} / <span style="color:var(--warn)">${s.expired ?? 0}</span></div></div>
    </div>
    ${d.can_coupon ? `<div class="row" style="margin-bottom:12px"><button class="btn" id="sell">${icon("plus", "ic sm")} Talon dəsti ver</button></div>` : ""}
    ${!d.batches.length ? emptyBox("Bu müştəriyə talon verilməyib.") : `<div class="card"><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Tarix və saat</th><th>Yanacaq</th><th class="num">Talon</th><th class="num">Nominal</th><th>Borclanma</th><th>İstifadə</th><th>Etibarlıdır</th><th></th></tr></thead>
      <tbody>${d.batches.map((b) => `<tr style="${b.status === "CANCELLED" ? "opacity:.55" : ""}"><td>${fmtDateTime(b.created_at)}</td><td>${esc(b.fuel_name)}</td>
        <td class="num mono">${b.quantity} × ${trimL(b.liters_each)} L</td><td class="num mono">${fmtMoney(b.total)}</td>
        <td class="small">${b.debit_mode === "ISSUE" ? "verilərkən (köhnə qayda)" : "istifadə olunanda"}${b.invoice_mode === "ISSUE" && b.debit_mode === "USE" ? "<div class='muted'>qaimə verilərkən</div>" : ""}</td>
        <td>${b.status === "CANCELLED" ? "ləğv edilib" : `${b.used} / ${b.quantity}${b.void ? ` · ${b.void} ləğv` : ""}`}</td><td>${fmtDateTime(b.valid_until)}</td>
        <td>${d.can_coupon ? `<button class="btn ghost sm" data-open="${b.id}">Bax / çap</button>` : ""}</td></tr>`).join("")}</tbody></table></div></div>`}
    <p class="small muted" style="margin-top:8px">Talon verilərkən müştəri borclanmır — hər talon istifadə olunanda o anın qiyməti ilə borclanır.</p>`;
  $("#sell", body)?.addEventListener("click", () => batchDialog(ctx, null, d.customer.id, reload));
  body.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => batchView(b.dataset.open, reload));
}

function salesTab(body, ctx, d) {
  body.innerHTML = `
    <div class="row" style="margin-bottom:12px">
      ${ctx.can("settlement.manage") ? `<a class="btn ghost" href="#/hesablasma">${icon("wallet", "ic sm")} Nisyə yaz (Hesablaşma → işçi → + Nisyə)</a>` : ""}
      ${ctx.can("tank.manage") ? `<a class="btn ghost" href="#/topdan">${icon("truck", "ic sm")} Çəndən topdan satış</a>` : ""}
    </div>
    ${!d.recent.length ? emptyBox("Götürmə yoxdur.") : `<div class="card"><div class="table-wrap"><table class="tbl">
    <thead><tr><th>Tarix və saat</th><th>Növ</th><th>Təfərrüat</th><th>Yanacaq</th><th class="num">Litr</th><th class="num">Məbləğ</th><th>Qaimə</th></tr></thead>
    <tbody>${d.recent.map((r) => `<tr><td style="white-space:nowrap">${fmtDateTime(r.at)}</td><td>${esc(r.doc)}</td>
      <td class="small">${esc(r.descr ?? "")}</td><td>${esc(r.fuel_name ?? "")}</td>
      <td class="num mono">${r.liters ? fmtNum(r.liters, 2) : ""}</td><td class="num mono">${fmtMoney(r.amount)}</td>
      <td>${r.invoiced ? `<span class="badge ok">var</span>` : `<span class="badge off">yox</span>`}</td></tr>`).join("")}</tbody></table></div>
    <p class="small muted" style="padding:0 16px 12px">Son 50 götürmə: avtomobil kartı, QR talonun istifadəsi, əl ilə nisyə və topdan satış — hamısı müştərinin hesabına borc kimi yazılır.</p></div>`}`;
}

function invoicesTab(body, ctx, d, reload) {
  const [pf, pt] = prevMonth();
  body.innerHTML = `
    ${d.can_manage ? `<div class="card pad-l stack" style="margin-bottom:16px"><h2>Yeni satış qaiməsi</h2>
      <div class="row"><input class="input" type="datetime-local" id="from" value="${pf}" style="max-width:220px">
        <input class="input" type="datetime-local" id="to" value="${pt}" style="max-width:220px">
        <button class="btn ghost" id="prev">Önbaxış</button></div>
      <div id="pv"></div></div>` : ""}
    ${!d.invoices.length ? emptyBox("Satış qaiməsi yoxdur.") : `<div class="card"><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Nömrə</th><th>Tarix və saat</th><th>Dövr</th><th class="num">Litr</th><th class="num">Cəmi</th><th>Status</th><th></th></tr></thead>
      <tbody>${d.invoices.map((i) => `<tr style="${i.status === "CANCELLED" ? "opacity:.55" : ""}"><td class="mono bold">${esc(i.number)}</td><td>${fmtDateTime(i.issued_at)}</td>
        <td class="small">${fmtDateTime(i.period_from)} — ${fmtDateTime(i.period_to)}</td><td class="num mono">${fmtNum(i.liters, 2)}</td><td class="num mono">${fmtMoney(i.total)}</td>
        <td>${i.status === "CANCELLED" ? `<span class="badge off">Ləğv edilib</span>` : `<span class="badge ok">Verilib</span>`}</td>
        <td style="white-space:nowrap"><button class="link" data-print="${i.id}">çap</button>${d.can_manage && i.status !== "CANCELLED" ? ` · <button class="link" data-cancel="${i.id}">ləğv et</button>` : ""}</td></tr>`).join("")}</tbody></table></div></div>`}`;
  body.querySelectorAll("[data-print]").forEach((b) => b.onclick = async () => printInvoice(await rpc("api_sales_invoice", { p_id: b.dataset.print })));
  body.querySelectorAll("[data-cancel]").forEach((b) => b.onclick = () => {
    const r = prompt("Qaimə niyə ləğv edilir? Satışlar yenidən qaiməyə salına bilər."); if (!r) return;
    rpc("api_sales_invoice_cancel", { p_id: b.dataset.cancel, p_reason: r }).then(() => { toast("Qaimə ləğv edildi"); reload(); }, (e) => toast(e.message, "error"));
  });
  $("#prev", body)?.addEventListener("click", (ev) => busy(ev.currentTarget, async () => {
    const from = toIso($("#from", body).value), to = toIso($("#to", body).value, true);
    try {
      const p = await rpc("api_sales_invoice_preview", { p_customer: d.customer.id, p_from: from, p_to: to });
      if (!p.lines.length) { $("#pv", body).innerHTML = notice("info", "Bu dövrdə qaiməyə salınmamış satış yoxdur."); return; }
      const tot = add(p.lines.map((l) => l.amount));
      $("#pv", body).innerHTML = `<div class="table-wrap"><table class="tbl"><thead><tr><th>Yanacaq</th><th class="num">Litr</th><th class="num">Yol vergisi</th><th class="num">ƏDV-siz</th><th class="num">ƏDV</th><th class="num">Cəmi</th></tr></thead>
        <tbody>${p.lines.map((l) => `<tr><td>${esc(l.fuel_name)}</td><td class="num mono">${l.liters ? fmtNum(l.liters, 3) : "—"}</td><td class="num mono">${fmtNum(l.road_tax, 2)}</td>
          <td class="num mono">${fmtNum(l.net, 2)}</td><td class="num mono">${fmtNum(l.vat, 2)}</td><td class="num mono bold">${fmtNum(l.amount, 2)}</td></tr>`).join("")}</tbody>
        <tfoot><tr><td colspan="5">Cəmi (${p.items.length} satış)</td><td class="num mono">${fmtMoney(tot)}</td></tr></tfoot></table></div>
        <details style="margin:6px 0"><summary>Satışların siyahısı (${p.items.length})</summary><div class="table-wrap"><table class="tbl">
          ${p.items.map((i) => `<tr><td class="small" style="white-space:nowrap">${fmtDateTime(i.at)}</td><td class="small">${esc(i.descr ?? "")}</td><td>${esc(i.fuel_name ?? "")}</td>
            <td class="num mono">${i.liters ? fmtNum(i.liters, 2) : ""}</td><td class="num mono">${fmtNum(i.amount, 2)}</td></tr>`).join("")}</table></div></details>
        <div class="row"><input class="input" id="note" placeholder="Qeyd (istəyə görə)" style="flex:1"><button class="btn" id="create">Qaiməni yarat</button></div>`;
      $("#create", body).onclick = (e2) => busy(e2.currentTarget, async () => {
        try {
          const id = await rpc("api_sales_invoice_create", { p_station: ctx.station.id, p_customer: d.customer.id, p_from: from, p_to: to, p_note: $("#note", body).value });
          toast("Qaimə yaradıldı"); printInvoice(await rpc("api_sales_invoice", { p_id: id })); reload();
        } catch (err) { $("#pv", body).insertAdjacentHTML("afterbegin", notice("error", err.message)); }
      });
    } catch (err) { $("#pv", body).innerHTML = notice("error", err.message); }
  }));
}

async function actTab(body, ctx, d) {
  body.innerHTML = `<div class="row" style="margin-bottom:12px">
      <input class="input" type="datetime-local" id="from" value="${monthStart()}" style="max-width:220px">
      <input class="input" type="datetime-local" id="to" value="${localNow().slice(0, 11)}23:59" style="max-width:220px">
      <button class="btn ghost" id="go">Göstər</button><button class="btn ghost" id="pr">${icon("print", "ic sm")} Çap</button><button class="btn ghost" id="xls">Excel</button></div>
    <div id="act"></div>`;
  let a = null;
  const load = async () => {
    a = await rpc("api_customer_act", { p_customer: d.customer.id, p_from: toIso($("#from", body).value), p_to: toIso($("#to", body).value, true) });
    $("#act", body).innerHTML = `
      <div class="grid g2" style="margin-bottom:12px">
        <div class="card pad"><div class="stat-label">Dövrün əvvəlinə</div><div class="stat-value">${balHtml(a.opening)}</div></div>
        <div class="card pad"><div class="stat-label">Dövrün sonuna</div><div class="stat-value">${balHtml(a.closing)}</div></div></div>
      <div class="card"><div class="table-wrap"><table class="tbl"><thead><tr><th>Tarix və saat</th><th>Sənəd</th><th>Təsvir</th><th class="num">Götürüb</th><th class="num">Ödəyib</th></tr></thead>
        <tbody>${a.rows.map((r) => `<tr><td>${fmtDateTime(r.at)}</td><td>${esc(r.doc)}</td><td class="small">${esc(r.descr)}</td>
          <td class="num mono" style="color:var(--err)">${r.debit ? fmtNum(r.debit, 2) : ""}</td><td class="num mono" style="color:var(--ok)">${r.credit ? fmtNum(r.credit, 2) : ""}</td></tr>`).join("")
          || `<tr><td colspan="5" class="muted" style="text-align:center">Bu dövrdə əməliyyat yoxdur</td></tr>`}</tbody></table></div></div>`;
  };
  await load();
  $("#go", body).onclick = load;
  $("#pr", body).onclick = () => printAct(a, ctx.station.name);
  $("#xls", body).onclick = async () => {
    await loadScript("js/vendor/xlsx.mini.min.js"); const X = window.XLSX;
    const rows = [["Üzləşmə aktı", a.customer], ["Dövr", fmtDateTime(a.from) + " — " + fmtDateTime(a.to)], ["Əvvələ saldo (+avans / −borc)", +a.opening], [],
      ["Tarix və saat", "Sənəd", "Təsvir", "Götürüb", "Ödəyib"], ...a.rows.map((r) => [fmtDateTime(r.at), r.doc, r.descr, r.debit ? +r.debit : "", r.credit ? +r.credit : ""]),
      [], ["Sona saldo (+avans / −borc)", +a.closing]];
    const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(rows), "Akt");
    X.writeFile(wb, `Akt-${a.customer.replace(/[^\p{L}\p{N}]+/gu, "_")}-${$("#from", body).value.slice(0, 10)}.xlsx`);
  };
}
