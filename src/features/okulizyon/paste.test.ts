import { parseTable } from './paste';

const example = `Örnek TYT 2
Ders Soru Doğru Yanlış Boş Net
TYT Türkçe 40 28 8 4 26,00
Tarih-1 5 3
2,89 2 1,39 0 2,50 2,54
Coğrafya-1 5 3 1,66 2 1,86 0 2,50 1,19
Felsefe 5 5 2,62 0 1,29 0 5,00 2,30
Din Kül. ve Ahl. Bil. 5 3 2,61 2 1,71 0 2,50 2,19
Felsefe (Seçmeli) 5 0 0,01 0 0,01 5 0,00 0,00
TYT Sosyal Toplamı: 20 14 6 0 12,50
Matematik-1 30 22 9,53 6 3,68 2 20,50 8,61
Geometri 10 0 1,61 0 0,42 10 0,00 1,50
TYT Matematik Toplamı: 40 22 6 12 20,50
Toplam: 120 64 20 36 59,00
TYT Türkçe Testi`;
it('ortalamaları ve seçmeli dersi saymaz, eksik boş fen derslerini işaretler', () => {
  const { result, inferred } = parseTable(example.replaceAll(' ', '\t'));
  expect(result).toMatchObject({ net: 59, correct: 64, wrong: 20, blank: 36 });
  expect(inferred).toEqual(['tyt-fizik', 'tyt-kimya', 'tyt-biyoloji']);
  expect(result.rows).toHaveLength(10);
});
it('tutarsız, kısmi veya birden fazla tabloyu reddeder', () => {
  expect(() => parseTable(example.replace('59,00', '58,75'))).toThrow();
  expect(() => parseTable(example.replace('TYT Türkçe 40 28 8 4 26,00', ''))).toThrow();
  expect(() => parseTable(example + example)).toThrow();
});
it('80 soruluk AYT tablosunu tanır', () => {
  expect(
    parseTable(
      'AYT Matematik 40 20 4 16 19,00 Fizik 14 10 4 0 9,00 Kimya 13 13 0 0 13,00 Biyoloji 13 13 0 0 13,00 Toplam 80 56 8 16 54,00',
    ).result.type,
  ).toBe('AYT');
});
