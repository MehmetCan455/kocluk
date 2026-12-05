import { expect, test } from 'vitest';
import {
  buildDailyMessage,
  daysUntilExam,
  istanbulDateKey,
} from '@/features/notifications/message';

test('TSİ gece yarısı sınırını kullanır', () => {
  expect(istanbulDateKey(new Date('2026-12-05T20:59:00Z'))).toBe('2026-12-05');
  expect(istanbulDateKey(new Date('2026-12-05T21:00:00Z'))).toBe('2026-12-06');
});

test('gün farkını ve metni üretir', () => {
  const now = new Date('2026-12-05T17:00:00Z');
  expect(daysUntilExam('2027-06-19', now)).toBe(196);
  expect(
    buildDailyMessage({ examName: 'YKS 2027', examDate: '2027-06-19' }, now),
  ).toEqual({
    title: 'YKS 2027 için 196 gün kaldı',
    body: 'Bugünkü planına bir göz at.',
  });
  expect(
    buildDailyMessage({ examName: 'YKS 2027', examDate: '2026-12-05' }, now).title,
  ).toBe('Bugün sınav günü. Başarılar!');
  expect(
    buildDailyMessage({ examName: 'YKS 2027', examDate: '2026-12-04' }, now).body,
  ).toBe("Sınav tarihi geçmiş görünüyor; Ayarlar'dan güncelle.");
  expect(buildDailyMessage(null, now).title).toBe('YKS geri sayımı');
});

test('yarın ve geçmiş tarihleri doğru sayar', () => {
  const now = new Date('2026-12-05T17:00:00Z');
  expect(daysUntilExam('2026-12-06', now)).toBe(1);
  expect(daysUntilExam('2026-12-04', now)).toBe(-1);
  expect(
    buildDailyMessage({ examName: 'YKS 2027', examDate: '2026-12-06' }, now).body,
  ).toBe('Bugünkü planına bir göz at.');
});

test('geçersiz sınav tarihi null döner ve genel metne düşer', () => {
  const now = new Date('2026-12-05T17:00:00Z');
  expect(daysUntilExam('bozuk', now)).toBeNull();
  expect(daysUntilExam('2026-13-01', now)).toBeNull();
  expect(daysUntilExam('2026-02-30', now)).toBeNull();
  expect(
    buildDailyMessage({ examName: 'YKS 2027', examDate: '2026-02-30' }, now),
  ).toEqual({
    title: 'YKS geri sayımı',
    body: "Sınav tarihini Ayarlar'dan güncelle.",
  });
});
