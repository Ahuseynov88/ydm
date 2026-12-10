// Rəqəm və tarix formatları (Azərbaycan). Pul hesabı burada aparılmır — yalnız göstərmə.
// və ekranda canlı "fərq" üçün dəqiq (BigInt) çıxma əməliyyatı.

export const TZ = "Asia/Baku";

// "12 500,5" → "12500.5"; səhvdirsə null
export function cleanNum(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/[\s ]/g, "").replace(",", ".");
  return /^-?\d+(\.\d+)?$/.test(s) ? s : null;
}

// Onluq rəqəmi tam ədədə çevirir (məs. 3 rəqəm: "12.5" → 12500n)
function toScaled(s, dp) {
  const neg = s.startsWith("-");
  const [i, f = ""] = s.replace("-", "").split(".");
  let n = BigInt(i + (f + "0".repeat(dp + 1)).slice(0, dp + 1));
  n = (n + 5n) / 10n; // riyazi yuvarlaqlaşdırma
  return neg ? -n : n;
}
function fromScaled(n, dp) {
  const neg = n < 0n; let s = (neg ? -n : n).toString().padStart(dp + 1, "0");
  const i = s.slice(0, s.length - dp), f = s.slice(s.length - dp);
  return { neg: neg && n !== 0n, i, f };
}

/** 1234.5 → "1 234,50" */
export function fmtNum(v, dp = 2) {
  const s = cleanNum(v ?? "0") ?? "0";
  const { neg, i, f } = fromScaled(toScaled(s, dp), dp);
  return (neg ? "−" : "") + i.replace(/\B(?=(\d{3})+(?!\d))/g, " ") + (dp ? "," + f : "");
}
export const fmtMoney = (v) => fmtNum(v, 2) + " ₼";
export const fmtLiters = (v) => fmtNum(v, 3) + " L";
/** Qiymət: ən az 2, lazım olsa 4 rəqəm */
export function fmtPrice(v) {
  const s = cleanNum(v) ?? "0";
  const frac = (s.split(".")[1] ?? "").replace(/0+$/, "");
  return fmtNum(s, Math.max(2, Math.min(4, frac.length))) + " ₼";
}

/** a − b (3 rəqəmli dəqiqliklə), nəticə string; giriş səhvdirsə null */
export function subtract(a, b, dp = 3) {
  const x = cleanNum(a), y = cleanNum(b);
  if (x === null || y === null) return null;
  const { neg, i, f } = fromScaled(toScaled(x, dp) - toScaled(y, dp), dp);
  return (neg ? "-" : "") + i + "." + f;
}
export const isNeg = (s) => s !== null && s !== undefined && String(s).trim().startsWith("-");
export const isZero = (s) => s !== null && s !== undefined && /^-?0+(\.0+)?$/.test(String(s).trim());
/** decimal string-ləri toplayır */
export function add(list, dp = 2) {
  const t = list.reduce((a, v) => a + toScaled(cleanNum(v) ?? "0", dp), 0n);
  const { neg, i, f } = fromScaled(t, dp);
  return (neg ? "-" : "") + i + "." + f;
}

/** a × b, nəticə dp rəqəmə yuvarlaqlaşdırılır (dəqiq, BigInt ilə) — yalnız ekranda göstərmək üçün */
export function mul(a, b, dp = 2) {
  const x = cleanNum(a), y = cleanNum(b);
  if (x === null || y === null) return null;
  const p = toScaled(x, 6) * toScaled(y, 6);           // 12 rəqəm miqyası
  const div = 10n ** BigInt(12 - dp);
  const neg = p < 0n; let q = (neg ? -p : p);
  q = (q + div / 2n) / div;
  const { i, f } = fromScaled(q, dp);
  return (neg && q !== 0n ? "-" : "") + i + (dp ? "." + f : "");
}
/** a ÷ b (dp rəqəm) — yalnız ekranda göstərmək üçün */
export function div(a, b, dp = 2) {
  const x = cleanNum(a), y = cleanNum(b);
  if (x === null || y === null || /^-?0+(\.0+)?$/.test(y)) return null;
  const n = toScaled(x, 12) * 10n ** BigInt(dp + 1), d = toScaled(y, 12);
  let q = n / d; const neg = q < 0n; if (neg) q = -q;
  q = (q + 5n) / 10n;
  const { i, f } = fromScaled(q, dp);
  return (neg && q !== 0n ? "-" : "") + i + (dp ? "." + f : "");
}

function parts(d) {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(d));
  const g = (t) => p.find((x) => x.type === t)?.value ?? "";
  return { y: g("year"), m: g("month"), d: g("day"), h: g("hour") === "24" ? "00" : g("hour"), mi: g("minute") };
}
/** Bütün tarixlər saatla: "10.12.2026 01:10" */
export function fmtDateTime(v) {
  if (!v) return "—";
  const x = parts(v);
  return `${x.d}.${x.m}.${x.y} ${x.h}:${x.mi}`;
}
export function fmtDate(v) {
  if (!v) return "—";
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) { const [y, m, d] = v.split("-"); return `${d}.${m}.${y}`; }
  const x = parts(v);
  return `${x.d}.${x.m}.${x.y}`;
}
