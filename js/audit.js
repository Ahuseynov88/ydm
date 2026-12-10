// AUDİT JURNALI — bütün vacib əməliyyatlar. Qeydlər dəyişdirilə və silinə bilməz.
import { rpc } from "../api.js";
import { esc } from "../ui.js";
import { fmtDateTime } from "../format.js";
import { ACTIONS, ENTITIES } from "../labels.js";

const filter = { action: "", entity: "" };

export async function render(root) {
  const rows = await rpc("api_audit", { p_action: filter.action || null, p_entity: filter.entity || null });
  root.innerHTML = `
    <div class="page-head"><div><h1>Audit jurnalı</h1><p>Kim, nə vaxt, nəyi dəyişib. Son 300 qeyd.</p></div></div>
    <div class="row" style="margin-bottom:16px">
      <select class="input" id="fa" style="width:220px"><option value="">Bütün əməliyyatlar</option>${Object.entries(ACTIONS).map(([k, v]) => `<option value="${k}" ${filter.action === k ? "selected" : ""}>${v}</option>`).join("")}</select>
      <select class="input" id="fe" style="width:220px"><option value="">Bütün obyektlər</option>${Object.entries(ENTITIES).map(([k, v]) => `<option value="${k}" ${filter.entity === k ? "selected" : ""}>${v}</option>`).join("")}</select>
    </div>
    <div class="card"><div class="table-wrap"><table class="tbl" style="min-width:820px">
      <thead><tr><th>Tarix və saat</th><th>İstifadəçi</th><th>Əməliyyat</th><th>Obyekt</th><th>Səbəb</th><th>Təfərrüat</th></tr></thead>
      <tbody>${rows.map((a) => `<tr>
        <td style="white-space:nowrap">${fmtDateTime(a.at)}</td><td>${esc(a.who ?? "—")}</td>
        <td>${esc(ACTIONS[a.action] ?? a.action)}</td><td>${esc(ENTITIES[a.entity] ?? a.entity)}</td><td>${esc(a.reason ?? "")}</td>
        <td>${a.before || a.after ? `<details><summary>Bax</summary><pre class="json">${esc(JSON.stringify({ əvvəl: a.before, sonra: a.after }, null, 1))}</pre></details>` : ""}</td></tr>`).join("")
        || `<tr><td colspan="6" class="muted" style="text-align:center">Qeyd yoxdur</td></tr>`}</tbody>
    </table></div></div>`;
  root.querySelector("#fa").onchange = (e) => { filter.action = e.target.value; render(root); };
  root.querySelector("#fe").onchange = (e) => { filter.entity = e.target.value; render(root); };
}
