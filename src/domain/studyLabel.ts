import { CURRICULUM } from '@/data/curriculum';

const labels = new Map(CURRICULUM.subjects.map(s => [s.seedKey, s.exam + ' ' + s.name]));

export function studyLabel(value: string) {
  return labels.get(value) ?? value;
}
