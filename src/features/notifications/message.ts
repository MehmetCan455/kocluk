/**
 * The daily countdown notification text (design §6.2).
 *
 * The same rules are duplicated in `public/push-sw.js` because the service
 * worker is not bundled; keep both sides in sync.
 */

export interface DailyMessage {
  title: string;
  body: string;
}

const ISTANBUL = 'Europe/Istanbul';
const TITLE = 'Zirve';

/** The current Europe/Istanbul calendar day as `YYYY-MM-DD`. */
export function istanbulDateKey(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ISTANBUL,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * Whole days from the Istanbul "today" to the exam. Date parts are compared in
 * UTC so a DST/offset change can never shift the count; null means the stored
 * date is missing or not a real calendar day.
 */
export function daysUntilExam(examDate: string, now: Date): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(examDate);
  if (!match) return null;

  const target = [Number(match[1]), Number(match[2]), Number(match[3])];
  const today = istanbulDateKey(now).split('-').map(Number);
  const todayUtc = Date.UTC(today[0], today[1] - 1, today[2]);
  const targetUtc = Date.UTC(target[0], target[1] - 1, target[2]);

  if (!Number.isFinite(todayUtc) || !Number.isFinite(targetUtc)) return null;

  // Date.UTC normalizes impossible values (2026-02-30 -> 2026-03-02), so the
  // parsed parts must round-trip before the difference is trusted.
  const normalized = new Date(targetUtc);
  if (
    normalized.getUTCFullYear() !== target[0] ||
    normalized.getUTCMonth() !== target[1] - 1 ||
    normalized.getUTCDate() !== target[2]
  ) {
    return null;
  }

  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

export function buildDailyMessage(
  config: { examName: string; examDate: string } | null,
  now: Date,
): DailyMessage {
  if (!config) {
    return {
      title: TITLE,
      body: "Sınav tarihini Ayarlar'dan güncelle.",
    };
  }

  const days = daysUntilExam(config.examDate, now);

  if (days === null) {
    return {
      title: TITLE,
      body: "Sınav tarihini Ayarlar'dan güncelle.",
    };
  }
  if (days === 0) {
    return {
      title: TITLE,
      body: `Bugün sınav günü. Başarılar! ${config.examName}`,
    };
  }
  if (days < 0) {
    return {
      title: TITLE,
      body: "Sınav tarihi geçmiş görünüyor; Ayarlar'dan güncelle.",
    };
  }

  return {
    title: TITLE,
    body: `${config.examName} için ${days} gün kaldı. Bugünkü planına bir göz at.`,
  };
}
