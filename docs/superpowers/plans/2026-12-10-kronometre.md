# Kronometre Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Giriş alanında butonla açılan, cihazda saklanan yüzen kronometre.

**Architecture:** Tek bileşen (`StopwatchWidget`) `AppShell` içinde render edilir. Süre, `accumulatedMs + (startedAtMs ? Date.now() - startedAtMs : 0)` formülünden türetilir; durum `localStorage`'a yazılır. DB/API/sync dokunulmaz.

**Tech Stack:** React 19, TypeScript, Tailwind 4, lucide-react, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-10-kronometre-design.md`

## Global Constraints

- Sayaç sayfaya girişte kendiliğinden başlamaz; yalnızca Başlat ile başlar.
- `localStorage` anahtarı: `zirve-standalone-stopwatch-v1`; değer `{ accumulatedMs: number, startedAtMs: number | null }`.
- Yeni rota, menü öğesi, DB şeması, API, migration yok.
- Dokunma hedefleri en az 44px; etiketler Türkçe, `aria-label`'lı.
- Yayın öncesi (PROGRESS §8): typecheck + Vitest + build yeşil; `dist/` bu işte commit edilmez.

## Review Focus

- Uygulama kapalıyken geçen süre: çalışır bırakılan sayaç saat farkıyla devam eder; duraklatılan asla artmaz.
- Bozuk/eski `localStorage` değeri uygulamayı kırmaz, `00:00:00` durmuş açılır.
- Sekme uyur/arka planda kalırsa süre interval sayısıyla değil `Date.now()` farkıyla hesaplanır; sapma birikmez.
- Sıfırla, birikmiş + çalışan sürenin ikisini de siler ve saklanan kaydı temiz duruma çeker.
- Depolama yoksa (gizli mod) bile sayaç oturum içinde çalışır; hata fırlatmaz.

---

### Task 1: StopwatchWidget bileşeni ve birim testleri

**Files:**
- Create: `src/components/layout/StopwatchWidget.tsx`
- Create: `src/components/layout/StopwatchWidget.test.tsx`

**Interfaces:**
- Consumes: `localStorage` anahtarı `zirve-standalone-stopwatch-v1`.
- Produces: `export function formatStopwatch(ms: number): string` (`HH:MM:SS`, negatif→`00:00:00`); `export function StopwatchWidget()` (props yok).

- [ ] **Step 1: Başarısız testleri yaz**

Durumlar: (a) açılışta düğmede `00:00:00`, 10 sn ilerletince değişmez, panel kapalı; (b) paneli aç → Başlat → sahte saat 65 sn → `00:01:05`; (c) Duraklat → 30 sn ilerlet → hâlâ `00:01:05`; (d) Başlat → 55 sn → `00:02:00`; (e) Sıfırla → `00:00:00` ve 10 sn ilerlet → aynı; (f) önceden kayıtlı `{accumulatedMs: 30000, startedAtMs: şimdi-90000}` → açılışta `00:02:00`; (g) kayıt `"bozuk"` → `00:00:00`; (h) `formatStopwatch` kenarları: 0, 65_000, 3_661_000, -5.

- [ ] **Step 2: Testlerin başarısız olduğunu gör**

Run: `npx vitest --run src/components/layout/StopwatchWidget.test.tsx`
Expected: FAIL (bileşen yok / import hatası).

- [ ] **Step 3: Bileşeni uygula**

`StopwatchWidget.tsx`: durumu lazy initializer ile `localStorage`'dan oku (parse hata/eksikse 0/null); her değişimde `useEffect` ile yaz (try/catch, yazamazsa sessizce geç). Çalışırken `setInterval(250)` ile `now` state'ini tazele; gösterim türetilmiş değerden. Kapalıyken tek düğme (Timer ikonu + süre + çalışıyorsa nokta), açıkken üstünde Başlat/Duraklat + Sıfırla düğmeli panel. Konum: `fixed bottom-20 right-4 lg:bottom-4 z-40`. Ekran okuyucu için süreyi `aria-live` yapma; düğmenin `aria-label`'ı açılışta güncel süreyi içersin.

- [ ] **Step 4: Testlerin geçtiğini gör**

Run: `npx vitest --run src/components/layout/StopwatchWidget.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/layout/StopwatchWidget.tsx src/components/layout/StopwatchWidget.test.tsx docs/superpowers/specs/2026-12-10-kronometre-design.md docs/superpowers/plans/2026-12-10-kronometre.md
git commit -m "feat: add standalone stopwatch widget"
```

### Task 2: AppShell'e bağla ve tam doğrulama

**Files:**
- Modify: `src/app/AppShell.tsx` (import + `<StopwatchWidget />` render, `PwaUpdateToast` yanına)
- Modify: `src/app/AppShell.test.tsx` (giriş alanında "Kronometreyi aç" düğmesinin göründüğü tek test)

**Interfaces:**
- Consumes: Task 1'in `StopwatchWidget` bileşeni (props yok).

- [ ] **Step 1: AppShell testini ekle, başarısız gör**

Run: `npx vitest --run src/app/AppShell.test.tsx`
Expected: FAIL (düğme yok).

- [ ] **Step 2: AppShell'e bağla**

- [ ] **Step 3: Hedefli testler + typecheck**

Run: `npx vitest --run src/components/layout/StopwatchWidget.test.tsx src/app/AppShell.test.tsx` ve `npm run typecheck`
Expected: PASS / hata yok.

- [ ] **Step 4: Tam test + build**

Run: `npm run test:run` ve `npm run build`
Expected: PASS; build sonrası `dist/` değişikliklerini geri al (`git checkout -- dist` ve izlenmeyen dist dosyalarını temizle), commit'e katma.

- [ ] **Step 5: PROGRESS kaydı + commit**

`PROGRESS.md` Oturum Kayıtları'na 2026-12-10 kaydı (bu worktree'deki HEAD sürümüne).

```bash
git add src/app/AppShell.tsx src/app/AppShell.test.tsx PROGRESS.md
git commit -m "feat: show stopwatch in the app shell"
```
