// Çap sənədləri: QR talon vərəqi, avtomobil kartı, satış qaiməsi, üzləşmə aktı.
import qrcode from "./vendor/qrcode-module.js";
import { esc, printDoc } from "./ui.js";
import { fmtNum, fmtMoney, fmtPrice, fmtDateTime, isNeg, add } from "./format.js";

function qrSvg(text, cell = 3) {
  const q = qrcode(0, "M"); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: cell, margin: 0, scalable: false });
}
const trimL = (v) => fmtNum(v, 3).replace(/,?0+$/, "");

/** QR talon vərəqi: A4-də 10 talon (2 × 5), kəsmə xətləri ilə */
export function printCoupons(b, coupons = b.coupons) {
  const html = `<div class="grid">${coupons.map((c) => `
    <div class="cp">
      <div class="l">
        <div class="st">${esc(b.station)}</div>
        <div class="t">YANACAQ TALONU</div>
        <div class="fuel" style="border-color:${esc(b.fuel_color ?? "#0f172a")}">${esc(b.fuel_name)}</div>
        <div class="lit">${trimL(b.liters_each)} L</div>
        <div class="small">${esc(b.customer)}</div>
        <div class="small">Etibarlıdır: ${fmtDateTime(b.valid_until)}-dək</div>
        <div class="tiny">Bir dəfəlikdir. Surəti çıxarılmış talon qəbul edilmir.</div>
      </div>
      <div class="r">${qrSvg("YDMT:" + c.token, 3)}<div class="code">${esc(c.code)}</div><div class="tiny">№ ${c.seq} / ${b.quantity}</div></div>
    </div>`).join("")}</div>`;
  printDoc(`Talonlar — ${b.customer}`, html, `
    body{padding:8mm} .grid{display:grid;grid-template-columns:1fr 1fr;gap:0}
    .cp{display:flex;gap:8px;border:1px dashed #64748b;padding:10px;height:55mm;break-inside:avoid;page-break-inside:avoid}
    .l{flex:1;display:flex;flex-direction:column;gap:2px} .r{text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center}
    .st{font-weight:700;font-size:12px} .t{font-size:10px;letter-spacing:2px;color:#475569}
    .fuel{font-size:18px;font-weight:800;border-left:6px solid;padding-left:6px;margin-top:4px} .lit{font-size:30px;font-weight:800}
    .small{font-size:10px} .tiny{font-size:8px;color:#64748b} .code{font-family:ui-monospace,Consolas,monospace;font-size:14px;font-weight:700;letter-spacing:1px;margin-top:4px}`);
}

/** Avtomobil kartları: bank kartı ölçüsündə (85 × 54 mm) */
export function printVehicleCards(customer, vehicles, station) {
  const html = `<div class="grid">${vehicles.map((v) => `
    <div class="card">
      <div class="l">
        <div class="st">${esc(station)}</div>
        <div class="t">AVTOMOBİL YANACAQ KARTI</div>
        <div class="plate">${esc(v.plate)}</div>
        <div class="small">${esc(customer)}</div>
        <div class="small">${esc(v.fuel_name)}${v.daily_limit_l ? ` · gündə ${trimL(v.daily_limit_l)} L` : ""}${v.monthly_limit_l ? ` · ayda ${trimL(v.monthly_limit_l)} L` : ""}</div>
      </div>
      <div class="r">${qrSvg("YDMV:" + v.card_token, 3)}<div class="code">${esc(v.card_code)}</div></div>
    </div>`).join("")}</div>`;
  printDoc(`Avtomobil kartları — ${customer}`, html, `
    .grid{display:grid;grid-template-columns:repeat(2,85mm);gap:6mm}
    .card{width:85mm;height:54mm;border:1px solid #334155;border-radius:3mm;padding:3mm;display:flex;gap:3mm;break-inside:avoid;page-break-inside:avoid}
    .l{flex:1;display:flex;flex-direction:column;gap:1mm} .r{display:flex;flex-direction:column;align-items:center;justify-content:center}
    .st{font-weight:700;font-size:11px} .t{font-size:8px;letter-spacing:1px;color:#475569}
    .plate{font-size:20px;font-weight:800;border:2px solid #0f172a;border-radius:2mm;padding:1mm 2mm;align-self:flex-start;margin:2mm 0;letter-spacing:1px}
    .small{font-size:9px} .code{font-family:ui-monospace,Consolas,monospace;font-size:12px;font-weight:700;margin-top:2px}`);
}

