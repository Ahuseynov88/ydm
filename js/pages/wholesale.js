// TOPDAN SATIŞ — çəndən birbaşa (kalonkadan keçmədən) müştəriyə satış.
// Çən qalığı azalır, müştəri borclanır, satış qaiməsinə düşür (dərhal və ya ay sonu).
import { rpc } from "../api.js";
import { withLimit } from "../limit.js";
import { esc, notice, emptyBox, openModal, toast, busy, icon, $, formData } from "../ui.js";
import { fmtNum, fmtMoney, fmtPrice, fmtDateTime, isNeg, mul } from "../format.js";
import { printInvoice } from "../docs.js";

const localNow = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Baku", dateStyle: "short", timeStyle: "short" }).format(new Date()).replace(" ", "T");
const trimP = (v) => (v ?? "").includes(".") ? v.replace(/0+$/, "").replace(/\.$/, "") : v ?? "";

export async function render(root, ctx) {
  const d = await rpc("api_customer_sales", { p_station: ctx.station.id });
  root.innerHTML = `
    <div class="page-head"><div><h1>Topdan satış</h1><p>${esc(ctx.station.name)} · çəndən birbaşa satış müştəri hesabına (kalonka sayğacına düşmür)</p></div>
      ${d.can_manage ? `<button class="btn" id="new">${icon("plus", "ic sm")} Yeni satış</button>` : ""}</div>
    ${!d.rows.length ? emptyBox("Hələ topdan satış yoxdur.") : `<div class="card"><div class="table-wrap"><table class="tbl" style="min-width:980px">
      <thead><tr><th>Tarix və saat</th><th>Müştəri</th><th>Çən / yanacaq</th><th class="num">Litr</th><th class="num">Qiymət</th><th class="num">Məbləğ</th><th>Maşın / sürücü</th><th>Qaimə</th><th></th></tr></thead>
      <tbody>${d.rows.map((r) => `<tr style="${r.status === "CANCELLED" ? "opacity:.55" : ""}">
        <td style="white-space:nowrap">${fmtDateTime(r.sold_at)}<div class="small muted">${esc(r.by ?? "")}</div></td>
        <td><a href="#/musteriler/${r.customer_id}">${esc(r.customer)}</a>${r.document_no ? `<div class="small muted">sənəd ${esc(r.document_no)}</div>` : ""}</td>
        <td>${esc(r.tank)}<div class="small muted">${esc(r.fuel_name)}</div></td>
        <td class="num mono">${fmtNum(r.liters, 3)}</td><td class="num mono">${fmtPrice(r.price)}</td>
        <td class="num mono bold">${fmtMoney(r.amount)}${r.paid_cash ? `<div class="small muted">nağd</div>` : ""}</td>
        <td class="small">${esc([r.plate, r.driver_name].filter(Boolean).join(" · "))}${r.note ? `<div class="muted">${esc(r.note)}</div>` : ""}</td>
        <td>${r.status === "CANCELLED" ? `<span class="badge off">Ləğv</span><div class="small muted">${esc(r.cancel_reason ?? "")}</div>`
          : r.invoice_no ? `<button class="link" data-print="${r.invoice_id}">${esc(r.invoice_no)}</button>`
          : d.can_invoice ? `<button class="link" data-inv="${r.id}">qaimə kəs</button>` : "—"}</td>
        <td>${r.status === "ACTIVE" && !r.invoice_no && d.can_manage ? `<button class="link muted" data-cancel="${r.id}">ləğv et</button>` : ""}</td></tr>`).join("")}</tbody>
    </table></div></div>`}
    <p class="small muted" style="margin-top:8px">Qaiməni dərhal kəsə və ya ay sonunda müştərinin səhifəsində bütün götürmələrlə birlikdə kəsə bilərsiniz.</p>`;
  const reload = () => render(root, ctx);
  $("#new", root)?.addEventListener("click", () => saleDialog(ctx, d, reload));
  root.querySelectorAll("[data-print]").forEach((b) => b.onclick = async () => printInvoice(await rpc("api_sales_invoice", { p_id: b.dataset.print })));
  root.querySelectorAll("[data-inv]").forEach((b) => b.onclick = () => invoiceNow(ctx, d.rows.find((r) => r.id === b.dataset.inv), reload));
  root.querySelectorAll("[data-cancel]").forEach((b) => b.onclick = () => {
    const r = prompt("Satış niyə ləğv edilir? Litr çənə, məbləğ müştərinin hesabına qaytarılacaq."); if (!r) return;
    rpc("api_customer_sale_cancel", { p_id: b.dataset.cancel, p_reason: r }).then(() => { toast("Satış ləğv edildi"); reload(); }, (e) => toast(e.message, "error"));
  });
}

