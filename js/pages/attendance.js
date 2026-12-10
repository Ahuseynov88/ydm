// DAVAMİYYƏT — QR kod + PIN + yer təsdiqi ilə gəliş/gediş, qayıb səbəbləri, aylıq cədvəl.
import { rpc } from "../api.js";
import { esc, notice, emptyBox, openModal, toast, busy, icon, $, formData, loadScript } from "../ui.js";
import { fmtDateTime, fmtDate } from "../format.js";
import { ABSENCE } from "../labels.js";
import qrcode from "../vendor/qrcode-module.js";

let tab = "day";
let day = null;
let month = null;

const todayBaku = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baku" }).format(new Date());
const hm = (iso) => (iso ? fmtDateTime(iso).slice(11) : "—");

export async function render(root, ctx) {
  day ??= todayBaku(); month ??= todayBaku().slice(0, 7);
  root.innerHTML = `
    <div class="page-head"><div><h1>Davamiyyət</h1><p>${esc(ctx.station.name)} · işçi məntəqədəki QR kodu telefonla oxudur, PIN yazır, telefonun yeri yoxlanılır</p></div></div>
    <div class="tabs">
      <button class="btn ${tab === "day" ? "" : "ghost"}" data-tab="day">Gündəlik</button>
      <button class="btn ${tab === "month" ? "" : "ghost"}" data-tab="month">Aylıq cədvəl</button>
      <button class="btn ${tab === "qr" ? "" : "ghost"}" data-tab="qr">QR kod və məkan</button>
    </div>
    <div id="body"><div class="spinner">Yüklənir…</div></div>`;
  root.querySelectorAll("[data-tab]").forEach((b) => b.onclick = () => { tab = b.dataset.tab; render(root, ctx); });
  const body = $("#body", root);
  if (tab === "day") return dayView(body, ctx, root);
  if (tab === "month") return monthView(body, ctx, root);
  return qrView(body, ctx, root);
}

