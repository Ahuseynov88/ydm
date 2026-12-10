# YDM — Yanacaqdoldurma Məntəqəsi İdarəetmə Sistemi
**Mərhələ 1 — Təməl** · Yuza Restoran formatında: HTML/JS + GitHub + Cloudflare + Supabase

Arxitektura: [`docs/ARXITEKTURA.md`](docs/ARXITEKTURA.md)

## Quraşdırma — 4 addım

### 1. Supabase layihəsi
1. [supabase.com](https://supabase.com) → **New project** → Region: **Central EU (Frankfurt)**.
2. Sol menyu → **SQL Editor** → **New query**. Fayllar ardıcıl işə salınır:
   - `sql/01_cedveller.sql` → hamısını kopyalayın, yapışdırın, **Run**
   - `sql/02_funksiyalar.sql` → yeni sorğu, yapışdırın, **Run**
   - `sql/03_ilkin_melumat.sql` → yuxarıdakı `BURAYA-SIFRE-YAZIN` yerinə **admin şifrəsini** yazın (ən az 8 simvol) → **Run**
   - Sonda "Hazırdır" yazısı görünməlidir.
3. **Project Settings → API**: iki dəyəri kopyalayın:
   - **Project URL** (məs. `https://abcd1234.supabase.co`)
   - **anon public** açarı

### 2. js/config.js
Bu faylda iki sətri dəyişin:
```js
export const SUPABASE_URL = "https://abcd1234.supabase.co";
export const SUPABASE_ANON_KEY = "eyJhbGciOi...";
```
> anon açarı gizli deyil — brauzerdə görünməsi normaldır. Məlumatı bazadakı funksiyalar qoruyur: cədvəllərə birbaşa çatmaq mümkün deyil.

### 3. GitHub
1. Yeni repo: `ydm` (Public — GitHub Pages pulsuz planda public repo tələb edir; məlumat repo-da yox, Supabase-dədir).
2. **Add file → Upload files** → bütün faylları və qovluqları (`index.html`, `CNAME`, `css`, `js`, `docs`, `sql`) sürükləyin → **Commit**.
3. **Settings → Pages** → Source: **Deploy from a branch** → Branch: `main` / `(root)` → **Save**.
4. Custom domain sahəsində `ydm.yuzapos.com` görünəcək (CNAME faylından). **Enforce HTTPS** işarələyin (DNS işləyəndən sonra aktivləşir).

### 4. Cloudflare
`yuzapos.com` → **DNS → Add record**:
- Type: `CNAME` · Name: `ydm` · Target: `<github-istifadəçi-adınız>.github.io` · Proxy: **DNS only** (boz bulud)

5–10 dəqiqədən sonra `https://ydm.yuzapos.com` açılır → `admin` + şifrə ilə daxil olun.

## İlk iş
1. **Avadanlıq → Məntəqələr**: "Məntəqə 1" adını dəyişin.
2. **Avadanlıq → Çənlər**, sonra **Kalonka və tapançalar**.
3. **İşçilər** → fərdi açar nömrəsi ilə.
4. **Qiymətlər** → hər yanacaq üçün qiymət.
5. **İstifadəçilər və rollar** → işçilər üçün hesab (Operator, Növbə rəisi …).
6. **Sayğaclar** → işçini seçin → başlanğıc göstəricilər → **Hesabla** → **Növbəni aç**.

## Yeniləmə (növbəti mərhələlər)
- Dəyişən JS/CSS fayllarını GitHub-da əvəz edirsiniz (Yuza kimi).
- SQL dəyişibsə: `sql/02_funksiyalar.sql`-i yenidən işə salırsınız; yeni cədvəl varsa, ayrıca `sql/04_...sql` faylı veriləcək. **Mövcud məlumatlar silinmir.**
- `01` və `03` faylları **təkrar işə salınmır**.

## Nə işləyir (Mərhələ 1)
| Bölmə | İmkanlar |
|---|---|
| Sayğaclar | Tapança kartları, son göstərici avtomatik, yazdıqca canlı fərq, **Hesabla** → litr və məbləğ, elektron/manual ayrıca, aşağı göstərici bloklanır, növbə açma/bağlama, açılış düzəlişi (səbəblə) |
| Qiymətlər | Tarixçə; açıq növbədə qiymət dəyişəndə dövr köhnə qiymətlə bağlanır, yenisi eyni göstəricidən açılır; gündə istənilən sayda |
| Növbələr | Siyahı, hər növbənin satış dövrləri və tapança üzrə satış |
| İdarə paneli | Bugünkü satış (₼ və L), yanacaq üzrə, son 7 gün, xəbərdarlıqlar, son əməliyyatlar |
| Avadanlıq, İşçilər | Limitsiz; silmə yox, deaktiv |
| İstifadəçilər və rollar | 7 rol, icazə cədvəli; hər kəs öz şifrəsini dəyişə bilir (🔑 düyməsi) |
| Tənzimləmələr | ƏDV, yol vergisi, sayğac əsası, icazəli fərq, növbə saatı — tarixçə ilə |
| Audit | Kim, nə vaxt, əvvəl/sonra, səbəb. Silinmir |
