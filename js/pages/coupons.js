// QR TALONLAR — müştəriyə talon dəsti vermək, çap etmək, itmiş talonu ləğv etmək..
// Yeni qayda: talon verilərkən müştəri borclanmır. Hər talon istifadə olunanda (o anın qiyməti ilə) müştəri borclanır.
// Qeydiyyat: hansı müştəriyə hansı talonlar verilib, istifadə olunub, ləğv edilib, qalır.
import { rpc } from "../api.js";
import { esc, notice, emptyBox, openModal, toast, busy, icon, $, formData } from "../ui.js";
import { fmtNum, fmtMoney, fmtPrice, fmtDateTime, isNeg, mul } from "../format.js";
import { printCoupons } from "../docs.js";

const STATUS = { ACTIVE: ["İstifadə olunmayıb", "ok"], USED: ["İstifadə olunub", "off"], VOID: ["Ləğv edilib", "warn"] };
const trimL = (v) => fmtNum(v, 3).replace(/,?0+$/, "");
let view = "customers";

export async function render(root, ctx) {
  const d = await rpc("api_coupon_batches", { p_station: ctx.station.id });
  const bc = d.by_customer ?? [];
  root.innerHTML = `
    <div class="page-head"><div><h1>QR talonlar</h1><p>${esc(ctx.station.name)} · talon verilərkən müştəri borclanmır — talon istifadə olunanda borclanır</p></div>
      <button class="btn" id="new">${icon("plus", "ic sm")} Talon dəsti ver</button></div>
    <div class="grid g4" style="margin-bottom:16px">
      ${d.outstanding.map((o) => `<div class="card pad"><div class="stat-label">Verilib, istifadə olunmayıb · ${esc(o.fuel_name)}</div>
        <div class="stat-value mono">${fmtNum(o.liters, 0)} L</div><div class="small muted">${o.count} talon${o.expired ? ` · <span style="color:var(--warn)">${o.expired} müddəti bitib</span>` : ""}</div></div>`).join("")
        || `<div class="card pad"><div class="stat-label">İstifadə olunmamış talon</div><div class="stat-value mono">0</div></div>`}
    </div>
    <div class="tabs"><button class="btn ${view === "customers" ? "" : "ghost"}" data-v="customers">Müştərilər üzrə</button><button class="btn ${view === "batches" ? "" : "ghost"}" data-v="batches">Dəstlər</button></div>
    ${view === "customers" ? (!bc.length ? emptyBox("Hələ talon verilməyib.") : `<div class="card"><div class="table-wrap"><table class="tbl" style="min-width:820px">
      <thead><tr><th>Müştəri</th><th class="num">Verilib</th><th class="num">İstifadə olunub</th><th class="num">İstifadə məbləği</th><th class="num">Ləğv</th><th class="num">Qalır</th><th class="num">Qalan litr</th><th class="num">Müddəti bitib</th></tr></thead>
      <tbody>${bc.map((c) => `<tr class="click" data-cust="${c.customer_id}"><td class="bold">${esc(c.customer)}</td>
        <td class="num mono">${c.total}</td><td class="num mono">${c.used}<div class="small muted">${fmtNum(c.used_liters, 0)} L</div></td><td class="num mono">${fmtMoney(c.used_amount)}</td>
        <td class="num mono">${c.void || ""}</td><td class="num mono bold" style="color:var(--ok)">${c.active}</td><td class="num mono">${fmtNum(c.active_liters, 0)}</td>
        <td class="num mono" style="color:var(--warn)">${c.expired || ""}</td></tr>`).join("")}</tbody></table></div></div>`)
    : (!d.rows.length ? emptyBox("Hələ talon verilməyib. «Talon dəsti ver» ilə başlayın.") : `<div class="card"><div class="table-wrap"><table class="tbl" style="min-width:960px">
      <thead><tr><th>Tarix və saat</th><th>Müştəri</th><th>Yanacaq</th><th class="num">Talon</th><th class="num">Cəmi litr</th><th class="num">Nominal</th><th>Borclanma</th><th>İstifadə</th><th>Etibarlıdır</th><th></th></tr></thead>
      <tbody>${d.rows.map((b) => `<tr style="${b.status === "CANCELLED" ? "opacity:.55" : ""}">
        <td style="white-space:nowrap">${fmtDateTime(b.created_at)}</td><td>${esc(b.customer)}</td><td>${esc(b.fuel_name)}</td>
        <td class="num mono">${b.quantity} × ${trimL(b.liters_each)} L</td><td class="num mono">${fmtNum(mul(b.liters_each, b.quantity, 3), 0)}</td>
        <td class="num mono">${fmtMoney(b.total)}${b.paid_cash ? `<div class="small muted">nağd avans</div>` : ""}</td>
        <td class="small">${b.debit_mode === "ISSUE" ? "verilərkən<div class='muted'>köhnə qayda</div>" : "istifadədə"}</td>
        <td>${b.status === "CANCELLED" ? `<span class="badge off">Dəst ləğv edilib</span>` : `${b.used} / ${b.quantity}${b.void ? ` · ${b.void} ləğv` : ""}`}</td>
        <td style="white-space:nowrap">${fmtDateTime(b.valid_until)}</td>
        <td><button class="btn ghost sm" data-open="${b.id}">Bax / çap</button></td></tr>`).join("")}</tbody></table></div></div>`)}`;
  root.querySelectorAll("[data-v]").forEach((b) => b.onclick = () => { view = b.dataset.v; render(root, ctx); });
  root.querySelectorAll("[data-cust]").forEach((tr) => tr.onclick = () => ctx.go("/musteriler/" + tr.dataset.cust));
  $("#new", root).onclick = () => batchDialog(ctx, d, null, () => render(root, ctx));
  root.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => batchView(b.dataset.open, () => render(root, ctx)));
}

