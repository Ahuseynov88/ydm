// ALIŞ QAİMƏLƏRİ (yanacaq qəbulu) və TƏCHİZATÇILAR.
// Qaralama → Təsdiq (yanacaq çənə daxil olur, təchizatçıya borc yaranır) → Ləğv (səbəblə, tarixçədə qalır).
// Qiymət ƏDV-li olanda bölgü satış qaiməsi ilə eynidir: yol vergisi = litr × dərəcə, əsas = (cəmi − yol vergisi) / (1 + ƏDV).
import { rpc } from "../api.js";
import { esc, notice, badge, emptyBox, openModal, toast, busy, icon, $, formData } from "../ui.js";
import { canDelete, askDelete } from "../actions.js";
import { fmtNum, fmtMoney, fmtPrice, fmtDateTime, mul, div, add, subtract } from "../format.js";

let tab = "invoices";
let status = "";
const STATUS = { DRAFT: ["Qaralama", "warn"], POSTED: ["Təsdiqlənib", "ok"], CANCELLED: ["Ləğv edilib", "off"] };
const localNow = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Baku", dateStyle: "short", timeStyle: "short" }).format(new Date()).replace(" ", "T");
const toLocal = (iso) => (iso ? new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Baku", dateStyle: "short", timeStyle: "short" }).format(new Date(iso)).replace(" ", "T") : "");
const toIso = (local) => (local ? local + ":00+04:00" : "");

export async function render(root, ctx, path) {
  const id = path.split("/")[2];
  if (id) return editor(root, ctx, id === "yeni" ? null : id);
  root.innerHTML = `
    <div class="page-head"><div><h1>Alış qaimələri</h1><p>${esc(ctx.station.name)} · yanacaq qəbulu və təchizatçı borcları</p></div>
      ${tab === "invoices" ? `<a class="btn" href="#/qaimeler/yeni">${icon("plus", "ic sm")} Yeni qaimə</a>` : ""}</div>
    <div class="tabs">
      <button class="btn ${tab === "invoices" ? "" : "ghost"}" data-tab="invoices">Qaimələr</button>
      <button class="btn ${tab === "suppliers" ? "" : "ghost"}" data-tab="suppliers">Təchizatçılar</button>
    </div>
    <div id="body"><div class="spinner">Yüklənir…</div></div>`;
  root.querySelectorAll("[data-tab]").forEach((b) => b.onclick = () => { tab = b.dataset.tab; render(root, ctx, path); });
  return tab === "invoices" ? invoices($("#body", root), ctx, root, path) : suppliers($("#body", root), ctx, root, path);
}

async function invoices(body, ctx, root, path) {
  const d = await rpc("api_purchases", { p_station: ctx.station.id, p_status: status || null });
  const posted = d.rows.filter((r) => r.status === "POSTED");
  body.innerHTML = `
    <div class="row" style="margin-bottom:16px">
      <select class="input" id="st" style="max-width:200px"><option value="">Bütün statuslar</option>
        ${Object.entries(STATUS).map(([k, [l]]) => `<option value="${k}" ${status === k ? "selected" : ""}>${l}</option>`).join("")}</select>
      <span class="small muted">Təsdiqlənmiş: ${posted.length} qaimə · ${fmtNum(add(posted.map((r) => r.liters_actual), 3), 0)} L · ${fmtMoney(add(posted.map((r) => r.total), 2))}</span>
    </div>
    ${!d.rows.length ? emptyBox("Qaimə yoxdur.") : `<div class="card"><div class="table-wrap"><table class="tbl" style="min-width:940px">
      <thead><tr><th>Tarix və saat</th><th>Nömrə</th><th>Təchizatçı</th><th>Yanacaq</th><th class="num">Qaimə L</th><th class="num">Faktiki L</th><th class="num">Yol vergisi</th><th class="num">ƏDV</th><th class="num">Cəmi</th><th>Status</th></tr></thead>
      <tbody>${d.rows.map((r) => `<tr class="click-row" data-id="${r.id}" style="cursor:pointer">
        <td style="white-space:nowrap">${fmtDateTime(r.invoice_at)}</td><td class="mono">${esc(r.number)}</td><td>${esc(r.supplier)}</td><td>${esc(r.fuels ?? "")}</td>
        <td class="num mono">${fmtNum(r.liters_doc, 3)}</td>
        <td class="num mono" style="${r.liters_doc !== r.liters_actual ? "color:var(--warn)" : ""}">${fmtNum(r.liters_actual, 3)}</td>
        <td class="num mono">${fmtNum(r.road_tax ?? 0, 2)}</td><td class="num mono">${fmtNum(r.vat, 2)}</td><td class="num mono bold">${fmtNum(r.total, 2)}</td>
        <td><span class="badge ${STATUS[r.status][1]}">${STATUS[r.status][0]}</span></td></tr>`).join("")}</tbody>
    </table></div></div>`}`;
  $("#st", body).onchange = (e) => { status = e.target.value; render(root, ctx, path); };
  body.querySelectorAll("[data-id]").forEach((tr) => tr.onclick = () => ctx.go(`/qaimeler/${tr.dataset.id}`));
}

async function suppliers(body, ctx, root, path) {
  const list = await rpc("api_suppliers");
  body.innerHTML = `
    <button class="btn" id="new">${icon("plus", "ic sm")} Təchizatçı</button>
    ${!list.length ? `<div style="margin-top:16px">${emptyBox("Təchizatçı yoxdur.")}</div>` : `<div class="grid g3" style="margin-top:16px">${list.map((s) => `
      <button class="card pad click ${s.active ? "" : "dim"}" data-id="${s.id}">
        <div class="row"><span class="bold" style="flex:1">${esc(s.name)}</span>${badge(s.active)}</div>
        <div class="small muted">VÖEN: ${esc(s.voen ?? "—")}${s.contract_no ? " · Müqavilə: " + esc(s.contract_no) : ""}</div>
        <div class="small muted">${esc(s.phone ?? "")}</div>
        <div class="kv" style="margin-top:8px"><span>Təsdiqlənmiş qaimə</span><span class="mono">${s.invoice_count}</span></div>
        <div class="kv"><span>Alınmış yanacaq</span><span class="mono">${fmtNum(s.liters_total, 0)} L</span></div>
        <div class="kv" style="color:var(--text)"><span>Qaimələrin cəmi</span><span class="mono bold">${fmtMoney(s.invoiced_total)}</span></div>
      </button>`).join("")}</div>`}`;
  const edit = (s) => openModal(s ? s.name : "Yeni təchizatçı", `
    <form id="f">
      <label class="field"><span class="label">Ad</span><input class="input" name="name" value="${esc(s?.name ?? "")}" required></label>
      <div class="form-grid">
        <label class="field"><span class="label">VÖEN</span><input class="input mono" name="voen" inputmode="numeric" value="${esc(s?.voen ?? "")}"></label>
        <label class="field"><span class="label">Müqavilə nömrəsi</span><input class="input" name="contract_no" value="${esc(s?.contract_no ?? "")}"></label>
      </div>
      <label class="field"><span class="label">Telefon</span><input class="input" name="phone" value="${esc(s?.phone ?? "")}"></label>
      <label class="field"><span class="label">Ünvan</span><input class="input" name="address" value="${esc(s?.address ?? "")}"></label>
      <div id="fmsg"></div>
      <button class="btn block">Yadda saxla</button>
      ${s ? `<button type="button" class="btn ghost block" id="tog">${s.active ? "Deaktiv et" : "Aktiv et"}</button>` : ""}
      ${s && canDelete() ? `<button type="button" class="btn ghost block" id="del">Sil</button>` : ""}
    </form>`, {
    onMount: (b, close) => {
      const f = $("#f", b);
      f.onsubmit = (e) => { e.preventDefault(); busy(f.querySelector(".btn.block"), async () => {
        try { await rpc("api_supplier_save", { p_id: s?.id ?? null, p_data: formData(f) }); close(); toast("Yadda saxlanıldı"); render(root, ctx, path); }
        catch (err) { $("#fmsg", b).innerHTML = notice("error", err.message); } }); };
      $("#del", b)?.addEventListener("click", async () => { if (await askDelete("supplier", s.id, s.name)) { close(); render(root, ctx, path); } });
      $("#tog", b)?.addEventListener("click", () => rpc("api_set_active", { p_entity: "supplier", p_id: s.id, p_active: !s.active })
        .then(() => { close(); render(root, ctx, path); }, (err) => ($("#fmsg", b).innerHTML = notice("error", err.message))));
    },
  });
  $("#new", body).onclick = () => edit(null);
  body.querySelectorAll("[data-id]").forEach((b) => b.onclick = () => edit(list.find((x) => x.id === b.dataset.id)));
}

// ── Qaimə redaktoru / baxışı ──
async function editor(root, ctx, id) {
  const d = await rpc("api_purchase", { p_station: ctx.station.id, p_id: id });
  const inv = d.invoice;
  if (id && !inv) { root.innerHTML = notice("error", "Qaimə tapılmadı"); return; }
  const ro = inv && inv.status !== "DRAFT";
  const newLine = (fuel) => ({ fuel_type_id: fuel, tank_id: "", liters_doc: "", liters_actual: "", unit_price: "", vat_rate: d.vat_rate, road_tax_rate: d.road_tax_rate, density: "", temperature: "" });
  const lines = inv ? inv.lines.map((l) => ({ ...l })) : [newLine(d.fuels[0]?.id ?? "")];
  let incl = inv ? inv.price_includes_vat : true;

  const blank = (v) => v === undefined || v === null || String(v).trim() === "";
  const lineCalc = (l) => {
    const rate = blank(l.vat_rate) ? d.vat_rate : l.vat_rate;
    if (incl) {
      const rr = blank(l.road_tax_rate) ? d.road_tax_rate : l.road_tax_rate;
      const tot = mul(l.liters_doc, l.unit_price, 2); const rt = mul(l.liters_doc, rr, 2);
      if (tot === null || rt === null) return { rt, net: null, vat: null, tot };
      const after = subtract(tot, rt, 2); const net = div(after, add([1, rate], 4), 2);
      return { rt, net, vat: net === null ? null : subtract(after, net, 2), tot };
    }
    const net = mul(l.liters_doc, l.unit_price, 2); const vat = net === null ? null : mul(net, rate, 2);
    return { rt: "0", net, vat, tot: vat === null ? null : add([net, vat], 2) };
  };
  const tanksFor = (fuel) => d.tanks.filter((t) => t.fuel_type_id === fuel);
  lines.forEach((l) => { if (!l.tank_id) l.tank_id = tanksFor(l.fuel_type_id)[0]?.id ?? ""; });
  const num = (v, dp) => (v === null ? "—" : fmtNum(v, dp));

  const draw = () => {
    const calc = lines.map(lineCalc);
    const sum = (k) => add(calc.map((c) => c[k] ?? 0), 2);
    const tot = { rt: sum("rt"), net: sum("net"), vat: sum("vat"), tot: sum("tot") };
    root.innerHTML = `
    <div class="page-head"><div><h1>${inv ? `Qaimə ${esc(inv.number)}` : "Yeni alış qaiməsi"}</h1>
      <p>${inv ? `<span class="badge ${STATUS[inv.status][1]}">${STATUS[inv.status][0]}</span> · yaradıb: ${esc(inv.created_by_name ?? "")} ${fmtDateTime(inv.created_at)}
        ${inv.posted_at ? ` · təsdiqləyib: ${esc(inv.posted_by_name ?? "")} ${fmtDateTime(inv.posted_at)}` : ""}${inv.cancel_reason ? ` · ləğv səbəbi: ${esc(inv.cancel_reason)}` : ""}`
        : "Qaralama kimi saxlanılır; yanacaq çənə yalnız təsdiqdən sonra daxil olur"}</p></div>
      <a class="btn ghost" href="#/qaimeler">← Geri</a></div>
    <form id="inv" class="stack">
      <div class="card pad-l">
        <div class="grid g3">
          <label class="field"><span class="label">Təchizatçı</span><select class="input" name="supplier_id" ${ro ? "disabled" : ""} required>
            <option value="">— seçin —</option>${d.suppliers.map((s) => `<option value="${s.id}" ${s.id === inv?.supplier_id ? "selected" : ""}>${esc(s.name)}${s.voen ? " · " + esc(s.voen) : ""}</option>`).join("")}
            ${inv && !d.suppliers.some((s) => s.id === inv.supplier_id) ? `<option value="${inv.supplier_id}" selected>${esc(inv.supplier_name)}</option>` : ""}</select>
            ${d.suppliers.length ? "" : `<span class="hint">Əvvəlcə "Təchizatçılar" bölməsində əlavə edin</span>`}</label>
          <label class="field"><span class="label">Qaimə nömrəsi</span><input class="input mono" name="number" value="${esc(inv?.number ?? "")}" ${ro ? "disabled" : ""} required></label>
          <label class="field"><span class="label">Qaimənin tarixi və saatı</span><input class="input" type="datetime-local" name="invoice_at" value="${toLocal(inv?.invoice_at) || localNow()}" ${ro ? "disabled" : ""} required></label>
          <label class="field"><span class="label">Yanacağın qəbul vaxtı</span><input class="input" type="datetime-local" name="received_at" value="${toLocal(inv?.received_at) || (inv ? "" : localNow())}" ${ro ? "disabled" : ""}></label>
          <label class="field"><span class="label">Sürücü</span><input class="input" name="driver_name" value="${esc(inv?.driver_name ?? "")}" ${ro ? "disabled" : ""}></label>
          <label class="field"><span class="label">Maşının nömrəsi</span><input class="input mono" name="vehicle_plate" value="${esc(inv?.vehicle_plate ?? "")}" placeholder="10-AB-123" ${ro ? "disabled" : ""}></label>
        </div>
        <label class="row" style="margin-top:12px;gap:8px;cursor:pointer"><input type="checkbox" id="incl" ${incl ? "checked" : ""} ${ro ? "disabled" : ""}> Qiymət ƏDV daxildir</label>
      </div>
      <div class="card">
        <div class="table-wrap"><table class="tbl" style="min-width:${ro ? 1040 : 1220}px;white-space:nowrap">
          <thead><tr><th>Yanacaq</th><th>Çən</th><th class="num">Qaimə üzrə L</th><th class="num">Faktiki L</th><th class="num">Qiymət ${incl ? "(ƏDV-li)" : "(ƏDV-siz)"}</th>
            <th class="num">ƏDV</th><th class="num">Yol v. ₼/L</th><th class="num">Sıxlıq</th><th class="num">T °C</th><th class="num">Yol vergisi</th><th class="num">Əsas</th><th class="num">ƏDV ₼</th><th class="num">Cəmi</th><th></th></tr></thead>
          <tbody>${ro ? lines.map((l) => `<tr>
            <td>${esc(l.fuel_name)}</td><td>${esc(l.tank_name)}</td><td class="num mono">${fmtNum(l.liters_doc, 3)}</td>
            <td class="num mono" style="${l.liters_doc !== l.liters_actual ? "color:var(--warn)" : ""}">${fmtNum(l.liters_actual, 3)}</td>
            <td class="num mono">${fmtPrice(l.unit_price)}</td><td class="num mono">${fmtNum(Number(l.vat_rate) * 100, 0)}%</td>
            <td class="num mono">${fmtNum(l.road_tax_rate ?? 0, 2)}</td>
            <td class="num mono">${l.density ? fmtNum(l.density, 4) : "—"}</td><td class="num mono">${l.temperature ? fmtNum(l.temperature, 1) : "—"}</td>
            <td class="num mono">${fmtNum(l.road_tax ?? 0, 2)}</td><td class="num mono">${fmtNum(l.net_amount, 2)}</td><td class="num mono">${fmtNum(l.vat_amount, 2)}</td><td class="num mono bold">${fmtNum(l.total_amount, 2)}</td><td></td></tr>`).join("")
          : lines.map((l, i) => { const c = calc[i]; const tk = tanksFor(l.fuel_type_id); return `<tr>
            <td><select class="input" style="min-width:120px" data-l="${i}" data-k="fuel_type_id">${d.fuels.map((f) => `<option value="${f.id}" ${f.id === l.fuel_type_id ? "selected" : ""}>${esc(f.name)}</option>`).join("")}</select></td>
            <td><select class="input" style="min-width:190px" data-l="${i}" data-k="tank_id"><option value="">—</option>${tk.map((t) => `<option value="${t.id}" ${t.id === l.tank_id ? "selected" : ""}>${esc(t.name)} (boş ${fmtNum(Math.max(0, Number(t.capacity_l) - Number(t.balance)).toFixed(0), 0)} L)</option>`).join("")}</select></td>
            ${["liters_doc", "liters_actual", "unit_price", "vat_rate", "road_tax_rate", "density", "temperature"].map((k) => `<td><input class="input num mono" style="min-width:${k === "vat_rate" || k === "road_tax_rate" || k === "temperature" ? 70 : 100}px" inputmode="decimal"
              data-l="${i}" data-k="${k}" value="${esc(k === "road_tax_rate" && !incl ? "0" : trim(l[k]))}" ${k === "road_tax_rate" && !incl ? "disabled" : ""} ${k === "liters_actual" ? `placeholder="= qaimə"` : ""} aria-label="sətir ${i + 1} ${k}"></td>`).join("")}
            <td class="num mono" data-c="rt-${i}">${num(c.rt, 2)}</td><td class="num mono" data-c="net-${i}">${num(c.net, 2)}</td><td class="num mono" data-c="vat-${i}">${num(c.vat, 2)}</td><td class="num mono bold" data-c="tot-${i}">${num(c.tot, 2)}</td>
            <td>${lines.length > 1 ? `<button type="button" class="link muted" data-del="${i}">sil</button>` : ""}</td></tr>`; }).join("")}</tbody>
          <tfoot><tr><td colspan="9">Cəmi</td><td class="num mono" data-c="rt">${fmtNum(inv && ro ? inv.road_tax ?? 0 : tot.rt, 2)}</td><td class="num mono" data-c="net">${fmtNum(inv && ro ? inv.net_amount : tot.net, 2)}</td><td class="num mono" data-c="vat">${fmtNum(inv && ro ? inv.vat_amount : tot.vat, 2)}</td>
            <td class="num mono" data-c="tot">${fmtMoney(inv && ro ? inv.total_amount : tot.tot)}</td><td></td></tr></tfoot>
        </table></div>
        ${!ro ? `<div style="padding:12px 16px"><button type="button" class="btn ghost sm" id="add">${icon("plus", "ic sm")} Sətir</button>
          <span class="small muted" style="margin-left:8px">ƏDV dərəcəsi: 0.18 = 18%. Yol vergisi ₼/litr (Tənzimləmələrdən; lazım olsa sətirdə dəyişin) — qaimə üzrə litrə hesablanır: əsas = (cəmi − yol vergisi) / (1 + ƏDV). Faktiki litr boş qalsa qaimədəki litr götürülür.</span></div>` : ""}
      </div>
      <label class="field card pad"><span class="label">Qeyd</span><input class="input" name="note" value="${esc(inv?.note ?? "")}" ${ro ? "disabled" : ""}></label>
      <div id="msg"></div>
      <div class="row">
        ${!ro ? `<button class="btn" type="submit">Qaralamanı yadda saxla</button>` : ""}
        ${inv && inv.status === "DRAFT" && d.can_post ? `<button class="btn success" type="button" id="post">Təsdiqlə — yanacaq çənə daxil olsun</button>` : ""}
        ${inv && inv.status !== "CANCELLED" && (inv.status === "DRAFT" || d.can_post) ? `<button class="btn ghost" type="button" id="cancel">Ləğv et</button>` : ""}
        ${inv && inv.status === "POSTED" && d.can_post ? `<button class="btn ghost" type="button" id="correct">Düzəlt</button>` : ""}
        ${inv && inv.status === "DRAFT" && canDelete() ? `<button class="btn ghost" type="button" id="del">Qaralamanı sil</button>` : ""}
      </div>
    </form>`;
    bind();
  };

  function bind() {
    const f = $("#inv", root);
    if (ro) { bindActions(); return; }
    // başlıq sahələrini yaddaşda saxla ki, yenidən çəkiləndə itməsin
    const keep = () => Object.assign(header, formData(f));
    f.querySelectorAll("[name]").forEach((el) => el.addEventListener("input", keep));
    // Seçimlər (yanacaq, çən) dəyişəndə cədvəl yenidən çəkilir; rəqəm yazanda isə yalnız məbləğlər yenilənir (fokus itmir)
    f.querySelectorAll("select[data-l]").forEach((el) => el.addEventListener("change", () => {
      const l = lines[el.dataset.l]; l[el.dataset.k] = el.value;
      if (el.dataset.k === "fuel_type_id") { l.tank_id = tanksFor(el.value)[0]?.id ?? ""; keep(); draw(); restoreHeader(); }
    }));
    f.querySelectorAll("input[data-l]").forEach((el) => el.addEventListener("input", () => { lines[el.dataset.l][el.dataset.k] = el.value; refreshTotals(); }));
    $("#incl", root).onchange = (e) => { incl = e.target.checked; keep(); draw(); restoreHeader(); };
    $("#add", root).onclick = () => { keep(); const l = newLine(d.fuels[0]?.id ?? ""); l.tank_id = tanksFor(l.fuel_type_id)[0]?.id ?? ""; lines.push(l); draw(); restoreHeader(); };
    f.querySelectorAll("[data-del]").forEach((b) => b.onclick = () => { keep(); lines.splice(Number(b.dataset.del), 1); draw(); restoreHeader(); });
    f.onsubmit = (e) => {
      e.preventDefault(); keep();
      busy(e.submitter, async () => {
        try {
          const v = { ...header, invoice_at: toIso(header.invoice_at), received_at: toIso(header.received_at), price_includes_vat: incl, lines };
          const nid = await rpc("api_purchase_save", { p_station: ctx.station.id, p_id: inv?.id ?? null, p_data: v });
          toast("Qaralama yadda saxlanıldı");
          if (!inv) ctx.go(`/qaimeler/${nid}`); else editor(root, ctx, nid);
        } catch (err) { $("#msg", root).innerHTML = notice("error", err.message); }
      });
    };
    bindActions();
  }
  function bindActions() {
    $("#post", root)?.addEventListener("click", (e) => {
      if (!confirm(`Qaimə təsdiqlənsin?\n\nYanacaq faktiki litrlə çənlərə daxil olacaq, təchizatçıya ${fmtMoney(inv.total_amount)} borc yaranacaq. Təsdiqdən sonra qaimə dəyişdirilmir.`)) return;
      busy(e.currentTarget, async () => {
        try { await rpc("api_purchase_post", { p_id: inv.id }); toast("Qaimə təsdiqləndi, yanacaq çənə daxil oldu"); editor(root, ctx, inv.id); }
        catch (err) { $("#msg", root).innerHTML = notice("error", err.message); }
      });
    });
    $("#correct", root)?.addEventListener("click", () => {
      const reason = prompt("Nə səhvdir? Qaimə ləğv ediləcək və eyni məlumatla yeni qaralama açılacaq — düzəldib yenidən təsdiqləyin."); if (!reason) return;
      rpc("api_purchase_correct", { p_id: inv.id, p_reason: reason }).then((nid) => { toast("Qaralama açıldı — düzəldib təsdiqləyin"); location.hash = "#/qaimeler/" + nid; },
        (err) => ($("#msg", root).innerHTML = notice("error", err.message)));
    });
    $("#del", root)?.addEventListener("click", async () => { if (await askDelete("purchase", inv.id, "Qaimə " + inv.number)) location.hash = "#/qaimeler"; });
    $("#cancel", root)?.addEventListener("click", () => {
      const reason = prompt(inv.status === "POSTED" ? "Qaimə niyə ləğv edilir? Çənə daxil olan yanacaq geri çıxılacaq." : "Ləğv səbəbi:"); if (!reason) return;
      rpc("api_purchase_cancel", { p_id: inv.id, p_reason: reason }).then(() => { toast("Qaimə ləğv edildi"); editor(root, ctx, inv.id); },
        (err) => ($("#msg", root).innerHTML = notice("error", err.message)));
    });
  }
  function refreshTotals() {
    const calc = lines.map(lineCalc);
    const set = (k, v, money) => { const el = root.querySelector(`[data-c="${k}"]`); if (el) el.textContent = v === null ? "—" : money ? fmtMoney(v) : fmtNum(v, 2); };
    calc.forEach((c, i) => { set(`rt-${i}`, c.rt); set(`net-${i}`, c.net); set(`vat-${i}`, c.vat); set(`tot-${i}`, c.tot); });
    const sum = (k) => add(calc.map((c) => c[k] ?? 0), 2);
    set("rt", sum("rt")); set("net", sum("net")); set("vat", sum("vat")); set("tot", sum("tot"), true);
  }
  const header = {};
  function restoreHeader() {
    const f = $("#inv", root); if (!f) return;
    Object.entries(header).forEach(([k, v]) => { const el = f.querySelector(`[name="${k}"]`); if (el) el.value = v; });
  }
  draw();
}

const trim = (s) => { s = s ?? ""; s = String(s); return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s; };
