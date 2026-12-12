// NÖVBƏ QRAFİKİ — hansı gün (növbə) hansı işçilər işləyir..
// Növbə açılanda / bağlanıb növbəti açılanda həmin günün işçiləri avtomatik seçilir.
// Növbə ortasında fövqəladə əvəzləmə: Sayğaclar → «İşçini əvəz et».
import { rpc } from "../api.js";
import { esc, notice, toast, busy, $, icon, openModal, formData } from "../ui.js";

const WD = ["B", "Be", "Ça", "Ç", "Ca", "C", "Ş"]; // bazar … şənbə
const pad = (n) => String(n).padStart(2, "0");
let month = null;

export async function render(root, ctx) {
  const d = await rpc("api_roster", { p_station: ctx.station.id, p_month: month ?? "" });
  month = d.month;
  const [y, m] = month.split("-").map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const dates = Array.from({ length: days }, (_, i) => `${y}-${pad(m)}-${pad(i + 1)}`);
  const plan = new Map(dates.map((x) => [x, new Set(d.days[x] ?? [])]));
  const actual = new Map(Object.entries(d.actual ?? {}).map(([k, v]) => [k, new Set(v)]));
  const emps = d.employees;
  let dirty = new Set();

  const shiftMonth = (k) => { const dt = new Date(Date.UTC(y, m - 1 + k, 1)); month = `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}`; render(root, ctx); };

  const draw = () => {
    root.innerHTML = `
      <div class="page-head"><div><h1>Növbə qrafiki</h1><p>${esc(ctx.station.name)} · növbə açılanda həmin günün işçiləri avtomatik seçilir</p></div>
        <div class="row"><button class="btn ghost" id="prev">‹</button><span class="bold" style="min-width:110px;text-align:center">${MONTHS[m - 1]} ${y}</span><button class="btn ghost" id="next">›</button>
        <a class="btn ghost" href="#/novbeler">← Növbələr</a></div></div>
      ${d.can_edit ? `<div class="row" style="margin-bottom:12px">
        <button class="btn ghost" id="auto">${icon("calc", "ic sm")} Avtomatik doldur (növbəli)</button>
        <button class="btn ghost" id="clear">Ayı təmizlə</button>
        <span style="flex:1"></span><span id="dmsg" class="small muted"></span>
        <button class="btn" id="save" ${dirty.size ? "" : "disabled"}>Yadda saxla${dirty.size ? ` (${dirty.size} gün)` : ""}</button></div>` : ""}
      <div class="card"><div class="table-wrap roster-wrap"><table class="tbl roster">
        <thead><tr><th class="sticky">İşçi</th>${dates.map((x) => { const wd = new Date(x + "T12:00:00Z").getUTCDay();
          return `<th class="rc ${x === d.today ? "today" : ""} ${wd === 0 || wd === 6 ? "we" : ""}"><div>${Number(x.slice(8))}</div><small>${WD[wd]}</small></th>`; }).join("")}<th class="num">Cəmi</th></tr></thead>
        <tbody>${emps.map((e) => `<tr style="${e.active ? "" : "opacity:.55"}"><td class="sticky bold">${esc(e.name)}${e.key ? ` <span class="small muted">· ${esc(e.key)}</span>` : ""}</td>
          ${dates.map((x) => { const on = plan.get(x).has(e.id), did = actual.get(x)?.has(e.id);
            return `<td class="rc ${x === d.today ? "today" : ""}"><button type="button" class="rcell ${on ? "on" : ""} ${did ? "did" : ""}" data-d="${x}" data-e="${e.id}" ${d.can_edit ? "" : "disabled"}
              title="${esc(e.name)} · ${x.slice(8)}.${x.slice(5, 7)}${did ? " · faktiki işləyib" : ""}">${on ? "●" : ""}</button></td>`; }).join("")}
          <td class="num mono">${dates.filter((x) => plan.get(x).has(e.id)).length}</td></tr>`).join("")}
        </tbody>
        <tfoot><tr><td class="sticky">Gündə işçi</td>${dates.map((x) => `<td class="rc mono">${plan.get(x).size || ""}</td>`).join("")}<td></td></tr></tfoot>
      </table></div></div>
      <p class="small muted" style="margin-top:8px">● — qrafikə görə işləyir · <span class="rlegend"></span> — faktiki növbədə olub. Gün = növbənin başladığı gün. Növbə ortasında əvəzləmə «Sayğaclar» bölməsindən edilir.</p>`;
    $("#prev", root).onclick = () => shiftMonth(-1);
    $("#next", root).onclick = () => shiftMonth(1);
    root.querySelectorAll(".rcell:not([disabled])").forEach((b) => b.onclick = () => {
      const s = plan.get(b.dataset.d); s.has(b.dataset.e) ? s.delete(b.dataset.e) : s.add(b.dataset.e);
      dirty.add(b.dataset.d); draw();
    });
    $("#clear", root)?.addEventListener("click", () => { if (!confirm("Bu ayın qrafiki təmizlənsin?")) return; dates.forEach((x) => { plan.get(x).clear(); dirty.add(x); }); draw(); });
    $("#auto", root)?.addEventListener("click", () => autoDialog(emps.filter((e) => e.active), dates, (fn) => { dates.forEach((x, i) => { const r = fn(x, i); if (r) { plan.set(x, new Set(r)); dirty.add(x); } }); draw(); }));
    $("#save", root)?.addEventListener("click", (ev) => busy(ev.currentTarget, async () => {
      const payload = Object.fromEntries([...dirty].map((x) => [x, [...plan.get(x)]]));
      try { await rpc("api_roster_save", { p_station: ctx.station.id, p_days: payload }); toast("Qrafik yadda saxlanıldı"); dirty = new Set(); render(root, ctx); }
      catch (e) { $("#dmsg", root).innerHTML = `<span style="color:var(--err)">${esc(e.message)}</span>`; }
    }));
  };
  draw();
}

