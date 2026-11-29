// The "For you" feed: which cards come next, and what it remembers.
import { test, eq, ok } from './harness.js';
import { FeedPlanner, FeedStore, lessonCards } from '../js/logic/feed.js';
import { Progress } from '../js/logic/progress.js';

const sec = (id, type = 'textVisual') => ({ id, type });
const chk = (id, ...qs) => ({ id, type: 'check', questions: qs.map(q => ({ id: q })) });
const lesson = (id, topic, order, n = 6) => ({
  id, topic, order,
  sections: [sec('hook', 'hook'), ...Array.from({ length: n - 3 }, (_, i) => sec(`s${i + 1}`)), chk('check-1', 'q1', 'q2'), sec('recap', 'recap')],
});
const topics = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
const lessons = [lesson('a1', 'a', 1), lesson('a2', 'a', 2), lesson('b1', 'b', 1), lesson('c1', 'c', 1)];
const kinds = run => run.map(c => c.kind);

test('feed: a check with two questions becomes two cards, in lesson order', () => {
  const cards = lessonCards(lesson('x', 'a', 1));
  eq(cards.map(c => c.key), ['x/hook', 'x/s1', 'x/s2', 'x/s3', 'x/check-1/q1', 'x/check-1/q2', 'x/recap']);
  eq(cards[4].kind, 'question');
});

test('feed: runs rotate through topics; a lesson starts with its cover card', () => {
  const p = new FeedPlanner({ lessons, topics, runLength: 3, reviewEvery: 99 });
  const runs = [p.next(), p.next(), p.next()];
  eq(runs.map(r => r[0].lessonID), ['a1', 'b1', 'c1']);
  eq(kinds(runs[0]), ['cover', 'section', 'section', 'section']);
  eq(runs[0].slice(1).map(c => c.sid), ['hook', 's1', 's2']);
});

test('feed: a lesson picks up where it left off and ends with the quiz card', () => {
  const p = new FeedPlanner({ lessons, topics, runLength: 4, reviewEvery: 99 });
  const first = p.next();           // a1: cover + 4 cards
  p.next(); p.next();               // b1, c1
  const second = p.next();          // back to topic a: a1 continues, no second cover
  eq(first.at(-1).sid, 's3');
  eq(second.map(c => c.key), ['a1/check-1/q1', 'a1/check-1/q2', 'a1/recap', 'a1/finish']);
});

test('feed: cards seen before are skipped, and a half-seen lesson comes first', () => {
  const seen = { 'a2/hook': 20261120, 'a2/s1': 20261120 };
  const p = new FeedPlanner({ lessons, topics, seen, runLength: 2, reviewEvery: 99 });
  const run = p.next();
  eq(run.map(c => c.key), ['a2/s2', 'a2/s3'], 'a2 was started, so it beats a1; no cover');
});

test('feed: completed lessons come after new ones', () => {
  const p = new FeedPlanner({ lessons, topics, isCompleted: id => id === 'a1', runLength: 1, reviewEvery: 99 });
  eq(p.next()[1].lessonID, 'a2');
});

test('feed: due review questions are mixed in every few runs', () => {
  const p = new FeedPlanner({ lessons, topics, due: ['b1.q1', 'c1.q2'], runLength: 2, reviewEvery: 2 });
  ok(!p.next().some(c => c.kind === 'review'));
  eq(p.next().at(-1), { key: 'review/b1.q1', kind: 'review', questionID: 'b1.q1' });
  ok(!p.next().some(c => c.kind === 'review'));
  eq(p.next().at(-1).questionID, 'c1.q2');
});

test('feed: never runs out; when all is seen, the lesson seen longest ago comes back', () => {
  const seen = {};
  for (const l of lessons) for (const c of lessonCards(l)) seen[c.key] = l.id === 'a2' ? 20261101 : 20261120;
  const p = new FeedPlanner({ lessons, topics, seen, runLength: 3, reviewEvery: 99 });
  const run = p.next();
  eq(run[0].kind, 'cover', 'it starts over from the top');
  eq(run[1].key, 'a2/hook');
  for (let i = 0; i < 50; i++) ok(p.next().length > 0, `run ${i} was empty`);
});

test('feed store: counts each card once per day, keeps likes and saves', () => {
  let day = 20261128, saved = null;
  const store = new FeedStore({ save: s => { saved = JSON.parse(JSON.stringify(s)); }, today: () => day });
  ok(store.markSeen('a1/hook'));
  ok(!store.markSeen('a1/hook'), 'same card, same day');
  store.markSeen('a1/s1');
  eq(store.todayCount(), 2);
  day = 20261129;
  eq(store.todayCount(), 0, 'a new day starts at zero');
  ok(store.markSeen('a1/hook'), 'seen again on a later day counts again');
  eq(store.toggleLike('a1/s1'), true);
  eq(store.toggleLike('a1/s1', true), true, 'double-tap never unlikes');
  eq(store.toggleLike('a1/s1'), false);
  store.toggleSave('a1/s1');
  const reloaded = new FeedStore({ load: () => saved, today: () => day });
  ok(reloaded.isSaved('a1/s1'));
  eq(reloaded.seen['a1/hook'], 20261129);
  reloaded.reset();
  eq(reloaded.savedKeys(), []);
});

test('feed answers make review cards but leave the lesson\'s own checks unanswered', () => {
  const p = new Progress({ clock: { now: () => 1, today: () => 20261128, offset: () => 0, firstDay: () => 1 } });
  p.answer({ lessonID: 'a1', questionID: 'a1.q1', localID: 'q1', choice: 'x', correct: true, context: 'feed' });
  eq(p.card('a1.q1').box, 2);
  eq(p.lesson('a1').answers, {});
});
