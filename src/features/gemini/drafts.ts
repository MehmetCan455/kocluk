import { studyLabel } from '@/domain/studyLabel';
import { parseISO } from 'date-fns';
import { z } from 'zod';
import { getActiveDb, type KoclukDB } from '@/db/db';
import { saveExam } from '@/db/repositories';
import { addRow, addTask, getOrCreateWeek } from '@/db/scheduleRepository';
import { weekStartOf } from '@/domain/schedule';
import { getExamSubjectConfig } from '@/features/exams/examConfig';

const date = z.iso.date();
const text = z.string().trim().min(1).max(60);
const count = z.number().int().min(0).max(40);
const schema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('plan'),
    days: z.array(z.strictObject({ date, subject: text, task: z.string().trim().min(1).max(140) })).min(1).max(7),
  }),
  z.strictObject({
    kind: z.literal('exam'), date, name: text, track: z.enum(['tyt', 'sayisal', 'ea', 'sozel']),
    rows: z.array(z.strictObject({ subject: text, correct: count, wrong: count, blank: count })).min(1).max(10),
  }),
]);

export function parseDraft(raw: string) {
  if (raw.length > 12000) throw new Error('Taslak çok uzun.');
  let data: unknown;
  try { data = JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*/i, '').replace(/\x60{3}$/, '')); }
  catch { throw new Error('Gemini yanıtındaki JSON taslağını eksiksiz yapıştır.'); }
  const result = schema.safeParse(data);
  if (!result.success) throw new Error('Taslak biçimi veya tarih geçersiz. Zirve becerisini kullanarak yeniden oluştur.');
  const draft = result.data;
  if (draft.kind === 'plan') {
    for (const day of draft.days) day.subject = studyLabel(day.subject);
  }
  if (draft.kind === 'exam') {
    const type = draft.track === 'tyt' ? 'TYT' : 'AYT';
    const alan = draft.track === 'tyt' ? undefined : draft.track;
    const mode = draft.rows.some(r => r.subject.endsWith('-geometri')) ? 'separate' : 'combined';
    const expected = getExamSubjectConfig(type, alan, mode);
    if (draft.rows.length !== expected.length) throw new Error('Tam deneme için ders sayısı hatalı.');
    for (const { seedKey, questionCount } of expected) {
      const row = draft.rows.find(r => r.subject === seedKey);
      if (!row || row.correct + row.wrong + row.blank !== questionCount) {
        throw new Error(seedKey + ' için ' + questionCount + ' soru gerekiyor.');
      }
    }
  }
  return draft;
}

export async function saveDraft(db: KoclukDB, draft: ReturnType<typeof parseDraft>) {
  const verify = () => { if (db !== getActiveDb()) throw new Error('Hesap değişti.'); };
  verify();
  if (draft.kind === 'exam') {
    return db.transaction('rw', [db.exams, db.examResults, db.subjects, db.syncQueue], async () => {
      const existing = await db.exams.where('date').equals(draft.date).toArray();
      if (existing.some(e => !e.deletedAt && e.name === draft.name)) throw new Error('Bu deneme zaten kayıtlı.');
      const subjects = await db.subjects.toArray();
      const results = draft.rows.map(({ subject, ...counts }) => {
        const match = subjects.find(s => !s.deletedAt && s.seedKey === subject);
        if (!match) throw new Error('Ders bulunamadı. ' + subject);
        return { subjectId: match.id, ...counts };
      });
      verify();
      await saveExam({ name: draft.name, date: draft.date, type: draft.track === 'tyt' ? 'TYT' : 'AYT',
        alan: draft.track === 'tyt' ? undefined : draft.track, results });
    });
  }
  return db.transaction('rw', [db.scheduleWeeks, db.scheduleRows, db.scheduleTasks,
    db.userBooks, db.catalogBooks, db.topics, db.syncQueue], async () => {
    for (const day of draft.days) {
      verify();
      const d = parseISO(day.date);
      const week = await getOrCreateWeek(weekStartOf(d));
      const dayIndex = d.getDay() || 7;
      verify();
      const row = week.rows.find(r => studyLabel(r.label) === day.subject) ?? await addRow(week.week.id, day.subject);
      if (week.tasks.some(t => t.dayIndex === dayIndex && t.rowId === row.id)) {
        throw new Error(day.date + ' için ' + day.subject + ' satırı dolu. Taslağı düzenle.');
      }
      verify();
      await addTask({ weekId: week.week.id, rowId: row.id, dayIndex, type: 'free', title: day.task });
    }
  });
}

export async function studySummary(db: KoclukDB) {
  const exams = await db.exams.orderBy('date').reverse().filter(e => !e.deletedAt).limit(5).toArray();
  const subjects = await db.subjects.toArray();
  const rows = await db.examResults.where('examId').anyOf(exams.map(e => e.id)).toArray();
  const lines = exams.map((exam, i) => {
    const values = rows.filter(r => !r.deletedAt && r.examId === exam.id).map(r => {
      const key = subjects.find(s => s.id === r.subjectId)?.seedKey;
      if (!key || !/^(tyt|ayt)-[a-z0-9-]+$/.test(key)) return '';
      return studyLabel(key) + ' ' + r.correct + '/' + r.wrong + '/' + r.blank;
    }).filter(Boolean);
    return values.length ? (i + 1) + '. ' + exam.type + (exam.kind === 'branch' ? ' branş' : '') + ' — ' + values.join(', ') : '';
  }).filter(Boolean);
  if (!lines.length) throw new Error('Özet için kayıtlı deneme sonucu bulunamadı.');
  return [`Bu özette ${lines.length} deneme var. Yalnız bunları yorumla (en yeniden eskiye, doğru/yanlış/boş).`, ...lines].join('\n');
}
