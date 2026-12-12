// SAYĞACLAR — sistemin əsas bölməsi.
// Növbə təhvili: bağlanış göstəriciləri = növbəti növbənin açılışı (göstərici yalnız bir dəfə yazılır).
//  • Növbə yoxdur  → işçiləri seçin → «Növbəni aç» (açılış avtomatik: son göstəricilər)
//  • Növbə açıqdır → son göstəricilər → Hesabla → «Bağla və növbəti növbəni aç» və ya «Növbəni dayandır» (qiymət dəyişməsi)
//  • Dayandırılıb  → qiyməti dəyiş → «Davam et» (yeni dövr eyni göstəricilərdən, yeni qiymətlə) və ya «Növbəni bağla»
import { rpc } from "../api.js";
import { esc, notice, emptyBox, openModal, toast, busy, $, formData, icon } from "../ui.js";
import { fmtNum, fmtMoney, fmtDateTime, add } from "../format.js";
import { readingGridHtml, bindReadingGrid } from "../reading-grid.js";

const REASON = { SHIFT_START: "Növbənin başlanğıcı", PRICE_CHANGE: "Qiymət dəyişməsi", RESUME: "Fasilədən sonra" };

export async function render(root, ctx) {
  const b = await rpc("api_meter_board", { p_station: ctx.station.id });
  if (!b.nozzles.length) {
    root.innerHTML = `<div class="page-head"><div><h1>Sayğaclar</h1></div></div>${emptyBox('Aktiv tapança yoxdur. "Avadanlıq" bölməsində çən, kalonka və tapança əlavə edin.')}`;
    return;
  }
  if (!b.open) return openView(root, ctx, b);
  if (b.open.paused) return pausedView(root, ctx, b);
  return runningView(root, ctx, b);
}

// İşçi seçimi (növbə qrafikindən avtomatik seçilir)
function empPicker(b, preselect, id = "emps") {
  const sel = new Set(preselect.filter((x) => b.employees.some((e) => e.id === x)));
  const html = b.employees.length
    ? `<div class="row" id="${id}">${b.employees.map((e) => `<button type="button" class="chip ${sel.has(e.id) ? "on" : ""}" data-emp="${e.id}">${esc(e.name)}${e.key ? " · " + esc(e.key) : ""}</button>`).join("")}</div>`
    : notice("warn", 'Aktiv işçi yoxdur. "İşçilər" bölməsində əlavə edin.');
  const bind = (root) => root.querySelectorAll(`#${id} [data-emp]`).forEach((btn) => btn.addEventListener("click", () => {
    const x = btn.dataset.emp; sel.has(x) ? sel.delete(x) : sel.add(x); btn.classList.toggle("on", sel.has(x));
  }));
  return { html, bind, sel };
}

function summaryHtml(sum, extra) {
  const ps = (sum?.periods ?? []).filter((p) => p.status === "CLOSED");
  if (!ps.length && !extra) return "";
  const rows = [...ps.map((p) => ({ label: `Dövr #${p.seq}`, sub: `${fmtDateTime(p.started_at)} – ${fmtDateTime(p.ended_at)} · ${(p.prices ?? []).map((x) => `${esc(x.fuel_name)} ${fmtNum(x.price, 2)}`).join(" · ")}`, l: p.liters, a: p.amount })),
    ...(extra ? [extra] : [])];
  const tl = add(rows.map((r) => r.l), 3), ta = add(rows.map((r) => r.a), 2);
  return `<div class="card" style="margin-top:12px"><div class="table-wrap"><table class="tbl">
    <thead><tr><th>Satış dövrü</th><th class="num">Litr</th><th class="num">Məbləğ</th></tr></thead>
    <tbody>${rows.map((r) => `<tr><td><b>${r.label}</b><div class="small muted">${r.sub}</div></td><td class="num mono">${fmtNum(r.l, 3)}</td><td class="num mono">${fmtMoney(r.a)}</td></tr>`).join("")}</tbody>
    ${rows.length > 1 ? `<tfoot><tr><td>Növbənin cəmi</td><td class="num mono">${fmtNum(tl, 3)}</td><td class="num mono">${fmtMoney(ta)}</td></tr></tfoot>` : ""}
  </table></div></div>`;
}

