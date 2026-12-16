// NÖVBƏ HESABLAŞMASI — işçi açarları üzrə satış, kart/talon/nisyə, xərclər, təhvil, kəsir/artıq.
//   Satış (işçi)   = Σ açar litri × dövrün qiyməti
//   Təhvil verməli = Satış − kart − talon − nisyə − təsdiqlənmiş xərclər
//   Fərq           = Faktiki təhvil − Təhvil verməli  (+ artıq, − kəsir)
// Nisyə: müştəri talonsuz yanacaq götürəndə litr yazılır — məbləğ həmin satış dövrünün qiyməti ilə hesablanır,
// işçinin nağd borcundan çıxılır və müştərinin hesabına yazılır (ay sonu satış qaiməsinə düşür).
import { rpc } from "../api.js";
import { esc, notice, emptyBox, openModal, toast, busy, icon, $, formData, loadScript } from "../ui.js";
import { fmtNum, fmtMoney, fmtPrice, fmtDateTime, isNeg, isZero, subtract, mul } from "../format.js";
import { PAY_KIND, PAY_SOURCE } from "../labels.js";
import { withLimit } from "../limit.js";

export async function render(root, ctx, path) {
  const id = path.split("/")[2];
  return id ? detail(root, ctx, id) : list(root, ctx);
}

async function list(root, ctx) {
  const rows = await rpc("api_shifts", { p_station: ctx.station.id });
  root.innerHTML = `
    <div class="page-head"><div><h1>Növbə hesablaşması</h1><p>${esc(ctx.station.name)} · işçi üzrə satış, nağdsız ödənişlər, xərclər və təhvil</p></div></div>
    ${!rows.length ? emptyBox("Hələ növbə yoxdur.") : `<div class="grid g3">${rows.map((s) => {
      const done = s.status === "CLOSED" && s.settled_count >= s.employee_count && s.employee_count > 0;
      const badge = s.status === "OPEN" ? `<span class="badge warn">${s.paused ? "Dayandırılıb" : "Növbə açıqdır"}</span>`
        : done ? `<span class="badge ok">Tamamlanıb</span>` : `<span class="badge off">${s.settled_count}/${s.employee_count} təsdiqlənib</span>`;
      return `<a class="card pad click" href="#/hesablasma/${s.id}" style="display:block">
        <div class="kv" style="font-size:14px;color:var(--text)"><span class="bold">${fmtDateTime(s.opened_at)}</span>${badge}</div>
        <div class="small muted">Bitmə: ${fmtDateTime(s.closed_at)}</div>
        <div style="margin-top:6px">${esc((s.employees ?? []).join(", "))}</div>
        <div class="kv mono" style="margin-top:10px;font-size:14px;color:var(--text)"><span>${fmtNum(s.liters, 3)} L</span><span class="bold">${fmtMoney(s.amount)}</span></div>
      </a>`; }).join("")}</div>`}`;
}

