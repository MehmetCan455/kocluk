# Tasarım — Yerel veri kurtarma ve pull-side ders rekey

- Tarih: 2026-11-29
- Branch: `fix/local-recovery`
- Durum: Onaylandı (2026-11-29)
- İlgili: `src/db/sync/queue.ts`, `src/db/sync/rekey.ts`, `src/features/settings/`

## 1. Amaç ve neden

Bir kullanıcının PC’sinde deneme detayında gerçek derslerin yanında aynı değerleri
taşıyan “Bilinmeyen ders / Ders” satırları görüldü; tablette ve gizli sekmede
sorun yoktu. Bu, sunucu verisinin değil **o cihazın yerel IndexedDB’sinin**
bozulduğunu gösteriyor.

İki iş yapılacak:

1. **Kalıcı bugfix:** Pull sırasında bir dersin (`subject`) doğal anahtarı
   (`seedKey`) çakışırsa, yerel ders satırı silinmeden önce ona bağlı
   `examResults`, `topics`, `scheduleRows`, gizli ders ayarı ve fotoğraf
   etiketleri kanonik ders id’sine taşınacak. Böylece yeni “orphan” sonuçlar
   oluşmayacak.
2. **Kullanıcı kurtarma arayüzü:** Ayarlar’a “Sorun giderme” kartı ve
   **“Yerel veriyi temizle”** düğmesi. Bu düğme yalnızca bu cihazdaki
   `kocluk-u-<userId>` veritabanını siler; sunucudaki hesap verileri korunur.
   İşlem sonrası sayfa yenilenir, oturum açık kalır ve veriler sunucudan
   yeniden indirilir.

Mevcut bozuk cihazlar bu bugfix ile **otomatik onarılmaz**; eski ders id’leri
silinmiş olduğu için eşleme kalmamıştır. Onlar için 2. maddedeki temizleme
düğmesi kullanılacak. Bugfix, aynı bozulmanın gelecekte tekrarlanmasını engeller.

## 2. Kök neden

- `src/db/sync/queue.ts` içindeki `putServerRow` → `dropNaturalKeyConflicts`,
  aynı `seedKey`’e sahip farklı id’li yerel satırı **referansları onarmadan
  siler**.
- `src/db/sync/rekey.ts` içindeki `rekeyRow` bu onarımı yalnızca **push
  çakışmasında** yapar (`rekeySubjectReferences`, `rekeyTopicReferences`).
- Pull/full sync sırasında gelen kanonik ders farklı id’liyse yerel ders
  silinir; `examResults.subjectId` eski id’de kalır → “Bilinmeyen ders”.
  Deneme tekrar kaydedilince yeni id’yle ikinci bir sonuç seti oluşur; iki set
  birlikte senkronlanınca tablo/kartlarda çift satır görünür.
- `src/features/exams/ExamFormPage.tsx` orphan sonuçları koruduğu için
  düzenleme de bunları temizlemez.
- `src/db/seed.ts` mevcut satırı `seedKey` ile eşleşince yerel id’yi korur;
  eski/taşınmış veride farklı id’ler bu yüzden kalabilir.

## 3. Hedefler

- Pull/full sync’te subject/topic doğal anahtar çakışmasında referansları
  atomik olarak yeni id’ye taşımak.
- Aynı onarımı push ve pull için tek bir kod yolundan kullanmak; kopya mantık
  bırakmamak.
- Ayarlar’dan, DevTools’a gerek kalmadan yalnızca yerel kullanıcı DB’sini
  temizleyip sunucudan yeniden senkronlayabilmek.
- Yıkıcı işlem öncesi yedek alma ve açık onay.
- Mevcut canlı veriyi, sunucuyu ve diğer kullanıcıları etkilememek.

## 4. Kapsam dışı

- Sunucudaki hesap verilerini silmek veya hesabı kapatmak.
- Zaten bozulmuş cihazları otomatik onarmak.
- Service worker/cache veya tarayıcıdaki diğer site verilerini temizlemek.
- Pull dışındaki senkron semantiğini değiştirmek.
- Yeni bağımlılık veya Dexie şema sürümü eklemek.

## 5. Yaklaşımlar

### 5.1 Pull-side çakışma

- **A (seçilen):** Doğal anahtar çakışmasında yerel satırı silmeden önce
  `rekeySubjectReferences` / `rekeyTopicReferences` mantığını aynı
  transaction içinde çalıştır; referansları kanonik id’ye taşı, değişen
  satırları kuyruğa ekle, sonra kanonik satırı yaz.
- B: Orphan `examResults` satırlarını çalışma anında sil. Veri kaybı riski
  yüksek; gerçek sonuçları ayırt edemez.
