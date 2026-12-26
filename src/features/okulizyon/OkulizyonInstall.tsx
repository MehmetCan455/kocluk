import { useState } from 'react';
import { Download, Puzzle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';

const file = 'zirve-okulizyon-1.0.2.zip';

export function OkulizyonInstall() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        <Puzzle className="h-4 w-4" aria-hidden="true" />
        Okulizyon Eklentisini Yükle
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Okulizyon eklentisini kur">
        <div className="space-y-4 text-sm leading-relaxed">
          <p>Okulizyon’daki denemelerini tek tek veya toplu olarak Zirve’ye aktar.</p>
          <p>Bu ZIP yalnızca bilgisayardaki Chrome, Brave ve Edge içindir.</p>
          <a
            href={import.meta.env.BASE_URL + file}
            download={file}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-4 font-semibold text-[var(--accent-contrast)]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Eklentiyi indir (ZIP)
          </a>
          <ol className="list-decimal space-y-2 pl-5">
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