function staffHtml(b, ctx) {
  const o = b.open;
  return `<div class="card pad" style="margin-bottom:12px">
    <div class="row"><div class="bold" style="flex:1">Növbədəki işçilər</div>
      ${b.can_manage_shift ? `<button class="btn ghost sm" id="staff-btn">${icon("users", "ic sm")} İşçini əvəz et / əlavə et</button>` : ""}</div>
    <div class="row" style="margin-top:8px">${(o.staff ?? []).map((s) => `<span class="chip ${s.current ? "on" : ""}" style="cursor:default">${esc(s.name)}
      ${s.current ? (new Date(s.joined_at) - new Date(o.opened_at) > 60000 ? ` <small>· ${fmtDateTime(s.joined_at).slice(11)}-dən</small>` : "")
        : ` <small>· ${fmtDateTime(s.left_at).slice(11)}-dək${s.replaced_by ? " → " + esc(s.replaced_by) : ""}</small>`}</span>`).join("")}</div>
  </div>`;
}

// ── 1. Açıq növbə yoxdur ──
function openView(root, ctx, b) {
  const fresh = b.nozzles.filter((n) => !n.last);
  const values = {};
  const picker = empPicker(b, b.roster_today ?? []);
  const nozzles = fresh.map((n) => ({ ...n, base: null }));
  root.innerHTML = `
    <div class="page-head"><div><h1>Sayğaclar</h1><p>Açıq növbə yoxdur. Açılış göstəriciləri avtomatik götürülür — əvvəlki növbənin bağlanış göstəriciləri.</p></div></div>
    <div class="card pad" style="margin-bottom:12px">
      <div class="bold" style="margin-bottom:8px">Növbədəki işçilər ${b.roster_today?.length ? `<span class="small muted" style="font-weight:500">· növbə qrafikindən seçildi</span>` : ""}</div>
      ${picker.html}
    </div>
    ${fresh.length ? `${notice("info", "Bu tapançaların hələ göstəricisi yoxdur — ilk dəfə başlanğıc göstəricini yazın.")}
      <div id="grid">${readingGridHtml(nozzles, values, { newLabel: "Başlanğıc göstərici", manual: b.manual_enabled })}</div>` : ""}
    ${b.nozzles.some((n) => n.last) ? `<div id="ro">${readingGridHtml(b.nozzles.filter((n) => n.last).map((n) => ({ ...n, base: { ...n.last, label: "Açılış (son göstərici)" } })), {}, { readonly: true })}</div>` : ""}
    <div class="card pad action-bar" style="margin-top:12px">
      <label class="field"><span class="label">Növbə üzrə qeyd (istəyə görə)</span><input class="input" id="note"></label>
      <div id="msg" style="margin-top:8px"></div>
      <div class="row" style="margin-top:8px">
        <button class="btn success" id="open" ${b.can_manage_shift ? "" : "disabled"}>${icon("clock", "ic sm")} Növbəni aç</button>
        ${!b.can_manage_shift ? `<span class="small muted">Növbə açmaq üçün "Növbə rəisi" və ya yuxarı rol lazımdır.</span>` : ""}
      </div>
    </div>`;
  picker.bind(root);
  if (fresh.length) bindReadingGrid($("#grid", root), nozzles, values);
  $("#open", root).onclick = (ev) => busy(ev.currentTarget, async () => {
    const msg = $("#msg", root); msg.innerHTML = "";
    if (!picker.sel.size) { msg.innerHTML = notice("error", "Növbəyə ən azı 1 işçi seçin"); return; }
    try {
      await rpc("api_shift_open", { p_station: ctx.station.id, p_employee_ids: [...picker.sel], p_openings: values, p_reason: null, p_note: $("#note", root).value });
      toast("Növbə açıldı"); ctx.refresh();
    } catch (e) { msg.innerHTML = notice("error", e.message); }
  });
}