/** Talon dəsti vermək (Müştərilər səhifəsindən də çağırılır) */
export async function batchDialog(ctx, d, customerId, done) {
  d ??= await rpc("api_coupon_batches", { p_station: ctx.station.id });
  const until = new Date(Date.now() + 90 * 86400000);
  const untilStr = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Baku" }).format(until);
  openModal("Talon dəsti ver", `<form id="f">
    <label class="field"><span class="label">Müştəri</span><select class="input" name="customer_id" required><option value="">— seçin —</option>
      ${d.customers.map((c) => `<option value="${c.id}" ${c.id === customerId ? "selected" : ""}>${esc(c.name)}${c.voen ? " · " + esc(c.voen) : ""}</option>`).join("")}</select></label>
    <div id="cinfo" class="small muted" style="margin:-6px 0 10px"></div>
    <label class="field"><span class="label">Yanacaq</span><select class="input" name="fuel_type_id" required>
      ${d.fuels.map((f) => `<option value="${f.id}" data-price="${esc(f.price ?? "")}">${esc(f.name)}${f.price ? " · " + fmtPrice(f.price) : " · qiymət yoxdur"}</option>`).join("")}</select></label>
    <div class="form-grid">
      <label class="field"><span class="label">Bir talonda litr</span><input class="input num mono" name="liters_each" inputmode="decimal" value="20" required></label>
      <label class="field"><span class="label">Talon sayı</span><input class="input num mono" name="quantity" inputmode="numeric" value="10" required></label>
      <label class="field"><span class="label">Bugünkü litr qiyməti (₼) — nominal</span><input class="input num mono" name="price" inputmode="decimal" required></label>
      <label class="field"><span class="label">Etibarlıdır (günün sonuna qədər)</span><input class="input" type="date" name="valid_until" value="${untilStr}" required></label>
    </div>
    <div class="kv bold" id="total" style="font-size:16px;color:var(--text)"></div>
    <label class="row" style="gap:8px;margin:10px 0"><input type="checkbox" name="paid_cash" value="true"> Müştəri indi nağd ödədi — avans kimi kassaya mədaxil olunsun</label>
    <label class="row" style="gap:8px;margin:0 0 10px"><input type="checkbox" name="invoice_now" value="true"> Qaimə talon verilərkən kəsilsin (əvvəlcədən ödənişli talonlar)</label>
    <label class="field"><span class="label">Qeyd</span><input class="input" name="note"></label>
    ${notice("info", "Müştəri talon verilərkən borclanmır. Hər talon istifadə olunanda o anın litr qiyməti ilə borclanır və (qaimə əvvəlcədən kəsilməyibsə) ay sonu satış qaiməsinə düşür. Bank köçürməsi ilə ödəyirsə: Xəzinə → «Müştəridən ödəniş».")}
    <div id="fmsg"></div><button class="btn block">Talonları yarat</button></form>`, {
    onMount: (body, close) => {
      const f = $("#f", body);
      const price = () => { f.price.value = (f.fuel_type_id.selectedOptions[0]?.dataset.price ?? "").replace(/0+$/, "").replace(/\.$/, ""); };
      const upd = () => {
        const tot = mul(mul(f.liters_each.value, f.quantity.value, 3), f.price.value, 2);
        const c = d.customers.find((x) => x.id === f.customer_id.value);
        $("#cinfo", body).innerHTML = c ? `${c.payment_mode === "PREPAID" ? "Avans" : "Nisyə"} · balans: <b style="color:${isNeg(c.balance) ? "var(--err)" : "inherit"}">${fmtMoney(c.balance)}</b>` : "";
        $("#total", body).innerHTML = tot ? `<span>Cəmi: ${fmtNum(mul(f.liters_each.value, f.quantity.value, 3), 0)} L</span><span class="mono">≈ ${fmtMoney(tot)}</span>` : "";
      };
      price(); upd();
      f.fuel_type_id.onchange = () => { price(); upd(); };
      f.addEventListener("input", upd); f.customer_id.onchange = upd;
      f.onsubmit = (e) => {
        e.preventDefault();
        busy(f.querySelector(".btn.block"), async () => {
          try {
            const id = await rpc("api_coupon_batch_create", { p_station: ctx.station.id, p_data: { ...formData(f), paid_cash: f.paid_cash.checked, invoice_now: f.invoice_now.checked } });
            close(); toast("Talonlar yaradıldı"); done?.(); batchView(id, done);
          } catch (err) { $("#fmsg", body).innerHTML = notice("error", err.message); }
        });
      };
    },
  });
}

