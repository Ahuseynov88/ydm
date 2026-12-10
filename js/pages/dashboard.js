// İdarə paneli — bütün rəqəmlər real satışlardan (bağlanmış satış dövrlərindən) yığılır.
import { rpc } from "../api.js";
import { esc, notice } from "../ui.js";
import { fmtMoney, fmtNum, fmtPrice, fmtDateTime, add } from "../format.js";
import { ACTIONS, ENTITIES } from "../labels.js";

export async function render(root, ctx) {
  const d = await rpc("api_dashboard", { p_station: ctx.station.id });
  const totAmount = add(d.today_by_fuel.map((x) => x.amount), 2);
  const totLiters = add(d.today_by_fuel.map((x) => x.liters), 3);
  const max = Math.max(0, ...d.daily.map((x) => Number(x.amount)));
  root.innerHTML = `
    <div class="page-head"><div><h1>İdarə paneli</h1><p>${esc(ctx.station.name)} · ${fmtDateTime(new Date())}</p></div></div>
    <div class="grid g4">
      <div class="card pad-l"><div class="stat-label">Bugünkü satış</div><div class="stat-value mono">${fmtMoney(totAmount)}</div><div class="small faint">Bağlanmış satış dövrlərindən</div></div>
      <div class="card pad-l"><div class="stat-label">Bugün satılan litr</div><div class="stat-value mono">${fmtNum(totLiters, 3)} L</div></div>
      <div class="card pad-l"><div class="stat-label">Növbə</div>
        ${d.open ? `<div class="stat-value" style="font-size:18px;color:var(--warn)">Açıqdır</div><div class="small muted">${fmtDateTime(d.open.opened_at)}-dən · dövr #${d.open.seq}</div>`
                 : `<div class="stat-value muted" style="font-size:18px">Açıq növbə yoxdur</div>`}
        ${ctx.can("meter.write") ? `<a class="small bold" href="#/sayqaclar">Sayğaclara keç →</a>` : ""}</div>
      <div class="card pad-l"><div class="stat-label">Qüvvədə olan qiymətlər</div>
        ${d.prices.length ? d.prices.map((p) => `<div class="kv" style="font-size:14px;color:var(--text)"><span><span class="dot" style="background:${esc(p.color)}"></span>${esc(p.fuel_name)}</span><span class="mono bold">${fmtPrice(p.price)}</span></div>`).join("") : `<div class="muted small">Qiymət yoxdur</div>`}</div>
    </div>
    <div class="split" style="margin-top:16px">
      <div class="card pad-l"><h2 style="margin-bottom:16px">Son 7 günün satışı</h2>
        <div class="bars">${d.daily.map((x) => `
          <div title="${fmtMoney(x.amount)} · ${fmtNum(x.liters, 3)} L">
            <div class="mono faint" style="font-size:10px">${Number(x.amount) ? fmtNum(x.amount, 0) : ""}</div>
            <div class="bar" style="height:${max ? Math.max(2, (Number(x.amount) / max) * 140) : 2}px"></div>
            <div class="small muted">${x.day.slice(8, 10)}.${x.day.slice(5, 7)}</div>
          </div>`).join("")}</div>
      </div>
      <div class="card pad-l"><h2 style="margin-bottom:12px">Bugün yanacaq növləri üzrə</h2>
        ${d.today_by_fuel.length ? d.today_by_fuel.map((t) => `
          <div style="margin-bottom:12px">
            <div class="kv" style="font-size:14px;color:var(--text)"><span>${esc(t.fuel_name)}</span><span class="mono bold">${fmtMoney(t.amount)}</span></div>
            <div class="progress"><div style="background:${esc(t.color)};width:${Number(totAmount) ? (Number(t.amount) / Number(totAmount)) * 100 : 0}%"></div></div>
            <div class="small muted">${fmtNum(t.liters, 3)} L</div>
          </div>`).join("") : `<div class="muted small">Bu gün bağlanmış satış dövrü yoxdur</div>`}
      </div>
    </div>
    <div class="half" style="margin-top:16px">
      <div class="card pad-l"><h2 style="margin-bottom:12px">Xəbərdarlıqlar</h2>
        <div class="stack">${d.warnings.length ? d.warnings.map((w) => notice(w.level, w.text)).join("") : notice("success", "Xəbərdarlıq yoxdur")}</div></div>
      <div class="card pad-l"><h2 style="margin-bottom:12px">Son əməliyyatlar</h2>
        ${d.recent.length ? d.recent.map((a) => `<div class="kv" style="font-size:13px"><span style="color:var(--text)">${esc(a.who ?? "—")} · <span class="muted">${esc(ACTIONS[a.action] ?? a.action)} · ${esc(ENTITIES[a.entity] ?? a.entity)}</span></span><span class="faint" style="white-space:nowrap">${fmtDateTime(a.at)}</span></div>`).join("") : `<div class="muted small">Əməliyyat yoxdur</div>`}</div>
    </div>
    <p class="small faint" style="margin-top:24px">Nağd, kart, talon və nisyə bölgüsü, çən qalıqları, gəlir-xərc və müştəri borcları müvafiq modullar qurulduqca (Mərhələ 2–5) bu panelə əlavə olunacaq.</p>`;
}
