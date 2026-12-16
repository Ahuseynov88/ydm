// TALON / KART OXUT — işçi telefonun kamerası ilə QR oxudur və ya kassir USB skaner / əl ilə nömrə yazır.
// Oxudulan kod əvvəlcə yoxlanılır (heç nə yazılmır), işçi təsdiqləyəndən sonra satış növbəyə düşür.
// Müştərinin limiti keçilirsə, rəhbər yerində təsdiqləyir (js/limit.js).
import { rpc } from "../api.js";
import { esc, notice, toast, busy, icon, $, loadScript } from "../ui.js";
import { fmtNum, fmtMoney, fmtPrice, fmtDateTime, mul, subtract, isNeg } from "../format.js";
import { PAY_SOURCE } from "../labels.js";
import { withLimit } from "../limit.js";

let stream = null, timer = null;
function stopCamera() {
  clearInterval(timer); timer = null;
  stream?.getTracks().forEach((t) => t.stop()); stream = null;
}
window.addEventListener("hashchange", stopCamera);

export async function render(root, ctx) {
  stopCamera();
  root.innerHTML = `
    <div class="page-head"><div><h1>Talon / kart oxut</h1><p>${esc(ctx.station.name)} · QR talon və ya avtomobil kartını oxudun</p></div></div>
    <div class="split">
      <div class="stack">
        <div class="card pad-l stack">
          <button class="btn block" id="cam" style="padding:16px;font-size:16px">${icon("scan", "ic")} Kameranı aç</button>
          <div id="camwrap" class="hidden" style="position:relative;border-radius:12px;overflow:hidden;background:#000">
            <video id="video" playsinline muted style="width:100%;display:block;max-height:60vh;object-fit:cover"></video>
            <div style="position:absolute;inset:18% 18%;border:3px solid rgba(255,255,255,.85);border-radius:16px;pointer-events:none"></div>
          </div>
          <form id="manual" class="row" autocomplete="off">
            <input class="input mono" id="code" placeholder="USB skaner və ya nömrə: T7K3M9QX / V…" style="flex:1;min-width:200px" autocapitalize="characters">
            <button class="btn ghost">Yoxla</button>
          </form>
          <div class="small muted">Telefonda: kameranı açıb QR-i çərçivəyə tutun. Kompüterdə: USB skaner bu sahəyə özü yazır. Kod oxunmursa, talonun altındakı nömrəni yazın.</div>
        </div>
        <div id="result"></div>
      </div>
      <div class="card pad-l"><h2 style="margin-bottom:12px">Bu növbədə oxudulanlar</h2><div id="recent" class="small muted">Yüklənir…</div></div>
    </div>`;

  const code = $("#code", root), result = $("#result", root);
  if (!matchMedia("(pointer: coarse)").matches) code.focus();
  let last = "", lastAt = 0, busyLookup = false;

  const loadRecent = async () => {
    const rows = await rpc("api_scan_recent", { p_station: ctx.station.id });
    const el = $("#recent", root); if (!el) return;
    el.innerHTML = rows.length ? rows.map((r) => `<div class="kv" style="font-size:13px;color:var(--text);${r.voided ? "text-decoration:line-through;opacity:.55" : ""}">
      <span>${fmtDateTime(r.at).slice(11)} · ${esc(PAY_SOURCE[r.source])} · ${esc(r.plate ?? r.coupon_code ?? "")}<br><span class="muted">${esc(r.customer)} · ${esc(r.employee)}</span></span>
      <span class="mono" style="text-align:right">${fmtNum(r.liters, 2)} L<br>${fmtMoney(r.amount)}</span></div>`).join("") : "Hələ oxudulmayıb";
  };
  loadRecent().catch(() => {});

  async function lookup(text) {
    text = String(text ?? "").trim(); if (!text || busyLookup) return;
    if (text === last && Date.now() - lastAt < 4000) return;
    last = text; lastAt = Date.now(); busyLookup = true;
    try {
      const d = await rpc("api_scan_lookup", { p_station: ctx.station.id, p_text: text });
      navigator.vibrate?.(d.ok ? 80 : [60, 60, 60]);
      show(text, d);
    } catch (e) {
      navigator.vibrate?.([60, 60, 60]);
      result.innerHTML = `<div class="card pad-l" style="box-shadow:0 0 0 2px var(--err)">${notice("error", e.message)}</div>`;
    } finally { busyLookup = false; }
  }

  function empSelect(d) {
    const mine = d.employees.some((e) => e.id === d.my_employee) ? d.my_employee : null;
    if (d.employees.length === 1 || mine) {
      const e = d.employees.find((x) => x.id === (mine ?? d.employees[0]?.id));
      return e ? `<input type="hidden" name="employee" value="${e.id}"><div class="small muted">Yanacağı vuran: <b>${esc(e.name)}</b></div>` : "";
    }
    return `<label class="field"><span class="label">Yanacağı vuran işçi</span><select class="input" name="employee" required><option value="">— seçin —</option>
      ${d.employees.map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join("")}</select></label>`;
  }

  function show(text, d) {
    const head = `<div class="row" style="gap:10px"><span class="dot" style="width:14px;height:14px;background:${esc(d.fuel_color ?? "#64748b")}"></span>
      <span class="bold" style="font-size:18px">${esc(d.fuel_name)}</span><span class="badge ${d.ok ? "ok" : "off"}" style="margin-left:auto">${d.kind === "COUPON" ? "QR talon" : "Avtomobil kartı"} · ${esc(d.code)}</span></div>`;
    if (!d.ok) {
      result.innerHTML = `<div class="card pad-l stack" style="box-shadow:0 0 0 2px var(--err)">${head}
        <div class="small">${esc(d.customer)}${d.plate ? " · " + esc(d.plate) : ""}</div>${notice("error", d.error)}</div>`;
      return;
    }
    if (d.kind === "COUPON") {
      result.innerHTML = `<form class="card pad-l stack" id="act" style="box-shadow:0 0 0 2px var(--ok)">${head}
        <div style="font-size:40px;font-weight:800;text-align:center" class="mono">${fmtNum(d.liters, 2)} L</div>
        <div class="kv"><span>Müştəri</span><span class="bold">${esc(d.customer)}</span></div>
        <div class="kv"><span>Etibarlıdır</span><span>${fmtDateTime(d.valid_until)}-dək</span></div>
        <div class="kv"><span>Növbəyə talon kimi yazılır</span><span class="mono">${fmtNum(d.liters, 2)} × ${fmtPrice(d.price)} = ${fmtMoney(d.amount)}</span></div>
        ${empSelect(d)}
        <button class="btn success block" style="padding:16px;font-size:16px">Yanacağı verdim — təsdiqlə</button>
        <button type="button" class="btn ghost block" id="cancel">İmtina</button></form>`;
    } else {
      const left = (lim, used) => lim ? subtract(lim, used, 3) : null;
      const dayLeft = left(d.daily_limit_l, d.day_l), monLeft = left(d.monthly_limit_l, d.month_l);
      result.innerHTML = `<form class="card pad-l stack" id="act" style="box-shadow:0 0 0 2px var(--ok)">${head}
        <div style="font-size:30px;font-weight:800;text-align:center;letter-spacing:1px" class="mono">${esc(d.plate)}</div>
        <div class="kv"><span>Müştəri</span><span class="bold">${esc(d.customer)}</span></div>
        <div class="kv"><span>${d.payment_mode === "PREPAID" ? "Avans balansı" : "Balans (− borc)"}</span><span class="mono" style="color:${isNeg(d.balance) ? "var(--err)" : "var(--text)"}">${fmtMoney(d.balance)}</span></div>
        ${d.payment_mode === "CREDIT" && d.credit_limit ? `<div class="kv"><span>Borc limiti</span><span class="mono">${fmtMoney(d.credit_limit)}</span></div>` : ""}
        ${d.daily_limit_l ? `<div class="kv"><span>Gündəlik limit: qalıb</span><span class="mono">${fmtNum(dayLeft, 2)} / ${fmtNum(d.daily_limit_l, 0)} L</span></div>` : ""}
        ${d.monthly_limit_l ? `<div class="kv"><span>Aylıq limit: qalıb</span><span class="mono">${fmtNum(monLeft, 2)} / ${fmtNum(d.monthly_limit_l, 0)} L</span></div>` : ""}
        <label class="field"><span class="label">Vurulan litr</span><input class="input num mono" name="liters" inputmode="decimal" required style="font-size:28px;padding:14px"></label>
        <div class="kv bold" id="amt" style="font-size:15px;color:var(--text)"></div>
        ${empSelect(d)}
        <button class="btn success block" style="padding:16px;font-size:16px">Təsdiqlə</button>
        <button type="button" class="btn ghost block" id="cancel">İmtina</button></form>`;
      const li = $("[name=liters]", result);
      li.focus();
      li.oninput = () => { const a = mul(li.value, d.price, 2); $("#amt", result).innerHTML = a ? `<span>${fmtNum(li.value.replace(",", "."), 2)} L × ${fmtPrice(d.price)}</span><span class="mono">${fmtMoney(a)}</span>` : ""; };
    }
    $("#cancel", result).onclick = reset;
    const f = $("#act", result);
    f.onsubmit = (ev) => {
      ev.preventDefault();
      const emp = f.employee?.value || null;
      busy(f.querySelector(".btn.success"), async () => {
        try {
          const r = await withLimit(ctx, (approval) => d.kind === "COUPON"
            ? rpc("api_coupon_redeem", { p_station: ctx.station.id, p_text: text, p_employee: emp, p_approval: approval })
            : rpc("api_vehicle_fill", { p_station: ctx.station.id, p_text: text, p_liters: f.liters.value, p_employee: emp, p_approval: approval }));
          toast(`Yazıldı: ${fmtNum(r.liters, 2)} L · ${fmtMoney(r.amount)}`);
          navigator.vibrate?.(150);
          reset(); loadRecent();
        } catch (e) {
          f.querySelector(".notice.error")?.remove();
          f.insertAdjacentHTML("afterbegin", notice("error", e.message));
        }
      });
    };
  }

  function reset() { result.innerHTML = ""; last = ""; code.value = ""; if (!stream && !matchMedia("(pointer: coarse)").matches) code.focus(); }

  $("#manual", root).onsubmit = (e) => { e.preventDefault(); last = ""; lookup(code.value); code.select(); };

  // ── Kamera ──
  $("#cam", root).onclick = async (ev) => {
    const btn = ev.currentTarget;
    if (stream) { stopCamera(); $("#camwrap", root).classList.add("hidden"); btn.innerHTML = `${icon("scan", "ic")} Kameranı aç`; return; }
    if (!navigator.mediaDevices?.getUserMedia) { toast("Bu brauzer kameranı dəstəkləmir. Nömrəni əl ilə yazın.", "error"); return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false });
    } catch (e) {
      toast("Kameraya icazə verilmədi. Brauzerin ayarlarında kameraya icazə verin.", "error"); return;
    }
    const video = $("#video", root);
    video.srcObject = stream; await video.play();
    $("#camwrap", root).classList.remove("hidden");
    btn.innerHTML = `${icon("x", "ic")} Kameranı bağla`;
    let detect;
    if ("BarcodeDetector" in window && (await BarcodeDetector.getSupportedFormats?.())?.includes("qr_code")) {
      const bd = new BarcodeDetector({ formats: ["qr_code"] });
      detect = async () => (await bd.detect(video))[0]?.rawValue;
    } else {
      await loadScript("js/vendor/jsQR.min.js");
      const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
      detect = async () => {
        const w = video.videoWidth, h = video.videoHeight; if (!w) return null;
        const s = Math.min(1, 640 / w); c.width = w * s; c.height = h * s;
        g.drawImage(video, 0, 0, c.width, c.height);
        return window.jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: "dontInvert" })?.data;
      };
    }
    let running = false;
    timer = setInterval(async () => {
      if (running || busyLookup || $("#act", root)) return;
      running = true;
      try { const t = await detect(); if (t) lookup(t); } catch {} finally { running = false; }
    }, 250);
  };
}
