// Supabase ilə əlaqə. Proqram bazaya yalnız SQL funksiyaları (api_*) vasitəsilə müraciət edir.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const TOKEN_KEY = "ydm_token";
export const session = {
  get token() { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set token(v) { try { v ? localStorage.setItem(TOKEN_KEY, v) : localStorage.removeItem(TOKEN_KEY); } catch {} },
};

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

/** SQL funksiyasını çağırır. Token avtomatik əlavə olunur (login istisna). */
export async function rpc(fn, args = {}, { auth = true } = {}) {
  const body = auth ? { p_token: session.token, ...args } : args;
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError("İnternet bağlantısı yoxdur və ya server cavab vermir", 0);
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const msg = data?.message || "Gözlənilməz xəta baş verdi";
    if (res.status === 401 && auth) window.dispatchEvent(new CustomEvent("ydm:logout"));
    throw new ApiError(msg, res.status);
  }
  return data;
}
