// ÇƏNLƏR — qalıq, ilkin qalıq, köçürmə, boşaltma, birbaşa satış, ölçmə (itki/artıq), dərəcələmə cədvəli, tarixçə.
// Qalıq = Σ çən hərəkətləri − kalonka satışı (bazada hesablanır).
import { rpc } from "../api.js";
import { esc, notice, emptyBox, openModal, toast, busy, icon, $, formData } from "../ui.js";
import { fmtNum, fmtDateTime, isNeg, isZero } from "../format.js";
import { TANK_KIND } from "../labels.js";

export async function render(root, ctx) {
  const d = await rpc("api_tanks", { p_station: ctx.station.id });
  root.innerHTML = `
    <div class="page-head"><div><h1>Çənlər və anbar</h1><p>${esc(ctx.station.name)} · proqram qalığı = qəbul + köçürmə − kalonka satışı − boşaltma ± ölçmə fərqi</p></div>
      ${ctx.can("purchase.manage") ? `<a class="btn" href="#/qaimeler">Yanacaq qəbulu (alış qaiməsi)</a>` : ""}</div>
    ${!d.tanks.length ? emptyBox('Çən yoxdur. "Avadanlıq → Çənlər" bölməsində əlavə edin.') : `<div class="grid g3">${d.tanks.map((t) => card(t, d)).join("")}</div>`}`;

  const find = (id) => d.tanks.find((t) => t.id === id);
  const done = (msg) => { toast(msg); render(root, ctx); };
  root.querySelectorAll("[data-act]").forEach((b) => b.onclick = () => {
    const t = find(b.dataset.id);
    ({ opening, measure, transfer, out: (t, d, cb) => outDialog(t, d, b.dataset.kind, cb), calib, history }[b.dataset.act])(t, d, done, ctx);
  });
}

function card(t, d) {
  const pct = Math.max(0, Math.min(100, (Number(t.balance) / Number(t.capacity_l)) * 100));
  const low = pct < 15, neg = isNeg(t.balance);
  return `<div class="card pad">
    <div class="row" style="gap:12px">
      <div class="tank-gauge"><div style="height:${pct}%;background:${esc(t.fuel_color)}"></div></div>
      <div style="flex:1">
        <div class="row"><span class="bold" style="flex:1">${esc(t.name)}</span><span class="badge off">${esc(t.fuel_name)}</span></div>
        <div class="stat-value mono" style="font-size:22px;color:${neg ? "var(--err)" : low ? "var(--warn)" : "var(--text)"}">${fmtNum(t.balance, 0)} L</div>
        <div class="small muted">Tutum ${fmtNum(t.capacity_l, 0)} L · ${pct.toFixed(0)}% dolu · boş yer ${fmtNum(Math.max(0, Number(t.capacity_l) - Number(t.balance)).toFixed(0), 0)} L</div>
        ${t.last_measurement ? `<div class="small faint">Son ölçmə: ${fmtDateTime(t.last_measurement.at)} · ${fmtNum(t.last_measurement.liters, 0)} L
          (${isZero(t.last_measurement.diff) ? "fərq yox" : (isNeg(t.last_measurement.diff) ? "itki " : "artıq ") + fmtNum(t.last_measurement.diff, 3) + " L"})</div>` : `<div class="small faint">Ölçmə aparılmayıb</div>`}
        ${neg ? `<div class="small" style="color:var(--err)">Qalıq mənfidir — ilkin qalığı yazın və ya ölçmə edin</div>` : ""}
      </div>
    </div>
    <div class="row" style="margin-top:12px">
      ${d.can_adjust && !t.has_opening ? `<button class="btn sm" data-act="opening" data-id="${t.id}">İlkin qalıq</button>` : ""}
      ${d.can_adjust ? `<button class="btn ghost sm" data-act="measure" data-id="${t.id}">Ölçmə</button>` : ""}
      ${d.can_manage ? `<button class="btn ghost sm" data-act="transfer" data-id="${t.id}">Köçürmə</button>
        <button class="btn ghost sm" data-act="out" data-kind="DIRECT_SALE" data-id="${t.id}">Birbaşa satış</button>
        <button class="btn ghost sm" data-act="out" data-kind="DRAIN" data-id="${t.id}">Boşaltma</button>` : ""}
      <button class="btn ghost sm" data-act="calib" data-id="${t.id}">Dərəcələmə (${t.calibration_rows})</button>
      <button class="btn ghost sm" data-act="history" data-id="${t.id}">Tarixçə</button>
    </div>
  </div>`;
}

function form(title, html, submit, opts = {}) {
  openModal(title, `<form id="f">${html}<div id="fmsg"></div><button class="btn block">${opts.button ?? "Yadda saxla"}</button></form>`, {
    wide: opts.wide,
    onMount: (body, close) => {
      const f = $("#f", body);
      opts.onMount?.(body);
      f.onsubmit = (e) => {
        e.preventDefault();
        busy(f.querySelector(".btn.block"), async () => { try { await submit(formData(f), close, body); } catch (err) { $("#fmsg", body).innerHTML = notice("error", err.message); } });
      };
    },
  });
}

