// The "For you" feed: an endless run of full-screen cards cut from every lesson, plus what you've
// seen, liked and saved there. No DOM in this file, so tests can run it.
//
// The feed shows each lesson as short runs of consecutive cards, rotating through the topics, so it
// varies like a social feed but each run still reads in order. A lesson's first run opens with a
// cover card; its last run ends with a "take the quiz" card. Due review questions are mixed in.
// When everything has been seen, the lessons seen longest ago come around again, so it never ends.

/** Every card a lesson offers the feed, in lesson order. Checks become one card per question. */
export function lessonCards(lesson) {
  const out = [];
  for (const s of lesson.sections) {
    if (s.type === 'check') {
      for (const q of s.questions) out.push({ key: `${lesson.id}/${s.id}/${q.id}`, kind: 'question', lessonID: lesson.id, sid: s.id, qid: q.id });
    } else {
      out.push({ key: `${lesson.id}/${s.id}`, kind: 'section', lessonID: lesson.id, sid: s.id });
    }
  }
  return out;
}

export class FeedPlanner {
  /**
   * lessons: [{ id, topic, order, sections }]; topics: [{ id }] in display order
   * seen: { cardKey: dayKey } from FeedStore; isCompleted(lessonID); due: review-card question IDs
   */
  constructor({ lessons, topics, seen = {}, isCompleted = () => false, due = [], seed = 0, runLength = 4, reviewEvery = 2 }) {
    this.seen = seen;
    this.isCompleted = isCompleted;
    this.due = [...due];
    this.runLength = runLength;
    this.reviewEvery = reviewEvery;
    this.cards = new Map(lessons.map(l => [l.id, lessonCards(l)]));
    this.byTopic = topics
      .map(t => lessons.filter(l => l.topic === t.id).sort((a, b) => a.order - b.order))
      .filter(list => list.length);
    this.turn = this.byTopic.length ? Math.abs(seed) % this.byTopic.length : 0;
    this.runs = 0;
    this.shown = new Set();     // card keys handed out this session
    this.recycled = new Set();  // lessons coming around again: their old "seen" marks are ignored
  }

  isSeen(card) {
    return this.shown.has(card.key) || (card.key in this.seen && !this.recycled.has(card.lessonID));
  }
  remaining(lesson) { return this.cards.get(lesson.id).filter(c => !this.isSeen(c)); }
  started(lesson) { return this.cards.get(lesson.id).some(c => this.isSeen(c)); }

  /** Most recent day any card of this lesson was seen (0 if never). */
  lastSeen(lesson) { return Math.max(0, ...this.cards.get(lesson.id).map(c => this.seen[c.key] ?? 0)); }

  pickLesson(list) {
    const open = list.filter(l => this.remaining(l).length);
    if (open.length) {
      // Finish what the feed started, then new lessons, then ones you've completed.
      const rank = l => (this.started(l) ? 0 : this.isCompleted(l.id) ? 2 : 1);
      return open.slice().sort((a, b) => rank(a) - rank(b) || a.order - b.order)[0];
    }
    // Everything in this topic has been seen: bring back the one seen longest ago.
    const oldest = list.slice().sort((a, b) => this.lastSeen(a) - this.lastSeen(b) || a.order - b.order)[0];
    this.recycled.add(oldest.id);
    for (const c of this.cards.get(oldest.id)) this.shown.delete(c.key);
    return oldest;
  }

  /** The next run of cards (never empty while there are lessons). */
  next() {
    if (!this.byTopic.length) return [];
    const list = this.byTopic[this.turn % this.byTopic.length];
    this.turn += 1;
    const lesson = this.pickLesson(list);
    const all = this.cards.get(lesson.id);
    const fresh = !this.started(lesson);
    const run = this.remaining(lesson).slice(0, this.runLength);
    const out = [];
    if (fresh) out.push({ key: `${lesson.id}/cover`, kind: 'cover', lessonID: lesson.id });
    for (const c of run) { this.shown.add(c.key); out.push(c); }
    if (run.at(-1) === all.at(-1)) out.push({ key: `${lesson.id}/finish`, kind: 'finish', lessonID: lesson.id });
    this.runs += 1;
    if (this.runs % this.reviewEvery === 0 && this.due.length) {
      const qid = this.due.shift();
      out.push({ key: `review/${qid}`, kind: 'review', questionID: qid });
    }
    return out;
  }
}

/** What you've seen, liked and saved in the feed, saved on this device next to your progress. */
export class FeedStore {
  constructor({ load = () => null, save = () => {}, today = () => 0 } = {}) {
    this.saveFn = save;
    this.todayFn = today;
    const s = load() ?? {};
    this.state = { seen: s.seen ?? {}, liked: s.liked ?? {}, saved: s.saved ?? {}, days: s.days ?? {} };
  }
  commit() { this.saveFn(this.state); }

  /** Marks a card seen today. Returns true if it's new for today (it then counts toward today's cards). */
  markSeen(key) {
    const today = this.todayFn();
    if (this.state.seen[key] === today) return false;
    this.state.seen[key] = today;
    this.state.days[today] = (this.state.days[today] ?? 0) + 1;
    const days = Object.keys(this.state.days).map(Number).sort((a, b) => a - b);
    for (const d of days.slice(0, Math.max(0, days.length - 60))) delete this.state.days[d];
    this.commit();
    return true;
  }
  get seen() { return this.state.seen; }
  todayCount() { return this.state.days[this.todayFn()] ?? 0; }

  isLiked(key) { return key in this.state.liked; }
  isSaved(key) { return key in this.state.saved; }
  /** Like or unlike. `on` forces a state (double-tap only ever likes). Returns the new state. */
  toggleLike(key, on = !this.isLiked(key)) { return this.toggle('liked', key, on); }
  toggleSave(key, on = !this.isSaved(key)) { return this.toggle('saved', key, on); }
  toggle(field, key, on) {
    if (on) this.state[field][key] = Date.now(); else delete this.state[field][key];
    this.commit();
    return on;
  }
  /** Saved card keys, newest first. */
  savedKeys() { return Object.entries(this.state.saved).sort((a, b) => b[1] - a[1]).map(([k]) => k); }

  reset() { this.state = { seen: {}, liked: {}, saved: {}, days: {} }; this.commit(); }
}
