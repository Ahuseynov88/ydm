// QİYMƏTLƏR — tarixçə və qiymət dəyişmə proseduru.
import { rpc } from "../api.js";
import { esc, notice, toast, busy, $ } from "../ui.js";
import { fmtNum, fmtMoney, fmtPrice, fmtDateTime } from "../format.js";
import { readingGridHtml, bindReadingGrid } from "../reading-grid.js";

export async function render(root, ctx) {
  const [d, board] = await Promise.all([
    rpc("api_prices", { p_station: ctx.station.id }),
    ctx.can("meter.write") ? rpc("api_meter_board", { p_station: ctx.station.id }) : Promise.resolve(null),
  ]);
  const open = !!board?.open;
  const nozzles = (board?.nozzles ?? []).filter((n) => n.opening).map((n) => ({
    ...n, base: { electronic: n.opening.electronic, manual: n.opening.manual, label: "Açılış" },
  }));
  const values = {};
  root.innerHTML = `
    <div class="page-head"><div><h1>Qiymətlər</h1><p>Qiymət dəyişəndə keçmiş satışlar köhnə qiymətlə qalır. Açıq növbə zamanı dəyişiklik cari satış dövrünü bağlayır və yenisini açır.</p></div></div>
    <div class="grid g4">${d.fuels.map((f) => `
      <div class="card pad" style="border-left:6px solid ${esc(f.color)}">
        <div class="stat-label">${esc(f.name)}</div>
        <div class="stat-value mono">${f.price ? fmtPrice(f.price) : "—"}</div>
        ${f.price ? "" : `<div class="small" style="color:var(--err)">Qiymət təyin edilməyib</div>`}
      </div>`).join("")}</div>
    ${d.can_change ? `
    <div class="card pad-l" style="margin-top:16px">
      <h2>Qiymət dəyişmə proseduru</h2>
      <ol class="small muted" style="margin:8px 0 16px;padding-left:20px">${open ? `
        <li>Bütün tapançaların cari göstəricilərini yazın (cari dövr bağlanır).</li>
        <li>Satış köhnə qiymətlə hesablanır və saxlanılır.</li>
        <li>Yeni qiymət aktivləşir, yeni satış dövrü eyni göstəricilərdən başlayır.</li>
        <li>Kart, talon və nisyə satışları "Hesablaşma" bölməsində işçi üzrə yazılır; açar satışları hər dövrün öz qiyməti ilə hesablanır.</li>`
        : `<li>Açıq növbə yoxdur — yeni qiymət dərhal qüvvəyə minir.</li>`}</ol>
      <div class="grid g4">${d.fuels.map((f) => `
        <label class="field"><span class="label">${esc(f.name)} — yeni qiymət (₼/L)</span>
          <input class="input num mono" inputmode="decimal" data-price="${f.id}" placeholder="${f.price ? fmtNum(f.price, 2) : "0,00"}" aria-label="${esc(f.name)} yeni qiymət"></label>`).join("")}</div>
      ${open ? `<h2 style="margin-top:20px">Qiymət dəyişən anda sayğac göstəriciləri</h2><div id="grid">${readingGridHtml(nozzles, values, { newLabel: "Cari göstərici" })}</div>` : ""}
      <label class="field" style="margin-top:16px"><span class="label">Səbəb (istəyə görə)</span><input class="input" id="reason" placeholder="Məs.: Tarif Şurasının qərarı"></label>
      <div id="msg" style="margin-top:12px"></div>
      <button class="btn" id="change" style="margin-top:12px">Qiyməti dəyiş</button>
    </div>` : ""}
    <div class="card" style="margin-top:16px">
      <h2 style="padding:16px 16px 0">Qiymət tarixçəsi</h2>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Yanacaq</th><th class="num">Qiymət</th><th>Başlama</th><th>Bitmə</th><th>Dəyişən</th></tr></thead>
        <tbody>${d.history.map((h) => `<tr>
          <td><span class="dot" style="background:${esc(h.color)}"></span>${esc(h.fuel_name)}</td><td class="num mono bold">${fmtPrice(h.price)}</td>
          <td>${fmtDateTime(h.valid_from)}</td><td>${h.valid_to ? fmtDateTime(h.valid_to) : `<span class="badge ok">Qüvvədədir</span>`}</td><td>${esc(h.by ?? "—")}</td></tr>`).join("")
          || `<tr><td colspan="5" class="muted" style="text-align:center">Hələ qiymət daxil edilməyib</td></tr>`}</tbody></table></div>
    </div>`;
  if (!d.can_change) return;
  if (open) bindReadingGrid($("#grid", root), nozzles, values);
  const btn = $("#change", root), msg = $("#msg", root);
  btn.onclick = () => {
    const prices = {};
    root.querySelectorAll("[data-price]").forEach((i) => { if (i.value.trim()) prices[i.dataset.price] = i.value.trim(); });
    if (!Object.keys(prices).length) { msg.innerHTML = notice("error", "Ən azı bir yanacaq üçün yeni qiymət yazın"); return; }
    const txt = d.fuels.filter((f) => prices[f.id]).map((f) => `${f.name}: ${f.price ? fmtNum(f.price, 2) : "—"} → ${prices[f.id]}`).join("\n");
    if (!confirm(`Qiymət dəyişdirilsin?\n\n${txt}${open ? "\n\nCari satış dövrü bağlanacaq və yeni dövr açılacaq." : ""}`)) return;
    busy(btn, async () => {
      try {
        const r = await rpc("api_price_change", { p_station: ctx.station.id, p_prices: prices, p_closings: open ? values : null, p_reason: $("#reason", root).value });
        const c = r.closed_period;
        await render(root, ctx);
        $("#msg", root).innerHTML = notice("success", c
          ? `Qiymət dəyişdi. Bağlanan dövr: ${fmtNum(c.liters, 3)} L · ${fmtMoney(c.amount)} (köhnə qiymətlə). Yeni dövr başladı.`
          : "Qiymət dəyişdi.");
      } catch (e) { msg.innerHTML = notice("error", e.message); }
    });
  };
}
