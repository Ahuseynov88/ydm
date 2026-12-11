// Sayğac kartları: hər kalonka üçün böyük şəkil (çizim), altında tapançaların göstərici xanaları.
// Manual (mexaniki) sayğac Tənzimləmələrdə aktiv edilibsə, hər tapançada ikinci xana görünür.
// Yazdıqca satış (litr və məbləğ) canlı hesablanır (dəqiq onluq hesabla).
import { esc, icon } from "./ui.js";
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
  return `<div class="disp-grid">${[...groups.values()].map((g) => `
    <section class="card disp-card">
      <div class="disp-art" aria-hidden="true">${dispenserSvg(g.name, g.list)}</div>
      <div class="disp-name">${icon("pump", "ic sm")} ${esc(g.name)}</div>
      <div class="disp-nozzles">${g.list.map((n, i) => nozzleBox(n, i + 1, values[n.id] ?? { electronic: "", manual: "" }, newLabel, extra, manual, readonly)).join("")}</div>
    </section>`).join("")}</div>`;
}

function nozzleBox(n, num, v, newLabel, extra, manual, readonly) {
  const inp = (k, big) => `<input class="input num mono ${big ? "big" : ""}" inputmode="decimal" autocomplete="off" data-id="${n.id}" data-k="${k}" value="${esc(v[k] ?? "")}"
      placeholder="${esc(k === "electronic" ? newLabel : "Manual")}" aria-label="${esc(n.dispenser_name)} ${esc(n.name)} ${k === "electronic" ? "elektron" : "manual"} ${esc(newLabel)}" ${readonly ? "disabled" : ""}>`;
  return `
    <div class="nz" data-nozzle="${n.id}" style="--c:${esc(n.fuel_color)}">
      <div class="nz-head">
        <span class="nz-num">${num}</span>
        <div style="flex:1;min-width:0"><div class="bold">${esc(n.fuel_name)} <span class="muted" style="font-weight:500">· ${esc(n.name)}</span></div>
          <div class="small muted">${esc(n.tank_name)}${n.price ? ` · ${fmtNum(n.price, 2)} ₼/L` : ""}</div></div>
        ${extra ? extra(n) : ""}
      </div>
      <div class="kv"><span>${esc(n.base?.label ?? "Əvvəlki")}</span><span class="mono">${n.base ? fmtNum(n.base.electronic, 3) : "—"}</span></div>
      ${readonly ? "" : inp("electronic", true)}
      ${readonly ? "" : `<div class="kv nz-diff" data-diff="electronic"><span>Satış</span><span class="mono">—</span></div>`}
      ${manual && !readonly ? `<details class="nz-man" ${v.manual ? "open" : ""}><summary>Manual sayğac${n.base ? ` · əvvəlki ${fmtNum(n.base.manual, 3)}` : ""}</summary>
        ${inp("manual", false)}<div class="kv" data-diff="manual"><span>Manual fərq</span><span class="mono">—</span></div></details>` : ""}
      <div class="nz-foot" data-foot></div>
      ${n.base?.at ? `<div class="nz-foot faint">${fmtDateTime(n.base.at)}</div>` : ""}
    </div>`;
}

