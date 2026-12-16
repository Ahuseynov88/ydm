// YDM — əsas fayl: giriş, menyu, səhifələr arası keçid.
import { rpc, session, ApiError } from "./api.js";
import { esc, icon, $, $$, notice, openModal, toast, busy, formData } from "./ui.js";
import { SUPABASE_URL } from "./config.js";

/** Logo: Yuza nişanı (img/yuza-icon.svg); fayl yoxdursa "Y" hərfi */
export function logoHtml(size = 36) {
  return `<div class="logo" style="width:${size}px;height:${size}px"><img src="img/yuza-icon.svg" alt="" onerror="this.remove()"><span>Y</span></div>`;
}

// Menyu: [ünvan, ad, ikon, lazım olan icazə(lər), səhifə faylı]
const ROUTES = [
  ["/", "İdarə paneli", "dashboard", ["dashboard.view"], "dashboard"],
  ["/sayqaclar", "Sayğaclar", "pump", ["meter.write"], "meters"],
  ["/oxut", "Talon / kart oxut", "scan", ["scan.use"], "scan"],
  ["/novbeler", "Növbələr", "clock", ["shift.manage", "reports.view"], "shifts"],
  ["/qrafik", "Növbə qrafiki", "list", ["shift.manage", "employees.view"], "roster"],
  ["/hesablasma", "Hesablaşma", "wallet", ["settlement.manage"], "settlement"],
  ["/davamiyyet", "Davamiyyət", "qr", ["attendance.view"], "attendance"],
  ["/qiymetler", "Qiymətlər", "tag", ["price.view"], "prices"],
  ["/cenler", "Çənlər", "tank", ["tank.view"], "tanks"],
  ["/topdan", "Topdan satış", "truck", ["tank.view"], "wholesale"],
  ["/qaimeler", "Alış qaimələri", "truck", ["purchase.manage"], "purchases"],
  ["/xezine", "Xəzinə", "wallet", ["finance.view"], "finance"],
  ["/hesabatlar", "Hesabatlar", "calc", ["reports.view"], "reports"],
  ["/maas", "Maaş", "calc", ["payroll.manage"], "payroll"],
  ["/musteriler", "Müştərilər", "building", ["customer.view"], "customers"],
  ["/talonlar", "QR talonlar", "ticket", ["coupon.manage"], "coupons"],
  ["/avadanliq", "Avadanlıq", "settings2", ["equipment.manage"], "equipment"],
  ["/isciler", "İşçilər", "users", ["employees.view"], "employees"],
  ["/istifadeciler", "İstifadəçilər və rollar", "shield", ["users.manage"], "users"],
  ["/tenzimlemeler", "Tənzimləmələr", "settings", ["settings.manage"], "settings"],
  ["/audit", "Audit jurnalı", "list", ["audit.view"], "audit"],
  ["/arxiv", "Arxiv və bərpa", "upload", ["backup.manage"], "backup"],
];

export const ctx = {
  user: null, stations: [], station: null,
  can: (p) => ctx.user?.perms.includes(p),
  go: (path) => { location.hash = "#" + path; },
  refresh: () => route(),
};

const app = document.getElementById("app");

// ─── Giriş ───
function renderLogin(msg) {
  const notConfigured = SUPABASE_URL.includes("XXXXXXXX");
  app.innerHTML = `
    <div class="login">
      <form class="card login-card" id="login-form" autocomplete="on">
        <div class="login-brand">
          <img src="img/yuza-logo.svg" alt="" class="login-mark" onerror="this.remove()">
          <div class="login-word"><span>Yu</span><b>Za</b> <i>YDM</i></div>
          <div class="login-sub">YANACAQDOLDURMA MƏNTƏQƏSİ İDARƏETMƏ SİSTEMİ</div>
        </div>
        ${notConfigured ? notice("warn", "js/config.js faylında Supabase ünvanı və açarı yazılmayıb.") : ""}
        <label class="field"><span class="label">İstifadəçi adı</span><input class="input" name="username" autocomplete="username" autocapitalize="none" required></label>
        <label class="field"><span class="label">Şifrə</span><input class="input" name="password" type="password" autocomplete="current-password" required></label>
        <div id="login-msg">${notice("error", msg)}</div>
        <button class="btn block">Daxil ol</button>
      </form>
    </div>`;
  const f = $("#login-form");
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    const v = formData(f);
    busy(f.querySelector("button"), async () => {
      try {
        const r = await rpc("api_login", { p_username: v.username, p_password: v.password }, { auth: false });
        if (r.error) { $("#login-msg").innerHTML = notice("error", r.error); f.password.value = ""; f.password.focus(); return; }
        session.token = r.token;
        await boot();
      } catch (err) { $("#login-msg").innerHTML = notice("error", err.message); }
    });
  });
}