// ── 2. Növbə gedir: bağlanış / dayandırma ──
function runningView(root, ctx, b) {
  const o = b.open;
  const values = {};
  const nozzles = b.nozzles.filter((n) => n.opening).map((n) => ({ ...n, base: { electronic: n.opening.electronic, manual: n.opening.manual, label: "Açılış", is_correction: n.opening.is_correction } }));
  const picker = empPicker(b, (b.roster_today?.length ? b.roster_today : (o.staff ?? []).filter((s) => s.current).map((s) => s.id)), "next-emps");
  root.innerHTML = `
    <div class="page-head"><div><h1>Sayğaclar</h1><p>Növbə açıqdır: ${fmtDateTime(o.opened_at)}-dən · Satış dövrü #${o.seq} (${fmtDateTime(o.period_started_at)}-dən)</p></div>
      ${b.can_change_price ? `<a class="btn ghost" href="#/qiymetler">${icon("tag", "ic sm")} Qiymətlər</a>` : ""}</div>
    ${staffHtml(b, ctx)}
    ${summaryHtml(o.summary)}
    <h2 style="margin:16px 0 4px">Son göstəricilər</h2>
    <p class="small muted" style="margin:0 0 8px">Bağlanış göstəriciləri növbəti növbənin açılışı olur — bir dəfə yazmaq kifayətdir.</p>
    <div id="grid">${readingGridHtml(nozzles, values, {
      newLabel: "Son göstərici", manual: b.manual_enabled,
      extra: b.can_correct ? (n) => `<button class="link muted" data-fix="${n.id}" title="Açılış göstəricisini düzəlt" aria-label="Açılış göstəricisini düzəlt">✎</button>` : null,
    })}</div>
    <div class="card pad action-bar" style="margin-top:16px">
      <div id="msg"></div>
      <div class="row" style="margin-top:4px">
        <button class="btn" id="calc">${icon("calc", "ic sm")} Hesabla</button>
        ${!b.can_manage_shift ? `<span class="small muted">Növbəni bağlamaq/dayandırmaq üçün "Növbə rəisi" və ya yuxarı rol lazımdır.</span>` : ""}
      </div>
    </div>
    <div id="result" style="margin-top:16px"></div>
    <div id="actions" class="hidden">
      <div class="card pad-l" style="margin-top:16px">
        <h2>Növbəni bağla</h2>
        <label class="row" style="gap:8px;margin:10px 0"><input type="checkbox" id="open-next" checked> Bağlanan kimi növbəti növbə eyni göstəricilərlə avtomatik açılsın</label>
        <div id="next-box"><div class="small muted" style="margin-bottom:6px">Növbəti növbənin işçiləri${b.roster_today?.length ? " (növbə qrafikindən)" : ""}:</div>${picker.html}</div>
        <label class="field" style="margin-top:12px"><span class="label">Növbə üzrə qeyd (istəyə görə)</span><input class="input" id="note"></label>
        <div id="cmsg" style="margin-top:8px"></div>
        <div class="row" style="margin-top:12px">
          <button class="btn success" id="close">Təsdiqlə və növbəni bağla</button>
          <button class="btn ghost" id="pause" title="Qiymət dəyişməsi üçün: indiki satış köhnə qiymətlə hesablanır">${icon("tag", "ic sm")} Növbəni dayandır (qiymət dəyişir)</button>
        </div>
      </div>
    </div>`;
  const grid = $("#grid", root), msg = $("#msg", root), result = $("#result", root), actions = $("#actions", root);
  const reset = () => { actions.classList.add("hidden"); result.innerHTML = ""; msg.innerHTML = ""; };
  bindReadingGrid(grid, nozzles, values, reset);
  picker.bind(root);
  $("#open-next", root).onchange = (e) => $("#next-box", root).classList.toggle("hidden", !e.target.checked);
  root.querySelectorAll("[data-fix]").forEach((btn) => btn.addEventListener("click", () => correct(ctx, nozzles.find((n) => n.id === btn.dataset.fix))));
  $("#staff-btn", root)?.addEventListener("click", () => staffDialog(ctx, b));

  $("#calc", root).onclick = (ev) => busy(ev.currentTarget, async () => {
    msg.innerHTML = "";
    try {
      const p = await rpc("api_period_preview", { p_station: ctx.station.id, p_closings: values });
      result.innerHTML = previewHtml(p, b.manual_enabled) + summaryHtml(o.summary, (o.summary?.periods ?? []).some((x) => x.status === "CLOSED")
        ? { label: `Dövr #${p.seq} (indiki)`, sub: `${fmtDateTime(p.started_at)} – indi`, l: p.total.liters, a: p.total.amount } : null);
      if (!p.blocking && b.can_manage_shift) actions.classList.remove("hidden");
    } catch (e) { msg.innerHTML = notice("error", e.message); result.innerHTML = ""; }
  });

  $("#close", root).onclick = (ev) => {
    const next = $("#open-next", root).checked;
    const cmsg = $("#cmsg", root); cmsg.innerHTML = "";
    if (next && !picker.sel.size) { cmsg.innerHTML = notice("error", "Növbəti növbə üçün ən azı 1 işçi seçin"); return; }
    if (!confirm(next ? "Növbə bağlansın və növbəti növbə eyni göstəricilərlə açılsın?" : "Növbə bağlansın? Bağlandıqdan sonra satış qeydləri dəyişdirilə bilməz.")) return;
    busy(ev.currentTarget, async () => {
      try {
        const r = await rpc("api_shift_close", { p_station: ctx.station.id, p_closings: values, p_note: $("#note", root).value,
          p_next_employees: next ? [...picker.sel] : null, p_open_next: next });
        toast(`Növbə bağlandı. Satış: ${fmtNum(r.total.liters, 3)} L · ${fmtMoney(r.total.amount)}${r.next_shift_id ? " · Növbəti növbə açıldı" : ""}`);
        location.hash = `#/novbeler/${r.shift_id}`;
      } catch (e) { cmsg.innerHTML = notice("error", e.message); }
    });
  };
  $("#pause", root).onclick = (ev) => {
    if (!confirm("Növbə dayandırılsın?\n\nİndiyə qədərki satış, talon və nisyə köhnə qiymətlə hesablanacaq. Fasilədə talon/kart oxunmur.\nQiyməti dəyişdikdən sonra «Davam et» basın.")) return;
    busy(ev.currentTarget, async () => {
      try {
        const r = await rpc("api_shift_pause", { p_station: ctx.station.id, p_closings: values, p_note: $("#note", root).value });
        toast(`Növbə dayandırıldı. Dövr #${r.seq}: ${fmtNum(r.total.liters, 3)} L · ${fmtMoney(r.total.amount)}`);
        ctx.refresh();
      } catch (e) { $("#cmsg", root).innerHTML = notice("error", e.message); }
    });
  };
}