// ── Gündəlik ──
async function dayView(body, ctx, root) {
  const d = await rpc("api_attendance_day", { p_station: ctx.station.id, p_date: day });
  const cnt = { present: 0, late: 0, absent: 0, none: 0 };
  d.rows.forEach((r) => { const x = r.record; if (!x) cnt.none++; else if (x.status === "ABSENT") cnt.absent++; else { cnt.present++; if (x.late_minutes > 0) cnt.late++; } });
  body.innerHTML = `
    <div class="row" style="margin-bottom:16px">
      <input type="date" class="input" id="day" value="${day}" max="${todayBaku()}" style="max-width:200px">
      <span class="badge ok">Gəlib: ${cnt.present}</span><span class="badge warn">Gecikib: ${cnt.late}</span>
      <span class="badge off">Qayıb: ${cnt.absent}</span><span class="badge off">Qeyd yoxdur: ${cnt.none}</span>
    </div>
    ${!d.rows.length ? emptyBox("Aktiv işçi yoxdur.") : `<div class="grid g3">${d.rows.map((r) => {
      const x = r.record;
      const status = !x ? `<span class="badge off">Qeyd yoxdur</span>`
        : x.status === "ABSENT" ? `<span class="badge off" style="background:var(--err-bg);color:var(--err-t)">Qayıb: ${ABSENCE[x.absence_reason]}</span>`
        : x.late_minutes > 0 ? `<span class="badge warn">Gecikib ${x.late_minutes} dəq</span>` : `<span class="badge ok">Vaxtında</span>`;
      return `<div class="card pad">
        <div class="row" style="gap:12px">
          <div class="avatar">${esc(r.name.split(" ").map((s) => s[0]).join("").slice(0, 2))}</div>
          <div style="flex:1"><div class="bold">${esc(r.name)}</div>
            <div class="small muted">${r.in_shift ? "Bu gün növbədə" : "Növbədə deyil"}${r.has_pin ? "" : " · <span style='color:var(--warn)'>PIN yoxdur</span>"}</div></div>
          ${status}
        </div>
        ${x && x.status === "PRESENT" ? `<div class="grid" style="grid-template-columns:1fr 1fr;gap:8px;margin-top:12px;font-size:12px">
          <div><div class="faint">Gəliş</div><div class="mono bold" style="font-size:16px">${hm(x.check_in)}</div>${x.in_distance_m != null ? `<div class="faint">${x.in_distance_m} m</div>` : ""}</div>
          <div><div class="faint">Gediş</div><div class="mono bold" style="font-size:16px">${hm(x.check_out)}</div>${x.out_distance_m != null ? `<div class="faint">${x.out_distance_m} m</div>` : ""}</div>
        </div>` : ""}
        ${x?.note ? `<div class="small muted" style="margin-top:6px">Qeyd: ${esc(x.note)}${x.source === "MANUAL" ? " (əl ilə)" : ""}</div>` : ""}
        ${d.can_manage ? `<div class="row" style="margin-top:10px">
          ${x && x.source === "QR" && x.check_in ? "" : `<button class="btn ghost sm" data-absent="${r.employee_id}">Qayıb qeyd et</button>`}
          <button class="btn ghost sm" data-manual="${r.employee_id}">Əl ilə düzəliş</button>
          ${x && x.source === "MANUAL" ? `<button class="link muted" data-clear="${r.employee_id}">Təmizlə</button>` : ""}
        </div>` : ""}
      </div>`; }).join("")}</div>`}`;
  $("#day", body).onchange = (e) => { day = e.target.value || todayBaku(); render(root, ctx); };
  const find = (id) => d.rows.find((r) => r.employee_id === id);
  const save = async (emp, data, close) => { await rpc("api_attendance_mark", { p_employee: emp, p_date: day, p_data: data }); close?.(); toast("Yadda saxlanıldı"); render(root, ctx); };
  body.querySelectorAll("[data-absent]").forEach((b) => b.onclick = () => {
    const r = find(b.dataset.absent);
    modalForm(`Qayıb — ${r.name} · ${fmtDate(day)}`, `
      <label class="field"><span class="label">Səbəb</span><select class="input" name="absence_reason" required>
        ${Object.entries(ABSENCE).map(([k, v]) => `<option value="${k}" ${r.record?.absence_reason === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      <label class="field"><span class="label">Qeyd (istəyə görə)</span><input class="input" name="note" value="${esc(r.record?.note ?? "")}"></label>`,
      (v, close) => save(r.employee_id, { status: "ABSENT", ...v }, close));
  });
  body.querySelectorAll("[data-manual]").forEach((b) => b.onclick = () => {
    const r = find(b.dataset.manual), x = r.record;
    const local = (iso) => (iso ? new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Baku", dateStyle: "short", timeStyle: "short" }).format(new Date(iso)).replace(" ", "T") : "");
    modalForm(`Əl ilə düzəliş — ${r.name}`, `
      <div class="form-grid">
        <label class="field"><span class="label">Gəliş (tarix və saat)</span><input class="input" type="datetime-local" name="in" value="${local(x?.check_in) || day + "T09:00"}" required></label>
        <label class="field"><span class="label">Gediş (istəyə görə)</span><input class="input" type="datetime-local" name="out" value="${local(x?.check_out)}"></label>
      </div>
      <label class="field"><span class="label">Səbəb (məcburi)</span><input class="input" name="note" required placeholder="Məs.: telefon xarab idi"></label>
      ${notice("info", "Düzəliş audit jurnalına əvvəlki və yeni dəyərlə yazılır.")}`,
      (v, close) => save(r.employee_id, { status: "PRESENT", check_in: v.in ? v.in + ":00+04:00" : "", check_out: v.out ? v.out + ":00+04:00" : "", note: v.note }, close));
  });
  body.querySelectorAll("[data-clear]").forEach((b) => b.onclick = () => {
    if (confirm("Əl ilə edilmiş qeyd silinsin?")) save(b.dataset.clear, { status: "CLEAR" }).catch((e) => toast(e.message, "error"));
  });
}

function modalForm(title, html, submit) {
  openModal(title, `<form id="f">${html}<div id="fmsg"></div><button class="btn block">Yadda saxla</button></form>`, {
    onMount: (body, close) => {
      const f = $("#f", body);
      f.onsubmit = (e) => {
        e.preventDefault();
        busy(f.querySelector(".btn.block"), async () => { try { await submit(formData(f), close); } catch (err) { $("#fmsg", body).innerHTML = notice("error", err.message); } });
      };
    },
  });
}

// ── Aylıq cədvəl ──
const CELL = { PRESENT: ["G", "var(--ok)"], LATE: ["Ç", "var(--warn)"], SICK: ["X", "#7c3aed"], LEAVE: ["M", "#0891b2"], EXCUSED: ["İ", "#64748b"], UNEXCUSED: ["Q", "var(--err)"] };

async function monthView(body, ctx, root) {
  const d = await rpc("api_attendance_month", { p_station: ctx.station.id, p_month: month });
  const days = Number(d.to.slice(8, 10));
  body.innerHTML = `
    <div class="row" style="margin-bottom:16px">
      <input type="month" class="input" id="month" value="${month}" style="max-width:200px">
      <button class="btn ghost" id="xls">Excel-ə ixrac</button>
      <span class="small muted">G — gəlib · Ç — gecikib · X — xəstə · M — məzuniyyət · İ — icazəli · Q — icazəsiz</span>
    </div>
    <div class="card"><div class="table-wrap"><table class="tbl" style="font-size:12px">
      <thead><tr><th>İşçi</th>${Array.from({ length: days }, (_, i) => `<th style="text-align:center;padding:6px 3px">${i + 1}</th>`).join("")}
        <th class="num">Gəlib</th><th class="num">Gecikmə</th><th class="num">Dəq</th><th class="num">X</th><th class="num">M</th><th class="num">İ</th><th class="num">Q</th><th class="num">Saat</th><th class="num">Növbə</th></tr></thead>
      <tbody>${d.rows.map((r) => `<tr><td style="white-space:nowrap">${esc(r.name)}</td>
        ${Array.from({ length: days }, (_, i) => { const c = CELL[r.days[i + 1]]; return `<td style="text-align:center;padding:6px 3px;font-weight:700;color:${c?.[1] ?? "var(--faint)"}">${c?.[0] ?? "·"}</td>`; }).join("")}
        <td class="num">${r.present}</td><td class="num">${r.late}</td><td class="num">${r.late_minutes}</td><td class="num">${r.sick}</td><td class="num">${r.leave}</td>
        <td class="num">${r.excused}</td><td class="num">${r.unexcused}</td><td class="num mono">${r.worked_hours}</td><td class="num">${r.shifts}</td></tr>`).join("")
        || `<tr><td colspan="${days + 10}" class="muted">İşçi yoxdur</td></tr>`}</tbody>
    </table></div></div>`;
  $("#month", body).onchange = (e) => { month = e.target.value || todayBaku().slice(0, 7); render(root, ctx); };
  $("#xls", body).onclick = async () => {
    await loadScript("js/vendor/xlsx.mini.min.js");
    const X = window.XLSX;
    const head = ["İşçi", ...Array.from({ length: days }, (_, i) => String(i + 1)), "Gəlib", "Gecikmə", "Gecikmə dəq", "Xəstə", "Məzuniyyət", "İcazəli", "İcazəsiz", "İşlənmiş saat", "Növbə"];
    const data = d.rows.map((r) => [r.name, ...Array.from({ length: days }, (_, i) => CELL[r.days[i + 1]]?.[0] ?? ""), r.present, r.late, r.late_minutes, r.sick, r.leave, r.excused, r.unexcused, Number(r.worked_hours), r.shifts]);
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([head, ...data]), month);
    X.writeFile(wb, `Davamiyyet-${ctx.station.name}-${month}.xlsx`);
  };
}

// ── QR kod və məkan ──
async function qrView(body, ctx, root) {
  const s = await rpc("api_station_attendance", { p_station: ctx.station.id });
  const url = s.token ? `${location.origin}${location.pathname}#/qr/${s.token}` : null;
  body.innerHTML = `
    <div class="half">
      <div class="card pad-l stack">
        <h2>${icon("pin", "ic sm")} Məntəqənin yeri</h2>
        ${s.latitude ? notice("success", `Koordinat: ${s.latitude}, ${s.longitude} · icazəli radius ${s.radius_m} m`) : notice("warn", "Koordinat təyin edilməyib — QR ilə qeyd işləməyəcək.")}
        ${s.can_manage ? `
        <div class="form-grid">
          <label class="field"><span class="label">Enlik (latitude)</span><input class="input mono" id="lat" value="${esc(s.latitude ?? "")}"></label>
          <label class="field"><span class="label">Uzunluq (longitude)</span><input class="input mono" id="lng" value="${esc(s.longitude ?? "")}"></label>
        </div>
        <label class="field"><span class="label">İcazəli radius (metr)</span><input class="input mono" id="rad" value="${s.radius_m}"><span class="hint">İşçinin telefonu məntəqədən bu məsafədən uzaqdırsa, qeyd qəbul edilmir. Tövsiyə: 100–200 m.</span></label>
        <div class="row">
          <button class="btn ghost" id="here">${icon("pin", "ic sm")} Koordinatı bu cihazdan götür</button>
          <button class="btn" id="save">Yadda saxla</button>
        </div>
        <div class="small muted">"Bu cihazdan götür" düyməsini məntəqədə olarkən telefonda basın.</div>
        <div id="msg"></div>` : ""}
      </div>
      <div class="card pad-l stack" id="print-area">
        <h2>${icon("qr", "ic sm")} QR kod</h2>
        ${url ? `
          <div style="text-align:center;background:#fff;border-radius:12px;padding:16px">
            <div class="bold" style="color:#0f172a;font-size:18px">${esc(s.name)}</div>
            <div style="color:#475569;margin-bottom:8px">Davamiyyət: QR kodu telefonla oxudun</div>
            <div id="qr" style="display:inline-block"></div>
            <div style="color:#475569;font-size:12px;margin-top:8px">Gəlişdə və gedişdə oxudun · PIN-inizi yazın</div>
          </div>
          <div class="row no-print">
            <button class="btn" id="print">${icon("print", "ic sm")} Çap et</button>
            <button class="btn ghost" id="copy">Linki kopyala</button>
            <button class="btn ghost" id="rotate">QR kodu yenilə</button>
          </div>
          <div class="small muted no-print">QR kodu məntəqədə görünən yerə yapışdırın. Kod başqasına ötürülsə belə, işçi məntəqədən uzaqdadırsa qeyd qəbul edilmir. "Yenilə" köhnə kodu dərhal etibarsız edir.</div>
          <div class="small muted no-print">İşçilərin PIN-i "İşçilər" bölməsində təyin olunur.</div>`
        : notice("info", "QR kodu yalnız davamiyyəti idarə etmə icazəsi olan istifadəçi görür.")}
      </div>
    </div>`;
  if (url) {
    const q = qrcode(0, "M"); q.addData(url); q.make();
    $("#qr", body).innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: false });
    $("#print", body).onclick = () => window.print();
    $("#copy", body).onclick = () => navigator.clipboard?.writeText(url).then(() => toast("Link kopyalandı"));
    $("#rotate", body)?.addEventListener("click", (ev) => {
      if (!s.latitude) { toast("Əvvəlcə koordinatı yadda saxlayın", "error"); return; }
      if (!confirm("Yeni QR kod yaradılsın? Köhnə çap edilmiş kod işləməyəcək.")) return;
      busy(ev.currentTarget, async () => {
        await rpc("api_station_attendance_save", { p_station: ctx.station.id, p_lat: s.latitude, p_lng: s.longitude, p_radius: String(s.radius_m), p_rotate: true });
        toast("Yeni QR kod yaradıldı. Çap edib köhnəsini dəyişin."); render(root, ctx);
      });
    });
  }
  if (s.can_manage) {
    $("#here", body).onclick = (ev) => {
      if (!navigator.geolocation) { $("#msg", body).innerHTML = notice("error", "Bu cihaz yer məlumatını dəstəkləmir"); return; }
      const btn = ev.currentTarget; btn.disabled = true; btn.textContent = "Yer təyin edilir…";
      navigator.geolocation.getCurrentPosition((p) => {
        $("#lat", body).value = p.coords.latitude.toFixed(6); $("#lng", body).value = p.coords.longitude.toFixed(6);
        btn.disabled = false; btn.innerHTML = `${icon("pin", "ic sm")} Koordinatı bu cihazdan götür`;
        $("#msg", body).innerHTML = notice("info", `Dəqiqlik: ±${Math.round(p.coords.accuracy)} m. "Yadda saxla" basın.`);
      }, (err) => {
        btn.disabled = false; btn.innerHTML = `${icon("pin", "ic sm")} Koordinatı bu cihazdan götür`;
        $("#msg", body).innerHTML = notice("error", "Yer alınmadı: " + err.message);
      }, { enableHighAccuracy: true, timeout: 20000 });
    };
    $("#save", body).onclick = (ev) => busy(ev.currentTarget, async () => {
      try {
        await rpc("api_station_attendance_save", { p_station: ctx.station.id, p_lat: $("#lat", body).value, p_lng: $("#lng", body).value, p_radius: $("#rad", body).value, p_rotate: false });
        toast("Yadda saxlanıldı"); render(root, ctx);
      } catch (e) { $("#msg", body).innerHTML = notice("error", e.message); }
    });
  }
}
