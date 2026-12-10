// ARXİV VƏ BƏRPA — yalnız Super Admin. Arxiv, avtomatik arxiv, arxivdən bərpa, əməliyyatların silinməsi, tam sıfırlama.
// Bərpa və silmədən əvvəl sistem həmişə avtomatik arxiv götürür (səhv olsa geri qayıtmaq üçün).
import { rpc } from "../api.js";
import { esc, notice, toast, busy, icon, $ } from "../ui.js";
import { fmtDateTime, fmtNum } from "../format.js";
import { makeBackup, folderSupported, getFolder, chooseFolder, forgetFolder, autoEnabled, setAutoEnabled, lastAuto, startAutoBackup } from "../autobackup.js";
import { reloadStations, ctx as appCtx } from "../app.js";

const KIND = { MANUAL: "Əl ilə arxiv", AUTO: "Avtomatik arxiv", PRE_RESTORE: "Bərpadan əvvəl arxiv", PRE_WIPE: "Silmədən əvvəl arxiv",
  RESTORE: "Arxivdən bərpa", WIPE_OPERATIONS: "Əməliyyatlar silindi", WIPE_FULL: "Tam sıfırlama" };
const size = (b) => b ? (b > 1048576 ? fmtNum(b / 1048576, 1) + " MB" : fmtNum(b / 1024, 0) + " KB") : "";

