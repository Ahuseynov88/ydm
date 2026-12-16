// İdarə paneli — bütün rəqəmlər real satışlardan (bağlanmış satış dövrlərindən) yığılır.
// Satış yanacaq növləri üzrə göstərilir: litr, qiymət(lər), məbləğ; sonda cəmi.
import { rpc } from "../api.js";
import { esc, notice } from "../ui.js";
import { fmtMoney, fmtNum, fmtPrice, fmtDateTime, add, subtract, isNeg } from "../format.js";
import { ACTIONS, ENTITIES } from "../labels.js";

// Yanacaq üzrə cədvəl: Yanacaq | Litr | Qiymət | Məbləğ + Cəmi
function fuelTable(rows, empty) {
  if (!rows.length) return `<div class="muted small">${empty}</div>`;
  const tl = add(rows.map((x) => x.liters), 3), ta = add(rows.map((x) => x.amount), 2);
  return `<div class="table-wrap"><table class="tbl" style="font-size:13px">
    <thead><tr><th>Yanacaq</th><th class="num">Litr</th><th class="num">Qiymət</th><th class="num">Məbləğ</th></tr></thead>
    <tbody>${rows.map((t) => `<tr><td><span class="dot" style="background:${esc(t.color)}"></span>${esc(t.fuel_name)}</td>
      <td class="num mono">${fmtNum(t.liters, 3)}</td>
      <td class="num mono" style="white-space:nowrap">${(t.prices ?? []).map((p) => fmtPrice(p)).join(" / ")}</td>
      <td class="num mono bold">${fmtMoney(t.amount)}</td></tr>`).join("")}</tbody>
    <tfoot><tr><td>Cəmi</td><td class="num mono">${fmtNum(tl, 3)} L</td><td></td><td class="num mono">${fmtMoney(ta)}</td></tr></tfoot>
  </table></div>`;
}

