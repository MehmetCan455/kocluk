import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw, Timer, X } from 'lucide-react';
import { cn } from '@/components/ui/cn';

const STORAGE_KEY = 'zirve-standalone-stopwatch-v1';

interface StoredStopwatch {
  accumulatedMs: number;
  startedAtMs: number | null;
}

const EMPTY_STOPWATCH: StoredStopwatch = { accumulatedMs: 0, startedAtMs: null };

/**
 * Milliseconds → `HH:MM:SS`, or `HH:MM:SS,cc` (centiseconds) when asked.
 * Negative/NaN input reads as zero.
 */
export function formatStopwatch(ms: number, showCentiseconds = false): string {
  const safeMs = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const totalSeconds = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  const base = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  return showCentiseconds ? `${base},${pad(Math.floor(safeMs / 10) % 100)}` : base;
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
 * Floating at the top-right of every signed-in page. Collapsed, it is a small
 * pill showing only `HH:MM:SS`; open, it becomes a stopwatch card with
 * centiseconds, `sa/dk/sn` labels and round Başlat/Duraklat + Sıfırla buttons.
 * It never starts counting on its own — only a stored, still-running session
 * resumes. State lives in localStorage on this device only; nothing is synced.
 */
export function StopwatchWidget() {
  const [stored, setStored] = useState<StoredStopwatch>(readStoredStopwatch);
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const running = stored.startedAtMs !== null;
  const elapsed = elapsedMs(stored, now);
  const text = formatStopwatch(elapsed);
  const expandedText = formatStopwatch(elapsed, true);
  const pad = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(elapsed / 3_600_000);
  const minutes = Math.floor(elapsed / 60_000) % 60;
  const seconds = Math.floor(elapsed / 1_000) % 60;
  const centiseconds = Math.floor(elapsed / 10) % 100;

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
    // Open card shows centiseconds, so it refreshes faster than the pill.
    const interval = window.setInterval(refresh, open ? 50 : 250);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [running, open]);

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
    <div className="fixed top-[calc(4.5rem+env(safe-area-inset-top))] right-4 z-40 lg:top-4">
      {open ? (
        <div
          role="group"
          aria-label="Kronometre denetimleri"
          className="stopwatch-pop w-[14rem] max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-surface p-4 shadow-2xl"
        >
          <div className="flex items-start justify-between">
            <Timer className="mt-2 h-5 w-5 text-muted" aria-hidden="true" />
            <button
              type="button"
              aria-label="Kronometreyi kapat"
              onClick={() => setOpen(false)}
              className="-mt-3 -mr-3 grid min-h-11 min-w-11 place-items-center rounded-xl text-muted transition-colors hover:bg-raised hover:text-fg"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <p className="mt-1 text-center">
            <span className="sr-only">{expandedText}</span>
            <span
              aria-hidden="true"
              className="flex items-baseline justify-center gap-[2px] text-[2rem] leading-none font-semibold tabular-nums text-fg"
            >
              <span className="w-9 text-center">{pad(hours)}</span>
              <span className="w-3 text-center text-muted">:</span>
              <span className="w-9 text-center">{pad(minutes)}</span>
              <span className="w-3 text-center text-muted">:</span>
              <span className="w-9 text-center">{pad(seconds)}</span>
              <span className="text-xl text-muted">,{pad(centiseconds)}</span>
            </span>
          </p>

          <div
            aria-hidden="true"
            className="mt-1 flex justify-center gap-[2px] text-[10px] font-medium tracking-wider text-muted uppercase"
          >
            <span className="w-9 text-center">sa</span>
            <span className="w-3" />
            <span className="w-9 text-center">dk</span>
            <span className="w-3" />
            <span className="w-9 text-center">sn</span>
            <span className="w-9" />
          </div>

          <div className="mt-4 flex items-center justify-center gap-3">
            <button
              type="button"
              aria-label={running ? 'Duraklat' : 'Başlat'}
              onClick={running ? handlePause : handleStart}
              className="grid h-12 w-12 place-items-center rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] shadow-lg transition-transform duration-150 hover:scale-105 active:scale-95"
            >
              {running ? (
                <Pause className="h-6 w-6 fill-current" aria-hidden="true" />
              ) : (
                <Play className="h-6 w-6 fill-current" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              aria-label="Sıfırla"
              onClick={handleReset}
              className="grid h-12 w-12 place-items-center rounded-full border border-line bg-raised text-fg transition-transform duration-150 hover:scale-105 active:scale-95"
            >
              <RotateCcw className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          aria-expanded={false}
          aria-label={`Kronometreyi aç, geçen süre ${text}`}
          onClick={() => setOpen(true)}
          className="stopwatch-pop inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-semibold tabular-nums text-fg shadow-xl transition-transform duration-150 hover:scale-105 active:scale-95"
        >
          <Timer className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
          <span aria-hidden="true">{text}</span>
          <span
            aria-hidden="true"
            className={cn(
              'h-2 w-2 rounded-full',
              running ? 'animate-pulse bg-success' : 'bg-line',
            )}
          />
        </button>
      )}
    </div>
  );
}
