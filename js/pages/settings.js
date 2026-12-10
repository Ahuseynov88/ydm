// TƏNZİMLƏMƏLƏR — vergi dərəcələri və iş qaydaları. Dəyişiklik indidən qüvvəyə minir.
import { rpc } from "../api.js";
import { esc, notice, toast, busy } from "../ui.js";
import { fmtDateTime } from "../format.js";

const LABELS = {
  vat_rate: "ƏDV dərəcəsi (0.18 = 18%)",
  road_tax_per_liter: "Yol vergisi (₼ / litr)",
  sales_meter_basis: "Satış hansı sayğacla hesablanır",
  meter_mismatch_tolerance_l: "Elektron–manual icazəli fərq (litr)",
  shift_start_time: "Növbənin başlama saatı",
  shift_length_hours: "Növbənin müddəti (saat)",
  attendance_grace_minutes: "Gecikmə sayılmayan müddət (dəqiqə)",
  pos_commission_rate: "POS bank xidmət haqqı (0.015 = 1,5%)",
  backup_time: "Avtomatik arxivin saatı (boş — söndürülüb; «Arxiv və bərpa» bölməsində də dəyişir)",
};

export async function render(root) {
  const d = await rpc("api_settings");
  root.innerHTML = `
    <div class="page-head"><div><h1>Tənzimləmələr</h1><p>Vergi dərəcələri kodda sabit yazılmır. Dəyişiklik indidən qüvvəyə minir; köhnə əməliyyatlar köhnə dəyərlə qalır.</p></div></div>
    <div class="card">${Object.keys(LABELS).map((k) => `
      <div class="row" style="padding:16px;border-bottom:1px solid var(--border2);gap:12px">
        <div style="flex:1;min-width:240px"><div class="bold" style="font-weight:500">${LABELS[k]}</div><div class="mono faint small">${k}</div><div data-msg="${k}"></div></div>
        ${k === "sales_meter_basis"
          ? `<select class="input" data-key="${k}" style="width:200px"><option value="ELECTRONIC" ${d.current[k] === "ELECTRONIC" ? "selected" : ""}>Elektron sayğac</option><option value="MANUAL" ${d.current[k] === "MANUAL" ? "selected" : ""}>Manual sayğac</option></select>`
          : `<input class="input num mono" data-key="${k}" value="${esc(d.current[k])}" style="width:200px">`}
        <button class="btn" data-save="${k}">Saxla</button>
      </div>`).join("")}</div>
    <div class="card" style="margin-top:16px"><h2 style="padding:16px 16px 0">Dəyişiklik tarixçəsi</h2>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Tənzimləmə</th><th>Dəyər</th><th>Qüvvəyə minmə</th><th>Dəyişən</th></tr></thead>
      <tbody>${d.history.map((h) => `<tr><td>${esc(LABELS[h.key] ?? h.key)}</td><td class="mono">${esc(h.value)}</td><td>${fmtDateTime(h.valid_from)}</td><td>${esc(h.by ?? "—")}</td></tr>`).join("")
        || `<tr><td colspan="4" class="muted" style="text-align:center">Standart dəyərlər istifadə olunur</td></tr>`}</tbody></table></div></div>`;
  root.querySelectorAll("[data-save]").forEach((b) => b.onclick = () => {
    const k = b.dataset.save, val = root.querySelector(`[data-key="${k}"]`).value;
    if (val === d.current[k]) return;
    if (!confirm(`"${LABELS[k]}" dəyişdirilsin?\n${d.current[k]} → ${val}`)) return;
    busy(b, async () => {
      try { await rpc("api_save_setting", { p_key: k, p_value: val }); toast("Yadda saxlanıldı"); render(root); }
      catch (e) { root.querySelector(`[data-msg="${k}"]`).innerHTML = notice("error", e.message); }
    });
  });
}
