// Arxiv: bütün məlumat bir JSON faylı kimi kompüterə yazılır..
// Avtomatik arxiv: seçilmiş saatda (proqram bu kompüterdə açıqdırsa) və ya buraxılıbsa — proqram açılan kimi.
import { rpc } from "./api.js";
import { toast } from "./ui.js";

const TZ = "Asia/Baku";
const bakuDate = (d = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: TZ }).format(d);
const bakuHM = (d = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

// ── Seçilmiş qovluq (Chrome / Edge): IndexedDB-də saxlanır ──
function idb() {
  return new Promise((ok, fail) => {
    const r = indexedDB.open("ydm", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error);
  });
}
async function kv(op, key, val) {
  const db = await idb();
  return new Promise((ok, fail) => {
    const tx = db.transaction("kv", op === "get" ? "readonly" : "readwrite"), st = tx.objectStore("kv");
    const r = op === "get" ? st.get(key) : op === "del" ? st.delete(key) : st.put(val, key);
    r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error);
  });
}
export const folderSupported = () => "showDirectoryPicker" in window;
export async function getFolder() { try { return await kv("get", "backupDir"); } catch { return null; } }
export async function chooseFolder() {
  const h = await window.showDirectoryPicker({ id: "ydm-backup", mode: "readwrite" });
  await kv("put", "backupDir", h);
  return h;
}
export async function forgetFolder() { try { await kv("del", "backupDir"); } catch {} }

export const autoEnabled = () => ls.get("ydm_auto_backup") === "1";
export const setAutoEnabled = (on) => ls.set("ydm_auto_backup", on ? "1" : "0");
export const lastAuto = () => ls.get("ydm_auto_backup_last");

function download(text, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

/** Arxivi götürür və kompüterə yazır. Qovluq seçilib və icazə varsa — ora, yoxsa — "Yükləmələr" qovluğuna. */
export async function makeBackup(kind = "MANUAL") {
  const data = await rpc("api_backup_export", { p_kind: kind });
  const text = JSON.stringify(data);
  const stamp = new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, dateStyle: "short", timeStyle: "short" }).format(new Date()).replace(" ", "_").replace(":", "-");
  const name = `YDM-arxiv-${stamp}${kind === "AUTO" ? "-avto" : kind === "MANUAL" ? "" : "-" + kind.toLowerCase()}.json`;
  const dir = await getFolder();
  if (dir && (await dir.queryPermission?.({ mode: "readwrite" })) === "granted") {
    try {
      const fh = await dir.getFileHandle(name, { create: true });
      const w = await fh.createWritable(); await w.write(text); await w.close();
      return { name, size: text.length, where: dir.name };
    } catch { /* qovluğa yazmaq alınmadı — yükləmə ilə davam */ }
  }
  download(text, name);
  return { name, size: text.length, where: "Yükləmələr" };
}

// ── Avtomatik arxiv: hər dəqiqə yoxlanılır ──
let timer = null, time = "", running = false;
async function refreshTime() { try { time = (await rpc("api_backup_info")).backup_time ?? ""; } catch { time = ""; } }
export async function startAutoBackup(can) {
  clearInterval(timer); timer = null;
  if (!can) return;
  await refreshTime();
  let ticks = 0;
  const check = async () => {
    if (++ticks % 30 === 0) await refreshTime();
    if (running || !time || !autoEnabled()) return;
    const today = bakuDate(), last = lastAuto();
    const yesterday = bakuDate(new Date(Date.now() - 86400000));
    const due = (last !== today && bakuHM() >= time) || (last && last < yesterday);
    if (!due) return;
    running = true;
    try {
      const r = await makeBackup("AUTO");
      ls.set("ydm_auto_backup_last", today);
      toast(`Avtomatik arxiv: ${r.name} → ${r.where}`);
    } catch (e) { toast("Avtomatik arxiv alınmadı: " + e.message, "error"); }
    finally { running = false; }
  };
  timer = setInterval(check, 60000);
  setTimeout(check, 3000);
}
export function setBackupTime(t) { time = t; }
