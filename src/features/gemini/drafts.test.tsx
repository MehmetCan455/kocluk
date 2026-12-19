import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { getActiveDb, KoclukDB } from '@/db/db';
import { getWeek } from '@/db/scheduleRepository';
import { parseDraft, saveDraft, studySummary } from './drafts';
import GeminiPanel from './GeminiPanel';

const plan = { kind: 'plan', days: [
  { date: '2026-12-20', subject: 'Fizik', task: '20 soru çöz' },
  { date: '2026-12-21', subject: 'Kimya', task: '10 soru çöz' },
] };
const exam = { kind: 'exam', name: 'Gizli ad', track: 'sayisal', date: '2026-12-18',
  rows: ['matematik','fizik','kimya','biyoloji'].map((s,i) => ({
    subject:'ayt-' + s, correct: [40,14,13,13][i]-2, wrong: 1, blank: 1,
  })) };

test('rejects invalid dates, extra keys and incomplete exams', () => {
  for (const d of [{...plan, id:'x'}, {...exam,date:'2026-02-31'}, {...exam,rows:exam.rows.slice(1)},
    {...exam,rows:[...exam.rows.slice(1),exam.rows[1]]}, {...exam,rows:exam.rows.map(r=>({...r,blank:0}))}]) {
    expect(() => parseDraft(JSON.stringify(d))).toThrow();
  }
});

test('draft needs explicit approval before two weeks are changed', async () => {
  render(<GeminiPanel incoming={JSON.stringify(plan)} close={() => {}} />);
  expect(await getWeek('2026-12-14')).toBeUndefined();
  fireEvent.click(screen.getByText('Onayla ve kaydet'));
  await screen.findByText('Görevler programına eklendi.');
  expect((await getWeek('2026-12-14'))?.tasks[0].dayIndex).toBe(7);
  expect((await getWeek('2026-12-21'))?.tasks).toHaveLength(1);
});

test('a later conflict rolls back the entire plan, and a foreign db is rejected', async () => {
  const db = getActiveDb();
  const draft = parseDraft(JSON.stringify(plan));
  await expect(saveDraft(new KoclukDB('other'), draft)).rejects.toThrow('Hesap');
  await saveDraft(db, parseDraft(JSON.stringify({...plan,days:plan.days.slice(1)})));
  await expect(saveDraft(db, draft)).rejects.toThrow('dolu');
  expect(await getWeek('2026-12-14')).toBeUndefined();
});

test('exam import recomputes nets, refuses duplicates and exports only counts', async () => {
  const db = getActiveDb();
  await db.subjects.bulkPut(exam.rows.map(({subject},i) => ({ id:'private-'+i, seedKey:subject,
    exam:'AYT' as const, name:'private', slug:subject, icon:'', order:i })));
  const draft = parseDraft(JSON.stringify(exam));
  await saveDraft(db, draft);
  await expect(saveDraft(db, draft)).rejects.toThrow('zaten');
  expect((await db.examResults.toArray()).reduce((n,r)=>n+r.net,0)).toBe(71);
  const summary = await studySummary(db);
  expect(summary).toContain('AYT Fizik 12/1/1');
  expect(summary).not.toMatch(/private|Gizli|2026/);
});