export async function render(root, ctx) {
  const d = await rpc("api_backup_info");
  const dir = await getFolder();
  root.innerHTML = `
    <div class="page-head"><div><h1>Arxiv və bərpa</h1><p>Bütün məlumatın kompüterə arxivi, avtomatik arxiv, bərpa və sıfırlama</p></div></div>
    <div class="half">
      <div class="card pad-l stack">
        <h2>${icon("upload", "ic sm")} Arxiv</h2>
        <p class="small muted">Bütün məlumat (növbələr, satışlar, kassa, müştərilər, istifadəçilər…) bir fayl kimi kompüterə yazılır. Faylı təhlükəsiz yerdə saxlayın — içində istifadəçilərin şifrə həşləri də var.</p>
        <button class="btn" id="now">${icon("upload", "ic sm")} İndi arxivlə</button>
        <h2 style="margin-top:12px">Avtomatik arxiv</h2>
        <div class="row"><label class="field" style="margin:0"><span class="label">Hər gün saat</span><input class="input" type="time" id="time" value="${esc(d.backup_time)}" style="max-width:140px"></label>
          <button class="btn ghost" id="savet" style="align-self:flex-end">Saxla</button>
          ${d.backup_time ? `<button class="btn ghost" id="off" style="align-self:flex-end">Söndür</button>` : ""}</div>
        <label class="row" style="gap:8px"><input type="checkbox" id="dev" ${autoEnabled() ? "checked" : ""}> <b>Bu kompüter</b> avtomatik arxivləsin</label>
        ${folderSupported() ? `<div class="row"><button class="btn ghost sm" id="dir">${icon("upload", "ic sm")} Qovluq seç</button>
            <span class="small">${dir ? `Qovluq: <b>${esc(dir.name)}</b> <button class="link muted" id="nodir">ləğv et</button>` : "Qovluq seçilməyib — fayl «Yükləmələr» qovluğuna düşür"}</span></div>`
          : `<div class="small muted">Bu brauzer qovluq seçməyi dəstəkləmir — fayl «Yükləmələr» qovluğuna düşür. Qovluq seçmək üçün Chrome və ya Edge istifadə edin.</div>`}
        ${notice("info", "Avtomatik arxiv yalnız proqram bu kompüterdə brauzerdə açıq olanda işləyir. Həmin saatda kompüter bağlı idisə, proqram növbəti dəfə açılan kimi arxivləyir." + (lastAuto() ? ` Bu kompüterdə son avtomatik arxiv: ${lastAuto()}.` : ""))}
      </div>
      <div class="card pad-l stack">
        <h2>Arxivdən bərpa</h2>
        <p class="small muted">Seçdiyiniz arxivdəki məlumat <b>cari məlumatın hamısını əvəz edir</b>. Bərpadan əvvəl sistem cari vəziyyətin arxivini avtomatik götürür. Bərpadan sonra yenidən daxil olmalısınız.</p>
        <input type="file" class="input" id="file" accept=".json,application/json">
        <div id="finfo"></div>
      </div>
    </div>
    <div class="card pad-l stack" style="margin-top:16px;box-shadow:0 0 0 2px var(--err)">
      <h2 style="color:var(--err)">Təhlükəli zona</h2>
      <div class="half">
        <div class="stack">
          <div class="bold">Bütün əməliyyatları sil</div>
          <div class="small muted">Növbələr, sayğaclar, satışlar, hesablaşmalar, kassa/bank, qaimələr, talonlar, maaş, davamiyyət, audit silinir. <b>Qalır:</b> məntəqələr, avadanlıq, işçilər, istifadəçilər, müştərilər, avtomobillər, təchizatçılar, qiymətlər, tənzimləmələr.</div>
          <input class="input" id="c1" placeholder="Təsdiq üçün məntəqənin adını yazın: ${esc(d.stations[0] ?? "")}">
          <button class="btn danger" id="wipe1">Əməliyyatları sil</button>
        </div>
        <div class="stack">
          <div class="bold">Tam sıfırlama</div>
          <div class="small muted">Hər şey silinir, proqram ilk quraşdırma vəziyyətinə qayıdır. Yalnız sizin istifadəçiniz, rollar və kateqoriyalar qalır.</div>
          <input class="input" id="c2" placeholder="Təsdiq üçün SIFIRLA yazın">
          <button class="btn danger" id="wipe2">Proqramı sıfırla</button>
        </div>
      </div>
      <div class="small muted">Hər iki əməliyyatdan əvvəl sistem avtomatik arxiv götürür və kompüterə yazır.</div>
    </div>
    <div class="card" style="margin-top:16px"><h2 style="padding:16px 16px 0">Jurnal</h2><div class="table-wrap"><table class="tbl">
      <thead><tr><th>Tarix və saat</th><th>Əməliyyat</th><th>İstifadəçi</th><th class="num">Ölçü</th><th>Qeyd</th></tr></thead>
      <tbody>${d.log.map((l) => `<tr><td>${fmtDateTime(l.at)}</td><td>${KIND[l.kind] ?? esc(l.kind)}</td><td>${esc(l.by ?? "")}</td><td class="num">${size(l.size)}</td><td class="small">${esc(l.note ?? "")}</td></tr>`).join("")
        || `<tr><td colspan="5" class="muted" style="text-align:center">Hələ arxiv götürülməyib</td></tr>`}</tbody></table></div></div>`;

  const reload = () => render(root, ctx);
  $("#now", root).onclick = (e) => busy(e.currentTarget, async () => {
    try { const r = await makeBackup("MANUAL"); toast(`Arxiv yazıldı: ${r.name} → ${r.where}`); reload(); } catch (err) { toast(err.message, "error"); }
  });
  const saveTime = (v) => rpc("api_save_setting", { p_key: "backup_time", p_value: v }).then(() => { toast(v ? `Avtomatik arxiv: hər gün ${v}` : "Avtomatik arxiv söndürüldü"); startAutoBackup(true); reload(); }, (e) => toast(e.message, "error"));
  $("#savet", root).onclick = () => { const v = $("#time", root).value; if (!v) return toast("Saatı seçin", "error"); if (!autoEnabled()) { setAutoEnabled(true); } saveTime(v); };
  $("#off", root)?.addEventListener("click", () => saveTime(""));
  $("#dev", root).onchange = (e) => { setAutoEnabled(e.target.checked); startAutoBackup(true); toast(e.target.checked ? "Bu kompüter avtomatik arxivləyəcək" : "Bu kompüterdə avtomatik arxiv söndürüldü"); };
  $("#dir", root)?.addEventListener("click", async () => { try { const h = await chooseFolder(); toast("Qovluq seçildi: " + h.name); reload(); } catch (e) { if (e.name !== "AbortError") toast(e.message, "error"); } });
  $("#nodir", root)?.addEventListener("click", async () => { await forgetFolder(); reload(); });

  // ── Bərpa ──
  $("#file", root).onchange = async (ev) => {
    const file = ev.target.files[0]; const box = $("#finfo", root); box.innerHTML = "";
    if (!file) return;
    let data;
    try { data = JSON.parse(await file.text()); } catch { box.innerHTML = notice("error", "Fayl oxunmadı — YDM arxivi deyil"); return; }
    if (data?.format !== "YDM-BACKUP") { box.innerHTML = notice("error", "Bu fayl YDM arxivi deyil"); return; }
    const t = data.tables ?? {}, n = (k) => t[k]?.rows?.length ?? 0;
    box.innerHTML = `<div class="card pad stack" style="background:var(--bg)">
      <div class="kv"><span>Arxivin tarixi</span><span class="bold">${fmtDateTime(data.created_at)}</span></div>
      <div class="kv"><span>Məntəqə</span><span>${esc((data.stations ?? []).join(", "))}</span></div>
      <div class="kv"><span>Növbə / satış dövrü</span><span class="mono">${n("shifts")} / ${n("sales_periods")}</span></div>
      <div class="kv"><span>Xəzinə əməliyyatı / müştəri / işçi</span><span class="mono">${n("fin_transactions")} / ${n("customers")} / ${n("employees")}</span></div>
      <div class="kv"><span>İstifadəçi</span><span class="mono">${n("users")}</span></div>
      ${notice("warn", "Cari məlumatın hamısı bu arxivlə əvəz olunacaq.")}
      <input class="input" id="rc" placeholder="Təsdiq üçün BƏRPA yazın">
      <button class="btn danger" id="restore">Arxivdən bərpa et</button></div>`;
    $("#restore", root).onclick = (e) => {
      if ($("#rc", root).value.trim().toLocaleUpperCase("az") !== "BƏRPA") return toast("Təsdiq üçün BƏRPA yazın", "error");
      busy(e.currentTarget, async () => {
        try {
          const pre = await makeBackup("PRE_RESTORE");
          toast(`Cari vəziyyət arxivləndi: ${pre.name}`);
          const r = await rpc("api_backup_restore", { p_data: data, p_confirm: "BƏRPA" });
          alert(`Bərpa tamamlandı: ${r.rows} sətir. İndi yenidən daxil olun.`);
          window.dispatchEvent(new Event("ydm:logout"));
        } catch (err) { toast(err.message, "error"); }
      });
    };
  };

  // ── Silmə ──
  const wipe = (btn, mode, confirmText, question) => {
    if (!confirmText) return toast("Təsdiq mətnini yazın", "error");
    if (!confirm(question)) return;
    busy(btn, async () => {
      try {
        const pre = await makeBackup("PRE_WIPE");
        toast(`Əvvəlcə arxiv götürüldü: ${pre.name}`);
        await rpc("api_data_wipe", { p_mode: mode, p_confirm: confirmText });
        alert(mode === "FULL" ? "Proqram sıfırlandı." : "Bütün əməliyyatlar silindi.");
        await reloadStations(); appCtx.go("/");
      } catch (err) { toast(err.message, "error"); }
    });
  };
  $("#wipe1", root).onclick = (e) => wipe(e.currentTarget, "OPERATIONS", $("#c1", root).value.trim(), "Bütün əməliyyatlar silinsin? Bu geri qaytarılmır (yalnız arxivdən bərpa ilə).");
  $("#wipe2", root).onclick = (e) => wipe(e.currentTarget, "FULL", $("#c2", root).value.trim().toLocaleUpperCase("az").replace(/İ/g, "I"), "Proqram TAM sıfırlansın? Hər şey silinəcək (yalnız arxivdən bərpa ilə geri qaytarmaq olar).");
}
