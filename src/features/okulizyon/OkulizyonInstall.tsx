import { useState } from 'react';
import { Download, Puzzle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';

const packages = {
  chromium: 'Chrome / Brave / Edge',
  firefox: 'Firefox',
  safari: 'Safari',
};
type Target = keyof typeof packages;

export function OkulizyonInstall() {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<Target>(() => {
    const ua = navigator.userAgent;
    if (/Firefox\//.test(ua)) return 'firefox';
    if (/Safari\//.test(ua) && !/Chrom(e|ium)|Android/.test(ua)) return 'safari';
    return 'chromium';
  });
  const file = 'zirve-okulizyon' + (target === 'chromium' ? '' : '-' + target) + '-1.0.2.zip';
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        <Puzzle className="h-4 w-4" aria-hidden="true" />
        Okulizyon Eklentisini Yükle
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Okulizyon eklentisini kur">
        <div className="space-y-4 text-sm leading-relaxed">
          <p>Okulizyon’daki denemelerini tek tek veya toplu olarak Zirve’ye aktar.</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Tarayıcı">
            {(Object.keys(packages) as Target[]).map((key) => (
              <button
                type="button"
                key={key}
                aria-pressed={target === key}
                onClick={() => setTarget(key)}
                className="min-h-11 rounded-xl border border-line px-3 font-medium aria-pressed:border-[var(--accent)] aria-pressed:bg-[var(--accent-soft)] aria-pressed:text-[var(--accent)]"
              >
                {packages[key]}{key !== 'chromium' && ' (test)'}
              </button>
            ))}
          </div>
          {target === 'firefox' && (
            <p>
              Bu ZIP, bilgisayarda Firefox 140 ve üzeri için geçici test paketidir.
              Android için imzalı kurulum paketi sunulmuyor.
            </p>
          )}
          {target === 'safari' && (
            <p>
              Bu ZIP yalnızca Mac’te geçici test içindir. Safari’de aktarım henüz doğrulanmadı.
              iPhone ve iPad için kurulum paketi yok.
            </p>
          )}
          {target === 'chromium' && <p>Bu ZIP bilgisayardaki Chrome, Brave ve Edge içindir.</p>}
          <a
            href={import.meta.env.BASE_URL + file}
            download={file}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-4 font-semibold text-[var(--accent-contrast)]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {target === 'chromium'
              ? 'Eklentiyi indir (ZIP)'
              : packages[target] + ' test paketini indir (ZIP)'}
          </a>
          <ol className="list-decimal space-y-2 pl-5">
            {target === 'chromium' && (
              <>
                <li>ZIP dosyasını kalıcı bir klasöre çıkar.</li>
                <li>
                  Tarayıcının adres çubuğuna Chrome için <code>chrome://extensions</code>, Brave
                  için <code>brave://extensions</code> veya Edge için <code>edge://extensions</code>{' '}
                  yaz.
                </li>
                <li>
                  <strong>Geliştirici modu</strong>nu aç. <strong>Paketlenmemiş öğe yükle</strong>{' '}
                  ile
                  <code> manifest.json</code> dosyasının bulunduğu klasörü seç.
                </li>
              </>
            )}
            {target === 'firefox' && (
              <>
                <li>
                  Firefox’ta{' '}
                  <code className="break-all">about:debugging#/runtime/this-firefox</code> adresini
                  aç.
                </li>
                <li>
                  Geçici eklenti yükleme düğmesiyle ZIP’i seç. Firefox kapandığında eklenti
                  kaldırılır.
                </li>
              </>
            )}
            {target === 'safari' && (
              <>
                <li>
                  Mac’te Safari ayarlarının İleri Düzey bölümünden web geliştirici özelliklerini
                  göster.
                </li>
                <li>
                  Safari ayarlarında Geliştirici sekmesinden “Add Temporary Extension…” ile ZIP’i
                  seç. Okulizyon ve Zirve için site erişimine izin ver.
                </li>
              </>
            )}
            <li>
              Aynı tarayıcı profilinde Zirve hesabına giriş yap. Okulizyon’da Sınav Sonuçları
              sayfasını yenile ve sağ alttaki aktarım düğmesini kullan.
            </li>
          </ol>
          <p className="text-muted">
            Denemeler hesabınla eşitlenir. Soru görselleri de otomatik eşitlenir. Bu cihazda eşitlemeyi Ayarlar → Veriler bölümünden kapatabilirsin.
          </p>
        </div>
      </Modal>
    </>
  );
}
