import { CURRICULUM } from '@/data/curriculum';
import { seedOnboarded } from '@/test/fixtures';
import { listFullExams, listExamResults, listPhotoSearch } from '@/db/repositories';
import { importResult, type Result } from './import';
vi.mock('@/lib/image', () => ({
  compressImage: async (file: File) => ({ blob: file, thumbBlob: file, width: 640, height: 480 }),
}));
beforeEach(async () => seedOnboarded(CURRICULUM));
const data: Result = {
  type: 'TYT',
  name: 'Örnek TYT',
  date: '2026-10-31',
  correct: 64,
  wrong: 20,
  blank: 36,
  net: 59,
  rows: [
    { key: 'tyt-turkce', correct: 28, wrong: 8, blank: 4 },
    { key: 'tyt-matematik', correct: 22, wrong: 6, blank: 12 },
    ...['tarih', 'cografya', 'felsefe', 'din-kulturu'].map((s, i) => ({
      key: 'tyt-' + s,
      correct: i === 2 ? 5 : 3,
      wrong: i === 2 ? 0 : 2,
      blank: 0,
    })),
    ...['fizik', 'kimya', 'biyoloji'].map((s, i) => ({
      key: 'tyt-' + s,
      correct: 0,
      wrong: 0,
      blank: i === 2 ? 6 : 7,
    })),
  ],
  shots: [
    { key: 'tyt-turkce', number: 3, answer: 'A', topic: 'Anlam', image: 'data:image/jpeg;base64,YQ==' },
  ],
};
test('Sınavı ve fotoğrafı bir kez kaydeder', async () => {
  expect(await importResult(data, () => true)).toMatchObject({ added: 1, missing: 19 });
  expect(await importResult(data, () => true)).toMatchObject({ duplicate: true, existing: 1, added: 0 });
  const exams = await listFullExams();
  expect(exams).toHaveLength(1);
  expect(await listExamResults(exams[0].id)).toHaveLength(9);
  expect(await listPhotoSearch()).toMatchObject([{ examId: exams[0].id, correctOption: 'A' }]);
});
test('Hatalı net veya hesap değişimi kaydı önler', async () => {
  await expect(importResult({ ...data, net: 60 }, () => true)).rejects.toThrow(/Net/);
  await expect(importResult(data, () => false)).rejects.toThrow(/Hesap/);
  expect(await listFullExams()).toHaveLength(0);
});