- C: Yalnızca reset düğmesi ekle, sync’i düzeltme. Bozulma tekrar eder.

### 5.2 Kullanıcı kurtarma arayüzü

- **A (seçilen):** Ayarlar → “Sorun giderme” kartı; yedek uyarısı + onay
  kutusu; yalnızca `kocluk-u-<userId>` silinir; sayfa yenilenir; oturum açık
  kalır.
- B: Reset sonrası çıkış yaptırıp yeniden giriş istemek. Daha yavaş; arkadaş
  için gereksiz.
- C: Kullanıcıyı DevTools’a yönlendirmek. Zaten sorun bu.

## 6. Tasarım — pull-side rekey

### 6.1 Ortak onarım yolu

`src/db/sync/rekey.ts`:

- `rekeyRow`’un transaction içi gövdesini ayrı bir yardımcıya çıkar:
  ```ts
  async function applyCanonicalWithRekey(
    db: KoclukDB,
    table: SyncedTable,
    oldId: string,
    canonicalRow: Record<string, unknown>,
  ): Promise<void>
  ```
  Bu yardımcı:
  1. `db.table(table).delete(oldId)`
  2. `putServerRow(db, table, canonicalRow)` (artık doğal anahtar çakışması
     kalmadı)
  3. `rekeySubjectReferences` veya `rekeyTopicReferences` ile referansları
     taşır
  4. oluşan `writes` için `enqueueChangeInTransaction`
- `rekeyRow` bu yardımcıyı kendi transaction’ı içinde çağırır; davranış aynı
  kalır.
- `applyServerRow` subject/topic için genişletilmiş transaction kullanır:
  `db.transaction('rw', rekeyStores(db), ...)`. Diğer tablolar mevcut
  `[store, syncQueue]` ile devam eder.
- `applyServerRow` içinde, `skipIfPending` kontrollerinden sonra:
  - Gelen satır aktif ve aynı doğal anahtarda farklı id’li korumasız bir yerel
    satır varsa → `applyCanonicalWithRekey`.
  - Gelen satır tombstone ise veya yerel satır korumalıysa → mevcut davranış
    (yerel satırı koru / satırı uygulama).
  - Çakışma yoksa → mevcut `putServerRow`.
- `dropNaturalKeyConflicts` yalnızca diğer tablolar ve çakışmasız durumlar
  için kalır; subject/topic’te rekey sonrası çakışma kalmaz.
- Queue yazımları aynı transaction’da commit olur; yarım rekey olamaz.

### 6.2 Kapsanan referanslar

- Subject: `topics.subjectId`, `examResults` (deterministic id ile taşıma /
  tombstone kuralları `rekeySubjectReferences` ile aynı), `scheduleRows`,
  `settings.hiddenSubjects`, `photos`, `photoSearch`.
- Topic: `notes`, `topicProgress`, `activityLogs`, `scheduleTasks`,
  `photos`, `photoSearch`, `attachments`, `topicBooks`.

### 6.3 Testler

- `src/db/sync/rekey.test.ts` veya `pull.test.ts`:
  - Yerel eski subject id + exam result; sunucudan aynı `seedKey`’li kanonik
    subject `applyServerRow` ile gelir → result yeni id’ye taşınır, eski
    subject satırı yok olur, orphan kalmaz.
  - Aynı senaryoda topic + note/progress/task referansları taşınır.
  - Korunan (pending) yerel subject varken server satırı uygulanmaz; mevcut
    çakışma davranışı korunur.
  - Tombstone gelen satırda yerel aktif satır korunur.
- Test, düzeltme öncesi kırmızı olmalı; sonra yeşil.

## 7. Tasarım — Ayarlar’da yerel veri temizleme

### 7.1 Bileşen ve yerleşim

- Yeni: `src/features/settings/LocalDataResetPanel.tsx`
- `SettingsPage`’e `BackupPanel`’den sonra, `StoragePanel`’den önce eklenir.
- Başlık: **Sorun giderme**.
- Açıklama: “Yerel veriler bozulduysa (ör. ‘Bilinmeyen ders’ satırları) bu
  cihazdaki kopyayı temizleyebilirsin. Sunucudaki hesap verilerin korunur.”
- Düğme: `variant="danger"` **Yerel veriyi temizle**.
- Modal:
  - Uyarı: “Bu cihazdaki fotoğraflar ve henüz sunucuya gitmemiş değişiklikler
    silinir. Sunucudaki hesap verilerin korunur; temizlikten sonra yeniden
    indirilir.”
  - **Yedek indir** (secondary; `exportBackup` + `saveBlob`; busy/error).
  - Onay kutusu: “Yedeğimi aldım; fotoğrafların ve yerel değişikliklerin
    silineceğini biliyorum.”
  - Footer: Vazgeç / **Temizle** (danger, onay kutusu işaretlenmeden pasif).
