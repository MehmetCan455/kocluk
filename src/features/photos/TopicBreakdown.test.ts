import { expect, test } from 'vitest';
import { rankTopics } from './TopicBreakdown';

test('counts photos per topic and separates missing, deleted and mismatched tags', () => {
  const topics = ['a','b','c'].map(id => ({
    id, name:id, subjectId:'s', order:1, isCustom:false, createdAt:'2027-01-01',
    deletedAt: id === 'c' ? '2027-01-01' : undefined,
  }));
  const photos = ['a','b','b','c',undefined,'a'].map((topicId,i) =>
    ({subjectId:i === 5 ? 'other' : 's', topicId, mastered:i === 2}));
  const result = rankTopics(photos,topics,[{id:'s',seedKey:'tyt-turkce',slug:'turkce',exam:'TYT',name:'Türkçe',icon:'',order:0}]);
  expect(result.missing).toBe(3);
  expect(result.rows.map(r => [r.topic.id,r.total,r.open])).toEqual([['b',2,1],['a',1,1]]);
});
