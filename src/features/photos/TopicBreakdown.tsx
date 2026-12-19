import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Card } from '@/components/ui/Card';
import { db } from '@/db/db';
import type { PhotoFilters, PhotoSearch, Subject, Topic } from '@/domain/types';

export function rankTopics(photos: Pick<PhotoSearch,'subjectId'|'topicId'|'mastered'>[], topics: Topic[], subjects: Subject[]) {
  const bySubject = new Map(subjects.filter(s => !s.deletedAt).map(s => [s.id,s]));
  const byTopic = new Map(topics.filter(t => !t.deletedAt).map(t => [t.id,t]));
  const counts = new Map<string, {topic: Topic; subject: Subject; total: number; open: number}>();
  let missing = 0;
  for (const photo of photos) {
    const topic = photo.topicId && byTopic.get(photo.topicId);
    const subject = bySubject.get(photo.subjectId);
    if (!subject || !topic || topic.subjectId !== subject.id) { missing++; continue; }
    const row = counts.get(topic.id) ?? { topic, subject, total: 0, open: 0 };
    row.total++;
    if (!photo.mastered) row.open++;
    counts.set(topic.id,row);
  }
  return { missing, rows: [...counts.values()].sort((a,b) =>
    b.total - a.total || b.open - a.open || a.topic.name.localeCompare(b.topic.name,'tr')) };
}

export function TopicBreakdown({ subjects, select }: { subjects: Subject[]; select: (filters: PhotoFilters) => void }) {
  const [expanded, setExpanded] = useState(false);
  const stats = useLiveQuery(async () => rankTopics(await db.photoSearch.toArray(), await db.topics.toArray(), subjects), [subjects]);
  if (!stats || (!stats.rows.length && !stats.missing)) return null;
  return <Card className="space-y-2">
    <h2 className="font-semibold">En çok yanlış yaptığın konular</h2>
    <p className="text-xs text-muted">Tüm arşiv · Her fotoğraf bir soru sayılır. Soruları görmek için bir konu seç.</p>
    {(expanded ? stats.rows : stats.rows.slice(0,5)).map(({topic,subject,total,open}) =>
      <button className="block w-full rounded-xl px-2 py-2 text-left hover:bg-raised" key={topic.id}
        onClick={() => select({ examType: subject.exam, subjectId: subject.id, topicId: topic.id })}>
        <span className="flex items-center justify-between gap-2 text-sm font-semibold">
          <span className="min-w-0 break-words">{topic.name}</span>
          <span className="shrink-0 tabular-nums">{total} yanlış</span>
        </span>
        <span className="flex justify-between text-xs text-muted"><span>{subject.exam} {subject.name}</span>
          <span>{open ? open + ' çözülmedi' : 'Tümü çözüldü'}</span></span>
        <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-raised">
          <span className="block h-full rounded-full bg-[var(--accent)]" style={{width: 100*total/stats.rows[0].total+'%'}} />
        </span>
      </button>)}
    {stats.rows.length > 5 && <button className="min-h-11 text-sm font-semibold" aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}>{expanded ? 'İlk 5 konuyu göster' : 'Tüm konuları göster ('+stats.rows.length+')'}</button>}
    {stats.missing > 0 && <p className="text-xs text-muted">{stats.missing} fotoğrafta geçerli konu etiketi yok. Konu ekleyince sıralamaya girer.</p>}
  </Card>;
}