- İşlem sırasında `aria-busy`; hata `role="alert"`.

### 7.2 Akış

```ts
const activeName = getActiveDbOrNull()?.name ?? null;
const expected = userDbName(user.id);
if (!canDeleteUserDbCopy(activeName) || activeName !== expected) {
  throw new Error('Aktif hesap veritabanı doğrulanamadı.');
}
if (!navigator.onLine) {
  throw new Error('Sunucudan yeniden indirmek için internete bağlan.');
}
await closeActiveDb();
await deleteUserDatabaseCopy(expected);
reload(); // varsayılan window.location.reload()
```

- `deleteUserDatabaseCopy` mevcut timeout/güvenlik kurallarını kullanır.
- Silme başarısızsa hata gösterilir, sayfa yenilenmez; veri korunur.
- Başarıda oturum açık kalır; reload sonrası `AuthGate` yeni boş DB’yi açar,
  ilk pull sunucudan veriyi getirir.
- `logout` çağrılmaz; hesap silinmez; sunucuya yazılmaz.
- Diğer sekmeler açıksa IndexedDB silme bloke olabilir; hata mesajı
  “Diğer sekmeleri kapatıp tekrar dene.” der.

### 7.3 Test edilebilirlik

- Bileşene `reload?: () => void` prop’u (varsayılan `window.location.reload`)
  verilir; testte mock’lanır.
- Testler:
  - Düğme modalı açar; onay kutusu yokken Temizle pasif.
  - Onayda `closeActiveDb` ve `deleteUserDatabaseCopy(expected)` çağrılır,
    `reload` çağrılır.
  - Aktif DB adı uyuşmazsa silme/reload olmaz; hata görünür.
  - Silme reddedilirse hata görünür, reload olmaz.
  - Çevrimdışıyken hata görünür.
  - Yedek indir başarısızsa hata görünür; modal kapanmaz.

## 8. Kısıtlar ve veri güvenliği

- Server/API/migration değişmez; Dexie şema sürümü artmaz.
- Yalnızca `kocluk-u-<userId>` silinebilir; `kocluk` legacy DB ve test DB’leri
  korunur (`canDeleteUserDbCopy`).
- Sunucudaki veriler ve diğer cihazlar etkilenmez.
- Fotoğraflar cihazda kaldığı için reset onları siler; yedek uyarısı zorunlu.
- Mevcut bozuk cihazlar bugfix ile onarılmaz; reset düğmesi kullanılır.
- Tüm arayüz Türkçe; mevcut `Button`, `Modal`, `Card`, `cn` desenleri.
- Yeni bağımlılık yok; `dist/` yalnızca yayın görevinde commit edilir.
- Çalışma branch’i `fix/local-recovery`; kullanıcı onayı olmadan push/merge/
  deploy yok.

## 9. Doğrulama

- Yeni sync testleri: pull subject/topic rekey; korumalı/tombstone senaryoları.
- UI testleri: reset paneli; onay, guard, hata, reload.
- `npm run typecheck`, `npm run test:run`, `npm run build`.
- İlgili Playwright: mevcut suite + yeni bir Settings görünürlük testi
  (gerçek reset yıkıcı olduğu için E2E’de yalnızca modal/guard test edilebilir;
  gerçek silme UI testinde mock’lanır).
- PHPUnit gerekmez; sunucu değişmiyor. CI `web`/`e2e` yeterli; yine de tam CI
  çalışır.
- Deploy: client-only; migration/API yok. `main` merge → `dist` build → push →
  cPanel Deploy HEAD Commit. Canlıya kullanıcı onayıyla.

## 10. Rollout ve kurtarma

- Bugfix yeni cihazlarda/gelecekteki pull’larda koruma sağlar.
- Arkadaş gibi mevcut bozuk cihazlar: yeni sürüm deploy edildikten sonra
  Ayarlar → Sorun giderme → Yerel veriyi temizle.
- Deploy öncesi mevcut yöntem (DevTools site verilerini temizleme) geçici
  çözüm olarak kalır.
- Geri dönüş: istemci-only; API/migration yok. Yeni sürüm sorun çıkarırsa
  önceki `dist` commit’i deploy edilebilir; Dexie sürümü artmadığı için
  `VersionError` riski yok.

## 11. Açık kararlar

- Yok. Reset sonrası oturum açık kalacak; onay kutusu ve yedek düğmesi
  olacak; sync onarımı pull-side rekey ile yapılacak.