/** Kalonkanın sadə çizimi: gövdə, ekran, hər tapança yanacaq rəngində (nömrə ilə) */
export function dispenserSvg(name, list) {
  const n = Math.max(list.length, 1);
  const W = 220, H = 230;
  const left = list.filter((_, i) => i % 2 === 0), right = list.filter((_, i) => i % 2 === 1);
  const holster = (x, side, idx, total, nz, num) => {
    const y = 104 + idx * Math.min(38, 90 / Math.max(total, 1));
    const c = esc(nz.fuel_color || "#888");
    const dir = side === "L" ? -1 : 1;
    const hx = x + dir * 14;
    return `
      <path d="M${x} ${y + 6} C ${x + dir * 30} ${y + 40}, ${x + dir * 26} ${y + 90}, ${x + dir * 8} ${H - 22}" fill="none" stroke="#1d1a14" stroke-width="4" stroke-linecap="round" opacity=".55"/>
      <rect x="${Math.min(x, hx)}" y="${y - 2}" width="14" height="18" rx="3" fill="#2a2418"/>
      <g transform="translate(${hx} ${y + 2})">
        <rect x="${dir < 0 ? -12 : -2}" y="-6" width="14" height="22" rx="4" fill="${c}"/>
        <path d="M${dir < 0 ? -12 : 12} 0 l${dir * 10} -6" stroke="${c}" stroke-width="4" stroke-linecap="round"/>
        <circle cx="${dir < 0 ? -5 : 5}" cy="24" r="9" fill="#0d0f13" stroke="${c}" stroke-width="2"/>
        <text x="${dir < 0 ? -5 : 5}" y="28" text-anchor="middle" font-size="11" font-weight="800" fill="#f8d283" font-family="Inter,system-ui,sans-serif">${num}</text>
      </g>`;
  };
  const chips = list.map((z, i) => {
    const cw = 120 / n, x = 50 + i * cw;
    return `<rect x="${x + 2}" y="78" width="${cw - 4}" height="14" rx="3" fill="${esc(z.fuel_color || "#888")}"/>
      <text x="${x + cw / 2}" y="88.5" text-anchor="middle" font-size="8" font-weight="700" fill="#fff" font-family="Inter,system-ui,sans-serif">${esc(shortFuel(z.fuel_name))}</text>`;
  }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img">
    <defs>
      <linearGradient id="dg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2b2519"/><stop offset=".5" stop-color="#3a3122"/><stop offset="1" stop-color="#211c13"/></linearGradient>
      <linearGradient id="dgold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f8d283"/><stop offset="1" stop-color="#c98d2e"/></linearGradient>
    </defs>
    <rect x="34" y="${H - 18}" width="152" height="12" rx="4" fill="#191612"/>
    <rect x="44" y="14" width="132" height="${H - 32}" rx="14" fill="url(#dg)" stroke="url(#dgold)" stroke-width="2"/>
    <rect x="44" y="14" width="132" height="10" rx="5" fill="url(#dgold)"/>
    <rect x="56" y="32" width="108" height="40" rx="6" fill="#0b0d10" stroke="#5a4a2c"/>
    <text x="110" y="49" text-anchor="middle" font-size="9" fill="#c9b48a" font-family="Inter,system-ui,sans-serif">${esc(trunc(name, 18))}</text>
    <text x="110" y="65" text-anchor="middle" font-size="12" font-weight="800" fill="#f8d283" font-family="ui-monospace,Menlo,monospace" letter-spacing="1">0000.00</text>
    ${chips}
    <rect x="62" y="${H - 80}" width="96" height="40" rx="6" fill="#16130d" stroke="#4a3d25"/>
    <path d="M110 ${H - 72} c 8 10 8 18 0 22 c -8 -4 -8 -12 0 -22 z" fill="url(#dgold)"/>
    ${left.map((z, i) => holster(44, "L", i, left.length, z, i * 2 + 1)).join("")}
    ${right.map((z, i) => holster(176, "R", i, right.length, z, i * 2 + 2)).join("")}
  </svg>`;
}
const trunc = (s, k) => (s = String(s ?? ""), s.length > k ? s.slice(0, k - 1) + "…" : s);
const shortFuel = (s) => String(s ?? "").replace(/^A[İI]-?/i, "").slice(0, 6) || "—";

/** Kartları canlı edir: yazılan dəyəri values-ə yazır və fərqi (litr, məbləğ) yeniləyir. */
export function bindReadingGrid(root, nozzles, values, onChange) {
  const byId = new Map(nozzles.map((n) => [n.id, n]));
  const update = (id) => {
    const n = byId.get(id); const el = root.querySelector(`[data-nozzle="${id}"]`);
    if (!n || !el) return;
    const v = values[id] ?? {};
    const d = {};
    for (const k of ["electronic", "manual"]) {
      const box = el.querySelector(`[data-diff="${k}"]`);
      if (!box) { d[k] = null; continue; }
      d[k] = n.base && v[k] ? subtract(v[k], n.base[k]) : null;
      box.classList.toggle("neg", isNeg(d[k]));
      const amt = k === "electronic" && d[k] !== null && n.price ? mul(d[k], n.price, 2) : null;
      box.lastElementChild.textContent = d[k] === null ? "—" : fmtNum(d[k], 3) + " L" + (amt !== null ? ` · ${fmtNum(amt, 2)} ₼` : "");
    }
    const neg = isNeg(d.electronic) || isNeg(d.manual);
    const mm = d.electronic !== null && d.manual !== null ? subtract(d.electronic, d.manual) : null;
    el.classList.toggle("bad", neg);
    el.querySelector("[data-foot]").innerHTML = [
      neg ? `<div style="color:var(--err);font-weight:700">⚠ Yeni göstərici əvvəlkindən aşağıdır</div>` : "",
      mm !== null && !isZero(mm) ? `<div style="color:var(--warn)">Elektron–manual fərqi: ${fmtNum(mm, 3)} L</div>` : "",
      n.base?.is_correction ? `<div class="muted">Açılış göstəricisi düzəliş edilib</div>` : "",
    ].join("");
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