/** Dəstin talonları: çap, tək talonun ləğvi, dəstin ləğvi */
export async function batchView(id, done) {
  const b = await rpc("api_coupon_batch", { p_id: id });
  const active = b.coupons.filter((c) => c.status === "ACTIVE");
  const used = b.coupons.filter((c) => c.status === "USED");
  const legacy = b.debit_mode === "ISSUE";
  const canCancel = b.status === "ACTIVE" && (legacy ? !used.length : active.length > 0);
  openModal(`Talon dəsti — ${b.customer}`, `
    <div class="stack">
      <div class="kv"><span>Yanacaq</span><span class="bold">${esc(b.fuel_name)} · ${b.quantity} × ${trimL(b.liters_each)} L</span></div>
      <div class="kv"><span>Nominal qiymət / məbləğ</span><span class="mono">${fmtPrice(b.price)} · ${fmtMoney(b.total)}${b.paid_cash ? " (nağd avans)" : ""}</span></div>
      <div class="kv"><span>Verilib / etibarlıdır</span><span>${fmtDateTime(b.created_at)} → ${fmtDateTime(b.valid_until)}</span></div>
      <div class="kv"><span>Borclanma</span><span>${legacy ? "dəst verilərkən (köhnə qayda)" : "talon istifadə olunanda"}${b.invoice_mode === "ISSUE" && !legacy ? " · qaimə verilərkən" : ""}</span></div>
      <div class="kv"><span>İstifadə / qalır / ləğv</span><span class="mono">${used.length} / ${active.length} / ${b.coupons.length - used.length - active.length}</span></div>
      ${b.status === "CANCELLED" ? notice("warn", "Dəst ləğv edilib: " + (b.cancel_reason ?? "")) : ""}
      <div class="row">
        ${active.length ? `<button class="btn" id="pr">${icon("print", "ic sm")} İstifadə olunmamış talonları çap et (${active.length})</button>` : ""}
        ${canCancel ? `<button class="btn ghost" id="cancel">${legacy ? "Dəsti ləğv et" : "Qalan talonları ləğv et"}</button>` : ""}
      </div>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>№</th><th>Nömrə</th><th>Status</th><th class="num">Borc</th><th></th></tr></thead>
        <tbody>${b.coupons.map((c) => `<tr><td>${c.seq}</td><td class="mono bold">${esc(c.code)}</td>
          <td><span class="badge ${STATUS[c.status][1]}">${STATUS[c.status][0]}</span>${c.used_at ? ` <span class="small muted">${fmtDateTime(c.used_at)}${c.used_by ? " · " + esc(c.used_by) : ""}</span>` : ""}${c.void_reason ? ` <span class="small muted">${esc(c.void_reason)}</span>` : ""}</td>
          <td class="num mono">${c.used_amount ? fmtMoney(c.used_amount) + `<div class="small muted">${fmtPrice(c.used_price)}/L</div>` : ""}</td>
          <td style="white-space:nowrap">${c.status === "ACTIVE" ? `<button class="link" data-one="${c.id}">çap</button> · <button class="link" data-void="${c.id}">ləğv et</button>` : ""}</td></tr>`).join("")}</tbody></table></div>
      <div class="small muted">İtmiş talonu ləğv edin — həmin talonla yanacaq verilməyəcək.${legacy ? " Pul avtomatik qaytarılmır; razılaşma olarsa Xəzinədə ayrıca yazın." : " Ləğv edilmiş talon üçün müştəri borclanmır."}</div>
    </div>`, {
    wide: true,
    onMount: (body, close) => {
      $("#pr", body)?.addEventListener("click", () => printCoupons(b, active));
      body.querySelectorAll("[data-one]").forEach((x) => x.onclick = () => printCoupons(b, b.coupons.filter((c) => c.id === x.dataset.one)));
      body.querySelectorAll("[data-void]").forEach((x) => x.onclick = () => {
        const r = prompt("Talon niyə ləğv edilir? (məs. itib)"); if (!r) return;
        rpc("api_coupon_void", { p_id: x.dataset.void, p_reason: r }).then(() => { toast("Talon ləğv edildi"); close(); batchView(id, done); }, (e) => toast(e.message, "error"));
      });
      $("#cancel", body)?.addEventListener("click", () => {
        const r = prompt(legacy ? "Dəst niyə ləğv edilir? Məbləğ müştərinin balansına qaytarılacaq." : "Qalan (istifadə olunmamış) talonlar niyə ləğv edilir?"); if (!r) return;
        rpc("api_coupon_batch_cancel", { p_id: id, p_reason: r }).then(() => { toast("Ləğv edildi"); close(); done?.(); }, (e) => toast(e.message, "error"));
      });
    },
  });
}