async function logout() {
  try { await rpc("api_logout"); } catch {}
  session.token = null; ctx.user = null;
  renderLogin();
}
window.addEventListener("ydm:logout", () => { session.token = null; renderLogin("Sessiya bitib. Yenidən daxil olun."); });

// ─── Əsas çərçivə (menyu + üst panel) ───
function renderShell() {
  const nav = ROUTES.filter((r) => r[3].some((p) => ctx.can(p)));
  const dark = document.documentElement.classList.contains("dark");
  app.innerHTML = `
    <div class="layout">
      <aside class="sidebar" id="sidebar">
        <div class="brand">${logoHtml(38)}<div><div class="brand-name">Yu<b>Za</b> <span>YDM</span></div><div class="small muted">Yanacaq idarəetmə</div></div></div>
        <nav class="nav">${nav.map(([path, label, ic]) => `<a href="#${path}" data-path="${path}">${icon(ic)} ${esc(label)}</a>`).join("")}</nav>
      </aside>
      <div class="overlay" id="overlay"></div>
      <div class="main">
        <header class="topbar">
          <button class="icon-btn menu-btn" id="menu-btn" aria-label="Menyu">${icon("menu")}</button>
          ${ctx.stations.length ? `<select class="input" id="station-sel" style="max-width:220px" aria-label="Məntəqə">
            ${ctx.stations.map((s) => `<option value="${s.id}" ${s.id === ctx.station?.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select>` : ""}
          <div style="margin-left:auto" class="row">
            <button class="icon-btn" id="theme-btn" title="${dark ? "İşıqlı rejim" : "Qaranlıq rejim"}">${icon(dark ? "sun" : "moon")}</button>
            <div class="user"><div class="bold">${esc(ctx.user.full_name)}</div><small>${esc(ctx.user.role_name)}</small></div>
            <button class="icon-btn" id="pw-btn" title="Şifrəni dəyiş">${icon("key")}</button>
            <button class="icon-btn" id="logout-btn" title="Çıxış">${icon("logout")}</button>
          </div>
        </header>
        <main class="content" id="page"></main>
      </div>
    </div>`;
  const sb = $("#sidebar"), ov = $("#overlay");
  const toggle = (on) => { sb.classList.toggle("open", on); ov.classList.toggle("open", on); };
  $("#menu-btn").onclick = () => toggle(true);
  ov.onclick = () => toggle(false);
  $$(".nav a").forEach((a) => a.addEventListener("click", () => toggle(false)));
  $("#logout-btn").onclick = logout;
  $("#pw-btn").onclick = changePassword;
  $("#theme-btn").onclick = () => {
    const on = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", on);
    try { localStorage.setItem("ydm-theme", on ? "dark" : "light"); } catch {}
    $("#theme-btn").innerHTML = icon(on ? "sun" : "moon");
    $("#theme-btn").title = on ? "İşıqlı rejim" : "Qaranlıq rejim";
  };
  $("#station-sel")?.addEventListener("change", (e) => {
    ctx.station = ctx.stations.find((s) => s.id === e.target.value);
    try { localStorage.setItem("ydm_station", ctx.station.id); } catch {}
    route();
  });
}

function changePassword() {
  openModal("Şifrəni dəyiş", `
    <form id="pw-form">
      <label class="field"><span class="label">Köhnə şifrə</span><input class="input" type="password" name="old" autocomplete="current-password" required></label>
      <label class="field"><span class="label">Yeni şifrə (ən az 8 simvol)</span><input class="input" type="password" name="new" minlength="8" autocomplete="new-password" required></label>
      <div id="pw-msg"></div>
      <button class="btn block">Yadda saxla</button>
    </form>`, {
    onMount: (body, close) => {
      const f = $("#pw-form", body);
      f.onsubmit = (e) => {
        e.preventDefault();
        const v = formData(f);
        busy(f.querySelector("button"), async () => {
          try { await rpc("api_change_my_password", { p_old: v.old, p_new: v.new }); close(); toast("Şifrə dəyişdirildi"); }
          catch (err) { $("#pw-msg", body).innerHTML = notice("error", err.message); }
        });
      };
    },
  });
}

// ─── Səhifələr arası keçid ───
const modules = {};
const SLOW_MS = 4000;
let navSeq = 0, shownPath = null;

/** Yuxarıdakı nazik yükləmə xətti (tez açılan bölmədə görünmür — css/kecid.css) */
function progress(on) {
  let el = $("#nav-progress");
  if (!el) { el = document.createElement("div"); el.id = "nav-progress"; el.setAttribute("aria-hidden", "true"); document.body.appendChild(el); }
  el.classList.toggle("on", on);
  $("#page")?.setAttribute("aria-busy", String(on));
}

/** Bölmənin faylı bir dəfə yüklənir; şəbəkə kəsilibsə, bir dəfə də cəhd edilir */
async function loadPage(name) {
  if (modules[name]) return modules[name];
  let m;
  try { m = await import(`./pages/${name}.js`); }
  catch { m = await import(`./pages/${name}.js?r=${Date.now()}`); }
  return (modules[name] ??= m);
}

/** Girişdən sonra icazəli bölmələrin faylları arxa planda yüklənir ki, klikləyəndə gözləmə olmasın */
function preloadPages() {
  if (navigator.connection?.saveData) return;
  const queue = ROUTES.filter((r) => r[3].some((p) => ctx.can(p))).map((r) => r[4]);
  const next = () => { const n = queue.shift(); if (n) loadPage(n).catch(() => {}).then(next); };
  const start = () => { for (let i = 0; i < 4; i++) next(); };
  "requestIdleCallback" in window ? requestIdleCallback(start, { timeout: 1500 }) : setTimeout(start, 500);
}

async function route() {
  if (!ctx.user) return;
  const my = ++navSeq;
  const path = location.hash.replace(/^#/, "").split("?")[0] || "/";
  const base = "/" + (path.split("/")[1] ?? "");
  let r = ROUTES.find((x) => x[0] === base) ?? ROUTES[0];
  const allowed = r[3].some((p) => ctx.can(p));
  if (!allowed) {
    const first = ROUTES.find((x) => x[3].some((p) => ctx.can(p)));
    if (first && first !== r) { ctx.go(first[0]); return; }
  }
  $$(".nav a").forEach((a) => a.classList.toggle("active", a.dataset.path === r[0]));
  const page = $("#page");
  if (!page) return;
  progress(false);
  if (!allowed) { page.innerHTML = notice("error", "Heç bir bölməyə icazəniz yoxdur. Administratora müraciət edin."); return; }
  if (!ctx.station && !["users", "settings", "audit", "equipment"].includes(r[4])) {
    page.innerHTML = notice("warn", 'Aktiv məntəqə yoxdur. "Avadanlıq → Məntəqələr" bölməsində məntəqə əlavə edin.'); return;
  }

  // Yeni bölmə görünməz qatda hazırlanır; hazır olana qədər əvvəlki bölmə ekranda qalır (kliklənmir).
  // Hər keçidin öz qatı var: gec gələn köhnə cavab yeni bölmənin üstünə yazıla bilmir.
  const view = document.createElement("div");
  view.className = "page-view pending";
  view.innerHTML = `<div class="spinner">Yüklənir…</div>`;
  [...page.children].forEach((el) => { if (el.classList.contains("pending")) el.remove(); else { el.inert = true; el.classList.add("leaving"); } });
  page.prepend(view);
  const show = () => {
    if (!view.classList.contains("pending") || !view.isConnected) return;
    [...page.children].forEach((el) => { if (el !== view) el.remove(); });
    view.classList.remove("pending");
    if (shownPath !== path) window.scrollTo(0, 0); // eyni bölmə yenilənəndə yerində qalır
    shownPath = path;
  };
  if (page.children.length === 1) show();
  progress(true);
  const slow = setTimeout(show, SLOW_MS); // server çox gecikirsə, köhnə rəqəmlər ekranda qalmasın
  try {
    const m = await loadPage(r[4]);
    if (my !== navSeq) return;
    await m.render(view, ctx, path);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return;
    console.error(err);
    view.innerHTML = notice("error", err.message || "Səhifə açılmadı");
  } finally {
    clearTimeout(slow);
    if (my === navSeq) { show(); progress(false); }
  }
}
window.addEventListener("hashchange", () => { if (location.hash.startsWith("#/qr/")) location.reload(); else route(); });

async function boot() {
  // İşçinin QR səhifəsi: giriş tələb etmir
  if (location.hash.startsWith("#/qr/")) {
    const m = await import("./pages/qr.js");
    await m.render(app, location.hash.slice(5).split("?")[0]);
    return;
  }
  if (!session.token) { renderLogin(); return; }
  try {
    const s = await rpc("api_session");
    ctx.user = s.user; ctx.stations = s.stations;
    let saved = null; try { saved = localStorage.getItem("ydm_station"); } catch {}
    ctx.station = ctx.stations.find((x) => x.id === saved) ?? ctx.stations[0] ?? null;
    renderShell();
    route();
    preloadPages();
    import("./autobackup.js").then((m) => m.startAutoBackup(ctx.can("backup.manage"))).catch(() => {});
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) { session.token = null; renderLogin(); }
    else app.innerHTML = `<div class="content">${notice("error", err.message)}</div>`;
  }
}

/** Məntəqə siyahısını yeniləmək (məntəqə əlavə/deaktiv ediləndə) */
export async function reloadStations() {
  const s = await rpc("api_session");
  ctx.stations = s.stations;
  if (!ctx.stations.some((x) => x.id === ctx.station?.id)) ctx.station = ctx.stations[0] ?? null;
  const sel = $("#station-sel");
  const current = $("#page")?.querySelector(".page-view:not(.pending)");
  renderShell();
  if (current) $("#page").append(current);
  route();
  return sel;
}

boot();