/** Satış qaiməsi */
export function printInvoice(i) {
  const lines = i.lines;
  const html = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start">
      <div><h1>SATIŞ QAİMƏSİ № ${esc(i.number)}</h1><div class="muted">Tarix: ${fmtDateTime(i.issued_at)}</div>
        <div class="muted">Dövr: ${fmtDateTime(i.period_from)} — ${fmtDateTime(i.period_to)}</div></div>
      ${i.status === "CANCELLED" ? `<div style="border:3px solid #dc2626;color:#dc2626;font-weight:800;padding:6px 12px;font-size:18px">LƏĞV EDİLİB</div>` : ""}
    </div>
    <table style="margin:12px 0"><tr><th style="width:50%">Satıcı</th><th>Alıcı</th></tr>
      <tr><td>${esc(i.station)}${i.station_address ? `<br>${esc(i.station_address)}` : ""}</td>
      <td><b>${esc(i.customer)}</b>${i.voen ? `<br>VÖEN: ${esc(i.voen)}` : ""}${i.address ? `<br>${esc(i.address)}` : ""}${i.contract_no ? `<br>Müqavilə: ${esc(i.contract_no)}` : ""}</td></tr></table>
    <table><thead><tr><th>#</th><th>Məhsul</th><th class="num">Miqdar, L</th><th class="num">Orta qiymət</th><th class="num">Yol vergisi</th><th class="num">ƏDV-siz məbləğ</th><th class="num">ƏDV</th><th class="num">Cəmi</th></tr></thead>
      <tbody>${lines.map((l, n) => `<tr><td>${n + 1}</td><td>${esc(l.fuel_name)}</td><td class="num">${l.liters ? fmtNum(l.liters, 3) : "—"}</td>
        <td class="num">${l.price ? fmtPrice(l.price) : "—"}</td><td class="num">${fmtNum(l.road_tax, 2)}</td><td class="num">${fmtNum(l.net, 2)}</td>
        <td class="num">${fmtNum(l.vat, 2)}</td><td class="num bold">${fmtNum(l.amount, 2)}</td></tr>`).join("")}</tbody>
      <tfoot><tr class="bold"><td colspan="2">Cəmi</td><td class="num">${fmtNum(i.liters, 3)}</td><td></td><td class="num">${fmtNum(i.road_tax, 2)}</td>
        <td class="num">${fmtNum(i.net_amount, 2)}</td><td class="num">${fmtNum(i.vat_amount, 2)}</td><td class="num">${fmtMoney(i.total_amount)}</td></tr></tfoot></table>
    <p class="muted" style="font-size:10px">Bölgü: yol vergisi = litr × dərəcə; ƏDV-siz məbləğ = (cəmi − yol vergisi) / (1 + ƏDV dərəcəsi). Qiymətlərə ƏDV daxildir.</p>
    ${i.note ? `<p>Qeyd: ${esc(i.note)}</p>` : ""}
    <h3 style="margin-top:16px">Əlavə: satışların siyahısı</h3>
    <table><thead><tr><th>Tarix və saat</th><th>Təsvir</th><th>Yanacaq</th><th class="num">Litr</th><th class="num">Məbləğ</th></tr></thead>
      <tbody>${i.items.map((x) => `<tr><td>${fmtDateTime(x.at)}</td><td>${esc(x.descr)}</td><td>${esc(x.fuel_name ?? "")}</td>
        <td class="num">${x.liters ? fmtNum(x.liters, 3) : ""}</td><td class="num">${fmtNum(x.amount, 2)}</td></tr>`).join("")}</tbody></table>
    <div style="display:flex;justify-content:space-between;margin-top:40px"><div>Təhvil verdi: ____________________</div><div>Təhvil aldı: ____________________</div></div>`;
  printDoc(`Satış qaiməsi ${i.number}`, html);
}

/** Üzləşmə aktı */
export function printAct(a, station) {
  const debit = add(a.rows.map((r) => r.debit ?? "0")), credit = add(a.rows.map((r) => r.credit ?? "0"));
  const bal = (v) => isNeg(v) ? `${fmtMoney(String(v).slice(1))} (müştərinin borcu)` : `${fmtMoney(v)} (müştərinin avansı)`;
  const html = `
    <h1 style="text-align:center">ÜZLƏŞMƏ AKTI</h1>
    <p style="text-align:center" class="muted">${fmtDateTime(a.from)} — ${fmtDateTime(a.to)}</p>
    <p><b>${esc(station)}</b> ilə <b>${esc(a.customer)}</b>${a.voen ? ` (VÖEN ${esc(a.voen)})` : ""}${a.contract_no ? `, müqavilə № ${esc(a.contract_no)}` : ""} arasında qarşılıqlı hesablaşmalar.</p>
    <p>Dövrün əvvəlinə saldo: <b>${bal(a.opening)}</b></p>
    <table><thead><tr><th>Tarix və saat</th><th>Sənəd</th><th>Təsvir</th><th class="num">Yanacaq götürüb</th><th class="num">Ödəyib</th></tr></thead>
      <tbody>${a.rows.map((r) => `<tr><td>${fmtDateTime(r.at)}</td><td>${esc(r.doc)}</td><td>${esc(r.descr)}</td>
        <td class="num">${r.debit ? fmtNum(r.debit, 2) : ""}</td><td class="num">${r.credit ? fmtNum(r.credit, 2) : ""}</td></tr>`).join("")
        || `<tr><td colspan="5" class="muted">Bu dövrdə əməliyyat olmayıb</td></tr>`}</tbody>
      <tfoot><tr class="bold"><td colspan="3">Dövriyyə</td><td class="num">${fmtNum(debit, 2)}</td><td class="num">${fmtNum(credit, 2)}</td></tr></tfoot></table>
    <p>Dövrün sonuna saldo: <b>${bal(a.closing)}</b></p>
    <div style="display:flex;justify-content:space-between;margin-top:48px"><div>${esc(station)}<br><br>____________________</div><div>${esc(a.customer)}<br><br>____________________</div></div>
    <p class="muted" style="font-size:10px;margin-top:24px">Tərtib edilib: ${fmtDateTime(new Date())}</p>`;
  printDoc(`Üzləşmə aktı — ${a.customer}`, html);
}

