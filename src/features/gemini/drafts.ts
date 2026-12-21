import { studyLabel } from '@/domain/studyLabel';
import { branchDisplayLabel, getBranchExam } from '@/features/exams/branchConfig';
import { parseISO } from 'date-fns';
import { z } from 'zod';
import { getActiveDb, type KoclukDB } from '@/db/db';
import { saveExam } from '@/db/repositories';
import { addRow, addTask, getOrCreateWeek } from '@/db/scheduleRepository';
import { weekStartOf } from '@/domain/schedule';
import { getExamSubjectConfig } from '@/features/exams/examConfig';

export const MAX_DRAFT_LENGTH = 512 * 1024;
const date = z.iso.date();
const text = z.string().trim().min(1).max(60);
const count = z.number().int().min(0).max(40);
const base = { date, subject: text };
const page = z.number().int().positive();
const daySchema = z.union([
  z.strictObject({ ...base, type: z.literal('free').optional(), task: z.string().trim().min(1).max(140) }),
  z.strictObject({ ...base, type: z.literal('topic'), topicId: text, task: z.string().min(1).max(300) }),
  z.strictObject({ ...base, type: z.literal('book'), userBookId: text, fromPage: page, toPage: page,
    task: z.string().min(1).max(320) }).refine(d => d.fromPage <= d.toPage),
]);
const schema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('plan'),
    days: z.array(daySchema).min(1).max(200),
  }),
  z.strictObject({
    kind: z.literal('exam'), date, name: text, track: z.enum(['tyt', 'sayisal', 'ea', 'sozel']),
    rows: z.array(z.strictObject({ subject: text, correct: count, wrong: count, blank: count })).min(1).max(10),
  }),
]);

export function parseDraft(raw: string) {
  if (raw.length > MAX_DRAFT_LENGTH) throw new Error('Taslak çok uzun.');
  let data: unknown;
  try {
    if (raw.startsWith('v2.')) {
      const bytes = atob(raw.slice(3).replace(/-/g,'+').replace(/_/g,'/'));
      raw = new TextDecoder().decode(Uint8Array.from(bytes, c => c.charCodeAt(0)));
    }
    data = JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*/i, '').replace(/\x60{3}$/, '')); }
  catch { throw new Error('Taslak okunamadı. Gemini’den yeni bir önizleme bağlantısı iste.'); }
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
        throw new Error(studyLabel(seedKey) + ' için ' + questionCount + ' soru gerekiyor.');
      }
    }
  }
  return draft;
}

function topicKey(value: string) {
  return value.normalize('NFC').toLocaleLowerCase('tr-TR').trim().replace(/\s+/g, ' ')
    .replace(/ı/g, 'i').replace(/ (?:konu )?tekrari?$/, '').replace(/ sistemi$/, ' sistem');
}

async function resolveTopic(db: KoclukDB, day: { subject: string; topicId: string; task: string }) {
  const topic = await db.topics.get(day.topicId);
  const key = topicKey(day.task);
  if (topic) {
    const subject = await db.subjects.get(topic.subjectId);
    if (!topic.deletedAt && subject && !subject.deletedAt && studyLabel(subject.seedKey) === day.subject &&
        topicKey(topic.name) === key) return topic.id;
  } else {
    // An older preview can refer to a different local seed ID. Never guess between matches.
    const ids = new Set((await db.subjects.toArray())
      .filter(s => !s.deletedAt && studyLabel(s.seedKey) === day.subject).map(s => s.id));
    const matches = await db.topics.filter(t => !t.deletedAt && ids.has(t.subjectId) && topicKey(t.name) === key).toArray();
    if (matches.length === 1) return matches[0].id;
  }
  throw new Error(day.subject + ' · ' + day.task + ' için konu doğrulanamadı. Asistandan Zirve kaynaklarını kontrol etmesini iste.');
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
        if (!match) throw new Error('Ders bulunamadı. ' + studyLabel(subject));
        return { subjectId: match.id, ...counts };
      });
      verify();
      await saveExam({ name: draft.name, date: draft.date, type: draft.track === 'tyt' ? 'TYT' : 'AYT',
        alan: draft.track === 'tyt' ? undefined : draft.track, results });
    });
  }
  return db.transaction('rw', [db.scheduleWeeks, db.scheduleRows, db.scheduleTasks,
    db.userBooks, db.catalogBooks, db.topics, db.subjects, db.syncQueue], async () => {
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
      const cell = { weekId: week.week.id, rowId: row.id, dayIndex };
      if (day.type === 'topic') {
        const topicId = await resolveTopic(db, day);
        await addTask({ ...cell, type: 'topic', topicId });
      } else if (day.type === 'book') {
        const shelf = await db.userBooks.get(day.userBookId);
        const book = shelf && await db.catalogBooks.get(shelf.bookId);
        if (!book || shelf?.status !== 'active' || day.task !== book.title + ' · s. ' + day.fromPage + '–' + day.toPage)
          throw new Error('Kitap eşleşmedi. Eşitleyip yeni taslak iste.');
        await addTask({ ...cell, type: 'book', userBookId: day.userBookId, fromPage: day.fromPage, toPage: day.toPage });
      } else await addTask({ ...cell, type: 'free', title: day.task });
    }
  });
}

export async function studySummary(db: KoclukDB) {
  const exams = await db.exams.orderBy('date').reverse().filter(e => !e.deletedAt).limit(5).toArray();
  const subjects = await db.subjects.toArray();
  const rows = await db.examResults.where('examId').anyOf(exams.map(e => e.id)).toArray();
  const lines = exams.map((exam, i) => {
    const values = rows.filter(r => !r.deletedAt && r.examId === exam.id).map(r => {
      if (exam.kind === 'branch') {
        const branch = exam.branch && getBranchExam(exam.branch);
        return branch && branch.key === r.subjectId
          ? branchDisplayLabel(branch) + ' ' + r.correct + '/' + r.wrong + '/' + r.blank : '';
      }
      const key = subjects.find(s => s.id === r.subjectId)?.seedKey;
      if (!key || !/^(tyt|ayt)-[a-z0-9-]+$/.test(key)) return '';
      return studyLabel(key) + ' ' + r.correct + '/' + r.wrong + '/' + r.blank;
    }).filter(Boolean);
    return values.length ? (i + 1) + '. ' + (exam.kind === 'branch' ? 'Branş' : exam.type) + ' — ' + values.join(', ') : '';
  }).filter(Boolean);
  if (!lines.length) throw new Error('Özet için kayıtlı deneme sonucu bulunamadı.');
  return [`Bu özette ${lines.length} deneme var. Yalnız bunları yorumla (en yeniden eskiye, doğru/yanlış/boş).`, ...lines].join('\n');
}