function opening(t, d, done) {
  form(`İlkin qalıq — ${t.name}`, `
    ${notice("info", "Sistemə keçdiyiniz anda çəndə olan yanacağı yazın. Bu, hər çən üçün bir dəfə yazılır; sonrakı fərqlər ölçmə ilə düzəlir.")}
    <label class="field"><span class="label">Litr</span><input class="input num mono" name="liters" inputmode="decimal" required></label>
    <label class="field"><span class="label">Qeyd</span><input class="input" name="note" placeholder="Məs.: Excel-dən keçid, 10.12.2026 ölçməsi"></label>`,
    async (v, close) => { await rpc("api_tank_opening", { p_tank: t.id, p_liters: v.liters, p_note: v.note }); close(); done("İlkin qalıq yazıldı"); });
}

function measure(t, d, done) {
  form(`Faktiki ölçmə — ${t.name}`, `
    <div class="kv" style="font-size:14px;color:var(--text)"><span>Proqram qalığı</span><span class="mono bold">${fmtNum(t.balance, 3)} L</span></div>
    <div class="form-grid">
      <label class="field"><span class="label">Səviyyə (sm)</span><input class="input num mono" name="level_cm" inputmode="decimal"
        ${t.calibration_rows ? "" : "placeholder='Dərəcələmə cədvəli yoxdur'"}><span class="hint">${t.calibration_rows ? "Cədvəl var — litr avtomatik hesablanır" : "Litri aşağıda yazın"}</span></label>
      <label class="field"><span class="label">Ölçülən litr</span><input class="input num mono" name="liters" inputmode="decimal"><span class="hint">Boş qalsa sm-dən hesablanır</span></label>
    </div>
    <label class="field"><span class="label">Su səviyyəsi (sm, istəyə görə)</span><input class="input num mono" name="water_cm" inputmode="decimal"></label>
    <label class="field"><span class="label">Qeyd</span><input class="input" name="note"></label>
    ${notice("warn", "Fərq varsa avtomatik itki (−) və ya artıq (+) kimi yazılır və proqram qalığı ölçülən miqdara bərabərləşir.")}`,
    async (v, close) => {
      const r = await rpc("api_tank_measure", { p_tank: t.id, p_level_cm: v.level_cm, p_liters: v.liters, p_water_cm: v.water_cm, p_note: v.note });
      close(); done(isZero(r.diff) ? "Ölçmə yazıldı — fərq yoxdur" : `Ölçmə yazıldı — ${isNeg(r.diff) ? "itki" : "artıq"}: ${fmtNum(r.diff, 3)} L`);
    });
}

function transfer(t, d, done) {
  const targets = d.tanks.filter((x) => x.id !== t.id && x.fuel_type_id === t.fuel_type_id);
  if (!targets.length) { toast("Eyni yanacaq növlü başqa çən yoxdur", "error"); return; }
  form(`Köçürmə — ${t.name}`, `
    <div class="kv" style="font-size:14px;color:var(--text)"><span>Qalıq</span><span class="mono bold">${fmtNum(t.balance, 3)} L</span></div>
    <label class="field"><span class="label">Hansı çənə</span><select class="input" name="to">${targets.map((x) => `<option value="${x.id}">${esc(x.name)} (qalıq ${fmtNum(x.balance, 0)} / ${fmtNum(x.capacity_l, 0)} L)</option>`).join("")}</select></label>
    <label class="field"><span class="label">Litr</span><input class="input num mono" name="liters" inputmode="decimal" required></label>
    <label class="field"><span class="label">Səbəb / qeyd</span><input class="input" name="note"></label>`,
    async (v, close) => { await rpc("api_tank_transfer", { p_from: t.id, p_to: v.to, p_liters: v.liters, p_note: v.note }); close(); done("Köçürüldü"); });
}