// Növbəli doldurma: seçilmiş işçilər sıra ilə, hər gün N nəfər (məs. 3 işçi, gündə 1 → «1 gün iş, 2 gün istirahət»)
function autoDialog(emps, dates, apply) {
  openModal("Avtomatik doldur", `<form id="f">
    ${notice("info", "Seçdiyiniz işçilər yuxarıdan aşağı sıra ilə növbəyə düşür. Məsələn 3 işçi və gündə 1 nəfər: hər işçi 1 gün işləyir, 2 gün istirahət edir.")}
    <div class="stack" style="max-height:240px;overflow:auto">${emps.map((e, i) => `<label class="row" style="gap:8px"><input type="checkbox" name="e" value="${e.id}" checked>
      <span class="mono small muted" style="width:20px">${i + 1}.</span>${esc(e.name)}</label>`).join("")}</div>
    <div class="form-grid">
      <label class="field"><span class="label">Gündə neçə işçi</span><input class="input num mono" name="per" value="1" inputmode="numeric"></label>
      <label class="field"><span class="label">Başlama günü</span><select class="input" name="from">${dates.map((x) => `<option value="${x}">${x.slice(8)}.${x.slice(5, 7)}</option>`).join("")}</select></label>
    </div>
    <div id="fmsg"></div><button class="btn block">Doldur</button></form>`, {
    onMount: (body, close) => {
      const f = $("#f", body);
      f.onsubmit = (e) => {
        e.preventDefault();
        const ids = [...f.querySelectorAll("[name=e]:checked")].map((x) => x.value), per = Math.max(1, parseInt(f.per.value, 10) || 1);
        if (!ids.length) { $("#fmsg", body).innerHTML = notice("error", "Ən azı 1 işçi seçin"); return; }
        if (per > ids.length) { $("#fmsg", body).innerHTML = notice("error", "Gündəki işçi sayı seçilənlərdən çox ola bilməz"); return; }
        const start = dates.indexOf(f.from.value);
        apply((x, i) => i < start ? null : Array.from({ length: per }, (_, j) => ids[((i - start) * per + j) % ids.length]));
        close();
      };
    },
  });
}

const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "İyun", "İyul", "Avqust", "Sentyabr", "Oktyabr", "Noyabr", "Dekabr"];
