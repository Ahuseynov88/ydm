// İŞÇİNİN QR SƏHİFƏSİ (giriş tələb etmir): QR kod → PIN → telefonun yeri → gəliş / gediş.
import { rpc } from "../api.js";
import { esc, notice, $ } from "../ui.js";
import { fmtDateTime } from "../format.js";
import { logoHtml } from "../app.js";

export async function render(app, token) {
  let info;
  try { info = await rpc("api_qr_info", { p_station_token: token }, { auth: false }); }
  catch (e) { app.innerHTML = shell(notice("error", e.message)); return; }

  app.innerHTML = shell(`
    <div class="bold" style="font-size:18px;text-align:center">${esc(info.station_name)}</div>
    <div class="muted small" style="text-align:center;margin-bottom:12px">Gəliş / gediş qeydi · ${fmtDateTime(new Date())}</div>
    ${info.ready ? "" : notice("warn", "Məntəqənin koordinatları hələ təyin edilməyib. Rəhbərə müraciət edin.")}
    <form id="qf" class="stack">
      <input class="input mono" id="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="6" placeholder="PIN" aria-label="PIN"
             style="font-size:28px;text-align:center;letter-spacing:.4em;padding:14px">
      <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, "⌫", 0, "OK"].map((k) => `<button type="button" class="btn ${k === "OK" ? "" : "ghost"}" data-k="${k}">${k}</button>`).join("")}</div>
      <div id="res"></div>
    </form>`);

  const pin = $("#pin", app), res = $("#res", app);
  app.querySelectorAll("[data-k]").forEach((b) => b.onclick = () => {
    const k = b.dataset.k;
    if (k === "⌫") pin.value = pin.value.slice(0, -1);
    else if (k === "OK") submit();
    else if (pin.value.length < 6) pin.value += k;
  });
  $("#qf", app).onsubmit = (e) => { e.preventDefault(); submit(); };

  let sending = false;
  function submit() {
    if (sending) return;
    if (!/^\d{4,6}$/.test(pin.value)) { res.innerHTML = notice("error", "PIN 4–6 rəqəmdir"); return; }
    if (!navigator.geolocation) { res.innerHTML = notice("error", "Bu telefon yer məlumatını dəstəkləmir"); return; }
    sending = true;
    res.innerHTML = notice("info", "Yeriniz yoxlanılır…");
    navigator.geolocation.getCurrentPosition(
      (p) => send(p.coords.latitude, p.coords.longitude, p.coords.accuracy),
      (err) => { sending = false; res.innerHTML = notice("error", err.code === 1
        ? "Məkan icazəsi verilməyib. Telefonun ayarlarında brauzerə məkan (GPS) icazəsi verin və yenidən cəhd edin."
        : "Yer təyin edilmədi. GPS-i yandırıb yenidən cəhd edin."); },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  }
  async function send(lat, lng, acc) {
    try {
      const r = await rpc("api_attendance_scan", { p_station_token: token, p_pin: pin.value, p_lat: String(lat), p_lng: String(lng), p_accuracy: String(acc) }, { auth: false });
      pin.value = "";
      if (r.error) { res.innerHTML = notice("error", r.error); return; }
      const t = fmtDateTime(r.at).slice(11);
      res.innerHTML = r.action === "IN"
        ? `<div class="result ok"><div class="big">✓ Gəliş qeyd olundu</div><div>${esc(r.employee)}</div><div class="mono big">${t}</div>
             ${r.late_minutes > 0 ? `<div style="color:var(--warn)">Gecikmə: ${r.late_minutes} dəqiqə</div>` : `<div>Vaxtında</div>`}</div>`
        : `<div class="result ok"><div class="big">✓ Gediş qeyd olundu</div><div>${esc(r.employee)}</div><div class="mono big">${t}</div>
             <div>İşlənmiş vaxt: ${Math.floor(r.worked_minutes / 60)} saat ${r.worked_minutes % 60} dəq</div></div>`;
    } catch (e) { res.innerHTML = notice("error", e.message); }
    finally { sending = false; }
  }
}

function shell(inner) {
  return `<div class="login"><div class="card" style="width:100%;max-width:380px;padding:24px">
    <div class="row" style="justify-content:center;gap:12px;margin-bottom:16px">${logoHtml(44)}<div class="bold" style="font-size:18px">YDM · Davamiyyət</div></div>
    ${inner}</div></div>`;
}