function outDialog(t, d, kind, done) {
  form(`${kind === "DRAIN" ? "Boşaltma" : "Çəndən birbaşa satış"} — ${t.name}`, `
    <div class="kv" style="font-size:14px;color:var(--text)"><span>Qalıq</span><span class="mono bold">${fmtNum(t.balance, 3)} L</span></div>
    <label class="field"><span class="label">Litr</span><input class="input num mono" name="liters" inputmode="decimal" required></label>
    ${kind === "DIRECT_SALE" ? `<label class="field"><span class="label">Müştəri (istəyə görə)</span><select class="input" name="customer"><option value="">—</option>
      ${d.customers.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></label>
      ${notice("info", "Bu, yalnız yanacağın çəndən çıxışını yazır. Pul hissəsi (satış qaiməsi, ödəniş) Mərhələ 4–5-də bağlanacaq.")}` : ""}
    <label class="field"><span class="label">${kind === "DRAIN" ? "Səbəb (məcburi)" : "Qeyd"}</span><input class="input" name="note" ${kind === "DRAIN" ? "required placeholder='Məs.: su çıxarıldı, təchizatçıya qaytarıldı'" : ""}></label>`,
    async (v, close) => { await rpc("api_tank_out", { p_tank: t.id, p_kind: kind, p_liters: v.liters, p_customer: v.customer || null, p_note: v.note }); close(); done("Yazıldı"); });
}

async function calib(t, d, done) {
  const rows = await rpc("api_tank_calibration", { p_tank: t.id });
  form(`Dərəcələmə cədvəli — ${t.name}`, `
    ${notice("info", "Çənin sm → litr cədvəlini Excel-dən kopyalayıb bura yapışdırın: hər sətirdə santimetr və litr (nöqtəli vergül, tab və ya boşluqla).")}
    <textarea class="input mono" name="text" rows="14" placeholder="0;0&#10;10;250&#10;20;610&#10;…" ${d.can_adjust ? "" : "readonly"}>${rows.map((r) => `${r.cm};${r.liters}`).join("\n")}</textarea>`,
    async (v, close) => {
      if (!d.can_adjust) { close(); return; }
      const r = await rpc("api_tank_calibration_save", { p_tank: t.id, p_text: v.text }); close(); done(`Cədvəl yadda saxlanıldı (${r.rows} sətir)`);
    }, { button: d.can_adjust ? "Yadda saxla" : "Bağla" });
}

async function history(t, d, done, ctx) {
  const h = await rpc("api_tank_history", { p_tank: t.id, p_from: null, p_to: null });
  openModal(`Tarixçə — ${t.name} (son 30 gün)`, `
    <div class="grid g3" style="margin-bottom:12px">
      <div class="card pad"><div class="stat-label">30 gün əvvəl</div><div class="stat-value mono" style="font-size:18px">${fmtNum(h.opening_balance, 3)} L</div></div>
      <div class="card pad"><div class="stat-label">İndi</div><div class="stat-value mono" style="font-size:18px">${fmtNum(h.closing_balance, 3)} L</div></div>
    </div>
    <div class="table-wrap"><table class="tbl" style="min-width:680px">
      <thead><tr><th>Tarix və saat</th><th>Əməliyyat</th><th class="num">Litr</th><th>Məlumat</th><th>Kim</th><th></th></tr></thead>
      <tbody>${h.rows.map((r) => `<tr style="${r.cancelled ? "text-decoration:line-through;opacity:.55" : ""}">
        <td style="white-space:nowrap">${fmtDateTime(r.at)}</td><td>${esc(TANK_KIND[r.kind] ?? r.kind)}</td>
        <td class="num mono bold" style="color:${isNeg(r.liters) ? "var(--err)" : "var(--ok)"}">${fmtNum(r.liters, 3)}</td>
        <td class="small">${esc(r.ref ?? "")}${r.note ? (r.ref ? " · " : "") + esc(r.note) : ""}${r.cancelled ? `<div>Ləğv: ${esc(r.cancel_reason)}</div>` : ""}</td>
        <td class="small">${esc(r.who ?? "")}</td>
        <td>${r.cancellable && d.can_adjust ? `<button class="link" data-cancel="${r.id}">ləğv</button>` : ""}</td></tr>`).join("")
        || `<tr><td colspan="6" class="muted" style="text-align:center">Hərəkət yoxdur</td></tr>`}</tbody>
    </table></div>
    ${h.measurements.length ? `<h2 style="margin:16px 0 8px">Ölçmələr</h2><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Tarix və saat</th><th class="num">Sm</th><th class="num">Su sm</th><th class="num">Ölçülən</th><th class="num">Proqram</th><th class="num">Fərq</th><th>Qeyd</th></tr></thead>
      <tbody>${h.measurements.map((m) => `<tr><td>${fmtDateTime(m.at)}</td><td class="num mono">${m.level_cm ? fmtNum(m.level_cm, 1) : "—"}</td><td class="num mono">${m.water_cm ? fmtNum(m.water_cm, 1) : "—"}</td>
        <td class="num mono">${fmtNum(m.measured, 3)}</td><td class="num mono">${fmtNum(m.book, 3)}</td>
        <td class="num mono bold" style="color:${isZero(m.diff) ? "var(--muted)" : isNeg(m.diff) ? "var(--err)" : "var(--warn)"}">${fmtNum(m.diff, 3)}</td><td class="small">${esc(m.note ?? "")}</td></tr>`).join("")}</tbody></table></div>` : ""}`, {
    wide: true,
    onMount: (body, close) => body.querySelectorAll("[data-cancel]").forEach((b) => b.onclick = () => {
      const reason = prompt("Ləğv səbəbi:"); if (!reason) return;
      rpc("api_tank_movement_cancel", { p_id: b.dataset.cancel, p_reason: reason }).then(() => { close(); done("Hərəkət ləğv edildi"); }, (e) => toast(e.message, "error"));
    }),
  });
}
