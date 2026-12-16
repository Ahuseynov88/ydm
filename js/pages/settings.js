// TƏNZİMLƏMƏLƏR — vergi dərəcələri və iş qaydaları. Dəyişiklik indidən qüvvəyə minir.
import { rpc } from "../api.js";
import { esc, notice, toast, busy } from "../ui.js";
import { fmtDateTime, mul, div, cleanNum } from "../format.js";

const LABELS = {
  manual_meter_enabled: "Manual (mexaniki) sayğac",
  vat_rate: "ƏDV dərəcəsi (0.18 = 18%)",
  road_tax_per_liter: "Yol vergisi (₼ / litr)",
  sales_meter_basis: "Satış hansı sayğacla hesablanır (manual aktiv olanda)",
  meter_mismatch_tolerance_l: "Elektron–manual icazəli fərq (litr)",
  shift_start_time: "Növbənin başlama saatı",
  shift_length_hours: "Növbənin müddəti (saat)",
  attendance_grace_minutes: "Gecikmə sayılmayan müddət (dəqiqə)",
  pos_commission_rate: "POS bank xidmət haqqı (%)",
  backup_time: "Avtomatik arxivin saatı (boş — söndürülüb; «Arxiv və bərpa» bölməsində də dəyişir)",
};
const HINTS = {
  manual_meter_enabled: "Söndürülübsə: sayğac bölməsində yalnız elektron göstərici yazılır, satış elektronla hesablanır. Lazım olanda aktiv edin — hər tapançada manual xanası görünəcək.",
};
// Faizlə yazılan tənzimləmələr: ekranda 1.5 (%), bazada 0.015 saxlanılır
const PERCENT = new Set(["pos_commission_rate"]);
const trimZ = (s) => (s && s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s);
const toPct = (v) => trimZ(mul(v, 100, 4) ?? v);
const fromPct = (v) => { const c = cleanNum(v); return c === null ? v : trimZ(div(c, 100, 6)); };
HINTS.pos_commission_rate = "Faizlə yazın: məs. 1.5 (= 1,5%). POS pulu banka düşəndə xidmət haqqı bu faizlə avtomatik hesablanır.";
const SELECTS = {
  manual_meter_enabled: [["0", "Söndürülüb — yalnız elektron"], ["1", "Aktiv — elektron + manual"]],
  sales_meter_basis: [["ELECTRONIC", "Elektron sayğac"], ["MANUAL", "Manual sayğac"]],
};

export async function render(root) {
  const d = await rpc("api_settings");
  const label = (k, v) => SELECTS[k]?.find((o) => o[0] === v)?.[1] ?? (PERCENT.has(k) ? toPct(v) + "%" : v);
  root.innerHTML = `
    <div class="page-head"><div><h1>Tənzimləmələr</h1><p>Vergi dərəcələri kodda sabit yazılmır. Dəyişiklik indidən qüvvəyə minir; köhnə əməliyyatlar köhnə dəyərlə qalır.</p></div></div>
    <div class="card">${Object.keys(LABELS).map((k) => `
      <div class="row" style="padding:16px;border-bottom:1px solid var(--border2);gap:12px">
        <div style="flex:1;min-width:240px"><div class="bold" style="font-weight:600">${LABELS[k]}</div>
          ${HINTS[k] ? `<div class="small muted">${HINTS[k]}</div>` : ""}<div class="mono faint small">${k}</div><div data-msg="${k}"></div></div>
        ${SELECTS[k]
          ? `<select class="input" data-key="${k}" style="width:240px">${SELECTS[k].map(([v, l]) => `<option value="${v}" ${d.current[k] === v ? "selected" : ""}>${l}</option>`).join("")}</select>`
          : PERCENT.has(k)
            ? `<div class="row" style="gap:6px;width:240px;flex-wrap:nowrap"><input class="input num mono" data-key="${k}" value="${esc(toPct(d.current[k]))}" inputmode="decimal" style="flex:1"><span class="bold">%</span></div>`
            : `<input class="input num mono" data-key="${k}" value="${esc(d.current[k])}" style="width:240px">`}
        <button class="btn" data-save="${k}">Saxla</button>
      </div>`).join("")}</div>
    <div class="card" style="margin-top:16px"><h2 style="padding:16px 16px 0">Dəyişiklik tarixçəsi</h2>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Tənzimləmə</th><th>Dəyər</th><th>Qüvvəyə minmə</th><th>Dəyişən</th></tr></thead>
      <tbody>${d.history.map((h) => `<tr><td>${esc(LABELS[h.key] ?? h.key)}</td><td class="mono">${esc(label(h.key, h.value))}</td><td>${fmtDateTime(h.valid_from)}</td><td>${esc(h.by ?? "—")}</td></tr>`).join("")
        || `<tr><td colspan="4" class="muted" style="text-align:center">Standart dəyərlər istifadə olunur</td></tr>`}</tbody></table></div></div>`;
  root.querySelectorAll("[data-save]").forEach((b) => b.onclick = () => {
    const k = b.dataset.save, raw = root.querySelector(`[data-key="${k}"]`).value;
    const val = PERCENT.has(k) ? fromPct(raw) : raw;
    if (val === d.current[k]) return;
    if (!confirm(`"${LABELS[k]}" dəyişdirilsin?\n${label(k, d.current[k])} → ${label(k, val)}`)) return;
    busy(b, async () => {
      try { await rpc("api_save_setting", { p_key: k, p_value: val }); toast("Yadda saxlanıldı"); render(root); }
      catch (e) { root.querySelector(`[data-msg="${k}"]`).innerHTML = notice("error", e.message); }
    });
  });
}
