// QİYMƏTLƏR — tarixçə və qiymət dəyişmə proseduru..
// Açıq növbədə: əvvəlcə Sayğaclar → «Növbəni dayandır» (satış köhnə qiymətlə bağlanır) → burada qiyməti dəyiş → «Davam et».
import { rpc } from "../api.js";
import { esc, notice, toast, busy, $, icon } from "../ui.js";
import { fmtNum, fmtPrice, fmtDateTime } from "../format.js";

export async function render(root, ctx) {
  const [d, board] = await Promise.all([
    rpc("api_prices", { p_station: ctx.station.id }),
    ctx.can("meter.write") ? rpc("api_meter_board", { p_station: ctx.station.id }).catch(() => null) : Promise.resolve(null),
  ]);
  const open = !!board?.open, paused = !!board?.open?.paused;
  const running = open && !paused;
  const canResume = paused && board?.can_manage_shift;
  root.innerHTML = `
    <div class="page-head"><div><h1>Qiymətlər</h1><p>Qiymət dəyişəndə keçmiş satışlar köhnə qiymətlə qalır.</p></div></div>
    <div class="grid g4">${d.fuels.map((f) => `
      <div class="card pad" style="border-left:6px solid ${esc(f.color)}">
        <div class="stat-label">${esc(f.name)}</div>
        <div class="stat-value mono">${f.price ? fmtPrice(f.price) : "—"}</div>
        ${f.price ? "" : `<div class="small" style="color:var(--err)">Qiymət təyin edilməyib</div>`}
      </div>`).join("")}</div>
    ${d.can_change ? `
    <div class="card pad-l" style="margin-top:16px">
      <h2>Qiymət dəyişmə proseduru</h2>
      ${running ? `${notice("warn", "Növbə açıqdır. Əvvəlcə növbəni dayandırın: cari sayğac göstəriciləri yazılır, indiyə qədərki satış, talon və nisyə köhnə qiymətlə hesablanır.")}
        <div class="row" style="margin-top:12px"><a class="btn" href="#/sayqaclar">${icon("pump", "ic sm")} Sayğaclar → Növbəni dayandır</a></div>`
      : `
      <ol class="small muted" style="margin:8px 0 16px;padding-left:20px">${paused ? `
        <li>Növbə dayandırılıb — köhnə qiymətli dövr artıq bağlanıb.</li>
        <li>Yeni qiyməti yazın və «Qiyməti dəyiş» basın.</li>
        <li>«Növbəyə davam et» — yeni dövr eyni göstəricilərdən, yeni qiymətlə başlayır.</li>
        <li>Növbə bağlananda hər iki dövr ayrıca və cəmi göstərilir.</li>`
        : `<li>Açıq növbə yoxdur — yeni qiymət dərhal qüvvəyə minir.</li>`}</ol>
      <div class="grid g4">${d.fuels.map((f) => `
        <label class="field"><span class="label">${esc(f.name)} — yeni qiymət (₼/L)</span>
          <input class="input num mono" inputmode="decimal" data-price="${f.id}" placeholder="${f.price ? fmtNum(f.price, 2) : "0,00"}" aria-label="${esc(f.name)} yeni qiymət"></label>`).join("")}</div>
      <label class="field" style="margin-top:16px"><span class="label">Səbəb (istəyə görə)</span><input class="input" id="reason" placeholder="Məs.: Tarif Şurasının qərarı"></label>
      <div id="msg" style="margin-top:12px"></div>
      <div class="row" style="margin-top:12px">
        <button class="btn" id="change">Qiyməti dəyiş</button>
        ${canResume ? `<button class="btn success" id="resume">▶ Növbəyə davam et</button>` : ""}
      </div>`}
    </div>` : ""}
    <div class="card" style="margin-top:16px">
      <h2 style="padding:16px 16px 0">Qiymət tarixçəsi</h2>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Yanacaq</th><th class="num">Qiymət</th><th>Başlama</th><th>Bitmə</th><th>Dəyişən</th></tr></thead>
        <tbody>${d.history.map((h) => `<tr>
          <td><span class="dot" style="background:${esc(h.color)}"></span>${esc(h.fuel_name)}</td><td class="num mono bold">${fmtPrice(h.price)}</td>
          <td>${fmtDateTime(h.valid_from)}</td><td>${h.valid_to ? fmtDateTime(h.valid_to) : `<span class="badge ok">Qüvvədədir</span>`}</td><td>${esc(h.by ?? "—")}</td></tr>`).join("")
          || `<tr><td colspan="5" class="muted" style="text-align:center">Hələ qiymət daxil edilməyib</td></tr>`}</tbody></table></div>
    </div>`;
  if (!d.can_change || running) return;
  const msg = $("#msg", root);
  $("#resume", root)?.addEventListener("click", (ev) => busy(ev.currentTarget, async () => {
    try { const r = await rpc("api_shift_resume", { p_station: ctx.station.id }); toast(`Növbə davam edir. Dövr #${r.seq} başladı`); ctx.go("/sayqaclar"); }
    catch (e) { msg.innerHTML = notice("error", e.message); }
  }));
  $("#change", root).onclick = () => {
    const prices = {};
    root.querySelectorAll("[data-price]").forEach((i) => { if (i.value.trim()) prices[i.dataset.price] = i.value.trim(); });
    if (!Object.keys(prices).length) { msg.innerHTML = notice("error", "Ən azı bir yanacaq üçün yeni qiymət yazın"); return; }
    const txt = d.fuels.filter((f) => prices[f.id]).map((f) => `${f.name}: ${f.price ? fmtNum(f.price, 2) : "—"} → ${prices[f.id]}`).join("\n");
    if (!confirm(`Qiymət dəyişdirilsin?\n\n${txt}`)) return;
    busy($("#change", root), async () => {
      try {
        await rpc("api_price_change", { p_station: ctx.station.id, p_prices: prices, p_closings: null, p_reason: $("#reason", root).value });
        await render(root, ctx);
        $("#msg", root)?.insertAdjacentHTML("afterbegin", notice("success", paused ? "Qiymət dəyişdi. İndi «Növbəyə davam et» basın." : "Qiymət dəyişdi."));
      } catch (e) { msg.innerHTML = notice("error", e.message); }
    });
  };
}
