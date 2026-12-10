// Tapança kartları: hər tapança üçün əvvəlki göstərici + yeni göstərici (elektron və manual).
// Yazdıqca "Fərq" canlı hesablanır (dəqiq onluq hesabla).
import { esc, icon } from "./ui.js";
import { fmtNum, fmtDateTime, subtract, isNeg, isZero } from "./format.js";

/**
 * nozzles: [{id, name, dispenser_name, tank_name, fuel_name, fuel_color, price, base:{electronic, manual, label, at, is_correction}}]
 * values:  {id: {electronic, manual}} — dəyişdikcə yenilənir
 * opts:    {newLabel, extra(n) → HTML (kartın başlığına əlavə düymə)}
 */
export function readingGridHtml(nozzles, values, { newLabel, extra } = {}) {
  const groups = new Map();
  nozzles.forEach((n) => groups.set(n.dispenser_name, [...(groups.get(n.dispenser_name) ?? []), n]));
  return [...groups.entries()].map(([disp, list]) => `
    <div class="disp-title">${icon("pump", "ic sm")} ${esc(disp)}</div>
    <div class="grid g2">${list.map((n) => card(n, values[n.id] ?? { electronic: "", manual: "" }, newLabel, extra)).join("")}</div>`).join("");
}

function card(n, v, newLabel, extra) {
  return `
  <div class="card nozzle" data-nozzle="${n.id}" style="--c:${esc(n.fuel_color)}">
    <div class="nozzle-head">
      <div class="nozzle-icon">${icon("pump")}</div>
      <div style="flex:1"><div class="bold">${esc(n.name)}</div>
        <div class="small muted">${esc(n.fuel_name)} · ${esc(n.tank_name)}${n.price ? ` · ${fmtNum(n.price, 2)} ₼/L` : ""}</div></div>
      ${extra ? extra(n) : ""}
    </div>
    <div class="nozzle-cols">${["electronic", "manual"].map((k) => `
      <div>
        <div class="cap">${k === "electronic" ? "Elektron" : "Manual"}</div>
        <div class="kv"><span>${esc(n.base?.label ?? "Əvvəlki")}</span><span class="mono">${n.base ? fmtNum(n.base[k], 3) : "—"}</span></div>
        <input class="input num mono" inputmode="decimal" autocomplete="off" data-id="${n.id}" data-k="${k}" value="${esc(v[k])}"
               placeholder="${esc(newLabel)}" aria-label="${esc(n.name)} ${k === "electronic" ? "elektron" : "manual"} ${esc(newLabel)}">
        <div class="kv" data-diff="${k}"><span>Fərq</span><span class="mono">—</span></div>
      </div>`).join("")}
    </div>
    <div class="nozzle-foot" data-foot></div>
    ${n.base?.at ? `<div class="nozzle-foot faint" style="padding-top:0">${fmtDateTime(n.base.at)}</div>` : ""}
  </div>`;
}

/** Kartları canlı edir: yazılan dəyəri values-ə yazır və fərqi yeniləyir. */
export function bindReadingGrid(root, nozzles, values, onChange) {
  const byId = new Map(nozzles.map((n) => [n.id, n]));
  const update = (id) => {
    const n = byId.get(id); const el = root.querySelector(`[data-nozzle="${id}"]`);
    if (!n || !el) return;
    const v = values[id] ?? {};
    const d = {};
    for (const k of ["electronic", "manual"]) {
      d[k] = n.base ? subtract(v[k], n.base[k]) : null;
      const box = el.querySelector(`[data-diff="${k}"]`);
      box.classList.toggle("neg", isNeg(d[k]));
      box.lastElementChild.textContent = d[k] === null ? "—" : fmtNum(d[k], 3) + " L";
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
  });
  nozzles.forEach((n) => update(n.id));
}
