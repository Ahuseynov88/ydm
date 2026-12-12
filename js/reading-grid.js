// Sayğac kartları: solda kalonkanın şəkli (adı, yanacaq növləri və qiymətləri yalnız şəkildə),
// sağda hər tapança üçün yığcam sətir: nömrə · əvvəlki göstərici · yeni göstərici · satış (litr və məbləğ).
// Manual (mexaniki) sayğac Tənzimləmələrdə aktiv edilibsə, sətirdə ikinci xana görünür.
import { esc } from "./ui.js";
import { fmtNum, fmtDateTime, subtract, isNeg, isZero, mul } from "./format.js";

/**
 * nozzles: [{id, name, dispenser_id, dispenser_name, tank_name, fuel_name, fuel_color, price, base:{electronic, manual, label, at, is_correction}}]
 * values:  {id: {electronic, manual}} — dəyişdikcə yenilənir
 * opts:    {newLabel, extra(n) → HTML, manual: boolean, readonly: boolean}
 */
export function readingGridHtml(nozzles, values, { newLabel, extra, manual = false, readonly = false } = {}) {
  const groups = new Map();
  nozzles.forEach((n) => {
    const k = n.dispenser_id ?? n.dispenser_name;
    if (!groups.has(k)) groups.set(k, { name: n.dispenser_name, list: [] });
    groups.get(k).list.push(n);
  });
  const baseLabel = nozzles[0]?.base?.label ?? "Əvvəlki";
  return `<div class="disp-grid">${[...groups.values()].map((g) => `
    <section class="card disp-card ${readonly ? "ro" : ""}">
      <div class="disp-art">${dispenserSvg(g.name, g.list)}</div>
      <div class="disp-rows">
        <div class="nz-hd"><span>№</span><span>${esc(baseLabel)}</span>${readonly ? "" : `<span>${esc(newLabel)}</span>${manual ? "<span>Manual</span>" : ""}<span style="text-align:right">Satış</span>`}</div>
        ${g.list.map((n, i) => row(n, i + 1, values[n.id] ?? { electronic: "", manual: "" }, newLabel, extra, manual, readonly)).join("")}
      </div>
    </section>`).join("")}</div>`;
}

function row(n, num, v, newLabel, extra, manual, readonly) {
  const inp = (k) => `<input class="input num mono nz-in" inputmode="decimal" autocomplete="off" data-id="${n.id}" data-k="${k}" value="${esc(v[k] ?? "")}"
      aria-label="${esc(n.dispenser_name)} ${num} ${k === "electronic" ? "elektron" : "manual"} ${esc(newLabel)}">`;
  return `
    <div class="nz ${readonly ? "ro" : ""} ${manual && !readonly ? "man" : ""}" data-nozzle="${n.id}" style="--c:${esc(n.fuel_color)}" title="${esc(n.fuel_name)} · ${esc(n.name)} · ${esc(n.tank_name)}">
      <span class="nz-num">${num}</span>
      <span class="nz-prev mono" title="${n.base?.at ? fmtDateTime(n.base.at) : ""}">${n.base ? fmtNum(n.base.electronic, 3) : "—"}</span>
      ${readonly ? "" : inp("electronic")}
      ${manual && !readonly ? inp("manual") : ""}
      ${readonly ? "" : `<span class="nz-diff mono" data-diff="electronic">—</span>`}
      ${extra ? `<span class="nz-x">${extra(n)}</span>` : ""}
      <div class="nz-foot" data-foot></div>
    </div>`;
}

