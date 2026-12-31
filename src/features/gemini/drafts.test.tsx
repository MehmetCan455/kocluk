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

test('branch summaries use the branch key without a subject join', async () => {
  const db = getActiveDb();
  await db.exams.put({id:'e',name:'private',kind:'branch',branch:'tyt-turkce',type:'TYT',date:'2027-01-01',createdAt:'2027-01-01',note:''});
  await db.examResults.put({id:'r',examId:'e',subjectId:'tyt-turkce',correct:34,wrong:4,blank:2,net:33});
  expect(await studySummary(db)).toContain('TYT · Türkçe 34/4/2');
});

test('v2 preview stores topic and book references without exposing the payload', async () => {
  const db = getActiveDb();
  const createdAt = '2027-01-01', updatedAt = createdAt;
  await db.subjects.put({id:'s',name:'Matematik',seedKey:'tyt-matematik',exam:'TYT',slug:'matematik',icon:'',order:0});
  await db.topics.put({id:'t',subjectId:'s',name:'Kümeler',order:0,isCustom:false,createdAt});
  await db.catalogBooks.put({id:'c',title:'Soru Bankası',totalPages:80,createdAt,updatedAt});
  await db.userBooks.put({id:'b',bookId:'c',status:'active',createdAt,updatedAt});
  const raw = JSON.stringify({kind:'plan',days:[
    {subject:'TYT Matematik',date:'2027-01-09',task:'Kümeler tekrarı',type:'topic',topicId:'t'},
    {subject:'TYT Matematik',date:'2027-01-10',task:'Soru Bankası · s. 10–15',type:'book',userBookId:'b',fromPage:10,toPage:15},
  ]});
  const encoded='v2.'+btoa(String.fromCharCode(...new TextEncoder().encode(raw))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  render(<GeminiPanel incoming={encoded} close={() => {}} />);
  expect(screen.queryByLabelText('Asistan taslağı')).toBeNull();
  expect(screen.getByText('Soru bankası')).toBeTruthy();
  fireEvent.click(screen.getByText('Onayla ve kaydet'));
  await screen.findByText('Görevler programına eklendi.');
  const tasks = (await getWeek('2027-01-04'))?.tasks;
  expect(tasks).toEqual(expect.arrayContaining([
    expect.objectContaining({type:'topic',topicId:'t'}),
    expect.objectContaining({type:'book',userBookId:'b',fromPage:10,toPage:15}),
  ]));
});

test('200 tasks survive a long preview and save across weeks, 201 is rejected', async () => {
  const days = Array.from({length:200}, (_,i) => ({
    date: new Date(Date.UTC(2027,0,4 + Math.floor(i/10))).toISOString().slice(0,10),
    subject: 'Ders ' + i%10, task: '20 soru çöz',
  }));
  const raw = JSON.stringify({kind:'plan', days});
  const encoded = 'v2.' + btoa(String.fromCharCode(...new TextEncoder().encode(raw)));
  expect(encoded.length).toBeGreaterThan(12000);
  expect(() => parseDraft(JSON.stringify({kind:'plan',days:[...days,days[0]]}))).toThrow();
  await saveDraft(getActiveDb(), parseDraft(encoded));
  expect(await getActiveDb().scheduleTasks.count()).toBe(200);
}, 20000);

test('Endokrin sistemi tekrarı resolves only to a verified AYT Biyoloji topic', async () => {
  const db = getActiveDb();
  await db.subjects.put({id:'bio',name:'Biyoloji',seedKey:'ayt-biyoloji',exam:'AYT',slug:'biyoloji',icon:'',order:0});
  const topic = {id:'endo',subjectId:'bio',name:'Endokrin Sistem',order:0,isCustom:false,createdAt:'2027-01-01'};
  await db.topics.put(topic);
  const save = (topicId:string, date:string, subject='AYT Biyoloji', task='Endokrin sistemi tekrarı') =>
    saveDraft(db, parseDraft(JSON.stringify({kind:'plan',days:[{type:'topic',subject,date,task,topicId}]})));
  await expect(save('endo','2027-01-04','TYT Biyoloji')).rejects.toThrow('doğrulanamadı');
  await expect(save('endo','2027-01-04','AYT Biyoloji','Sinir Sistemi tekrarı')).rejects.toThrow('doğrulanamadı');
  await save('endo','2027-01-04');
  await save('old-id','2027-01-05');
  await db.topics.put({...topic,id:'duplicate',isCustom:true});
  await expect(save('old-id','2027-01-06')).rejects.toThrow('doğrulanamadı');
  expect((await db.scheduleTasks.toArray()).map(t => t.topicId)).toEqual(['endo','endo']);
});
