// Ümumi əməliyyatlar: istifadə olunmamış qeydi silmək (rəhbər / Super Admin)..
import { rpc } from "./api.js";
import { toast } from "./ui.js";
import { ctx } from "./app.js";

export const canDelete = () => ctx.can("data.delete");

/** Təsdiq soruşur və silir. Qeyd əməliyyatlarda istifadə olunubsa, server rədd edir (deaktiv etmək təklif olunur). */
export async function askDelete(entity, id, label) {
  if (!confirm(`«${label}» həmişəlik silinsin?\n\nYalnız heç bir əməliyyatda istifadə olunmamış qeyd silinir. İstifadə olunubsa, deaktiv edin.`)) return false;
  try { await rpc("api_delete", { p_entity: entity, p_id: id }); toast("Silindi"); return true; }
  catch (e) { toast(e.message, "error"); return false; }
}
