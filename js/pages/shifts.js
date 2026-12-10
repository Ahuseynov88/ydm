// NÖVBƏLƏR — siyahı və hər növbənin satış dövrləri üzrə təfərrüatı.
import { rpc } from "../api.js";
import { esc, emptyBox } from "../ui.js";
import { fmtNum, fmtMoney, fmtPrice, fmtDateTime, add } from "../format.js";

const REASON = { SHIFT_START: "Növbənin başlanğıcı", PRICE_CHANGE: "Qiymət dəyişməsi" };

export async function render(root, ctx, path) {
  const id = path.split("/")[2];
  if (id) return detail(root, id, ctx);
  const list = await rpc("api_shifts", { p_station: ctx.station.id });
  root.innerHTML = `
    <div class="page-head"><div><h1>Növbələr</h1><p>${esc(ctx.station.name)} · son 100 növbə</p></div>
      ${ctx.can("meter.write") ? `<a class="btn" href="#/sayqaclar">Sayğaclara keç</a>` : ""}</div>
    ${!list.length ? emptyBox("Hələ növbə açılmayıb.") : `<div class="grid g3">${list.map((s) => `
      <a class="card pad click" href="#/novbeler/${s.id}" style="display:block">
        <div class="kv" style="color:var(--text);font-size:14px"><span class="bold">${fmtDateTime(s.opened_at)}</span>
          ${s.status === "OPEN" ? `<span class="badge warn">Açıq</span>` : `<span class="badge off">Bağlı</span>`}</div>
        <div class="small muted">Bitmə: ${fmtDateTime(s.closed_at)} · ${s.periods} satış dövrü</div>
        <div style="margin-top:6px">${esc((s.employees ?? []).join(", "))}</div>
        <div class="kv mono" style="margin-top:10px;font-size:14px;color:var(--text)"><span>${fmtNum(s.liters, 3)} L</span><span class="bold">${fmtMoney(s.amount)}</span></div>
      </a>`).join("")}</div>`}`;
}

async function detail(root, id, ctx) {
  const d = await rpc("api_shift_detail", { p_id: id });
  const s = d.shift;
  const tl = add(d.periods.map((p) => p.liters), 3), ta = add(d.periods.map((p) => p.amount), 2);
  root.innerHTML = `
    <div class="page-head"><div><h1>Növbə: ${fmtDateTime(s.opened_at)}</h1>
      <p>Bitmə: ${fmtDateTime(s.closed_at)} · ${esc((s.employees ?? []).join(", "))}${s.note ? " · " + esc(s.note) : ""}</p></div>
      <div class="row">${ctx.can("settlement.manage") ? `<a class="btn" href="#/hesablasma/${s.id}">Hesablaşma →</a>` : ""}<a class="btn ghost" href="#/novbeler">← Geri</a></div></div>
    <div class="grid g3">
      <div class="card pad"><div class="stat-label">Cəmi litr</div><div class="stat-value mono">${fmtNum(tl, 3)} L</div></div>
      <div class="card pad"><div class="stat-label">Cəmi satış</div><div class="stat-value mono">${fmtMoney(ta)}</div></div>
      <div class="card pad"><div class="stat-label">Satış dövrləri</div><div class="stat-value mono">${d.periods.length}</div></div>
    </div>
    ${d.periods.map((p) => `
    <div class="card" style="margin-top:16px">
      <div class="row" style="padding:16px 16px 0;gap:16px">
        <span class="bold">Dövr #${p.seq}</span>
        <span class="small muted">${fmtDateTime(p.started_at)} – ${fmtDateTime(p.ended_at)} · ${REASON[p.open_reason]}</span>
        <span class="small">${(p.prices ?? []).map((x) => `${esc(x.fuel_name)}: ${fmtPrice(x.price)}`).join(" · ")}</span>
        ${p.status === "OPEN" ? `<span class="badge warn">Davam edir</span>` : ""}
      </div>
      <div class="table-wrap"><table class="tbl" style="min-width:760px;margin-top:8px">
        <thead><tr><th>Tapança</th><th>Yanacaq</th><th class="num">Açılış (E)</th><th class="num">Son (E)</th><th class="num">Elektron L</th><th class="num">Manual L</th><th class="num">Qiymət</th><th class="num">Məbləğ</th></tr></thead>
        <tbody>${(p.sales ?? []).map((x) => `<tr>
          <td>${esc(x.name)}${x.correction ? `<div class="small" style="color:var(--warn)">Düzəliş: ${esc(x.correction)}</div>` : ""}</td><td>${esc(x.fuel_name)}</td>
          <td class="num mono">${fmtNum(x.open_el, 3)}</td><td class="num mono">${fmtNum(x.close_el, 3)}</td>
          <td class="num mono bold">${fmtNum(x.liters_el, 3)}</td><td class="num mono">${fmtNum(x.liters_man, 3)}</td>
          <td class="num mono">${fmtPrice(x.price)}</td><td class="num mono bold">${fmtNum(x.amount, 2)}</td></tr>`).join("")
          || `<tr><td colspan="8" class="muted" style="text-align:center">Dövr hələ bağlanmayıb</td></tr>`}</tbody>
        ${p.sales ? `<tfoot><tr><td colspan="4">Dövr cəmi</td><td class="num mono">${fmtNum(p.liters, 3)}</td><td colspan="2"></td><td class="num mono">${fmtNum(p.amount, 2)}</td></tr></tfoot>` : ""}
      </table></div>
    </div>`).join("")}`;
}