export async function render(root, ctx) {
  const d = await rpc("api_dashboard", { p_station: ctx.station.id });
  const totAmount = add(d.today_by_fuel.map((x) => x.amount), 2);
  const max = Math.max(0, ...d.daily.map((x) => Number(x.amount)));
  root.innerHTML = `
    <div class="page-head"><div><h1>İdarə paneli</h1><p>${esc(ctx.station.name)} · ${fmtDateTime(new Date())}</p></div>
      ${ctx.can("reports.view") ? `<a class="btn ghost" href="#/hesabatlar">Hesabatlar →</a>` : ""}</div>
    <div class="grid g4">
      <div class="card pad-l"><div class="stat-label">Bugünkü satış</div><div class="stat-value mono">${fmtMoney(totAmount)}</div><div class="small faint">Bağlanmış satış dövrlərindən</div></div>
      <div class="card pad-l"><div class="stat-label">Bugün satılan — yanacaq üzrə</div>
        ${d.today_by_fuel.length ? d.today_by_fuel.map((t) => `<div class="kv" style="font-size:14px;color:var(--text)"><span><span class="dot" style="background:${esc(t.color)}"></span>${esc(t.fuel_name)}</span>
          <span class="mono bold">${fmtNum(t.liters, 3)} L</span></div>`).join("") : `<div class="muted small">Bu gün bağlanmış satış dövrü yoxdur</div>`}</div>
      <div class="card pad-l"><div class="stat-label">Növbə</div>
        ${d.open ? `<div class="stat-value" style="font-size:18px;color:var(--warn)">Açıqdır</div><div class="small muted">${fmtDateTime(d.open.opened_at)}-dən · dövr #${d.open.seq}</div>`
                 : `<div class="stat-value muted" style="font-size:18px">Açıq növbə yoxdur</div>`}
        ${ctx.can("meter.write") ? `<a class="small bold" href="#/sayqaclar">Sayğaclara keç →</a>` : ""}</div>
      <div class="card pad-l"><div class="stat-label">Qüvvədə olan qiymətlər</div>
        ${d.prices.length ? d.prices.map((p) => `<div class="kv" style="font-size:14px;color:var(--text)"><span><span class="dot" style="background:${esc(p.color)}"></span>${esc(p.fuel_name)}</span><span class="mono bold">${fmtPrice(p.price)}</span></div>`).join("") : `<div class="muted small">Qiymət yoxdur</div>`}</div>
    </div>
    ${(() => { const c = d.closed_today; const cash = subtract(c.sales, add([c.card, c.coupon, c.credit], 2), 2);
      return `<div class="grid g4" style="margin-top:16px">
      <div class="card pad-l"><div class="stat-label">Bu gün bağlanan növbələr (${c.shifts})</div>
        <div class="kv" style="font-size:14px;color:var(--text)"><span>Nağd</span><span class="mono bold">${fmtMoney(cash)}</span></div>
        <div class="kv"><span>Kart (POS)</span><span class="mono">${fmtMoney(c.card)}</span></div>
        <div class="kv"><span>Talon</span><span class="mono">${fmtMoney(c.coupon)}</span></div>
        <div class="kv"><span>Nisyə</span><span class="mono">${fmtMoney(c.credit)}</span></div></div>
      <div class="card pad-l"><div class="stat-label">İşçilərin kəsir / artıq qalığı</div>
        ${d.employee_balances.length ? d.employee_balances.map((b) => `<div class="kv" style="font-size:13px;color:var(--text)"><span>${esc(b.name)}</span>
          <span class="mono bold" style="color:${isNeg(b.balance) ? "var(--err)" : "var(--warn)"}">${fmtMoney(b.balance)}</span></div>`).join("") : `<div class="small muted">Kəsir və artıq yoxdur</div>`}</div>
      <div class="card pad-l"><div class="stat-label">Bugünkü davamiyyət</div>
        <div class="stat-value mono">${d.attendance_today.present} / ${d.attendance_today.total}</div>
        <div class="small muted">Gecikən: ${d.attendance_today.late} · Qayıb: ${d.attendance_today.absent}</div>
        ${ctx.can("attendance.view") ? `<a class="small bold" href="#/davamiyyet">Davamiyyətə keç →</a>` : ""}</div>
      <div class="card pad-l"><div class="stat-label">Hesablaşma</div>
        <div class="small muted" style="margin:6px 0">İşçi üzrə satış, nağdsız ödənişlər, xərclər və təhvil</div>
        ${ctx.can("settlement.manage") ? `<a class="small bold" href="#/hesablasma">Hesablaşmaya keç →</a>` : ""}</div>
    </div>`; })()}
    ${d.accounts?.length ? `<div class="card pad-l" style="margin-top:16px"><div class="row"><h2 style="flex:1">Pul qalıqları</h2><a class="small bold" href="#/xezine">Xəzinəyə keç →</a></div>
      <div class="grid g4" style="margin-top:12px">${d.accounts.map((a) => `<div><div class="small muted">${esc(a.name)}</div>
        <div class="mono bold" style="font-size:18px;color:${isNeg(a.balance) ? "var(--err)" : "var(--text)"}">${fmtMoney(a.balance)}</div></div>`).join("")}</div></div>` : ""}
    ${d.tanks.length ? `<div class="card pad-l" style="margin-top:16px"><div class="row"><h2 style="flex:1">Çən qalıqları</h2>${ctx.can("tank.view") ? `<a class="small bold" href="#/cenler">Çənlərə keç →</a>` : ""}</div>
      <div class="grid g4" style="margin-top:12px">${d.tanks.map((t) => { const pct = Math.max(0, Math.min(100, (Number(t.balance) / Number(t.capacity_l)) * 100)); return `
        <div class="row" style="gap:12px"><div class="tank-gauge" style="height:64px;width:28px"><div style="height:${pct}%;background:${esc(t.color)}"></div></div>
          <div><div class="bold">${esc(t.name)}</div><div class="small muted">${esc(t.fuel_name)}</div>
          <div class="mono bold" style="color:${isNeg(t.balance) ? "var(--err)" : pct < 15 ? "var(--warn)" : "var(--text)"}">${fmtNum(t.balance, 0)} L</div>
          <div class="small faint">${pct.toFixed(0)}% · ${fmtNum(t.capacity_l, 0)} L</div></div></div>`; }).join("")}</div></div>` : ""}
    <div class="half" style="margin-top:16px">
      <div class="card pad-l"><h2 style="margin-bottom:12px">Bugün yanacaq növləri üzrə</h2>${fuelTable(d.today_by_fuel, "Bu gün bağlanmış satış dövrü yoxdur")}</div>
      <div class="card pad-l"><h2 style="margin-bottom:12px">Son 7 gün yanacaq növləri üzrə</h2>${fuelTable(d.week_by_fuel ?? [], "Son 7 gündə satış yoxdur")}</div>
    </div>
    <div class="card pad-l" style="margin-top:16px"><h2 style="margin-bottom:16px">Son 7 günün satışı</h2>
      <div class="bars">${d.daily.map((x) => `
        <div title="${fmtMoney(x.amount)} · ${fmtNum(x.liters, 3)} L">
          <div class="mono faint" style="font-size:10px">${Number(x.amount) ? fmtNum(x.amount, 0) : ""}</div>
          <div class="bar" style="height:${max ? Math.max(2, (Number(x.amount) / max) * 140) : 2}px"></div>
          <div class="small muted">${x.day.slice(8, 10)}.${x.day.slice(5, 7)}</div>
        </div>`).join("")}</div>
    </div>
    <div class="half" style="margin-top:16px">
      <div class="card pad-l"><h2 style="margin-bottom:12px">Xəbərdarlıqlar</h2>
        <div class="stack">${d.warnings.length ? d.warnings.map((w) => notice(w.level, w.text)).join("") : notice("success", "Xəbərdarlıq yoxdur")}</div></div>
      <div class="card pad-l"><h2 style="margin-bottom:12px">Son əməliyyatlar</h2>
        ${d.recent.length ? d.recent.map((a) => `<div class="kv" style="font-size:13px"><span style="color:var(--text)">${esc(a.who ?? "—")} · <span class="muted">${esc(ACTIONS[a.action] ?? a.action)} · ${esc(ENTITIES[a.entity] ?? a.entity)}</span></span><span class="faint" style="white-space:nowrap">${fmtDateTime(a.at)}</span></div>`).join("") : `<div class="muted small">Əməliyyat yoxdur</div>`}</div>
    </div>`;
}