// ── 3. Növbə dayandırılıb (qiymət dəyişməsi) ──
function pausedView(root, ctx, b) {
  const o = b.open;
  const picker = empPicker(b, (b.roster_today?.length ? b.roster_today : (o.staff ?? []).filter((s) => s.current).map((s) => s.id)), "next-emps");
  const prices = b.nozzles.reduce((m, n) => (m.set(n.fuel_name, n.price), m), new Map());
  root.innerHTML = `
    <div class="page-head"><div><h1>Sayğaclar</h1><p>Növbə: ${fmtDateTime(o.opened_at)}-dən</p></div></div>
    <div class="card pad-l paused-banner">
      <div class="row" style="gap:12px">
        <div class="paused-ic">${icon("clock")}</div>
        <div style="flex:1"><h2>Növbə dayandırılıb — ${fmtDateTime(o.paused_at)}</h2>
          <div class="small muted">İndiyə qədərki satış köhnə qiymətlə bağlanıb. Fasilədə talon və avtomobil kartı oxunmur.</div></div>
      </div>
      <div class="small" style="margin-top:10px">Qüvvədə olan qiymətlər: ${[...prices].map(([f, p]) => `<b>${esc(f)}</b> ${p ? fmtNum(p, 2) + " ₼" : "—"}`).join(" · ")}</div>
      <ol class="small muted" style="margin:10px 0 0;padding-left:20px"><li>«Qiymətlər» bölməsində yeni qiyməti yazın.</li><li>«Davam et» basın — yeni dövr eyni göstəricilərdən, yeni qiymətlə başlayır.</li></ol>
      <div class="row" style="margin-top:14px">
        ${b.can_change_price ? `<a class="btn" href="#/qiymetler">${icon("tag", "ic sm")} Qiyməti dəyiş</a>` : ""}
        ${b.can_manage_shift ? `<button class="btn success" id="resume">▶ Davam et</button>` : ""}
      </div>
      <div id="rmsg" style="margin-top:8px"></div>
    </div>
    ${staffHtml(b, ctx)}
    ${summaryHtml(o.summary)}
    ${b.can_manage_shift ? `<details class="card pad" style="margin-top:16px"><summary style="font-size:14px">Növbəni burada bağla (göstərici yazmadan)</summary>
      <label class="row" style="gap:8px;margin:10px 0"><input type="checkbox" id="open-next" checked> Növbəti növbə eyni göstəricilərlə avtomatik açılsın</label>
      <div id="next-box">${picker.html}</div>
      <div id="cmsg" style="margin-top:8px"></div>
      <button class="btn ghost" id="close" style="margin-top:10px">Növbəni bağla</button></details>` : ""}`;
  picker.bind(root);
  $("#open-next", root)?.addEventListener("change", (e) => $("#next-box", root).classList.toggle("hidden", !e.target.checked));
  $("#staff-btn", root)?.addEventListener("click", () => staffDialog(ctx, b));
  $("#resume", root)?.addEventListener("click", (ev) => busy(ev.currentTarget, async () => {
    try { const r = await rpc("api_shift_resume", { p_station: ctx.station.id }); toast(`Növbə davam edir. Dövr #${r.seq} başladı`); ctx.refresh(); }
    catch (e) { $("#rmsg", root).innerHTML = notice("error", e.message); }
  }));
  $("#close", root)?.addEventListener("click", (ev) => {
    const next = $("#open-next", root).checked;
    if (next && !picker.sel.size) { $("#cmsg", root).innerHTML = notice("error", "Növbəti növbə üçün ən azı 1 işçi seçin"); return; }
    if (!confirm("Növbə bağlansın?")) return;
    busy(ev.currentTarget, async () => {
      try {
        const r = await rpc("api_shift_close", { p_station: ctx.station.id, p_closings: null, p_note: null, p_next_employees: next ? [...picker.sel] : null, p_open_next: next });
        toast(`Növbə bağlandı. Satış: ${fmtNum(r.total.liters, 3)} L · ${fmtMoney(r.total.amount)}`);
        location.hash = `#/novbeler/${r.shift_id}`;
      } catch (e) { $("#cmsg", root).innerHTML = notice("error", e.message); }
    });
  });
}