/** Kalonkanın sxematik şəkli: başlıqda adı, ekranda yanacaq növləri və qiymətləri, altda nömrəli tapança yuvaları */
export function dispenserSvg(name, list) {
  const fuels = [];
  list.forEach((z) => { if (!fuels.some((f) => f.name === z.fuel_name)) fuels.push({ name: z.fuel_name, color: z.fuel_color, price: z.price }); });
  const W = 160, rowH = 19, panelY = 32, panelH = 8 + fuels.length * rowH;
  const hY = panelY + panelH + 10;                    // tapança yuvaları
  const n = list.length, slotW = Math.min(26, (W - 36) / Math.max(n, 1) - 4);
  const bodyH = hY + 40;
  const H = bodyH + 16;
  const slots = list.map((z, i) => {
    const x = 18 + 4 + i * ((W - 36) / n) + ((W - 36) / n - slotW) / 2;
    return `<rect x="${x}" y="${hY}" width="${slotW}" height="28" rx="3" fill="#15181d" stroke="#3a3f47"/>
      <rect x="${x}" y="${hY}" width="${slotW}" height="5" rx="2" fill="${esc(z.fuel_color || "#888")}"/>
      <text x="${x + slotW / 2}" y="${hY + 21}" text-anchor="middle" font-size="11" font-weight="700" fill="#e9e4d8" font-family="Inter,system-ui,sans-serif">${i + 1}</text>`;
  }).join("");
  const rows = fuels.map((f, i) => {
    const y = panelY + 6 + i * rowH;
    return `<rect x="24" y="${y + 2}" width="4" height="12" rx="1" fill="${esc(f.color || "#888")}"/>
      <text x="32" y="${y + 12}" font-size="11" font-weight="600" fill="#d9d3c5" font-family="Inter,system-ui,sans-serif">${esc(trunc(f.name, 8))}</text>
      <text x="${W - 24}" y="${y + 12}" text-anchor="end" font-size="11" font-weight="700" fill="#f2c96b" font-family="ui-monospace,Menlo,monospace">${f.price ? esc(fmtNum(f.price, 2)) + " ₼" : "—"}</text>`;
  }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(name)}">
    <defs><linearGradient id="dsb" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2a2e35"/><stop offset=".55" stop-color="#353a42"/><stop offset="1" stop-color="#23272d"/></linearGradient></defs>
    <rect x="22" y="${bodyH + 2}" width="${W - 44}" height="8" rx="2" fill="#1a1c20" opacity=".55"/>
    <rect x="12" y="4" width="${W - 24}" height="${bodyH}" rx="6" fill="url(#dsb)" stroke="#454b54"/>
    <rect x="12" y="4" width="${W - 24}" height="22" rx="6" fill="#16191d"/>
    <rect x="12" y="22" width="${W - 24}" height="1.5" fill="#c98d2e"/>
    <text x="${W / 2}" y="18.5" text-anchor="middle" font-size="11.5" font-weight="700" fill="#f4eee2" font-family="Inter,system-ui,sans-serif" letter-spacing=".3">${esc(trunc(name, 16))}</text>
    <rect x="20" y="${panelY}" width="${W - 40}" height="${panelH}" rx="3" fill="#0b0d10" stroke="#2c3138"/>
    ${rows}
    ${slots}
  </svg>`;
}
const trunc = (s, k) => (s = String(s ?? ""), s.length > k ? s.slice(0, k - 1) + "…" : s);

/** Sətirləri canlı edir: yazılan dəyəri values-ə yazır və satışı (litr, məbləğ) yeniləyir. */
export function bindReadingGrid(root, nozzles, values, onChange) {
  const byId = new Map(nozzles.map((n) => [n.id, n]));
  const update = (id) => {
    const n = byId.get(id); const el = root.querySelector(`[data-nozzle="${id}"]`);
    if (!n || !el) return;
    const v = values[id] ?? {};
    const d = {};
    for (const k of ["electronic", "manual"]) d[k] = n.base && v[k] && el.querySelector(`[data-k="${k}"]`) ? subtract(v[k], n.base[k]) : null;
    const box = el.querySelector(`[data-diff="electronic"]`);
    if (box) {
      const amt = d.electronic !== null && n.price ? mul(d.electronic, n.price, 2) : null;
      box.classList.toggle("neg", isNeg(d.electronic));
      box.innerHTML = d.electronic === null ? "—" : `<b>${fmtNum(d.electronic, 3)} L</b>${amt !== null ? `<small>${fmtNum(amt, 2)} ₼</small>` : ""}`;
    }
    const neg = isNeg(d.electronic) || isNeg(d.manual);
    const mm = d.electronic !== null && d.manual !== null ? subtract(d.electronic, d.manual) : null;
    el.classList.toggle("bad", neg);
    el.querySelector("[data-foot]").innerHTML = [
      neg ? `<span style="color:var(--err);font-weight:700">⚠ Göstərici əvvəlkindən aşağıdır</span>` : "",
      mm !== null && !isZero(mm) ? `<span style="color:var(--warn)">Elektron–manual fərqi: ${fmtNum(mm, 3)} L</span>` : "",
      n.base?.is_correction ? `<span class="muted">Açılış düzəliş edilib</span>` : "",
    ].filter(Boolean).join(" · ");
  };
  root.querySelectorAll("input[data-id]").forEach((inp) => {
    inp.addEventListener("input", () => {
      const id = inp.dataset.id;
      values[id] = { ...(values[id] ?? { electronic: "", manual: "" }), [inp.dataset.k]: inp.value };
      update(id);
      onChange?.();
    });
    // Enter → növbəti xana
    inp.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      const all = [...root.querySelectorAll("input[data-id]")];
      all[all.indexOf(inp) + 1]?.focus();
    });
  });
  nozzles.forEach((n) => update(n.id));
}
