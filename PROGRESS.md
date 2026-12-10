# Zirve Akademi — Proje Durumu, Kurallar ve Oturum Hafızası

> **Son güncelleme:** 2026-12-10
> **Amaç:** Yeni bir oturum/agent, projeyi sıfırdan öğrenmeden kaldığı yerden devam edebilsin.
> **Öncelik:** Bu dosya ile `README.md` veya `docs/*` çelişirse **bu dosyadaki güncel durum esas alınır**.
> **Sır kuralı:** DB/e-posta şifresi, davet kodu, oturum tokenı bu dosyaya yazılmaz.

---

## 1. Tek cümle

`zirveacademy.com` üzerinde çalışan, YKS öğrencileri için kitap/konu/deneme/plan takibi yapan, hesaplı ve telefon–bilgisayar arasında senkronize olan Türkçe bir PWA.

Şu an **10 kişilik davet kodlu kapalı beta** canlıda. Yeni özellikler doğrudan canlıda test ediliyor; ayrı staging yok.

---

## 2. Canlı durum (özet)

| Alan | Durum |
|---|---|
| Canlı adres | `https://zirveacademy.com` |
| Hosting | Natro cPanel, kullanıcı `u2964068` |
| Sunucu | LiteSpeed, PHP 8.4.28, MariaDB 10.6.27 |
| Veritabanı | `u2964068_db385` |
| DB kullanıcısı | `u2964068_kocluk` |
| Config | `/home/u2964068/kocluk-config.php` (public_html **dışında**, izin 600) |
| API log | `/home/u2964068/kocluk-api-error.log` |
| Yedek dizini | `/home/u2964068/kocluk-backups/` |
| SMTP | `mail.kurumsaleposta.com`, port `465`, SSL |
| Gönderen | `no-reply@zirveacademy.com` |
| API health | **200** — `{"ok":true,...,"environment":"production"}` (2026-12-07'de askı sonrası doğrulandı) |
| Alan adı | **Aktif** — 2026-12-07'de kayıt e-postası doğrulandı, `clientHold` kalktı; apex A `94.73.151.170` |
| Migration | 006 uygulandı |
| Son canlı commit | `56b3c2c` (dist `6958ff2`) |
| Son canlı build | `index-CmZXpkAy.js` |
| GitHub Pages | Otomatik deploy **kapalı** (`workflow_dispatch`); canlı cPanel'den |
| Ana dal | `main`, çalışma ağacı temiz |
| Beta | Canlı kapalı beta; 10 kişiye açılım kullanıcının kontrolünde |
| Aktif çalışma | — (kronometre `main`'de ve canlıda, 2026-12-10) |

> Build hash'i her deploy'da değişir. Canlı sürümü doğrulamak için
> `https://zirveacademy.com/` HTML'indeki `assets/index-*.js` ile yerel
> `dist/index.html` içindeki hash'i karşılaştır.

### Son doğrulama (2026-12-10)

- `npm run typecheck` ✅ (`main` merge sonrası)
- Vitest: **87 dosya / 993 test** ✅
- `npm run build` ✅ (bilinen 500 kB chunk boyutu uyarısı + `src/lib/zip.ts` için `INEFFECTIVE_DYNAMIC_IMPORT` uyarısı); `dist/` commit'lendi (`6958ff2`)
- Playwright bu oturumda koşulmadı; kronometre local preview + Vitest ile doğrulandı
- Dexie şema sürümü **9** (değişmedi); kronometre yalnızca `localStorage` kullanır, DB/API/migration değişmedi
- Canlı kontrol (2026-12-10, deploy sonrası): site 200 ve build `index-CmZXpkAy.js` canlıyla eşleşiyor; `/api/health` 200 `production`; oturumsuz `/api/sync/status` 401

### Önceki doğrulama (2026-12-05 — tarihsel anlık görüntü)

- `npm run typecheck` ✅
- Vitest: **86 dosya / 980 test** ✅
- `npm run build` ✅ (bilinen 500 kB chunk boyutu uyarısı + `src/lib/zip.ts` için `INEFFECTIVE_DYNAMIC_IMPORT` uyarısı); `dist/sw.js` `importScripts("push-sw.js")` içerir, `dist/push-sw.js` üretildi
- Playwright (pwa + auth-sync + responsive): **14/14** ✅
- PHPUnit: yerelde PHP/MariaDB yok; CI `api` işine bırakıldı
- Dexie şema sürümü **9** (değişmedi); yeni migration **007** canlıda henüz uygulanmadı
- Canlı sunucu kontrolü bu oturumda yapılmadı; `feat/gunluk-bildirim` deploy bekliyor

### Önceki doğrulama (2026-11-29 — tarihsel anlık görüntü)

- `npm run typecheck` ✅
- Vitest: **78 dosya / 920 test** ✅
- `npm run build` ✅ (bilinen 500 kB chunk boyutu uyarısı + `src/lib/zip.ts` için `INEFFECTIVE_DYNAMIC_IMPORT` uyarısı)
- Playwright: **29/29** ✅
- Dexie şema sürümü **9** (değişmedi); API/migration değişmedi
- Bu oturumda canlı sunucu kontrolü yapılmadı; canlı build/migration değerleri yukarıdaki tabloda durum bilgisi olarak duruyor

### Daha önceki doğrulama (2026-11-28 — tarihsel anlık görüntü)

- `npm run typecheck` ✅
- Vitest: **77 dosya / 907 test** ✅
- `npm run build` ✅ (yalnızca mevcut 500 kB chunk boyutu uyarısı)
- Playwright: **28/28** ✅ (özel sayfa dağılımı, PDF indirme ve dokunmatik düzenleme dahil tam E2E)
- Canlı kontrol: ana sayfa 200; canlı istemci build'i `index-BQQehRpI.js`, yerel `main` build'iyle aynı (sayfa zinciri istemcide canlı); API/migration 004/005 doğrulanmadı
- PHPUnit: yerelde PHP yok; CI `api` işi push sonrası yeşil olmalı (son bilinen canlı öncesi: 270 test / 3239 assertion)
- `npm audit --audit-level=high`: yüksek/kritik yok; 4 moderate yalnızca build/dev zincirinde (`glob`/`minimatch` → `vite-plugin-pwa`)

### Release hazırlığı (2026-11-30)

- `main` fast-forward: `5a216d5` → `c92842e`; GitHub CI [run 46310162777](https://github.com/MehmetCan455/kocluk/actions/runs/46310162777) — **web ✅ · e2e ✅ · api / PHPUnit ✅**
- Yerel doğrulama (merge sonrası): `npm run typecheck` ✅; Vitest **78 dosya / 920 test** ✅
- `npm run build` ✅ → yeni istemci build’i `index-BXloi4YO.js`; `dist/` release commit’inde
- Sunucu/API/migration değişmedi; deploy **istemci-only**. Canlıya alma kullanıcıda.

---

## 3. Ürün kapsamı

- **Kitaplar:** 528 kitaplık katalog + kendi kitabını ekleme; sayfa aralığına göre okuma ilerlemesi; örtüşen aralıklar çift sayılmaz.
- **Konular:** TYT/AYT ders ve konuları; konu durumu, tekrar geçmişi, kitap okumasından tahmini ilerleme.
- **Denemeler:** TYT/AYT deneme sonuçları, net trend grafiği, ders bazlı analiz.
- **Haftalık plan:** Tarihli haftalar, satır/hücreler, kitap sayfası / konu tekrarı / serbest görev; otomatik kayıt.
- **Notlar:** Zengin metin notları, konuya bağlama, fotoğraflar (fotoğraflar yalnızca cihazda).
- **Genel Bakış:** Bugünün planı, kitap ilerlemesi, deneme trendi.
- **Hesap:** Kayıt (davet kodlu), giriş/çıkış, şifre sıfırlama, e-posta doğrulama (isteğe bağlı), görünen ad.
- **Senkron:** Push/pull/status/full; çevrimdışı kuyruk, dead-letter, iki cihaz arası eşitleme.
- **KVKK:** Aydınlatma metni + rıza, veri indirme (JSON), hesap silme, 18 yaş altı veli izni notu.
- **Bildirimler:** Ayarlar → Bildirimler'de günlük YKS geri sayımı anahtarı (varsayılan kapalı) ve saat seçimi; uygulama kapalıyken payload'sız Web Push.
- **PWA:** Ana ekrana ekleme, çevrimdışı açılış, sürüm güncelleme bildirimi.
- **Yedek:** Uygulama içi cihaz yedeği + sunucuda günlük DB yedeği.

---

## 4. Değişmez kurallar

1. **Veri Türkiye'de kalır.** Supabase veya yurt dışı veri servisi kullanılmaz; Natro MariaDB kullanılır.
2. **Sırlar repoya girmez.** Gerçek config yalnızca `/home/u2964068/kocluk-config.php`; repo içinde `api/config.example.php` olur.
3. **Config `public_html` dışında ve izin 600.** Config'e cPanel giriş şifresi değil, **MySQL kullanıcı şifresi** yazılır.
4. **`dist/` commit edilmeden deploy edilmez.** Sunucuda Node.js yoktur; cPanel yalnızca kopyalar.
5. **Her yayın öncesi:** typecheck + Vitest + build + ilgili E2E yeşil olmalı.
6. **Canlıya çıkmadan önce yedek.** Riskli değişiklikte önce `api/bin/backup.php` veya cPanel yedeği alınır.
7. **GitHub Pages otomatik deploy kapalı kalır.** Canlı çıkış yalnızca cPanel → Git → Deploy HEAD Commit.
8. **Davet kodu yalnızca yeni kayıt kapısıdır.** Girişi, mevcut hesapları veya senkronu etkilemez; değiştirmek eski hesapları bozmaz.
9. **Alt ajanlar yalnızca `opencode-go/deepseek-v4.1-flash#max` kullanır.**
10. **Kullanıcıya basit ve adım adım anlatılır.** Kullanıcı lise öğrencisi; teknik jargon açıklanmadan bırakılmaz.
11. **Yıkıcı işlem öncesi onay.** Hesap silme, DB temizleme, force-push, migration sıfırlama kullanıcı onayı olmadan yapılmaz.
12. **Bu dosya güncel tutulur.** Her anlamlı oturum sonunda "Oturum Kayıtları" bölümüne kısa kayıt eklenir.

---

## 5. Mimari

### Frontend

- React 19 + TypeScript + Vite 8.
- Tailwind CSS 4, lucide-react ikonları.
- `HashRouter` (alt sayfalar sunucuda 404 vermez).
- Dexie / IndexedDB: her kullanıcı için ayrı DB (`kocluk-u-<userId>`); eski `kocluk` DB'si salt okunur taşıma kaynağı.
- Zustand, zod, date-fns, chart.js, Tiptap, DOMPurify, JSZip, file-saver.
- PWA: `vite-plugin-pwa`, `registerType: 'prompt'`, Workbox precache.

### Backend (`api/`)

- Framework yok; PHP 8.4 + PDO + JSON.
- `api/index.php` front controller; `.htaccess` tüm `/api/*` isteklerini buraya yönlendirir.
- `api/src/App.php` rotaları ve guard'ları tanımlar.
- Kimlik: sunucu taraflı oturum; çerez `__Host-kocluk_session`, `HttpOnly`, `Secure`, `SameSite=Lax`; kayan 30 gün, mutlak 90 gün.
- CSRF: oturumlu yazmalarda `X-CSRF-Token`; oturumsuz yazmalarda `Origin` kontrolü.
- Rate limit: genel 300/saat/IP (`/api/health` muaf), push/pull 120/saat, status 60/saat, full 5/saat.
- Log: `display_errors=0`; ayrıntılar public_html dışındaki log dosyasına.

### Senkron

- Uçlar: `POST /api/sync/push`, `GET /api/sync/pull`, `GET /api/sync/status`, `GET /api/sync/full`.
- İlk açılış: **pull → push** (yerel varsayılanlar sunucudaki gerçek ayarları ezmesin).
- Sonraki: **push → pull → status**.
- Deterministik ID, soft delete, değişiklik günlüğü + cursor, last-writer-wins.
- Tetikleyiciler: uygulama açılışı, `online`, sekme görünürlüğü, yazıdan 2 sn sonra, 5 dakikada bir.
- Başarısız satır 5 denemeye kadar bekler; kalıcı hata "Gönderilemeyen kayıt" olur.
- 410 cursor_expired → tam snapshot (`/full`) ile kurtarma.

### Auth / KVKK

- Şifreler bcrypt; oturum tokenı DB'de yalnızca SHA-256 özeti.
- Şifre değişince diğer oturumlar, şifre sıfırlamada tüm oturumlar iptal.
- Kayıtta aydınlatma onayı zorunlu; `privacy_version` ve onay zamanı saklanır.
- Veri indirme ve hesap silme Ayarlar → Hesap'tan çalışır.
- Fotoğraflar sunucuya yüklenmez; yalnızca cihazda.
- Beta için ağır hukukçu/VERBIS süreci yok; temel aydınlatma/rıza/silme/indirme yeterli kabul edildi. Uygulama herkese açılırsa hukukçuya danışılacak.

### Yedek

- `api/bin/backup.php`: günlük DB yedeği, `kocluk-backups/`, 14 gün saklama.
- `api/bin/maintenance.php`: 90 gün change-log, 24 saat rate-limit, süresi dolmuş token/oturum temizliği.
- `api/bin/migrate.php`: idempotent migration; **tek seferlik**, sürekli cron değil.
- Uygulama içi yedek: JSON/ZIP dışa aktarma ve geri yükleme.

---

## 6. Önemli dosyalar

| Dosya | Ne işe yarar |
|---|---|
| `src/app/AuthProvider.tsx` | Oturum durumu, çevrimdışı ipucu |
| `src/app/SyncProvider.tsx` | Senkron zamanlayıcıları, ilk senkron kapısı |
| `src/db/sync/engine.ts` | Push → pull → status akışı, hata sınıflandırma, backoff |
| `src/db/sync/push.ts` | Kuyruk → API push; eski satır `updatedAt` tamamlama |
| `src/db/sync/pull.ts` | Cursor sayfalama, 410 → full |
| `src/db/sync/queue.ts` | Kuyruk, dead-letter, onboarding/settings önceliği |
| `src/lib/api.ts` | Same-origin JSON istemcisi, hata kodları |
| `src/features/sync/SyncStatus.tsx` | Senkron paneli ve göstergesi |
| `src/features/auth/*` | Kayıt, giriş, şifre sıfırlama, doğrulama |
| `api/src/App.php` | API rotaları, guard, rate limit |
| `api/src/Sync/SyncService.php` | Sunucu tarafı push/pull/status/full |
| `api/src/Auth/*` | Kayıt, giriş, oturum, şifre sıfırlama |
| `api/src/Support/ConfigFile.php` | Config yolu ve staging tespiti |
| `api/config.example.php` | Config örneği; gerçek değer içermez |
| `api/bin/migrate.php` | Migration CLI |
| `api/bin/backup.php` | Günlük yedek |
| `api/bin/maintenance.php` | Veri temizliği |
| `.cpanel.yml` | `dist/` + `api/` deploy kuralları |
| `docs/LIVE-BETA.md` | Canlı beta kurulum runbook'u |
| `docs/SECURITY-CHECKLIST.md` | Güvenlik/KVKK kontrol listesi (tarihsel) |
| `docs/ROLLBACK.md` | Eski canlı sürüme dönüş örneği (tarihsel) |
| `docs/STAGING.md` | Subdomain staging kurulumu (şu an kullanılmıyor) |

---

## 7. Komutlar

### Yerel geliştirme

```bash
npm install
npm run mock:api      # http://127.0.0.1:8787
npm run dev           # http://localhost:5173 (doluysa 5174)
```

Mock demo hesap: `deneme@kocluk.local` / `deneme1234`.

### Test ve derleme

```bash
npm run typecheck
npm run test:run        # Vitest, tek sefer
npm run test:e2e        # Tüm Playwright
npm run test:e2e:auth   # Auth/sync E2E
npm run build           # dist/ üretir
```

### Yayın

```bash
npm run build
git add dist
git commit -m "build: refresh dist"
git push origin main
```

Sonra cPanel → **Git Version Control** → **Update from Remote** → **Deploy HEAD Commit**.

### Sunucu kontrolleri

```bash
https://zirveacademy.com/api/health
```

Beklenen: HTTP 200 + `{"ok":true,...,"environment":"production"}`.

### Cron (cPanel)

Günlük yedek (03:00):

```bash
/usr/local/bin/php /home/u2964068/public_html/api/bin/backup.php >> /home/u2964068/kocluk-backup.log 2>&1
```

Günlük bakım (04:00):

```bash
/usr/local/bin/php /home/u2964068/public_html/api/bin/maintenance.php >> /home/u2964068/kocluk-maintenance.log 2>&1
```

Migration yalnızca gerektiğinde bir kez:

```bash
/usr/local/bin/php /home/u2964068/public_html/api/bin/migrate.php
```

---

## 8. Her değişiklikte yayın akışı

1. Gerekiyorsa `main`'den yeni branch aç.
2. Küçük ve odaklı değişiklik yap; mevcut desenlere uy.
3. Test ekle; önce testin başarısız olduğunu gör, sonra düzelt.
4. `npm run typecheck`, `npm run test:run`, ilgili E2E.
5. `npm run build`; `dist/` değişikliklerini commit et.
6. `main`'e merge/push.
7. cPanel → **Update from Remote** → **Deploy HEAD Commit**.
8. `https://zirveacademy.com/api/health` + canlı build hash'ini doğrula.
9. Kullanıcıya ne değiştiğini kısa ve net anlat.
10. Bu dosyaya oturum kaydı ekle.

**Geri dönüş:** Sorun olursa cPanel'den önceki commit'i deploy et. Migration **007 additive**'tir; tabloyu silme, kullanılmadan kalabilir. DB'yi yedekten geri yükleme yalnızca veri bozulması/kaybı varsa yapılır; normal geri dönüşte yedekten dönmek aradaki kullanıcı verisini kaybettirir. `docs/ROLLBACK.md` genel yöntemi ve "Push (007) geri dönüşü"nü anlatır.

---

## 9. Tamamlananlar

### Hesap, oturum, KVKK

- Kayıt/giriş/çıkış, davet kodu, şifre sıfırlama, e-posta doğrulama.
- Sunucu taraflı oturum, CSRF, Origin kontrolü, rate limit.
- Aydınlatma metni + rıza, veri indirme, hesap silme, 18 yaş altı veli izni notu.
- Hesap paneli, şifre değiştirme, görünen ad.

### Senkron

- Push/pull/status/full, per-user Dexie, deterministik ID, soft delete.
- İlk açılışta pull → push; onboarding ayarlarının sunucudan gelmesi.
- Çevrimdışı kuyruk, yeniden deneme, dead-letter, manuel tekrar/atma.
- Eski yerel veriyi hesaba taşıma; kimlikleri koruma.
- İki cihaz senkronu ve çevrimdışı→çevrimiçi akışı E2E ile test edildi.
- Tablo seti büyüyünce (`syncTableVersion`) tek seferlik `full` backfill; eski istemci cursor’ı yeni tabloyu kaçırmaz.

### Haftalık plan — sayfa zinciri (2026-11-26, `feat/page-chain`)

- Aynı satırda 2–7 gün seç, tek kitap + başlangıç/bitiş sayfası; aralık `chunkCount` ile bitişik parçalara bölünür.
- Kırmızı çarpı veya geçmiş gün otomatik “Yapılmadı” bekleyen aralıkları sağa kaydırır; yapılan/kaçırılan aralıklar sabit kalır.
- Taşan aralık “Planlanmamış sayfalar” uyarısı + “Sonraki boş güne ekle”; hafta dolarsa uyarı.
- Planlanmamış aralık **Sil** ile yok sayılır (`skippedChunks`); görevler/plan silinmez, cihazlar arasında senkron olur.
- Ayrı `schedulePageChains` senkron tablosu; `schedule_tasks` şeması değişmedi; eski istemciler görevleri normal kullanır.
- Plan açılışında reconcile; gece/gün değişiminde visibility ile tekrar.
- Panel, zincir rozeti, düzenle/sil uyarısı, erişilebilir etiketler.
- Migration `004_page_chain.sql`, TableMap, mock API, yedek şeması v7.
- Testler: 856 Vitest, 24 Playwright; PHPUnit CI bekliyor.

### Plan önizleme, test PDF ve dokunmatik düzenleme (2026-11-28, `feat/preview-pdf-touch`)

- **Sayfa zinciri özel dağılımı:** Önizleme dengeli dağılım önerir (kalan ilk günlere birer birer); günlük sayfa adetleri elle düzenlenebilir, son gün toplamdan hesaplanır. Yeni `SchedulePageChain.chunkSizes` alanı saklanır; alanı olmayan eski zincirler mevcut `floor + son gün` formülüyle aynen çalışır.
- **Sunucu/migration:** `schedule_page_chains` tablosuna nullable `chunk_sizes TEXT NULL` (`006_page_chain_chunk_sizes.sql`). TableMap’de opsiyonel; `preserveWhenNull` sayesinde eski istemcinin push’u mevcut dağılımı silmez.
- **Test PDF:** Rastgele test A4 yatay PDF olarak indirilir; iki soru bir sayfada (sol/sağ), numaralı, sonda cevap anahtarı. `jspdf` yalnızca indirmede dinamik yüklenir; gömülü Roboto TTF Türkçe karakterleri taşır. Fotoğraflar cihazda kalır; font ve jsPDF PWA önbelleğindedir.
- **Dokunmatik düzenleme:** Görev çipine dokunmak düzenleme modalını açar; “Görevi sil” modal içindedir. Dokunmatikte satır çöpü görünür; masaüstünde çip tıklaması, Enter/Space ve tick modu korunur. DB şeması ve veri göçü yoktur.
- **Testler:** 907 Vitest / 77 dosya, 28 Playwright; typecheck ve build yeşil; `npm audit` yüksek/kritik yok. PHPUnit CI bekliyor.
- **Geri dönüş:** `chunk_sizes` dolu en az bir zincir varsa istemci geri alımı desteklenmez; ileriye dönük düzeltme yapılır. Deploy sırası **006 → API → istemci**. Ayrıntı ve kapı sorgusu: `docs/ROLLBACK.md`.

### Yerel veri kurtarma (2026-11-29, `fix/local-recovery`)

- **Pull-side ders/konu rekey:** Pull veya full sync sırasında gelen ders (`subject`) ya da konu (`topic`) satırı, yereldeki farklı id’li aynı doğal anahtarlı (`seedKey`) satırla çakışırsa yerel satır artık referansları boşta bırakarak silinmez. Aynı transaction içinde `examResults`, `topics`, `scheduleRows`, gizli ders ayarı, fotoğraf etiketleri (`photos`, `photoSearch`) ve konu tarafında `notes`, `topicProgress`, `activityLogs`, `scheduleTasks`, `attachments`, `topicBooks` kanonik id’ye taşınır; oluşan değişiklikler kuyruğa eklenir. Böylece “Bilinmeyen ders / Ders” orphan satırları ve çift sonuç seti yeniden oluşmaz.
- **Ortak onarım yolu:** Push’taki `rekeyRow` ile pull’daki `applyServerRow` aynı yardımcıyı (`applyCanonicalWithRekey`) ve aynı referans taşıma kodunu (`src/db/sync/rekeyReferences.ts`) kullanır; kopya mantık kalmadı. Korunan (pending) yerel satır ve tombstone davranışı değişmedi.
- **Ayarlar → Sorun giderme → Yerel veriyi temizle:** Yalnızca bu cihazdaki `kocluk-u-<userId>` veritabanını siler; yedek indirme düğmesi ve zorunlu onay kutusu vardır. Aktif DB adı doğrulanır, çevrimdışıyken çalışmaz. Başarıda sayfa yenilenir, oturum açık kalır, veriler sunucudan yeniden indirilir; hesap ve sunucu verisi silinmez.
- **Değişmeyenler:** Dexie şema sürümü artmadı; server/API/migration ve yedek şeması değişmedi. Deploy istemci-only.
- **Testler:** 920 Vitest / 78 dosya, 29 Playwright; typecheck ve build yeşil.

### Ürün

- Sayfa bazlı kitap modeli, 528 kitaplık katalog, okuma aralıkları.
- Konu durumu/tekrar geçmişi, kitap okumasından tahmini ders ilerlemesi.
- Denemeler, net trend grafiği, ders analizi.
- Haftalık plan, kitap/konu/serbest görev, otomatik kayıt.
- Notlar, fotoğraflar, genel bakış.
- PWA kurulumu, çevrimdışı açılış, güncelleme bildirimi.
- Uygulama içi yedek/geri yükleme ve sunucu yedeği.

### Canlı beta

- Natro cPanel + MariaDB kurulumu.
- Config, migration, health kontrolü.
- Canlıda kayıt → sync/status → hesap silme smoke testi.
- GitHub Pages otomatik deploy kapatıldı.
- `docs/LIVE-BETA.md` runbook'u eklendi.

---

## 10. Son düzeltmeler ve bilinen tuzaklar

| Tarih | Konu | Durum / commit |
|---|---|---|
| 2026-12-07 | Alan adı `clientHold` (kayıt firması) | Canlı site/DNS `NXDOMAIN`; kod kaynaklı değil, Natro/NICS destek talebi bekliyor |
| 2026-12-05 | Günlük YKS bildirimi + ayar sekmeleri | Web Push (`007`), altı sekmeli Ayarlar, KVKK `2026-12-05` — `feat/gunluk-bildirim`; canlı deploy bekliyor |
| 2026-11-29 | Yerel veri kurtarma: pull-side ders/konu rekey + yerel veri temizleme paneli | Ortak `applyCanonicalWithRekey`/`rekeyReferences`, Ayarlar → Sorun giderme → Yerel veriyi temizle — `main`’e merge edildi (`c92842e`), CI yeşil; canlı deploy bekliyor |
| 2026-11-28 | Plan önizleme + test PDF + dokunmatik düzenleme | `chunkSizes`/006, jsPDF/Roboto, dokun-düzenle — `feat/preview-pdf-touch` (canlıda, `5a216d5`) |
| 2026-11-26 | Sayfa zinciri eklendi | Yeni `schedulePageChains` tablosu, panel/reconcile/backup v7 — `2fd9775` ile `main`'e merge edildi; canlı istemci build'i doğrulandı, API/migration 004/005 doğrulanmadı |
| 2026-11-26 | Yarıda kalan haftada zincir oluşturma | `createPageChain` artık oluştururken recompute eder; geçmiş günler anında kayar |
| 2026-11-26 | Eski istemci yeni tabloyu kaçırıyordu | `syncTableVersion` ile tek seferlik `full` backfill |
| 2026-11-26 | `invalid_response`: 2xx ama JSON olmayan host/WAF sayfası | Otomatik 30 sn retry + HTTP/content-type teşhisi — `4e59f99` |
| 2026-11-26 | Tarayıcı yanlış "çevrimdışı" diyor | Manuel/açılış senkronu artık gerçekten ağa çıkıyor — `4e59f99` |
| 2026-11-25 | Eski satırda `updatedAt` eksikti | Kuyruk zamanından tamamlanıyor — `53080a7` |
| 2026-11-25 | Onboarding reload sonrası geri geliyordu | `onboardingDone` tek yönlü korundu — `c35a1ad` |
| 2026-11-25 | DB config'de cPanel şifresi kullanılmıştı | MySQL kullanıcı şifresiyle düzeltildi; health 200 |
| 2026-11-25 | GitHub Pages `main` push'unda otomatik deploy ediyordu | Manuel (`workflow_dispatch`) yapıldı — `863cc4d` |
| 2026-11-25 | SMTP host yanlıştı | `mail.kurumsaleposta.com` — `d24cee0` |

### Bilinen açık tuzaklar

1. **www / http origin uyuşmazlığı:** API yalnızca `https://zirveacademy.com` origin'ini kabul eder. Arkadaş `www.zirveacademy.com` veya `http://` ile girerse kayıt `csrf_failed` / "istek doğrulanamadı" alır. Çözüm: adres çubuğuna tam `https://zirveacademy.com` yaz. Kalıcı çözüm (yapılacak): cPanel Force HTTPS + www → non-www 301 yönlendirmesi.
2. **`invalid_response`:** Araya giren host/WAF/modem/antivirüs sayfası olabilir. Yeni sürümde 30 sn sonra otomatik denenir; mesajda `HTTP 200, text/html` gibi teşhis görünür. Tekrarlarsa ekran görüntüsü + F12 Console'daki `kocluk-api: JSON olmayan yanıt` satırı alınmalı.
3. **`navigator.onLine` yanlış `false`:** VPN, uyku sonrası veya embedded tarayıcıda olabilir. "Şimdi senkronize et" artık bu durumda da dener.
4. **Davet kodu:** Yalnızca yeni kayıt kapısı. Girişe/senkrona etkisi yok. Herkese açık yerde paylaşılmamalı.
5. **Migration cron'u:** Tek seferliktir; sürekli çalışırsa log şişer. İş bitince silinmeli.
6. **`dist/` unutulması:** Kaynak commit edilip `dist/` edilmezse cPanel eski siteyi yayınlar.
7. **Config yolu:** `public_html` içine konursa dış config'i gölgeler ve güvenlik riski olur.
8. **DB şifresi karışıklığı:** cPanel giriş şifresi değil, MySQL kullanıcısının şifresi kullanılır.
9. **Sayfa zinciri + Dexie v9 rollback:** yeni istemci bir kez v9 DB açtıktan sonra eski (v8) istemciye geri dönmek `VersionError` verebilir. Canlı geri dönüşte yalnızca API/migration geri alınır; istemci yeni sürümde kalır. Ayrıntı: `docs/ROLLBACK.md`. (004 dönemi; 006 sonrası API/migration tek başına geri alınmaz — bkz. 12.)
10. **Page chain deploy sırası:** önce `api/bin/migrate.php` (004) çalışır, sonra yeni API/istemci deploy edilir. Yeni API tablo yokken tüm sync çağrılarında 500 verir.
11. **Sayfa zinciri planlanmamış aralık:** normal görevler otomatik çarpı görse de sayfa kaydırmaz; yalnızca zincir görevleri kayar.
12. **Özel dağılım geri dönüş eşiği:** `chunk_sizes` dolu tek zincir varsa eski istemci dağılımı legacy formülle yeniden yazar; istemci geri alımı desteklenmez. Kapı sorgusu `SELECT COUNT(*) FROM schedule_page_chains WHERE chunk_sizes IS NOT NULL;` — sonuç `0` değilse ileriye dönük düzeltme yapılır. Yeni istemci yayındayken API/migration tek başına geri alınmaz (yeni istemci `chunkSizes` gönderir, eski API reddeder → dead-letter). Ayrıntı: `docs/ROLLBACK.md`.
13. **006 deploy sırası:** `006_page_chain_chunk_sizes.sql` → API → istemci. Migration önce çalışmazsa yeni istemcinin `chunkSizes` push’u sunucuda bilinmeyen alan olur.
14. **Mevcut bozuk cihazlar kendiliğinden onarılmaz:** pull-side rekey yalnızca bundan sonraki çakışmaları engeller; eski ders id’leri zaten silindiği için eşleme kalmamıştır. Bu cihazlarda yeni sürüm deploy edildikten sonra **Ayarlar → Sorun giderme → Yerel veriyi temizle** kullanılır (yedek alıp onay kutusunu işaretleyerek). Düğme yalnızca cihazdaki kopyayı siler; sunucudaki hesap verisi korunur.
15. **007 / bildirim deploy sırası:** önce VAPID anahtarı (`0600`, `public_html` dışı) + config `push` bloğu, sonra migration **007**, sonra API + `api/bin/notifications.php`, en son istemci. Tablo yokken abonelik uçları hata verir; VAPID yokken `subscribe` `503 push_not_configured` döner ve arayüzde anahtar kapalı kalır. Saatlik cron `:05`; log yalnızca toplam sayaç içerir.
16. **Alan adı askısı (`clientHold`):** Kayıt firması alan adını askıya alırsa (ör. ICANN registrant e-posta doğrulaması yapılmadıysa veya ödeme sorunu) DNS tüm dünyada `NXDOMAIN` döner; uygulama "çevrimdışı" görünür, senkron durur. Teşhis: `nslookup zirveacademy.com 8.8.8.8` → NXDOMAIN; `https://rdap.verisign.com/com/v1/domain/zirveacademy.com` → status `client hold`. Çözüm kodda değildir: kayıt firması paneli/e-postası (doğrulama maili) ve Natro destek. Askı kalkınca DNS 1–4 saatte yayılır; yerel veri kaybı olmaz, kuyruk kendiliğinden gönderilir. 2026-12-07 örneğinde doğrulama sonrası sicil dakikalar içinde `active` oldu; asıl gecikme resolver'ların negatif `NXDOMAIN` önbelleğiydi (15–60 dk). DoH (`https://dns.google/resolve?name=<domain>&type=A`) ile teyit edilebilir.

---

## 11. Açık işler

- [x] **Alan adı askısı kaldırıldı:** kayıt e-postası doğrulandı (2026-12-07); RDAP `active`, health 200. Not: bazı resolver negatif önbellekleri 15–60 dk daha `NXDOMAIN` döndürebilir.
- [ ] **Günlük yedek + bakım cron'larının kurulduğunu teyit et** (03:00 / 04:00).
- [ ] Migration cron'u hâlâ duruyorsa **sil**.
- [ ] `www` → non-www ve `http` → `https` kalıcı yönlendirmesini cPanel'de aç; HSTS'i doğrula.
- [ ] "Şifremi unuttum" ile gerçek e-posta gönderimini test et (SMTP 465/SSL).
- [ ] Telefon + bilgisayar canlı senkron testini son sürümle bir kez daha yap.
- [ ] 10 kişilik beta davetini aç; geri bildirimleri topla.
- [ ] `docs/SECURITY-CHECKLIST.md` içindeki "staging yapılmadı" durumunu güncel canlı duruma göre yenile.
- [ ] İleride gerekirse `test.zirveacademy.com` subdomain staging'i kur (ek domain ücreti yok).
- [ ] API hata logunu ve yedek boyutlarını ara sıra kontrol et.
- [x] `feat/preview-pdf-touch`: `main`’e merge edildi; migration **006 uygulandı** ve istemci deploy edildi (canlı `5a216d5`, build `index-DMjoZMEI.js`). **006 tekrar çalıştırılmaz.**
- [ ] Canlıda deploy edilmiş sürümün smoke testi: özel dağılımlı zincir oluştur, yenile; test PDF indir; telefonda çipe dokunup düzenle/sil.
- [ ] Dexie v9 ve özel dağılım (`chunk_sizes`) geri dönüş kurallarını (`docs/ROLLBACK.md`) bir kez daha oku; kapı sorgusunu not et.
- [x] `fix/local-recovery`: `main`’e merge edildi (`c92842e`), CI (web/e2e/api) yeşil, `dist` build hazır (`index-BXloi4YO.js`); canlı deploy kullanıcıda.
- [ ] `feat/gunluk-bildirim`: canlı deploy (VAPID + config → 007 → API/cron → istemci) ve gerçek Android + kurulu iPhone bildirim testi kullanıcıda.
- [ ] `feat/gunluk-bildirim` PHPUnit testlerinin CI `api` işinde yeşil olduğunu doğrula (yerelde PHP/MariaDB yok).

---

## 12. Karar geçmişi (neden böyle)

- **Supabase reddedildi:** KVKK/veri yurt dışı riski; Natro MariaDB Türkiye'de.
- **Staging atlandı:** Ucuz planda ek domain/subdomain yok; canlı kapalı beta test ortamı olarak kullanılıyor. Kullanıcı bunu açıkça onayladı.
- **10 kişi + davet kodu:** Kontrollü beta; kayıt herkese açık değil.
- **Ağır hukukçu/VERBIS süreci yok:** Bu ölçek için temel aydınlatma/rıza/silme/indirme yeterli kabul edildi; herkese açılırsa hukukçuya danışılacak.
- **PHP + MariaDB:** Natro planında mevcut; Node sunucuda gerekmiyor, `dist/` statik.
- **GitHub Pages kapalı:** Tek canlı kaynak cPanel; yanlışlıkla eski statik site yayınlanmasın.
- **Senkron modeli:** Offline-first; yerel Dexie ana kaynak, sunucu eşitleme katmanı.
- **Davet kodu yalnızca kapı:** Mevcut hesapları ve senkronu etkilemez.

---

## 13. Oturum kayıtları

### 2026-12-10 — Yüzen kronometre (`feat/kronometre`)

- Ne yapıldı: Giriş alanında sağ üstte butonla açılan kronometre eklendi. Kapalıyken küçük düğmede yalnızca `HH:MM:SS` görünür; dokununca saliseli (`HH:MM:SS,cc`) büyük kart açılır: `sa/dk/sn` etiketleri, yuvarlak Başlat/Duraklat + Sıfırla düğmeleri, X kapatma ve açılış animasyonu (kullanıcı incelemesi sonrası sağ-alt konumdan sağ-üste taşındı). Büyük karttaki büyütme düğmesi dev süreli tam ekran görünümü açar (düğme/Esc kapatır). Sayaç siteye girince kendiliğinden başlamaz; çalışırken sayfa değişse, yenilense veya uygulama kapanıp açılsa bile kaldığı yerden devam eder. Durum yalnızca bu cihazda `localStorage`'da (`zirve-standalone-stopwatch-v1`) saklanır; Dexie şeması, API ve senkron değişmedi.
- Değişen dosyalar / commit: `src/components/layout/StopwatchWidget.tsx`, `src/components/layout/StopwatchWidget.test.tsx`, `src/app/AppShell.tsx`, `src/app/AppShell.test.tsx`, `src/styles/index.css`, `docs/superpowers/specs/2026-12-10-kronometre-design.md`, `docs/superpowers/plans/2026-12-10-kronometre.md`.
- Test sonucu: Hedefli Vitest **20/20** ✅; `npm run typecheck` ✅; `npm run build` ✅ (bilinen 500 kB chunk uyarısı + `src/lib/zip.ts` `INEFFECTIVE_DYNAMIC_IMPORT` uyarısı); `dist/` build'i `main`'de alınıp commit'lendi (`6958ff2`). Tam Vitest **993/993** ✅ — yolda bulunan tarihe duyarlı `NotificationSettings.test.tsx` beklentisi de bu dalda düzeltildi (sabit `"196 gün kaldı"` yerine gün sayısını kalıpla eşleştirme).
- Açık kalan: Yok — `main`'e alındı (fast-forward), `dist` build'i commit'lenip GitHub'a push'landı (`6958ff2`, build `index-CmZXpkAy.js`); cPanel deploy kullanıcı tarafından yapıldı ve canlı doğrulandı (site 200 + hash eşleşmesi, `/api/health` 200 production, oturumsuz sync/status 401; 2026-12-10).

### 2026-12-07 — Canlı kesinti: alan adı `clientHold`

- Belirti: Tüm kullanıcılar çevrimdışı; site ve API'ye bağlanılamıyor, senkron durdu.
- Kök neden: `zirveacademy.com` RDAP kaydı `client hold` (kayıt firması NICS Telekomünikasyon/Natro). Public DNS (8.8.8.8, 1.1.1.1) ve yetkili NS `NXDOMAIN` döndürüyor; hosting/API kaynaklı değil. RDAP `last changed` 2026-12-07 07:15 UTC; kayıt 2026-11-23. Neden: kayıt e-postası doğrulanmadığı için askı (kullanıcı teyidi).
- Yapılan: Teşhis ve RDAP/DNS kanıtı; kod değişikliği yapılmadı. Kayıt e-postası doğrulandı ve askı kalktı (RDAP `active`, 15:14 UTC). Doğrulama: apex A `94.73.151.170` (DoH), site 200, `/api/health` 200 (`production`), oturumsuz `/api/sync/status` 401 JSON; canlı build `index-DaBHcuTh.js` yerel `dist` ile aynı.
- Açık kalan: Kullanıcı hesabıyla uçtan uca senkron testi (giriş → "Şimdi senkronize et" → iki cihaz). Bazı resolver'lar negatif önbellek nedeniyle 15–60 dk daha `NXDOMAIN` döndürebilir.

### 2026-12-05 — Günlük YKS bildirimi + ayar sekmeleri (`feat/gunluk-bildirim`)

- Ne yapıldı: Ayarlar altı sekmeye ayrıldı (Hesap, Güvenlik, Sınav, Bildirimler, Veriler, Uygulama); `AccountPanel` dört parçaya bölündü. **Ayarlar → Bildirimler**'e varsayılan kapalı "Her gün sınav geri sayımı" anahtarı ve saat seçimi (varsayılan 20:00) eklendi. Web Push: `push_subscriptions` (007), `push` config'i, subscribe/unsubscribe/config uçları, VAPID/ES256 gönderici, payload'sız push (`Topic: yks-daily`, TTL Türkiye saatiyle gece yarısı), saatlik cron. Bildirim metni cihazda `zirve-notify` IndexedDB kaydından üretilir; `public/push-sw.js` Workbox `importScripts` ile yüklenir. Çıkış/hesap silme/hesap değişimi/yerel sıfırlama/yedek geri yüklemede abonelik temizlenir. KVKK metni push servislerini alıcı/yurt dışı aktarım olarak ekler; `privacy_version` **2026-12-05**.
- Değişen dosyalar / commit: `b195cd4` … `6dac088` (15 commit) + bu docs/dist commit'i. Ana dosyalar: `api/migrations/007_push_subscriptions.sql`, `api/src/Push/*`, `api/bin/notifications.php`, `api/config.example.php`, `src/features/notifications/*`, `public/push-sw.js`, `vite.config.ts`, `src/features/settings/*`, `PrivacyPage.tsx`.
- Test sonucu: `npm run typecheck` ✅; Vitest **86 dosya / 980 test** ✅; `npm run build` ✅ (`dist/sw.js` → `importScripts("push-sw.js")`, `dist/push-sw.js` üretildi); Playwright pwa/auth-sync/responsive **14/14** ✅. PHPUnit bu makinede çalıştırılmadı (PHP/MariaDB yok); CI `api` işine bırakıldı.
- Deploy sırası: (1) VAPID anahtarı (`0600`, `public_html` dışı) + config `push` bloğu, (2) migration **007**, (3) yeni API + `api/bin/notifications.php`, (4) saatlik `:05` cron + `--dry-run`, (5) istemci `dist/`, (6) `/api/notifications/config` ve bir cihazda abonelik doğrulaması. Geri alma: cron'u kaldır, istemciyi geri al; tablo kullanılmadan kalabilir.
- Açık kalan: Gerçek push teslimi yalnızca deploy sonrası Android + kurulu iPhone'da (iOS 16.4+) elle doğrulanır; PHPUnit CI'da yeşil olmalı; canlı deploy kullanıcı onayında.

### 2026-11-30 — Yerel veri kurtarma merge + release hazırlığı

- Ne yapıldı: `fix/local-recovery` dalı `main`’e fast-forward ile alındı (`5a216d5` → `c92842e`) ve GitHub’a push edildi. GitHub CI (web, e2e, api/PHPUnit) yeşil. İstemci `dist` build’i yenilendi; deploy istemci-only.
- Değişen dosyalar / commit: `c92842e` (kaynak + docs), ardından `dist` + `PROGRESS.md` release commit’i. Yeni build: `index-BXloi4YO.js`.
- Test sonucu: merge sonrası typecheck ✅, Vitest **78 dosya / 920 test** ✅; CI web/e2e/api ✅.
- Açık kalan: cPanel → Update from Remote → Deploy HEAD Commit kullanıcıda. Deploy sonrası canlı build hash’i `index-BXloi4YO.js` ile karşılaştırılmalı; migration/API adımı yok.

### 2026-11-29 — Yerel veri kurtarma (`fix/local-recovery`)

- Ne yapıldı: Pull/full sync’te ders (`subject`) veya konu (`topic`) doğal anahtar (`seedKey`) çakışmasında yerel satır silinmeden önce bağlı referanslar kanonik id’ye taşınıyor; push’taki `rekeyRow` ile aynı ortak yardımcı (`applyCanonicalWithRekey`) ve aynı referans kodu (`rekeyReferences.ts`) kullanılıyor. Ayrıca Ayarlar’a **Sorun giderme** kartı ve **Yerel veriyi temizle** düğmesi eklendi: yedek indirme + onay kutusu, yalnızca `kocluk-u-<userId>` silinir, sayfa yenilenir, oturum açık kalır, veriler sunucudan yeniden indirilir. Silme başarısız olursa DB yeniden açılır ve hata gösterilir.
- Değişen dosyalar / commit (commit’e göre):
  - `8c19d35` — `src/db/sync/queue.ts`, `src/db/sync/rekey.ts`, yeni `src/db/sync/rekeyReferences.ts`, `src/db/sync/clock.ts`, `src/db/sync/syncUser.ts`, `src/db/sync/pull.test.ts`.
  - `4823589` + `5889087` — `src/features/settings/LocalDataResetPanel.tsx`, `src/features/settings/SettingsPage.tsx`, `src/features/settings/localDataReset.test.tsx`, `src/features/settings/settings.test.tsx`.
  - `96364d8` — `tests/e2e/local-data-reset.spec.ts`.
  - `a1d1747` — `PROGRESS.md`, `docs/superpowers/specs/2026-11-29-local-recovery-design.md`.
  - Dexie şema sürümü, server/API/migration ve yedek şeması değişmedi.
- Test sonucu: `npm run typecheck` ✅; Vitest **78 dosya / 920 test** ✅ (38 sn); `npm run build` ✅ (yalnızca mevcut 500 kB chunk uyarısı + `src/lib/zip.ts` için `INEFFECTIVE_DYNAMIC_IMPORT` uyarısı); Playwright **29/29** ✅ (1,1 dk; yeni `local-data-reset` görünürlük/guard testi dahil). `dist/` build sonrası geri alındı, commit edilmedi.
- Açık kalan: Branch `main`’e merge edildi (`c92842e`) ve `dist` build edildi; canlı deploy kullanıcıda (istemci-only, migration/API gerekmez). Mevcut bozuk cihazlar bugfix ile onarılmaz; Ayarlar → Sorun giderme → Yerel veriyi temizle kullanılmalı. PHPUnit sunucu değişmediği için gerekmedi; CI `api` işi yine de yeşil.

### 2026-11-28 — Plan önizleme, test PDF ve dokunmatik düzenleme (`feat/preview-pdf-touch`)

- Ne yapıldı: Sayfa zinciri önizlemesine dengeli/elle düzenlenebilir günlük dağılım (`chunkSizes`), rastgele testler için iki soru/sayfa A4 yatay PDF indirme (jsPDF + Roboto) ve görev çipine dokununca açılan düzenleme/silme modalı eklendi.
- Değişen dosyalar / commit: Migration `006_page_chain_chunk_sizes.sql`, TableMap `preserveWhenNull`, sync/backup/mock parity; `practicePdf*`, `PracticePdfButton`; `TaskChip`/`ScheduleTaskModal`/`WeeklyPlanTable`. 24 önceki commit + docs commit'leri (bu düzeltmeyle toplam 26).
- Test sonucu: typecheck ✅, Vitest **77 dosya / 907 test** ✅, build ✅, Playwright **28/28** ✅, `npm audit` yüksek/kritik yok (4 moderate build/dev zinciri).
- Açık kalan: PHPUnit yerelde yok; CI `api` işi push sonrası yeşil olmalı. `main`’e merge ve deploy kullanıcı onayına bağlı; sıra **006 → API → istemci**. Canlıya deploy edilmedi.

### 2026-11-26 — Sayfa zinciri (feat/page-chain)

- Haftalık plana sayfa zinciri eklendi: seçilen günlere tek kitaptan ardışık sayfa aralıkları, kırmızı çarpı/geçmiş gün kaydırması, planlanmamış aralık uyarısı + sonraki boş güne ekleme, **Sil ile aralığı yok sayma**.
- Yeni `schedulePageChains` senkron tablosu; `schedule_tasks` değişmedi. Migration `004_page_chain.sql`, TableMap, mock API, yedek v7.
- Plan açılışında reconcile; yarıda kalan haftada oluşturmada anında recompute; eski istemci için `syncTableVersion` full backfill.
- Erişilebilir zincir rozeti, panel doğrulamaları, düzenle/sil uyarıları.
- Testler: 856 Vitest, 24 Playwright, typecheck/build yeşil; PHPUnit CI bekliyor.
- Final review “With fixes” dedi; Critical/Important fix wave + scoped re-review ile kapatıldı. Canlıya deploy edilmedi.

### 2026-11-26 — Canlı deploy doğrulama + bu dosya

- `4e59f99` canlıya deploy edildi; canlı `index-OlxWTaAn.js` yerel build ile aynı.
- Canlı smoke: `health` 200, kayıt 201, `sync/status` 200, hesap silme 200; test hesabı silindi.
- `invalid_response` için otomatik retry + teşhis; yanlış `navigator.onLine` için manuel senkron düzeltmesi.
- Testler: 798 Vitest, typecheck, build, auth-sync E2E 5/5.
- Bu `PROGRESS.md` oluşturuldu.

### 2026-11-25 — Canlı kapalı beta açılışı

- cPanel DB/config/migration tamamlandı; ilk `health` 200.
- Onboarding reload, eski `updatedAt`, DB şifresi ve SMTP host sorunları düzeltildi.
- GitHub Pages otomatik deploy kapatıldı; veli izni notu eklendi.
- Canlı kayıt/senkron/hesap silme smoke testleri geçti.

### Daha önce — Hesap + senkron geliştirmesi

- Auth/session/CSRF/rate limit, şifre sıfırlama, e-posta doğrulama.
- Push/pull/status/full, per-user Dexie, soft delete, transfer, hesap paneli.
- KVKK export/delete, mock API, E2E, backup/deploy runbook.
- Kitap/plan/deneme/not özellikleri ve PWA tamamlandı.

---

## 14. Bu dosyayı güncelleme kuralı

Her anlamlı oturum sonunda **en üste tarih**, **Oturum Kayıtları** bölümüne de kısa bir kayıt ekle:

```markdown
### YYYY-MM-DD — Kısa başlık

- Ne yapıldı:
- Değişen dosyalar / commit:
- Test sonucu:
- Açık kalan:
```

Kurallar:

- Sır yazma (şifre, token, davet kodu).
- Uzun günlük tutma; 3–6 madde yeter.
- Durum değiştiyse **2. Canlı durum** tablosunu güncelle.
- Yeni bir tuzak öğrenildiyse **10. bölüme** ekle.
- Açık iş kapandıysa **11. bölümden** işaretle.
