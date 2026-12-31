import { lazy, Suspense, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '@/app/AuthProvider';
import { useAppSettings } from '@/app/SettingsProvider';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Tabs } from '@/components/ui/Tabs';
import { computeHiddenSubjects } from '@/data/alanSubjects';
import { listSubjects } from '@/db/repositories';
import type { AytAlan, GeometryMode } from '@/domain/types';
import { AccountIdentityCard } from '@/features/account/AccountIdentityCard';
import { AccountSecurityPanel } from '@/features/account/AccountSecurityPanel';
import { AccountSessionCard } from '@/features/account/AccountSessionCard';
import { LegacyTransferSection } from '@/features/account/LegacyTransferSection';
import { NotificationSettings } from '@/features/notifications/NotificationSettings';
import { SyncStatus } from '@/features/sync/SyncStatus';
import { AccentPicker } from './AccentPicker';
import { InstallGuide } from './InstallGuide';
import { LocalDataResetPanel } from './LocalDataResetPanel';
import { PhotoSyncPanel } from './PhotoSyncPanel';
import { StoragePanel } from './StoragePanel';
import { SubjectVisibility } from './SubjectVisibility';

const GeminiPanel = lazy(() => import('../gemini/GeminiPanel'));
const BackupPanel = lazy(() =>
  import('./BackupPanel').then((module) => ({ default: module.BackupPanel })),
);

const TABS = [
  { id: 'hesap', label: 'Hesap' },
  { id: 'guvenlik', label: 'Güvenlik' },
  { id: 'sinav', label: 'Sınav' },
  { id: 'bildirimler', label: 'Bildirimler' },
  { id: 'veriler', label: 'Veriler' },
  { id: 'uygulama', label: 'Uygulama' },
] as const;

type SettingsTabId = (typeof TABS)[number]['id'];

const dateFormatter = new Intl.DateTimeFormat('tr-TR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const inputClass =
  'min-h-11 w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm text-fg placeholder:text-muted focus:border-[var(--accent)]';

const AYT_ALAN_OPTIONS: ReadonlyArray<{ value: AytAlan; label: string }> = [
  { value: 'tumu', label: 'Tümü' },
  { value: 'sayisal', label: 'Sayısal' },
  { value: 'ea', label: 'Eşit Ağırlık' },
  { value: 'sozel', label: 'Sözel' },
];

function formatExamDate(value: string): string {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) {
    return '';
  }
  return dateFormatter.format(new Date(year, month - 1, day));
}