async function invoiceNow(ctx, row, done) {
  if (!confirm(`${row.customer} üçün bu satışa qaimə kəsilsin?`)) return;
  try {
    const id = await rpc("api_customer_sale_invoice", { p_id: row.id, p_note: row.document_no ? "Sənəd " + row.document_no : null });
    toast("Qaimə yaradıldı"); printInvoice(await rpc("api_sales_invoice", { p_id: id })); done();
  } catch (e) { toast(e.message, "error"); }
}

function saleDialog(ctx, d, done) {
  if (!d.tanks.length) { toast("Aktiv çən yoxdur", "error"); return; }
  openModal("Topdan satış (çəndən)", `<form id="f">
    <label class="field"><span class="label">Müştəri</span><select class="input" name="customer_id" required><option value="">— seçin —</option>
      ${d.customers.map((c) => `<option value="${c.id}">${esc(c.name)}${c.voen ? " · " + esc(c.voen) : ""}</option>`).join("")}</select></label>
    <div id="cinfo" class="small muted" style="margin:-6px 0 10px"></div>
    <label class="field"><span class="label">Çən</span><select class="input" name="tank_id" required>
      ${d.tanks.map((t) => `<option value="${t.id}" data-price="${esc(t.price ?? "")}">${esc(t.name)} · ${esc(t.fuel_name)} · qalıq ${fmtNum(t.balance, 0)} L</option>`).join("")}</select></label>
    <div class="form-grid">
      <label class="field"><span class="label">Litr</span><input class="input num mono" name="liters" inputmode="decimal" required></label>
      <label class="field"><span class="label">Litr qiyməti (₼)</span><input class="input num mono" name="price" inputmode="decimal" required></label>
      <label class="field"><span class="label">Tarix və saat</span><input class="input" type="datetime-local" name="sold_at" value="${localNow()}" required></label>
      <label class="field"><span class="label">Sənəd № (istəyə görə)</span><input class="input" name="document_no"></label>
      <label class="field"><span class="label">Maşın nömrəsi</span><input class="input mono" name="plate" placeholder="10-AB-123" autocapitalize="characters"></label>
      <label class="field"><span class="label">Sürücü</span><input class="input" name="driver_name"></label>
    </div>
    <div class="kv bold" id="total" style="font-size:16px;color:var(--text)"></div>
    <label class="row" style="gap:8px;margin:10px 0"><input type="checkbox" name="paid_cash"> Müştəri indi nağd ödədi — kassaya mədaxil olunsun</label>
    <label class="row" style="gap:8px;margin:0 0 10px"><input type="checkbox" name="invoice_now" ${d.can_invoice ? "" : "disabled"}> Dərhal satış qaiməsi kəs və çap et</label>
    <label class="field"><span class="label">Qeyd</span><input class="input" name="note"></label>
    <div id="fmsg"></div><button class="btn block">Satışı yaz</button></form>`, {
    onMount: (body, close) => {
      const f = $("#f", body);
      const setPrice = () => { f.price.value = trimP(f.tank_id.selectedOptions[0]?.dataset.price); };
      const upd = () => {
        const c = d.customers.find((x) => x.id === f.customer_id.value);
        $("#cinfo", body).innerHTML = c ? `${c.payment_mode === "PREPAID" ? "Avans" : "Nisyə"} · balans: <b style="color:${isNeg(c.balance) ? "var(--err)" : "inherit"}">${fmtMoney(c.balance)}</b>` : "";
        const tot = mul(f.liters.value, f.price.value, 2);
        $("#total", body).innerHTML = tot ? `<span>Məbləğ</span><span class="mono">${fmtMoney(tot)}</span>` : "";
      };
      setPrice(); upd();
      f.tank_id.onchange = () => { setPrice(); upd(); };
      f.addEventListener("input", upd); f.customer_id.onchange = upd;
      f.onsubmit = (e) => {
        e.preventDefault();
        const v = formData(f);
        busy(f.querySelector(".btn.block"), async () => {
          try {
            const data = { ...v, sold_at: v.sold_at ? v.sold_at + ":00+04:00" : null, paid_cash: f.paid_cash.checked };
            // müştərinin limiti keçilirsə — rəhbər yerində təsdiqləyir
            const r = await withLimit(ctx, (approval) => rpc("api_customer_sale_save", { p_station: ctx.station.id, p_data: { ...data, approval } }));
            close(); toast(`Satış yazıldı: ${fmtMoney(r.amount)}`);
            if (f.invoice_now.checked) {
              try {
                const id = await rpc("api_customer_sale_invoice", { p_id: r.id, p_note: v.document_no ? "Sənəd " + v.document_no : null });
                printInvoice(await rpc("api_sales_invoice", { p_id: id }));
              } catch (err2) { toast("Satış yazıldı, qaimə kəsilmədi: " + err2.message, "error"); }
            }
            done();
          } catch (err) { $("#fmsg", body).innerHTML = notice("error", err.message); }
        });
      };
    },
  });
}
