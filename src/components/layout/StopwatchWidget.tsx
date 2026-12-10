import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { cn } from '@/components/ui/cn';

const STORAGE_KEY = 'zirve-standalone-stopwatch-v1';

interface StoredStopwatch {
  accumulatedMs: number;
  startedAtMs: number | null;
}

const EMPTY_STOPWATCH: StoredStopwatch = { accumulatedMs: 0, startedAtMs: null };

/** Milliseconds → `HH:MM:SS`. Negative/NaN input reads as zero. */
export function formatStopwatch(ms: number): string {
  const totalSeconds = Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : 0;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

function readStoredStopwatch(): StoredStopwatch {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return EMPTY_STOPWATCH;
    }
    const parsed = JSON.parse(raw) as Partial<StoredStopwatch> | null;
    const accumulatedMs =
      parsed && typeof parsed.accumulatedMs === 'number' && Number.isFinite(parsed.accumulatedMs)
        ? Math.max(0, parsed.accumulatedMs)
        : 0;
    const startedAtMs =
      parsed && typeof parsed.startedAtMs === 'number' && Number.isFinite(parsed.startedAtMs)
        ? parsed.startedAtMs
        : null;
    return { accumulatedMs, startedAtMs };
  } catch {
    return EMPTY_STOPWATCH;
  }
}

function elapsedMs(stored: StoredStopwatch, now: number): number {
  if (stored.startedAtMs === null) {
    return stored.accumulatedMs;
  }
  return stored.accumulatedMs + Math.max(0, now - stored.startedAtMs);
}

/**
 * Collapsed by default: a small pill shows the time; tapping it opens the
 * Başlat/Duraklat and Sıfırla controls. It never starts counting on its own —
 * only a stored, still-running session resumes. State lives in localStorage
 * on this device only; nothing is synced.
 */
export function StopwatchWidget() {
  const { pathname } = useLocation();
  // /yanlislar listesinde sağ altta fotoğraf ekleme düğmesi var; pill onun
  // üstüne taşınıp ikisi de görünür ve dokunulabilir kalır.
  const isPhotosList = pathname.replace(/\/+$/, '') === '/yanlislar';
  const [stored, setStored] = useState<StoredStopwatch>(readStoredStopwatch);
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const running = stored.startedAtMs !== null;
  const text = formatStopwatch(elapsedMs(stored, now));

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    } catch {
      // Storage can be unavailable (private mode); the stopwatch still
      // works for this session.
    }
  }, [stored]);

  useEffect(() => {
    if (!running) {
      return;
    }
    const refresh = () => setNow(Date.now());
    refresh();
    const interval = window.setInterval(refresh, 250);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [running]);

  function handleStart() {
    if (running) {
      return;
    }
    const startedAtMs = Date.now();
    setNow(startedAtMs);
    setStored((current) => ({ ...current, startedAtMs }));
  }

  function handlePause() {
    if (!running) {
      return;
    }
    const pausedAt = Date.now();
    setNow(pausedAt);
    setStored((current) => ({
      accumulatedMs: elapsedMs(current, pausedAt),
      startedAtMs: null,
    }));
  }

  function handleReset() {
    setNow(Date.now());
    setStored(EMPTY_STOPWATCH);
  }

  return (
    <div
      className={cn(
        'fixed right-4 z-40 flex flex-col items-end gap-2',
        isPhotosList
          ? 'bottom-[calc(10.5rem+env(safe-area-inset-bottom))]'
          : 'bottom-[calc(5rem+env(safe-area-inset-bottom))]',
        'lg:bottom-4',
      )}
    >
      {open ? (
        <div
          role="group"
          aria-label="Kronometre denetimleri"
          className="flex items-center gap-2 rounded-2xl border border-line bg-surface p-2 shadow-xl"
        >
          <button
            type="button"
            onClick={running ? handlePause : handleStart}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-contrast)]"
          >
            {running ? (
              <Pause className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Play className="h-5 w-5" aria-hidden="true" />
            )}
            {running ? 'Duraklat' : 'Başlat'}
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-raised px-4 text-sm font-semibold text-fg transition-colors hover:bg-surface"
          >
            <RotateCcw className="h-5 w-5" aria-hidden="true" />
            Sıfırla
          </button>
        </div>
      ) : null}

      <button
        type="button"
        aria-expanded={open}
        aria-label={
          open ? 'Kronometreyi kapat' : `Kronometreyi aç, geçen süre ${text}`
        }
        onClick={() => setOpen((current) => !current)}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-semibold tabular-nums text-fg shadow-xl transition-colors hover:border-[var(--accent)]"
      >
        <Timer className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
        <span aria-hidden="true">{text}</span>
        <span
          aria-hidden="true"
          className={cn('h-2 w-2 rounded-full', running ? 'bg-success' : 'bg-line')}
        />
      </button>
    </div>
  );
}