export function SettingsPage() {
  const [params, setParams] = useSearchParams();
  const incoming = params.get('zirve');
  const [gemini, setGemini] = useState(false);
  const { user } = useAuth();
  const { settings, updateSettings } = useAppSettings();
  const [tab, setTab] = useState<SettingsTabId>('hesap');
  const [storageRefreshKey, setStorageRefreshKey] = useState(0);
  const [alanError, setAlanError] = useState<string | null>(null);
  const alanRequest = useRef(0);
  const examDateLabel = formatExamDate(settings.examDate);

  // Selecting an alan is the starting point; the individual toggles in
  // SubjectVisibility can refine the list afterwards. The request counter keeps
  // a slow earlier read from overwriting a newer selection.
  async function changeAlan(value: AytAlan) {
    const request = alanRequest.current + 1;
    alanRequest.current = request;
    setAlanError(null);
    const subjects = await listSubjects();
    if (request !== alanRequest.current) {
      return;
    }
    const result = await updateSettings({
      aytAlan: value,
      hiddenSubjects: computeHiddenSubjects(value, subjects),
    });
    if (!result.ok) {
      setAlanError('AYT alanı güncellenemedi. Lütfen tekrar dene.');
    }
  }

  const profileCard = (
    <Card className="space-y-5">
      <h2 className="text-base font-semibold">Profil</h2>
      <Field
        label="Ad soyad"
        htmlFor="profil-ad"
        hint="Ana sayfada seni selamlamak için kullanılır."
      >
        <input
          id="profil-ad"
          type="text"
          autoComplete="name"
          value={settings.profileName}
          onChange={(event) => void updateSettings({ profileName: event.target.value })}
          placeholder="Adın"
          aria-describedby="profil-ad-hint"
          className={inputClass}
        />
      </Field>
    </Card>
  );

  const examCard = (
    <Card className="space-y-5">
      <h2 className="text-base font-semibold">Sınav</h2>

      <Field label="Sınav adı" htmlFor="sinav-adi">
        <input
          id="sinav-adi"
          type="text"
          value={settings.examName}
          onChange={(event) => void updateSettings({ examName: event.target.value })}
          placeholder="YKS 2027"
          className={inputClass}
        />
      </Field>

      <Field
        label="Sınav tarihi"
        htmlFor="sinav-tarihi"
        hint={examDateLabel ? `Gösterim: ${examDateLabel}` : undefined}
      >
        <input
          id="sinav-tarihi"
          type="date"
          value={settings.examDate.slice(0, 10)}
          onChange={(event) => void updateSettings({ examDate: event.target.value })}
          aria-describedby={examDateLabel ? 'sinav-tarihi-hint' : undefined}
          className={inputClass}
        />
      </Field>

      <Field
        label="AYT alanı"
        htmlFor="ayt-alani"
        hint="AYT derslerinden hangilerinin görüneceğini belirler."
      >
        <select
          id="ayt-alani"
          value={settings.aytAlan}
          onChange={(event) => void changeAlan(event.target.value as AytAlan)}
          aria-describedby="ayt-alani-hint"
          className={inputClass}
        >
          {AYT_ALAN_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </Field>

      {alanError ? (
        <p role="alert" className="text-sm text-danger">
          {alanError}
        </p>
      ) : null}
    </Card>
  );

  const geometryCard = (
    <Card className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-base font-semibold">Denemeler</h2>
        <p className="text-sm text-muted">
          Yalnızca deneme girişini ve deneme netlerini etkiler. Konu ve kitap takibinde
          Geometri ayrı bir ders olarak kalır.
        </p>
      </div>

      <Field
        label="Denemelerde geometri"
        htmlFor="denemelerde-geometri"
        hint="Ayrı: matematik 30 + geometri 10 soru. Matematikle birlikte: tek matematik satırı 40 soru."
      >
        <select
          id="denemelerde-geometri"
          value={settings.geometryMode}
          onChange={(event) =>
            void updateSettings({ geometryMode: event.target.value as GeometryMode })
          }
          aria-describedby="denemelerde-geometri-hint"
          className={inputClass}
        >
          <option value="separate">Ayrı</option>
          <option value="combined">Matematikle birlikte</option>
        </select>
      </Field>
    </Card>
  );

  const appearanceCard = (
    <Card className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-base font-semibold">Görünüm</h2>
        <p className="text-sm text-muted">
          Vurgu rengi butonlarda, menüde ve grafiklerde kullanılır.
        </p>
      </div>
      <AccentPicker />
    </Card>
  );

  const dataPanels = (
    <>
      <Suspense
        fallback={
          <p role="status" className="text-sm text-muted">
            Yedekleme paneli yükleniyor…
          </p>
        }
      >
        <BackupPanel onDataChanged={() => setStorageRefreshKey((value) => value + 1)} />
      </Suspense>
      <LocalDataResetPanel />
      <StoragePanel refreshKey={storageRefreshKey} />
      {user ? <PhotoSyncPanel userId={user.id} /> : null}
      <SyncStatus />
      {user ? <LegacyTransferSection userId={user.id} /> : null}
    </>
  );

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Ayarlar</h1>
        <p className="text-sm text-muted">
          Hesabını, sınavını, bildirimlerini ve uygulama verilerini yönet.
        </p>
      </header>

      <Tabs
        tabs={[
          {
            id: 'hesap',
            label: 'Hesap',
            content: (
              <div className="space-y-6">
                {gemini || incoming !== null ? (
                  <Suspense fallback={<p>Asistan araçları açılıyor…</p>}>
                    <GeminiPanel account key={JSON.stringify([user?.id, incoming])} incoming={incoming}
                      close={() => {
                        setGemini(false);
                        const next = new URLSearchParams(params);
                        next.delete('zirve');
                        setParams(next, { replace: true });
                      }} />
                  </Suspense>
                ) : (
                  <button type="button" className="rounded-xl border border-line bg-raised p-4 text-left w-full"
                    onClick={() => setGemini(true)}>
                    <strong>Yapay zekâ asistanları</strong>
                    <span className="block text-sm text-muted">Gemini, ChatGPT veya Claude bağla, deneme aktar veya program hazırla.</span>
                  </button>
                )}
                {profileCard}
                <AccountIdentityCard />
                <AccountSessionCard />
              </div>
            ),
          },
          {
            id: 'guvenlik',
            label: 'Güvenlik',
            content: (
              <div className="space-y-6">
                <AccountSecurityPanel />
              </div>
            ),
          },
          {
            id: 'sinav',
            label: 'Sınav',
            content: (
              <div className="space-y-6">
                {examCard}
                {geometryCard}
                <SubjectVisibility />
              </div>
            ),
          },
          {
            id: 'bildirimler',
            label: 'Bildirimler',
            content: <NotificationSettings />,
          },
          { id: 'veriler', label: 'Veriler', content: <div className="space-y-6">{dataPanels}</div> },
          {
            id: 'uygulama',
            label: 'Uygulama',
            content: (
              <div className="space-y-6">
                {appearanceCard}
                <InstallGuide />
              </div>
            ),
          },
        ]}
        value={tab}
        onChange={(id) => setTab(id as SettingsTabId)}
      />
    </div>
  );
}
