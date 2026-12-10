import { Fragment, useEffect, useState } from 'react';
import { Maximize2, Minimize2, Pause, Play, RotateCcw, Timer, X } from 'lucide-react';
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

/** Big `HH:MM:SS,cc` readout with a `sa/dk/sn` label under each unit. */
function StopwatchTime({ elapsed, large = false }: { elapsed: number; large?: boolean }) {
  const pad = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(elapsed / 3_600_000);
  const minutes = Math.floor(elapsed / 60_000) % 60;
  const seconds = Math.floor(elapsed / 1_000) % 60;
  const centiseconds = Math.floor(elapsed / 10) % 100;

  // Every digit gets its own fixed 1ch box (and the comma its own), so the
  // row width never changes when digits change — no jitter in any font.
  const numberClass = cn(
    'leading-none font-semibold tabular-nums text-fg',
    large ? 'text-[clamp(2.75rem,12vw,8.5rem)]' : 'text-[2rem]',
  );
  // Centiseconds share the main size (muted color only) so they sit on the
  // same baseline instead of floating up like a superscript.
  const centiClass = cn(
    'leading-none font-semibold tabular-nums text-muted',
    large ? 'text-[clamp(2.75rem,12vw,8.5rem)]' : 'text-[2rem]',
  );
  const labelClass = cn(
    'mt-1 text-center font-medium tracking-wider text-muted uppercase',
    large ? 'text-sm' : 'text-[10px]',
  );
  const colonClass = cn(numberClass, 'w-[1ch] text-center text-muted');
  const units = [
    { value: pad(hours), label: 'sa' },
    { value: pad(minutes), label: 'dk' },
    { value: pad(seconds), label: 'sn' },
  ];

  return (
    <div>
      <span className="sr-only">{formatStopwatch(elapsed, true)}</span>
      <div aria-hidden="true" className="flex items-start justify-center gap-[2px]">
        {units.map((unit, unitIndex) => (
          <Fragment key={unit.label}>
            {unitIndex > 0 ? <span className={colonClass}>:</span> : null}
            <span className="flex flex-col items-center">
              <span className={cn(numberClass, 'flex')}>
                {unit.value.split('').map((digit, digitIndex) => (
                  <span key={digitIndex} className="w-[1ch] text-center">
                    {digit}
                  </span>
                ))}
              </span>
              <span className={labelClass}>{unit.label}</span>
            </span>
          </Fragment>
        ))}
        <span className="flex flex-col items-center">
          <span className={cn(centiClass, 'flex')}>
            <span className="w-[1ch] text-center">,</span>
            {pad(centiseconds)
              .split('')
              .map((digit, digitIndex) => (
                <span key={digitIndex} className="w-[1ch] text-center">
                  {digit}
                </span>
              ))}
          </span>
          <span className={labelClass}>&nbsp;</span>
        </span>
      </div>
    </div>
  );
}

function StopwatchControls({
  running,
  large = false,
  onToggle,
  onReset,
}: {
  running: boolean;
  large?: boolean;
  onToggle: () => void;
  onReset: () => void;
}) {
  const buttonClass = large ? 'h-20 w-20' : 'h-12 w-12';
  return (
    <div
      className={cn(
        'flex items-center justify-center',
        large ? 'mt-12 gap-5' : 'mt-4 gap-3',
      )}
    >
      <button
        type="button"
        aria-label={running ? 'Duraklat' : 'Başlat'}
        onClick={onToggle}
        className={cn(
          buttonClass,
          'grid place-items-center rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] shadow-lg transition-transform duration-150 hover:scale-105 active:scale-95',
        )}
      >
        {running ? (
          <Pause className={cn('fill-current', large ? 'h-9 w-9' : 'h-6 w-6')} aria-hidden="true" />
        ) : (
          <Play className={cn('fill-current', large ? 'h-9 w-9' : 'h-6 w-6')} aria-hidden="true" />
        )}
      </button>
      <button
        type="button"
        aria-label="Sıfırla"
        onClick={onReset}
        className={cn(
          buttonClass,
          'grid place-items-center rounded-full border border-line bg-raised text-fg transition-transform duration-150 hover:scale-105 active:scale-95',
        )}
      >
        <RotateCcw className={large ? 'h-7 w-7' : 'h-5 w-5'} aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * Floating at the top-right of every signed-in page. Collapsed, it is a small
 * pill showing only `HH:MM:SS`; open, it becomes a stopwatch card with
 * centiseconds and round Başlat/Duraklat + Sıfırla buttons, plus a
 * "tam ekran" view (app-drawn overlay, works on iOS too) for studying.
 * It never starts counting on its own — only a stored, still-running session
 * resumes. State lives in localStorage on this device only; nothing is synced.
 */
export function StopwatchWidget() {
  const [stored, setStored] = useState<StoredStopwatch>(readStoredStopwatch);
  const [open, setOpen] = useState(false);
  const [theater, setTheater] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const running = stored.startedAtMs !== null;
  const elapsed = elapsedMs(stored, now);
  const text = formatStopwatch(elapsed);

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
    // Open views show centiseconds, so they refresh faster than the pill.
    const interval = window.setInterval(refresh, open || theater ? 50 : 250);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [running, open, theater]);

  useEffect(() => {
    if (!theater) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setTheater(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [theater]);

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

  const handleToggle = running ? handlePause : handleStart;

  return (
    <div className="fixed top-[calc(4.5rem+env(safe-area-inset-top))] right-4 z-40 lg:top-4">
      {theater ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Kronometre tam ekran"
          className="stopwatch-pop fixed inset-0 z-50 flex flex-col items-center justify-center bg-canvas px-6"
        >
          <button
            type="button"
            aria-label="Tam ekrandan çık"
            onClick={() => setTheater(false)}
            className="absolute top-[calc(1rem+env(safe-area-inset-top))] right-4 grid min-h-11 min-w-11 place-items-center rounded-full border border-line bg-surface text-fg shadow-xl transition-transform duration-150 hover:scale-105 active:scale-95"
          >
            <Minimize2 className="h-5 w-5" aria-hidden="true" />
          </button>

          <StopwatchTime elapsed={elapsed} large />
          <StopwatchControls large running={running} onToggle={handleToggle} onReset={handleReset} />
          <p className="mt-6 text-sm text-muted">Çıkmak için sağ üstteki düğmeyi kullan.</p>
        </div>
      ) : open ? (
        <div
          role="group"
          aria-label="Kronometre denetimleri"
          className="stopwatch-pop w-[18rem] max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-surface p-4 shadow-2xl"
        >
          <div className="flex items-start justify-between">
            <Timer className="mt-2 h-5 w-5 text-muted" aria-hidden="true" />
            <div className="-mt-3 -mr-3 flex">
              <button
                type="button"
                aria-label="Tam ekran aç"
                onClick={() => setTheater(true)}
                className="grid min-h-11 min-w-11 place-items-center rounded-xl text-muted transition-colors hover:bg-raised hover:text-fg"
              >
                <Maximize2 className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Kronometreyi kapat"
                onClick={() => setOpen(false)}
                className="grid min-h-11 min-w-11 place-items-center rounded-xl text-muted transition-colors hover:bg-raised hover:text-fg"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <StopwatchTime elapsed={elapsed} />
          <StopwatchControls running={running} onToggle={handleToggle} onReset={handleReset} />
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
