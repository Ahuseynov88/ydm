// Müştəri limiti (nisyə borc limiti və ya avans balansı) keçiləndə yerində təsdiq.
// İstifadə: await withLimit(ctx, (approval) => rpc("api_...", { ..., approval }))
//   1-ci cəhd təsdiqsiz göndərilir. Baza "LIMIT_APPROVAL|<səbəb>" qaytarırsa, xəbərdarlıq pəncərəsi açılır:
//   rəhbər / icazəli şəxs öz istifadəçi adı və şifrəsi ilə təsdiqləyir (və ya icazəsi olan istifadəçinin özü),
//   sonra eyni əməliyyat təsdiqlə yenidən göndərilir. Kim təsdiqlədiyi bazada və audit jurnalında saxlanılır.
import { esc, notice, openModal, busy, $ } from "./ui.js";

const PREFIX = "LIMIT_APPROVAL|";
export const isLimitError = (e) => String(e?.message ?? "").startsWith(PREFIX);

export async function withLimit(ctx, call) {
  try {
    return await call(null);
  } catch (e) {
    if (!isLimitError(e)) throw e;
    const reason = e.message.slice(PREFIX.length);
    return new Promise((resolve, reject) => {
      let finished = false;
      const { close } = openModal("Müştəri limiti keçilir", `
        ${notice("warn", reason)}
        <p class="small muted" style="margin:0 0 12px">Əməliyyat yalnız rəhbər və ya bu icazəsi olan şəxs təsdiqləyəndən sonra yazılır. Kim təsdiqlədiyi qeyd olunur.</p>
        <form id="lf" autocomplete="off">
          <div class="form-grid">
            <label class="field"><span class="label">Təsdiq edənin istifadəçi adı</span><input class="input" name="username" autocapitalize="none" required></label>
            <label class="field"><span class="label">Şifrəsi</span><input class="input" name="password" type="password" autocomplete="new-password" required></label>
          </div>
          <div id="lmsg"></div>
          <button class="btn block">Təsdiqlə və yaz</button>
          ${ctx?.can?.("customer.limit_override") ? `<button type="button" class="btn ghost block" id="lself" style="margin-top:8px">Mən təsdiqləyirəm${ctx.user?.full_name ? " — " + esc(ctx.user.full_name) : ""}</button>` : ""}
          <button type="button" class="btn ghost block" id="lcancel" style="margin-top:8px">İmtina</button>
        </form>`, {
        onMount: (b, closeModal) => {
          const attempt = (approval, btn) => busy(btn, async () => {
            try {
              const r = await call(approval);
              finished = true; closeModal(); resolve(r);
            } catch (err) {
              $("#lmsg", b).innerHTML = notice("error", isLimitError(err) ? err.message.slice(PREFIX.length) : err.message);
            }
          });
          const f = $("#lf", b);
          f.onsubmit = (ev) => { ev.preventDefault(); attempt({ username: f.username.value.trim(), password: f.password.value }, f.querySelector(".btn.block")); };
          $("#lself", b)?.addEventListener("click", (ev) => attempt({ self: true }, ev.currentTarget));
          $("#lcancel", b).onclick = () => closeModal();
        },
      });
      // pəncərə hər hansı yolla bağlanıbsa (İmtina, ×, Esc) və təsdiq olmayıbsa — əməliyyat yazılmadı
      const watch = setInterval(() => {
        if (finished) { clearInterval(watch); return; }
        if (!document.body.contains(document.querySelector("#lf"))) {
          clearInterval(watch);
          reject(new Error("Limit təsdiqlənmədi — əməliyyat yazılmadı"));
        }
      }, 300);
      void close;
    });
  }
}