async function detail(root, ctx, shiftId) {
  const d = await rpc("api_settlement", { p_shift: shiftId });
  const closed = d.shift.status === "CLOSED";
  const empName = new Map([...d.station_employees, ...d.employees.map((e) => ({ id: e.employee_id, name: e.name }))].map((e) => [e.id ?? e.employee_id, e.name]));
  const gridEmps = new Set(d.employees.map((e) => e.employee_id));
  const ks = new Map(d.key_sales.map((k) => [`${k.period_id}|${k.employee_id}|${k.fuel_type_id}`, k.liters]));
  const settled = new Set(d.employees.filter((e) => e.settlement).map((e) => e.employee_id));
  const t = d.totals;
  const reconOk = isZero(t.diff_liters);

  const draw = () => {
    root.innerHTML = `
    <div class="page-head"><div><h1>Hesablaşma: ${fmtDateTime(d.shift.opened_at)}</h1>
      <p>${closed ? `Bağlanıb: ${fmtDateTime(d.shift.closed_at)}` : "Növbə hələ açıqdır — ödəniş və xərc yazmaq olar, təsdiq növbə bağlanandan sonra"}</p></div>
      <div class="row"><a class="btn ghost" href="#/novbeler/${shiftId}">Sayğac təfərrüatı</a><a class="btn ghost" href="#/hesablasma">← Geri</a></div></div>

    <div class="grid g4">
      <div class="card pad"><div class="stat-label">Sayğac üzrə satış</div><div class="stat-value mono">${fmtMoney(t.meter_amount)}</div><div class="small muted">${fmtNum(t.meter_liters, 3)} L</div></div>
      <div class="card pad"><div class="stat-label">İşçi açarları üzrə</div><div class="stat-value mono">${fmtMoney(t.key_amount)}</div><div class="small muted">${fmtNum(t.key_liters, 3)} L</div></div>
      <div class="card pad" style="${reconOk ? "" : "box-shadow:0 0 0 2px var(--warn)"}"><div class="stat-label">Üzləşmə fərqi</div>
        <div class="stat-value mono" style="color:${reconOk ? "var(--ok)" : "var(--warn)"}">${fmtNum(t.diff_liters, 3)} L</div>
        <div class="small muted">${reconOk ? "Açarlar sayğacla üst-üstə düşür" : fmtMoney(t.diff_amount)}</div></div>
      <div class="card pad"><div class="stat-label">Təsdiqlənib</div><div class="stat-value mono">${settled.size} / ${d.employees.length}</div></div>
    </div>

    <div class="card" style="margin-top:16px">
      <div class="row" style="padding:16px 16px 0"><h2 style="flex:1">1. İşçi açarları üzrə satış (litr)</h2>
        <button class="btn ghost sm" id="imp">${icon("upload", "ic sm")} Excel / CSV import</button>
        ${d.employees.length === 1 && closed ? `<button class="btn ghost sm" id="from-meter">Bütün satışı ${esc(d.employees[0].name)}-ə yaz</button>` : ""}
      </div>
      <div id="ks">${d.periods.map((p) => periodGrid(p)).join("")}</div>
      <div class="row" style="padding:0 16px 16px">
        <select class="input" id="add-emp" style="max-width:260px"><option value="">+ Cədvələ işçi əlavə et</option>
          ${d.station_employees.filter((e) => !gridEmps.has(e.id)).map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join("")}</select>
        <button class="btn" id="save-ks">Açar satışlarını yadda saxla</button>
        <span id="ks-msg"></span>
      </div>
    </div>

    <div class="card" style="margin-top:16px">
      <h2 style="padding:16px 16px 0">2. Üzləşmə: sayğac ↔ açarlar</h2>
      <div class="table-wrap"><table class="tbl" style="min-width:700px;margin-top:8px">
        <thead><tr><th>Dövr</th><th>Yanacaq</th><th class="num">Qiymət</th><th class="num">Sayğac L</th><th class="num">Açarlar L</th><th class="num">Fərq L</th><th class="num">Fərq ₼</th></tr></thead>
        <tbody>${d.reconciliation.map((r) => `<tr class="${isZero(r.diff_liters) ? "" : "warn-row"}">
          <td>#${r.seq}${r.closed ? "" : ` <span class="badge warn">açıq</span>`}</td><td>${esc(r.fuel_name)}</td><td class="num mono">${fmtPrice(r.price)}</td>
          <td class="num mono">${fmtNum(r.meter_liters, 3)}</td><td class="num mono">${fmtNum(r.key_liters, 3)}</td>
          <td class="num mono bold">${fmtNum(r.diff_liters, 3)}</td><td class="num mono">${fmtNum(r.diff_amount, 2)}</td></tr>`).join("")}</tbody>
      </table></div>
    </div>

    <h2 style="margin:24px 0 12px">3. İşçilər üzrə hesablaşma</h2>
    ${!d.employees.length ? emptyBox("Bu növbədə işçi yoxdur.") : `<div class="grid g2">${d.employees.map((e) => empCard(e)).join("")}</div>`}
    ${d.cancelled.length ? `<div class="card pad" style="margin-top:16px"><h2>Ləğv edilmiş hesablaşmalar</h2>
      ${d.cancelled.map((c) => `<div class="small" style="margin-top:6px">${esc(empName.get(c.employee_id) ?? "")} · fərq ${fmtMoney(c.diff_amount)} · təsdiq ${fmtDateTime(c.confirmed_at)} → ləğv ${fmtDateTime(c.cancelled_at)} · <i>${esc(c.cancel_reason)}</i></div>`).join("")}</div>` : ""}`;
    bind();
  };

  function periodGrid(p) {
    const emps = [...gridEmps];
    return `<div style="padding:12px 16px 4px">
      <div class="small muted" style="margin-bottom:6px">Dövr #${p.seq} · ${fmtDateTime(p.started_at)} – ${fmtDateTime(p.ended_at)} · ${(p.fuels ?? []).map((f) => `${esc(f.fuel_name)} ${fmtPrice(f.price)}`).join(" · ")}</div>
      <div class="table-wrap"><table class="tbl" style="min-width:${200 + (p.fuels?.length ?? 0) * 150}px">
        <thead><tr><th>İşçi</th>${(p.fuels ?? []).map((f) => `<th class="num"><span class="dot" style="background:${esc(f.color)}"></span>${esc(f.fuel_name)}</th>`).join("")}</tr></thead>
        <tbody>${emps.map((eid) => `<tr><td>${esc(empName.get(eid))}${settled.has(eid) ? ` <span class="badge ok">təsdiqlənib</span>` : ""}</td>
          ${(p.fuels ?? []).map((f) => `<td class="num"><input class="input num mono" style="max-width:140px;margin-left:auto" inputmode="decimal"
              data-ks="${p.id}|${eid}|${f.fuel_type_id}" value="${esc(trim(ks.get(`${p.id}|${eid}|${f.fuel_type_id}`)))}" ${settled.has(eid) ? "disabled" : ""}
              aria-label="${esc(empName.get(eid))} ${esc(f.fuel_name)} dövr ${p.seq}"></td>`).join("")}</tr>`).join("")}</tbody>
      </table></div></div>`;
  }

  function empCard(e) {
    const st = e.settlement;
    const pays = d.payments.filter((p) => p.employee_id === e.employee_id);
    const exps = d.expenses.filter((x) => x.employee_id === e.employee_id);
    const line = (l, v, cls = "") => `<div class="kv ${cls}" style="font-size:13px"><span>${l}</span><span class="mono">${v}</span></div>`;
    return `<div class="card pad">
      <div class="row" style="gap:12px;margin-bottom:8px">
        <div class="avatar">${esc(e.name.split(" ").map((x) => x[0]).join("").slice(0, 2))}</div>
        <div style="flex:1"><div class="bold">${esc(e.name)}</div><div class="small muted">Açar: ${esc(e.key_number ?? "—")}</div></div>
        ${st ? `<span class="badge ok">Təsdiqlənib</span>` : e.expenses_pending ? `<span class="badge warn">${e.expenses_pending} xərc gözləyir</span>` : ""}
      </div>
      ${line("Satış", `${fmtNum(e.sales_liters, 3)} L · ${fmtMoney(e.sales_amount)}`)}
      ${line("− Kart (POS)", fmtMoney(e.card))}${line("− Talon", fmtMoney(e.coupon))}${line("− Nisyə", fmtMoney(e.credit))}
      ${line("= Nağd satış", fmtMoney(e.cash_sales))}
      ${line("− Təsdiqlənmiş xərclər", fmtMoney(e.expenses))}
      <div class="kv bold" style="font-size:15px;color:var(--text);border-top:1px solid var(--border);padding-top:6px;margin-top:6px"><span>Təhvil verməli</span><span class="mono">${fmtMoney(st ? st.due_amount : e.due)}</span></div>
      ${st ? `${line("Təhvil verilib", fmtMoney(st.handed_amount))}
        <div class="kv bold" style="font-size:15px;color:${isZero(st.diff_amount) ? "var(--ok)" : isNeg(st.diff_amount) ? "var(--err)" : "var(--warn)"}">
          <span>${isZero(st.diff_amount) ? "Fərq yoxdur" : isNeg(st.diff_amount) ? "Kəsir" : "Artıq"}</span><span class="mono">${fmtMoney(st.diff_amount)}</span></div>
        ${st.explanation ? `<div class="small muted">İzahat: ${esc(st.explanation)}</div>` : ""}
        <div class="small faint">${fmtDateTime(st.confirmed_at)}</div>` : ""}
      ${pays.length || exps.length ? `<details style="margin-top:8px"><summary>Ödənişlər və xərclər (${pays.length + exps.length})</summary>
        ${pays.map((p) => `<div class="kv" style="font-size:12px;${p.voided ? "text-decoration:line-through;opacity:.6" : ""}">
          <span>${PAY_KIND[p.kind]}${PAY_SOURCE[p.source] ? ` <b>(${PAY_SOURCE[p.source]})</b>` : ""}${p.customer ? " · " + esc(p.customer) : ""}${p.reference ? " · " + esc(p.reference) : ""}${p.liters ? " · " + fmtNum(p.liters, 2) + " L" : ""}${p.source === "MANUAL" && p.plate ? " · " + esc(p.plate) : ""}${p.driver_name ? " · " + esc(p.driver_name) : ""} · ${fmtDateTime(p.taken_at ?? p.created_at)}${p.voided ? " · ləğv: " + esc(p.void_reason) : ""}</span>
          <span class="mono">${fmtMoney(p.amount)} ${!p.voided && !st && !p.invoiced ? `<button class="link" data-void="${p.id}">ləğv et</button>` : ""}</span></div>`).join("")}
        ${exps.map((x) => `<div class="kv" style="font-size:12px;${x.status === "REJECTED" ? "text-decoration:line-through;opacity:.6" : ""}">
          <span>${x.purpose === "HANDOVER" ? "" : "Xərc · "}${esc(x.category)}${x.note ? " · " + esc(x.note) : ""} · <b>${{ PENDING: "gözləyir", APPROVED: "təsdiqlənib", REJECTED: "rədd" }[x.status]}</b>
            <span class="faint"> · yazıb: ${esc(x.created_by ?? "—")} ${fmtDateTime(x.created_at)}${x.decided_by ? ` · ${x.status === "REJECTED" ? "rədd edib" : "təsdiqləyib"}: ${esc(x.decided_by)} ${fmtDateTime(x.decided_at)}` : ""}</span></span>
          <span class="mono">${fmtMoney(x.amount)} ${x.status === "PENDING" && d.can_approve && !st ? `<button class="link" data-exp="${x.id}" data-ok="1">təsdiqlə</button> <button class="link muted" data-exp="${x.id}" data-ok="0">rədd et</button>` : ""}
            ${x.status !== "PENDING" && d.can_approve && !st ? `<button class="link muted" data-exp="${x.id}" data-ok="${x.status === "APPROVED" ? "0" : "1"}">${x.status === "APPROVED" ? "ləğv et" : "təsdiqlə"}</button>` : ""}</span></div>`).join("")}
      </details>` : ""}
      ${st ? (d.can_approve ? `<div class="row" style="margin-top:10px"><button class="btn ghost sm" data-cancel="${st.id}">Hesablaşmanı ləğv et</button></div>` : "")
        : `<div class="row" style="margin-top:10px">
          <button class="btn ghost sm" data-pay="CARD" data-emp="${e.employee_id}">+ Kart</button>
          <button class="btn ghost sm" data-pay="COUPON" data-emp="${e.employee_id}">+ Talon</button>
          <button class="btn ghost sm" data-pay="CREDIT" data-emp="${e.employee_id}">+ Nisyə</button>
          <button class="btn ghost sm" data-expense="${e.employee_id}">+ Xərc / təhvil</button>
          ${closed ? `<button class="btn success sm" data-confirm="${e.employee_id}">Təhvil al və təsdiqlə</button>` : ""}
        </div>`}
    </div>`;
  }

  const reload = () => detail(root, ctx, shiftId);

  function bind() {
    $("#add-emp", root).onchange = (ev) => { if (ev.target.value) { gridEmps.add(ev.target.value); draw(); } };
    $("#save-ks", root).onclick = (ev) => busy(ev.currentTarget, async () => {
      const rows = [...root.querySelectorAll("[data-ks]:not([disabled])")].map((i) => {
        const [period_id, employee_id, fuel_type_id] = i.dataset.ks.split("|");
        return { period_id, employee_id, fuel_type_id, liters: i.value.trim() };
      }).filter((r) => r.liters !== "" || ks.has(`${r.period_id}|${r.employee_id}|${r.fuel_type_id}`));
      try { await rpc("api_key_sales_save", { p_shift: shiftId, p_rows: rows }); toast("Açar satışları yadda saxlanıldı"); reload(); }
      catch (e) { $("#ks-msg", root).innerHTML = notice("error", e.message); }
    });
    $("#from-meter", root)?.addEventListener("click", (ev) => {
      if (!confirm("Növbənin bütün sayğac satışı bu işçinin adına yazılsın?")) return;
      busy(ev.currentTarget, async () => {
        try { await rpc("api_key_sales_from_meters", { p_shift: shiftId, p_employee: d.employees[0].employee_id }); toast("Yazıldı"); reload(); }
        catch (e) { $("#ks-msg", root).innerHTML = notice("error", e.message); }
      });
    });
    $("#imp", root).onclick = () => importDialog(d, shiftId, reload);
    root.querySelectorAll("[data-pay]").forEach((b) => b.onclick = () => payDialog(d, shiftId, b.dataset.emp, b.dataset.pay, reload));
    root.querySelectorAll("[data-expense]").forEach((b) => b.onclick = () => expenseDialog(d, shiftId, b.dataset.expense, reload));
    root.querySelectorAll("[data-confirm]").forEach((b) => b.onclick = () => confirmDialog(d, shiftId, d.employees.find((e) => e.employee_id === b.dataset.confirm), reload));
    root.querySelectorAll("[data-void]").forEach((b) => b.onclick = () => {
      const reason = prompt("Ləğv səbəbi:"); if (!reason) return;
      rpc("api_payment_void", { p_id: b.dataset.void, p_reason: reason }).then(() => { toast("Ləğv edildi"); reload(); }, (e) => toast(e.message, "error"));
    });
    root.querySelectorAll("[data-exp]").forEach((b) => b.onclick = () =>
      rpc("api_expense_decide", { p_id: b.dataset.exp, p_approve: b.dataset.ok === "1" }).then(() => { toast(b.dataset.ok === "1" ? "Xərc təsdiqləndi" : "Xərc rədd edildi"); reload(); }, (e) => toast(e.message, "error")));
    root.querySelectorAll("[data-cancel]").forEach((b) => b.onclick = () => {
      const reason = prompt("Hesablaşma niyə ləğv edilir? (səbəb audit jurnalına yazılır)"); if (!reason) return;
      rpc("api_settlement_cancel", { p_id: b.dataset.cancel, p_reason: reason }).then(() => { toast("Hesablaşma ləğv edildi"); reload(); }, (e) => toast(e.message, "error"));
    });
  }
  draw();
}

