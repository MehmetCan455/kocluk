import {
  addPhotos,
  listSubjects,
  listFullExams,
  listPhotoSearch,
  saveExam,
  listExamResults,
} from '@/db/repositories';
import type { CorrectOption, ExamType } from '@/domain/types';

interface Row {
  key: string;
  correct: number;
  wrong: number;
  blank: number;
}
interface Shot {
  key: string;
  number: number;
  answer: CorrectOption;
  topic: string;
  image: string;
}
export interface Result {
  type: ExamType;
  name: string;
  date: string;
  rows: Row[];
  shots: Shot[];
  correct: number;
  wrong: number;
  blank: number;
  net: number;
}

export async function importResult(data: Result, active: () => boolean) {
  const { type, name, date, rows, shots } = data;
  if (
    !['TYT', 'AYT'].includes(type) ||
    !name.trim() ||
    name.length > 200 ||
    !rows.length ||
    rows.length > 24 ||
    shots.length > 160 ||
    new Set(rows.map((r) => r.key)).size !== rows.length
  )
    throw Error('Deneme biçimi geçersiz.');
  const subjects = new Map((await listSubjects(type)).map((s) => [s.seedKey, s.id]));
  const results = rows.map(({ key, correct, wrong, blank }) => {
    const subjectId = subjects.get(key);
    if (!subjectId || ![correct, wrong, blank].every((n) => Number.isInteger(n) && n >= 0 && n <= 80))
      throw Error('Ders eşleşmedi veya sayı geçersiz.');
    return { subjectId, correct, wrong, blank };
  });
  for (const k of ['correct', 'wrong', 'blank'] as const) {
    if (results.reduce((n, r) => n + r[k], 0) !== data[k]) throw Error('Ders toplamları tutmuyor.');
  }
  if (
    data.correct - data.wrong / 4 !== data.net ||
    data.correct + data.wrong + data.blank !== (type === 'TYT' ? 120 : 80)
  )
    throw Error('Net veya soru sayısı doğrulanamadı.');
  const previous = (await listFullExams(type)).find((e) => e.name === name && e.date === date);
  if (previous) {
    const saved = await listExamResults(previous.id);
    if (
      saved.length !== results.length ||
      results.some(
        (r) =>
          !saved.some(
            (s) =>
              s.subjectId === r.subjectId &&
              s.correct === r.correct &&
              s.wrong === r.wrong &&
              s.blank === r.blank,
          ),
      )
    )
      throw Error('Aynı ad ve tarihte farklı sonuç var. Mevcut kayıt korundu.');
  }
  if (!active()) throw Error('Hesap değişti.');
  const exam = previous ?? (await saveExam({ name, date, type, results, note: 'Okulizyon' }));
  const known = (await listPhotoSearch()).filter((p) => p.examId === exam.id);
  let added = 0,
    existing = 0;
  const seen = new Set<string>();
  for (const shot of shots) {
    const subjectId = subjects.get(shot.key);
    const tag = 'Okulizyon · Soru ' + shot.number + ' · ';
    if (
      !subjectId ||
      !rows.some((r) => r.key === shot.key && r.wrong > 0) ||
      !Number.isInteger(shot.number) ||
      shot.number < 1 ||
      shot.number > 160 ||
      !/^[A-E]$/.test(shot.answer) ||
      seen.has(subjectId + tag)
    )
      continue;
    seen.add(subjectId + tag);
    if (known.some((p) => p.subjectId === subjectId && p.note.startsWith(tag))) {
      existing++;
      continue;
    }
    if (!active()) throw Error('Hesap değişti.');
    try {
      if (shot.image.length > 2500000 || !shot.image.startsWith('data:image/jpeg;base64,')) continue;
      const bytes = Uint8Array.from(atob(shot.image.split(',')[1]), (s) => s.charCodeAt(0));
      await addPhotos([
        {
          file: new File([bytes], 'soru.jpg', { type: 'image/jpeg' }),
          subjectId,
          examType: type,
          examId: exam.id,
          correctOption: shot.answer,
          note: tag + shot.topic.slice(0, 180),
        },
      ]);
      added++;
    } catch {
      /* Keep the exam and allow missing photos to be retried. */
    }
  }
  return { duplicate: !!previous, added, existing, missing: data.wrong - added - existing };
}
