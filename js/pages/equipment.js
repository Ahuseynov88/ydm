// AVADANLIQ — məntəqə, yanacaq növü, çən, kalonka, tapança. İstifadə olunmamış qeyd silinir, istifadə olunmuş — deaktiv edilir.
import { rpc } from "../api.js";
import { esc, notice, badge, emptyBox, openModal, toast, busy, icon, $, formData } from "../ui.js";
import { fmtNum } from "../format.js";
import { reloadStations } from "../app.js";
import { canDelete, askDelete } from "../actions.js";

let tab = "dispensers";

export async function render(root, ctx) {
  const d = await rpc("api_equipment");
  const sid = ctx.station?.id;
  const fuel = new Map(d.fuel_types.map((f) => [f.id, f]));
  const tank = new Map(d.tanks.map((t) => [t.id, t]));
  const stTanks = d.tanks.filter((t) => t.station_id === sid);
  const stDisp = d.dispensers.filter((x) => x.station_id === sid);
  const T = [["dispensers", "Kalonka və tapançalar"], ["tanks", "Çənlər"], ["fuels", "Yanacaq növləri"], ["stations", "Məntəqələr"]];

  const actions = (entity, row) => `
    <button class="btn ghost sm" data-edit="${entity}" data-id="${row.id}">Redaktə</button>
    <button class="btn ghost sm" data-toggle="${entity}" data-id="${row.id}" data-active="${row.active}">${row.active ? "Deaktiv et" : "Aktiv et"}</button>
    ${canDelete() ? `<button class="btn ghost sm" data-del="${entity}" data-id="${row.id}" data-name="${esc(row.name)}">Sil</button>` : ""}`;

  let body = "";
  if (tab === "dispensers") {
    body = !sid ? notice("warn", "Əvvəlcə məntəqə əlavə edin.") : `
      <button class="btn" data-new="dispenser">${icon("plus", "ic sm")} Kalonka</button>
      ${!stDisp.length ? `<div style="margin-top:16px">${emptyBox("Kalonka yoxdur. Əvvəlcə çən, sonra kalonka və tapança əlavə edin.")}</div>` : `
      <div class="grid g3" style="margin-top:16px">${stDisp.map((k) => `
        <div class="card pad ${k.active ? "" : "dim"}">
          <div class="row" style="margin-bottom:12px">${icon("pump")}<span class="bold" style="flex:1">${esc(k.name)}</span>${badge(k.active)}</div>
          ${d.nozzles.filter((n) => n.dispenser_id === k.id).map((n) => {
            const t = tank.get(n.tank_id), f = t && fuel.get(t.fuel_type_id);
            return `<div class="card row" style="padding:8px 12px;margin-bottom:8px;${n.active ? "" : "opacity:.5"}">
              <span class="dot" style="background:${esc(f?.color)}"></span>
              <div style="flex:1"><div class="bold">${esc(n.name)}</div><div class="small muted">${esc(f?.name)} · ${esc(t?.name)}</div></div>
              <button class="link" data-edit="nozzle" data-id="${n.id}">Redaktə</button>
              <button class="link muted" data-toggle="nozzle" data-id="${n.id}" data-active="${n.active}">${n.active ? "Deaktiv et" : "Aktiv et"}</button>
              ${canDelete() ? `<button class="link muted" data-del="nozzle" data-id="${n.id}" data-name="${esc(n.name)}">sil</button>` : ""}
            </div>`; }).join("")}
          <div class="row" style="margin-top:8px">
            <button class="btn ghost sm" data-new="nozzle" data-disp="${k.id}">${icon("plus", "ic sm")} Tapança</button>
            ${actions("dispenser", k)}
          </div>
        </div>`).join("")}</div>`}`;
  } else if (tab === "tanks") {
    body = !sid ? notice("warn", "Əvvəlcə məntəqə əlavə edin.") : `
      <button class="btn" data-new="tank">${icon("plus", "ic sm")} Çən</button>
      ${!stTanks.length ? `<div style="margin-top:16px">${emptyBox("Çən yoxdur.")}</div>` : `
      <div class="grid g4" style="margin-top:16px">${stTanks.map((t) => { const f = fuel.get(t.fuel_type_id); return `
        <div class="card pad ${t.active ? "" : "dim"}">
          <div class="row">${icon("tank")}<span class="bold" style="flex:1">${esc(t.name)}</span>${badge(t.active)}</div>
          <div style="margin-top:8px"><span class="dot" style="background:${esc(f?.color)}"></span>${esc(f?.name)}</div>
          <div class="small muted">Tutum: ${fmtNum(t.capacity_l, 0)} L</div>
          <a class="small bold" href="#/cenler">Qalıq və hərəkətlər →</a>
          <div class="row" style="margin-top:12px">${actions("tank", t)}</div>
        </div>`; }).join("")}</div>`}`;
  } else if (tab === "fuels") {
    body = `<button class="btn" data-new="fuel_type">${icon("plus", "ic sm")} Yanacaq növü</button>
      <div class="grid g4" style="margin-top:16px">${d.fuel_types.map((f) => `
        <div class="card pad ${f.active ? "" : "dim"}">
          <div class="row"><span class="dot" style="background:${esc(f.color)};width:14px;height:14px"></span><span class="bold" style="flex:1">${esc(f.name)}</span>${badge(f.active)}</div>
          <div class="small muted">Kod: ${esc(f.code)}</div>
          <div class="row" style="margin-top:12px">${actions("fuel_type", f)}</div>
        </div>`).join("")}</div>`;
  } else {
    body = `<button class="btn" data-new="station">${icon("plus", "ic sm")} Məntəqə</button>
      <div class="grid g3" style="margin-top:16px">${d.stations.map((s) => `
        <div class="card pad ${s.active ? "" : "dim"}">
          <div class="row"><span class="bold" style="flex:1">${esc(s.name)}</span>${badge(s.active)}</div>
          <div class="small muted">${esc(s.address || "Ünvan qeyd olunmayıb")}</div>
          <div class="row" style="margin-top:12px">${actions("station", s)}</div>
        </div>`).join("")}</div>`;
  }

  root.innerHTML = `
    <div class="page-head"><div><h1>Məntəqə və avadanlıq</h1><p>${sid ? esc(ctx.station.name) + " · " : ""}Silmə yoxdur — lazımsız obyekt deaktiv edilir.</p></div></div>
    <div class="tabs">${T.map(([k, l]) => `<button class="btn ${tab === k ? "" : "ghost"}" data-tab="${k}">${l}</button>`).join("")}</div>
    <div id="msg" style="margin-bottom:12px"></div>
    ${body}`;

  const msg = $("#msg", root);
  const refresh = async (stationsChanged) => { stationsChanged ? await reloadStations() : await render(root, ctx); };
  root.querySelectorAll("[data-tab]").forEach((b) => b.onclick = () => { tab = b.dataset.tab; render(root, ctx); });
  root.querySelectorAll("[data-toggle]").forEach((b) => b.onclick = () => busy(b, async () => {
    try {
      await rpc("api_set_active", { p_entity: b.dataset.toggle, p_id: b.dataset.id, p_active: b.dataset.active !== "true" });
      toast(b.dataset.active === "true" ? "Deaktiv edildi" : "Aktiv edildi");
      await refresh(b.dataset.toggle === "station");
    } catch (e) { msg.innerHTML = notice("error", e.message); }
  }));
  root.querySelectorAll("[data-del]").forEach((b) => b.onclick = async () => {
    if (await askDelete(b.dataset.del, b.dataset.id, b.dataset.name)) await refresh(b.dataset.del === "station");
  });
  const find = (entity, id) => ({ station: d.stations, fuel_type: d.fuel_types, tank: d.tanks, dispenser: d.dispensers, nozzle: d.nozzles }[entity].find((x) => x.id === id));
  root.querySelectorAll("[data-edit]").forEach((b) => b.onclick = () => edit(b.dataset.edit, find(b.dataset.edit, b.dataset.id)));
  root.querySelectorAll("[data-new]").forEach((b) => b.onclick = () => edit(b.dataset.new, null, b.dataset.disp));

  function edit(entity, row, dispId) {
    const T2 = { station: "məntəqə", fuel_type: "yanacaq növü", tank: "çən", dispenser: "kalonka", nozzle: "tapança" };
    const v = (k, def = "") => esc(row?.[k] ?? def);
    const fields = {
      station: `
        <label class="field"><span class="label">Ad</span><input class="input" name="name" value="${v("name")}" required></label>
        <label class="field"><span class="label">Ünvan</span><input class="input" name="address" value="${v("address")}"></label>`,
      fuel_type: `
        <label class="field"><span class="label">Ad</span><input class="input" name="name" value="${v("name")}" required></label>
        <label class="field"><span class="label">Kod</span><input class="input" name="code" value="${v("code")}" required><span class="hint">Qısa, unikal: AI92, DIZEL</span></label>
        <div class="form-grid">
          <label class="field"><span class="label">Rəng</span><input class="input" type="color" name="color" value="${v("color", "#2563eb")}"></label>
          <label class="field"><span class="label">Sıra</span><input class="input" type="number" name="sort" value="${v("sort", 0)}"></label>
        </div>`,
      tank: `
        <input type="hidden" name="station_id" value="${esc(row?.station_id ?? sid)}">
        <label class="field"><span class="label">Ad</span><input class="input" name="name" value="${v("name")}" placeholder="Çən 1" required></label>
        <label class="field"><span class="label">Yanacaq növü</span><select class="input" name="fuel_type_id" required>
          ${d.fuel_types.filter((f) => f.active || f.id === row?.fuel_type_id).map((f) => `<option value="${f.id}" ${f.id === row?.fuel_type_id ? "selected" : ""}>${esc(f.name)}</option>`).join("")}</select></label>
        <label class="field"><span class="label">Tutum (litr)</span><input class="input num mono" name="capacity_l" inputmode="decimal" value="${v("capacity_l")}" required></label>`,
      dispenser: `
        <input type="hidden" name="station_id" value="${esc(row?.station_id ?? sid)}">
        <label class="field"><span class="label">Ad</span><input class="input" name="name" value="${v("name")}" placeholder="Kalonka 1" required></label>
        <label class="field"><span class="label">Sıra</span><input class="input" type="number" name="sort" value="${v("sort", 0)}"></label>`,
      nozzle: `
        <label class="field"><span class="label">Kalonka</span><select class="input" name="dispenser_id" required>
          ${stDisp.map((k) => `<option value="${k.id}" ${k.id === (row?.dispenser_id ?? dispId) ? "selected" : ""}>${esc(k.name)}</option>`).join("")}</select></label>
        <label class="field"><span class="label">Ad</span><input class="input" name="name" value="${v("name")}" placeholder="Tapança 1" required></label>
        <label class="field"><span class="label">Bağlı olduğu çən</span><select class="input" name="tank_id" required>
          ${stTanks.filter((t) => t.active).map((t) => `<option value="${t.id}" ${t.id === row?.tank_id ? "selected" : ""}>${esc(t.name)} — ${esc(fuel.get(t.fuel_type_id)?.name)}</option>`).join("")}</select>
          <span class="hint">Tapançanın yanacaq növü çəndən götürülür</span></label>
        <label class="field"><span class="label">Sıra</span><input class="input" type="number" name="sort" value="${v("sort", 0)}"></label>`,
    };
    openModal(`${row ? "Redaktə" : "Yeni"}: ${T2[entity]}`, `<form id="f">${fields[entity]}<div id="fmsg"></div><button class="btn block">Yadda saxla</button></form>`, {
      onMount: (body, close) => {
        const f = $("#f", body);
        f.onsubmit = (e) => {
          e.preventDefault();
          busy(f.querySelector("button"), async () => {
            try {
              await rpc(`api_save_${entity}`, { p_id: row?.id ?? null, p_data: formData(f) });
              close(); toast("Yadda saxlanıldı");
              await refresh(entity === "station");
            } catch (err) { $("#fmsg", body).innerHTML = notice("error", err.message); }
          });
        };
      },
    });
  }
}