const trim = (s) => { s = s ?? ""; return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s; };
const localNow = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Baku", dateStyle: "short", timeStyle: "short" }).format(new Date()).replace(" ", "T");

function formModal(title, html, submit, onMount) {
  openModal(title, `<form id="f">${html}<div id="fmsg"></div><button class="btn block">Yadda saxla</button></form>`, {
    onMount: (body, close) => {
      const f = $("#f", body);
      onMount?.(f, body);
      f.onsubmit = (e) => {
        e.preventDefault();
        busy(f.querySelector("button[class~=block]"), async () => {
          try { await submit(formData(f), body); close(); } catch (err) { $("#fmsg", body).innerHTML = notice("error", err.message); }
        });
      };
    },
  });
}

function payDialog(d, shiftId, empId, kind, done) {
  const emp = d.employees.find((e) => e.employee_id === empId);
  const periods = d.periods ?? [];
  const lastP = periods[periods.length - 1];
  const fuels = new Map(); periods.forEach((p) => (p.fuels ?? []).forEach((f) => fuels.set(f.fuel_type_id, f.fuel_name)));
  const byLiters = kind !== "CARD";
  formModal(`${PAY_KIND[kind]} — ${emp.name}`, `
    ${kind !== "CARD" ? `
      <label class="field"><span class="label">Müştəri</span><select class="input" name="customer_id" id="cust" required>
        <option value="">— seçin —</option>${d.customers.filter((c) => (kind === "COUPON" ? c.is_coupon : c.is_credit) !== false).map((c) => `<option value="${c.id}">${esc(c.name)}${c.voen ? " · " + esc(c.voen) : ""}</option>`).join("")}
        <option value="__new">+ Yeni müştəri</option></select></label>
      <div id="newc" class="hidden form-grid">
        <label class="field"><span class="label">Müştərinin adı</span><input class="input" name="new_name"></label>
        <label class="field"><span class="label">VÖEN (istəyə görə)</span><input class="input mono" name="new_voen" inputmode="numeric"></label>
      </div>
      <div class="seg" role="tablist" style="margin:4px 0 10px">
        <label><input type="radio" name="mode" value="L" checked> Litrlə (məbləğ avtomatik)</label>
        <label><input type="radio" name="mode" value="A"> Yalnız məbləğ</label>
      </div>
      <div id="lbox" class="form-grid">
        <label class="field"><span class="label">Yanacaq</span><select class="input" name="fuel_type_id">${[...fuels].map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join("")}</select></label>
        <label class="field"><span class="label">Litr</span><input class="input num mono" name="liters" inputmode="decimal" placeholder="məs. 20"></label>
        ${periods.length > 1 ? `<label class="field" style="grid-column:1/-1"><span class="label">Hansı qiymətlə (satış dövrü)</span><select class="input" name="period_id">
          ${periods.map((p) => `<option value="${p.id}" ${p.id === lastP?.id ? "selected" : ""}>Dövr #${p.seq} · ${fmtDateTime(p.started_at)} – ${p.ended_at ? fmtDateTime(p.ended_at) : "indi"}</option>`).join("")}</select></label>` : ""}
      </div>` : ""}
    <label class="field ${byLiters ? "hidden" : ""}" id="abox"><span class="label">Məbləğ (₼)</span><input class="input num mono" name="amount" inputmode="decimal" ${byLiters ? "" : "required"}></label>
    <div class="kv bold" id="sum" style="font-size:16px;color:var(--text)"></div>
    ${kind !== "CARD" ? `
      <div class="form-grid">
        <label class="field"><span class="label">Götürmə vaxtı</span><input class="input" type="datetime-local" name="taken_at" value="${localNow()}"></label>
        <label class="field"><span class="label">Maşın nömrəsi</span><input class="input mono" name="plate" placeholder="10-AB-123" autocapitalize="characters"></label>
        <label class="field"><span class="label">Sürücünün adı</span><input class="input" name="driver_name"></label>
        <label class="field"><span class="label">${kind === "COUPON" ? "Talon nömrəsi" : "Sənəd nömrəsi"} (istəyə görə)</span><input class="input" name="reference"></label>
      </div>` : `<label class="field"><span class="label">POS çek nömrəsi (istəyə görə)</span><input class="input" name="reference"></label>`}
    <label class="field"><span class="label">Qeyd</span><input class="input" name="note"></label>
    ${kind === "CREDIT" ? notice("info", "Nisyə işçinin nağd təhvilindən çıxılır və müştərinin hesabına borc kimi yazılır. Ay sonu müştəri səhifəsində satış qaiməsinə düşür.") : ""}`,
    async (v, body) => {
      let customer = v.customer_id;
      if (customer === "__new") {
        customer = await rpc("api_customer_save", { p_data: { name: v.new_name, voen: v.new_voen, is_coupon: kind === "COUPON", is_credit: kind === "CREDIT" } });
        $("#cust", body).insertAdjacentHTML("afterbegin", `<option value="${customer}">${esc(v.new_name)}</option>`); $("#cust", body).value = customer;
      }
      const lit = kind !== "CARD" && v.mode === "L";
      const data = {
        employee_id: empId, kind, customer_id: customer || null, reference: v.reference, note: v.note,
        amount: lit ? null : v.amount, fuel_type_id: lit ? v.fuel_type_id : null, liters: lit ? v.liters : null, period_id: lit ? (v.period_id || null) : null,
        plate: v.plate, driver_name: v.driver_name, taken_at: v.taken_at ? v.taken_at + ":00+04:00" : null };
      // nisyədə müştərinin borc limiti keçilirsə — rəhbər yerində təsdiqləyir
      await withLimit({ can: (p) => p === "customer.limit_override" && d.can_override },
        (approval) => rpc("api_payment_save", { p_shift: shiftId, p_data: { ...data, approval } }));
      toast("Yazıldı"); done();
    },
    (f, body) => {
      const cust = $("#cust", body);
      cust?.addEventListener("change", () => $("#newc", body).classList.toggle("hidden", cust.value !== "__new"));
      if (kind === "CARD") return;
      const price = () => {
        const pid = f.period_id?.value ?? lastP?.id;
        return (periods.find((p) => p.id === pid)?.fuels ?? []).find((x) => x.fuel_type_id === f.fuel_type_id.value)?.price;
      };
      const upd = () => {
        const lit = f.mode.value === "L";
        $("#lbox", body).classList.toggle("hidden", !lit); $("#abox", body).classList.toggle("hidden", lit);
        f.amount.required = !lit; f.liters.required = lit;
        const p = price(), amt = lit ? mul(f.liters.value, p, 2) : null;
        $("#sum", body).innerHTML = lit ? (p ? `<span>${fmtPrice(p)} / L</span><span class="mono">${amt ? fmtMoney(amt) : "—"}</span>` : `<span style="color:var(--err)">Bu yanacaq həmin dövrdə satılmayıb</span>`) : "";
      };
      f.addEventListener("input", upd); f.addEventListener("change", upd); upd();
    });
}

// Növbə xərci — təyinat üzrə. Hamısı işçinin təhvil məbləğindən çıxılır; hesablaşma təsdiqlənəndə hər biri Xəzinəyə öz təyinatı ilə düşür.
const EXP_PURPOSE = [
  ["CATEGORY", "Xərc (kateqoriya üzrə)"], ["ADVANCE", "İşçiyə avans"], ["CUSTOMER", "Müştəriyə ödəniş"],
  ["SUPPLIER", "Təchizatçıya ödəniş"], ["HANDOVER", "Kassaya təhvil verildi"],
];
const EXP_HINT = {
  CATEGORY: "Xəzinədə seçilmiş xərc kateqoriyası (kommunal, təmir ...) üzrə görünür.",
  ADVANCE: "Məbləğ seçilən işçinin hesabına avans kimi yazılır və ay sonu maaş hesablamasında tutulma kimi görünür.",
  CUSTOMER: "Müştəriyə verilən pul — müştərinin balansı bu qədər azalır (borcu artır / avansı azalır).",
  SUPPLIER: "Kassadan təchizatçıya ödəniş — təchizatçının əsas borcu bu qədər azalır.",
  HANDOVER: "Növbə ərzində əsas kassaya verilən nağd pul — işçinin təhvil məbləğindən çıxılır, kassaya gəlir kimi yazılır.",
};
function expenseDialog(d, shiftId, empId, done) {
  const emp = d.employees.find((e) => e.employee_id === empId);
  const others = (d.station_employees ?? []).filter((e) => e.id !== empId);
  formModal(`Xərc / təhvil — ${emp.name}`, `
    <label class="field"><span class="label">Təyinat</span><select class="input" name="purpose" id="purp">${EXP_PURPOSE.map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></label>
    <div class="small muted" id="phint" style="margin:-4px 0 10px"></div>
    <label class="field" data-p="CATEGORY"><span class="label">Kateqoriya</span><select class="input" name="fin_category_id">${d.categories.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></label>
    <label class="field" data-p="ADVANCE"><span class="label">Avans verilən işçi</span><select class="input" name="target_employee_id"><option value="">— seçin —</option>${others.map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join("")}</select></label>
    <label class="field" data-p="CUSTOMER"><span class="label">Müştəri</span><select class="input" name="customer_id"><option value="">— seçin —</option>${d.customers.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></label>
    <label class="field" data-p="SUPPLIER"><span class="label">Təchizatçı</span><select class="input" name="supplier_id"><option value="">— seçin —</option>${(d.suppliers ?? []).map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></label>
    <label class="field"><span class="label">Məbləğ (₼)</span><input class="input num mono" name="amount" inputmode="decimal" required></label>
    <label class="field"><span class="label">İzah</span><input class="input" name="note" placeholder="Məs.: işıq pulu, avans — 15 dekabr"></label>
    ${notice("info", "Səlahiyyətli şəxs təsdiqləyəndən sonra hesablaşmaya düşür. Kim, nə vaxt yazdığı və təsdiqlədiyi saxlanılır.")}`,
    async (v) => {
      const data = { employee_id: empId, purpose: v.purpose, amount: v.amount, note: v.note };
      if (v.purpose === "CATEGORY") data.fin_category_id = v.fin_category_id;
      if (v.purpose === "ADVANCE") data.target_employee_id = v.target_employee_id;
      if (v.purpose === "CUSTOMER") data.customer_id = v.customer_id;
      if (v.purpose === "SUPPLIER") data.supplier_id = v.supplier_id;
      await rpc("api_expense_save", { p_shift: shiftId, p_data: data });
      toast(v.purpose === "HANDOVER" ? "Kassaya təhvil yazıldı (təsdiq gözləyir)" : "Xərc yazıldı (təsdiq gözləyir)"); done();
    },
    (f, body) => {
      const sync = () => {
        const p = f.purpose.value;
        body.querySelectorAll("[data-p]").forEach((el) => {
          const on = el.dataset.p === p; el.classList.toggle("hidden", !on);
          const sel = el.querySelector("select"); if (sel) sel.required = on;
        });
        $("#phint", body).textContent = EXP_HINT[p];
      };
      f.purpose.addEventListener("change", sync); sync();
    });
}

function confirmDialog(d, shiftId, e, done) {
  const reconBad = !isZero(d.totals.diff_liters);
  formModal(`Təhvil — ${e.name}`, `
    <div class="kv bold" style="font-size:16px;color:var(--text)"><span>Təhvil verməli</span><span class="mono">${fmtMoney(e.due)}</span></div>
    <label class="field"><span class="label">Faktiki təhvil verilən məbləğ (₼)</span><input class="input num mono" name="handed" id="handed" inputmode="decimal" required style="font-size:18px"></label>
    <div id="diff" class="kv bold" style="font-size:15px"></div>
    ${reconBad ? notice("warn", `Açar satışları sayğacla üst-üstə düşmür (${fmtNum(d.totals.diff_liters, 3)} L). İzahat məcburidir.`) : ""}
    <label class="field"><span class="label">Səbəb / izahat (fərq varsa məcburi)</span><input class="input" name="explanation"></label>
    ${notice("info", "Təsdiqdən sonra bu işçinin növbə məlumatları kilidlənir. Fərq işçinin hesabına yazılır və heç vaxt avtomatik silinmir. Təhvil alınan nağd pul avtomatik Kassaya, kart (POS) ödənişləri «POS — banka düşməmiş» hesabına yazılır.")}`,
    async (v) => {
      const r = await rpc("api_settlement_confirm", { p_shift: shiftId, p_employee: e.employee_id, p_handed: v.handed, p_explanation: v.explanation });
      toast(isZero(r.diff) ? "Təsdiqləndi. Fərq yoxdur." : `Təsdiqləndi. ${isNeg(r.diff) ? "Kəsir" : "Artıq"}: ${fmtMoney(r.diff)}`); done();
    });
  const h = document.getElementById("handed"), out = document.getElementById("diff");
  h.oninput = () => {
    const diff = subtract(h.value, e.due, 2); // yalnız göstərmək üçün; əsl hesab bazada aparılır
    if (diff === null) { out.innerHTML = ""; return; }
    out.style.color = isZero(diff) ? "var(--ok)" : isNeg(diff) ? "var(--err)" : "var(--warn)";
    out.innerHTML = `<span>${isZero(diff) ? "Fərq yoxdur" : isNeg(diff) ? "Kəsir" : "Artıq"}</span><span class="mono">${fmtMoney(diff)}</span>`;
  };
}

// ── Excel / CSV importu: sütunları istifadəçi seçir (FuelSis hesabatının formatı fərqli ola bilər) ──
function importDialog(d, shiftId, done) {
  let rows = [];
  openModal("Açar satışlarının importu", `
    <div class="stack">
      ${notice("info", "FuelSis və ya başqa proqramdan çıxarılan Excel (.xlsx, .xls) və ya CSV faylını seçin. Hər sətirdə açar nömrəsi, yanacaq və litr olmalıdır. Vaxt sütunu varsa, satış avtomatik düzgün dövrə düşür.")}
      <input type="file" class="input" id="file" accept=".xlsx,.xls,.csv">
      <div id="map"></div><div id="imsg"></div>
    </div>`, {
    wide: true,
    onMount: (body, close) => {
      $("#file", body).onchange = async (ev) => {
        const file = ev.target.files[0]; if (!file) return;
        $("#imsg", body).innerHTML = "";
        try {
          await loadScript("js/vendor/xlsx.mini.min.js");
          let wb;
          if (/\.csv$/i.test(file.name)) {
            // CSV mətn kimi oxunur: əvvəl UTF-8, alınmasa Windows-1254 (Azərbaycan/Türk Windows kodlaşdırması)
            const buf = await file.arrayBuffer();
            let text = new TextDecoder("utf-8").decode(buf);
            if (text.includes("�")) text = new TextDecoder("windows-1254").decode(buf);
            wb = window.XLSX.read(text.replace(/^﻿/, ""), { type: "string", cellDates: true, raw: true });
          } else {
            wb = window.XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
          }
          rows = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: "" }).filter((r) => r.some((c) => c !== ""));
        } catch (e) { $("#imsg", body).innerHTML = notice("error", "Fayl oxunmadı: " + e.message); return; }
        if (rows.length < 2) { $("#imsg", body).innerHTML = notice("error", "Faylda məlumat yoxdur"); return; }
        const head = rows[0].map((h, i) => String(h || `Sütun ${i + 1}`));
        const saved = JSON.parse(localStorage.getItem("ydm_import_map") || "{}");
        const guess = (re, key) => saved[key] && head.includes(saved[key]) ? head.indexOf(saved[key]) : head.findIndex((h) => re.test(h));
        const sel = (name, label, idx, optional) => `<label class="field"><span class="label">${label}</span><select class="input" name="${name}">
          ${optional ? `<option value="-1">— yoxdur —</option>` : ""}${head.map((h, i) => `<option value="${i}" ${i === idx ? "selected" : ""}>${esc(h)}</option>`).join("")}</select></label>`;
        $("#map", body).innerHTML = `
          <form id="mf" class="stack">
            <div class="grid g4">
              ${sel("key", "Açar nömrəsi sütunu", guess(/açar|acar|key|kart|card|tag/i, "key"))}
              ${sel("fuel", "Yanacaq sütunu", guess(/yanacaq|fuel|məhsul|mehsul|product|növ/i, "fuel"))}
              ${sel("liters", "Litr sütunu", guess(/litr|liter|litre|həcm|hecm|volume|miqdar/i, "liters"))}
              ${sel("at", "Vaxt sütunu (istəyə görə)", guess(/tarix|vaxt|saat|date|time/i, "at"), true)}
            </div>
            <label class="field"><span class="label">Vaxt sütunu yoxdursa, bütün sətirlər bu dövrə yazılsın</span><select class="input" name="period">
              ${d.periods.map((p) => `<option value="${p.id}">Dövr #${p.seq} · ${fmtDateTime(p.started_at)} – ${fmtDateTime(p.ended_at)}</option>`).join("")}</select></label>
            <div class="small muted">Fayldakı ilk sətirlər (${rows.length - 1} sətir):</div>
            <div class="table-wrap"><table class="tbl"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
              <tbody>${rows.slice(1, 6).map((r) => `<tr>${head.map((_, i) => `<td>${esc(cellText(r[i]))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
            <button class="btn">İmport et</button>
          </form>`;
        $("#mf", body).onsubmit = (e) => {
          e.preventDefault();
          const m = formData(e.target), ix = (k) => Number(m[k]);
          localStorage.setItem("ydm_import_map", JSON.stringify({ key: head[ix("key")], fuel: head[ix("fuel")], liters: head[ix("liters")], at: ix("at") >= 0 ? head[ix("at")] : "" }));
          const data = rows.slice(1).map((r) => ({
            key: cellText(r[ix("key")]).trim(), fuel: cellText(r[ix("fuel")]).trim(), liters: cellText(r[ix("liters")]).trim(),
            at: ix("at") >= 0 ? toIso(r[ix("at")]) : null,
          })).filter((r) => r.key || r.liters);
          busy(e.submitter, async () => {
            try {
              const res = await rpc("api_key_sales_import", { p_shift: shiftId, p_rows: data, p_default_period: m.period });
              if (res.errors.length) {
                $("#imsg", body).innerHTML = notice("error", `Heç nə yazılmadı — ${res.errors.length} sətirdə xəta var. Düzəldib yenidən cəhd edin:`) +
                  `<div class="small" style="max-height:200px;overflow:auto;margin-top:6px">${res.errors.map((x) => `<div>Sətir ${x.row + 1}: ${esc(x.error)}</div>`).join("")}</div>`;
                return;
              }
              close(); toast(`${res.rows} sətir import edildi`); done();
            } catch (err) { $("#imsg", body).innerHTML = notice("error", err.message); }
          });
        };
      };
    },
  });
}

function cellText(v) {
  if (v instanceof Date) return fmtDateTime(v);
  return String(v ?? "");
}
/** Excel tarixini və "10.12.2026 09:15" mətnini ISO-ya çevirir (Bakı vaxtı) */
function toIso(v) {
  if (v instanceof Date) {
    // SheetJS tarixi brauzerin yerli vaxtı kimi verir; komponentləri Bakı vaxtı kimi oxuyuruq
    const p = (n) => String(n).padStart(2, "0");
    return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}T${p(v.getHours())}:${p(v.getMinutes())}:${p(v.getSeconds())}+04:00`;
  }
  const s = String(v ?? "").trim(); if (!s) return null;
  let m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}T${m[4].padStart(2, "0")}:${m[5]}:${m[6] ?? "00"}+04:00`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}T${m[4].padStart(2, "0")}:${m[5]}:${m[6] ?? "00"}+04:00`;
  return s;
}