// ── İşçi əvəzləmə ──
function staffDialog(ctx, b) {
  const cur = (b.open.staff ?? []).filter((s) => s.current);
  const used = new Set((b.open.staff ?? []).map((s) => s.id));
  const free = b.employees.filter((e) => !used.has(e.id));
  openModal("Növbədə işçi dəyişikliyi", `<form id="f">
    ${notice("info", "Çıxan işçinin işi bu andan bitir, gələn işçi bu andan başlayır. Maaşda hər birinə növbə haqqı işlədiyi saata görə hesablanır.")}
    <label class="field"><span class="label">Növbədən çıxan işçi</span><select class="input" name="out"><option value="">— heç kim (yalnız əlavə) —</option>
      ${cur.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select></label>
    <label class="field"><span class="label">Növbəyə gələn işçi</span><select class="input" name="in"><option value="">— heç kim (yalnız çıxarma) —</option>
      ${free.map((e) => `<option value="${e.id}">${esc(e.name)}${e.key ? " · " + esc(e.key) : ""}</option>`).join("")}</select></label>
    <label class="field"><span class="label">Səbəb</span><input class="input" name="note" placeholder="Məs.: xəstələndi, fövqəladə hal"></label>
    <div id="fmsg"></div><button class="btn block">Təsdiqlə</button></form>`, {
    onMount: (body, close) => {
      const f = $("#f", body);
      f.onsubmit = (e) => {
        e.preventDefault(); const v = formData(f);
        busy(f.querySelector(".btn.block"), async () => {
          try { await rpc("api_shift_staff_change", { p_station: ctx.station.id, p_out: v.out || null, p_in: v.in || null, p_note: v.note }); close(); toast("Növbə heyəti yeniləndi"); ctx.refresh(); }
          catch (err) { $("#fmsg", body).innerHTML = notice("error", err.message); }
        });
      };
    },
  });
}

export function previewHtml(p, manual = true) {
  return `<div class="card" style="overflow:hidden">
    <div class="stats3">
      <div class="card" style="border:0;border-radius:0;padding:16px"><div class="stat-label">Satılan litr · dövr #${p.seq}</div><div class="stat-value mono">${fmtNum(p.total.liters, 3)} L</div></div>
      <div class="card" style="border:0;border-radius:0;padding:16px"><div class="stat-label">Satış məbləği</div><div class="stat-value mono">${fmtMoney(p.total.amount)}</div></div>
      <div class="card" style="border:0;border-radius:0;padding:16px"><div class="stat-label">Tapança sayı</div><div class="stat-value mono">${p.rows.length}</div></div>
    </div>
    ${p.blocking ? `<div style="padding:12px 16px 0">${notice("error", "Son göstərici açılışdan aşağı olan tapança var. Rəqəmləri yoxlayın.")}</div>` : ""}
    <div class="table-wrap" style="padding:8px"><table class="tbl" style="min-width:${manual ? 760 : 600}px">
      <thead><tr><th>Tapança</th><th>Yanacaq</th><th class="num">Açılış</th><th class="num">Son</th><th class="num">Litr</th>${manual ? `<th class="num">Manual L</th><th class="num">Fərq</th>` : ""}<th class="num">Qiymət</th><th class="num">Məbləğ</th></tr></thead>
      <tbody>${p.rows.map((r) => `<tr class="${r.issues.length ? "warn-row" : ""}">
        <td>${esc(r.name)}${r.issues.map((i) => `<div class="small" style="color:var(--warn)">${esc(i)}</div>`).join("")}</td><td>${esc(r.fuel_name)}</td>
        <td class="num mono">${fmtNum(r.open_el, 3)}</td><td class="num mono">${fmtNum(r.close_el, 3)}</td>
        <td class="num mono bold">${fmtNum(r.liters_el, 3)}</td>${manual ? `<td class="num mono">${fmtNum(r.liters_man, 3)}</td><td class="num mono">${fmtNum(r.diff, 3)}</td>` : ""}
        <td class="num mono">${fmtNum(r.price, 2)}</td><td class="num mono bold">${fmtNum(r.amount, 2)}</td></tr>`).join("")}</tbody>
      <tfoot>${p.by_fuel.map((f) => `<tr><td colspan="4">${esc(f.fuel_name)} cəmi</td><td class="num mono">${fmtNum(f.liters, 3)}</td>${manual ? `<td colspan="2"></td>` : ""}<td class="num mono">${fmtNum(f.price, 2)}</td><td class="num mono">${fmtNum(f.amount, 2)}</td></tr>`).join("")}</tfoot>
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

export { REASON };
