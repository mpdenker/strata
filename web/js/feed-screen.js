// The For you feed (Home): an endless stream of full-screen cards from every lesson. Which cards come
// next is decided in logic/feed.js; this file draws them and handles likes, saves and answers.
import { app, esc, md, icon, topicStyle, streakChip } from './ui.js';
import { renderSection, questionCard } from './render/sections.js';
import { hydrate, clearRegistry } from './render/visuals.js';
import { correctChoice } from './content.js';
import { FeedPlanner, lessonCards } from './logic/feed.js';
import { mountReel, actionRow, syncActions, shareLink, toast, swipeHint } from './reel.js';

const AHEAD = 6; // keep at least this many cards queued below the one you're on

/** The feed survives visits to a lesson or another tab, so you come back to the same card. */
function session() {
  const { lib, progress, feed } = app;
  const day = progress.clock.today();
  if (app.feedSession?.day === day) return app.feedSession;
  const exists = qid => !!lib.question(qid);
  const planner = new FeedPlanner({
    lessons: lib.lessons, topics: lib.topics, seen: feed.seen,
    isCompleted: id => progress.isCompleted(id),
    due: progress.reviewQueue(exists).map(c => c.questionID),
    seed: Math.floor(Math.random() * 1000),
  });
  const s = { day, planner, items: [], index: 0, answers: {} };
  while (s.items.length < 10) s.items.push(...planner.next());
  app.feedSession = s;
  return s;
}

export function feedScreen(root, tabs) {
  const { lib, progress, feed } = app;
  const s = session();
  clearRegistry();

  const streak = progress.streak();
  root.innerHTML = `<div class="feed-screen">
    <header class="feed-top">
      <h1>For you</h1>
      <div class="feed-stats">
        <span class="today-chip" role="img" aria-label="${feed.todayCount()} cards today">${icon('bolt')}<span aria-hidden="true">${feed.todayCount()}</span></span>
        ${streakChip(streak)}
      </div>
    </header>
    <main class="reel feed" tabindex="-1">${s.items.map((it, i) => cardHTML(it, i, s)).join('')}</main>
  </div>${tabs}`;

  const reel = root.querySelector('.reel');
  const count = root.querySelector('.today-chip');
  hydrate(reel);

  function topUp() {
    if (s.items.length - s.index > AHEAD) return;
    const start = s.items.length;
    while (s.items.length - start < 8) s.items.push(...s.planner.next());
    const tmp = document.createElement('div');
    tmp.innerHTML = s.items.slice(start).map((it, j) => cardHTML(it, start + j, s)).join('');
    const added = [...tmp.children];
    reel.append(...added);
    added.forEach(hydrate);
    ctl.observe(added);
  }

  const ctl = mountReel(reel, {
    onActive(card, i) { s.index = i; topUp(); },
    onSeen(card) {
      const item = s.items[Number(card.dataset.i)];
      if (!['section', 'question', 'review'].includes(item?.kind)) return;
      if (feed.markSeen(item.key)) {
        const n = feed.todayCount();
        count.querySelector('span').textContent = n;
        count.setAttribute('aria-label', `${n} cards today`);
        count.classList.remove('bump'); void count.offsetWidth; count.classList.add('bump');
        if ([10, 25, 50, 100].includes(n)) toast(`${n} cards today`);
      }
    },
    onLike(card) { feed.toggleLike(card.dataset.key, true); syncActions(card, feed); },
  });

  reel.addEventListener('click', e => {
    const card = e.target.closest('.reel-card');
    if (!card) return;
    const item = s.items[Number(card.dataset.i)];
    const act = e.target.closest('[data-act]');
    if (act) {
      if (act.dataset.act === 'like') feed.toggleLike(item.key);
      if (act.dataset.act === 'save') { if (feed.toggleSave(item.key)) toast('Saved to You'); }
      if (act.dataset.act === 'share') {
        const l = lib.lesson(item.lessonID);
        shareLink(`${location.origin}${location.pathname}#/lesson/${l.id}/at/${item.sid}`, l.title.replace(/[*_`]/g, ''));
      }
      syncActions(card, feed);
      return;
    }
    const btn = e.target.closest('.choice');
    const qc = btn?.closest('.qcard');
    if (!btn || !qc || btn.getAttribute('aria-disabled') === 'true') return;
    const gid = qc.dataset.q;
    const q = lib.question(gid);
    const choice = btn.dataset.choice;
    const correct = choice === correctChoice(q.question);
    progress.answer({ lessonID: q.lesson.id, questionID: gid, localID: q.question.id, choice, correct,
                      context: item.kind === 'review' ? 'review' : 'feed' });
    s.answers[gid] = choice;
    qc.outerHTML = questionCard(q.question, gid, { picked: choice, context: qc.dataset.context, localID: q.question.id });
    if (correct) { card.classList.remove('celebrate'); void card.offsetWidth; card.classList.add('celebrate'); }
    reel.querySelector(`.qcard[data-q="${CSS.escape(gid)}"] .choice[data-choice="${CSS.escape(choice)}"]`)?.focus();
  });

  requestAnimationFrame(() => { ctl.go(s.index, { instant: true }); reel.focus({ preventScroll: true }); });
  return () => ctl.destroy();
}

// MARK: - Cards

function cardHTML(item, i, s) {
  const { lib, feed } = app;
  if (item.kind === 'review') return reviewCard(item, i, s);
  const lesson = lib.lesson(item.lessonID);
  const topic = lib.topic(lesson.topic);
  const scope = `topic-scope" style="${topicStyle(topic)}`;
  const lessonHref = `#/lesson/${esc(lesson.id)}`;

  if (item.kind === 'cover') {
    return `<article class="reel-card cover ${scope}" data-i="${i}" aria-label="New lesson: ${esc(lesson.title)}"><div class="card-body">
      <div class="cover-ic">${icon(topic.symbol)}</div>
      <div class="eyebrow">${app.progress.isCompleted(lesson.id) ? 'Revisit' : 'New lesson'} · ${esc(topic.name)}</div>
      <h2 class="cover-title">${md(lesson.title)}</h2>
      <p class="goal">${md(lesson.goal)}</p>
      <div class="cover-actions"><a class="btn topic" href="${lessonHref}">Open the full lesson</a>
      <span class="muted small">${lesson.minutes} min · or keep swiping for a preview</span></div>
    </div>${i === 0 ? swipeHint() : ''}</article>`;
  }
  if (item.kind === 'finish') {
    return `<article class="reel-card t-end ${scope}" data-i="${i}"><div class="card-body lesson-end">
      ${icon('sparkles', { cls: 'end-ic' })}
      <div class="eyebrow" style="justify-content:center">${esc(topic.name)}</div>
      <h2>You've seen all of ${md(lesson.title)}</h2>
      <p>Take the five-question quiz to finish it. It counts toward today's goal and your streak.</p>
      <a class="btn topic block" href="${lessonHref}/quiz">Take the quiz ${icon('arrowRight')}</a>
    </div></article>`;
  }

  const all = lessonCards(lesson);
  const n = all.findIndex(c => c.key === item.key) + 1;
  const sec = lesson.sections.find(x => x.id === item.sid);
  const at = `${lessonHref}/at/${esc(item.sid)}`;
  const head = `<a class="post-head" href="${at}" aria-label="${esc(topic.name)}: ${esc(lesson.title.replace(/[*_`]/g, ''))}, card ${n} of ${all.length}. Open in the full lesson.">${icon(topic.symbol)}<span class="post-lesson">${md(lesson.title)}</span><span class="post-n">${n}/${all.length}</span></a>`;
  let body;
  if (item.kind === 'question') {
    const q = sec.questions.find(x => x.id === item.qid);
    const gid = `${lesson.id}.${q.id}`;
    body = renderSection({ ...sec, questions: [q] }, lesson, { [q.id]: s.answers[gid] });
  } else body = renderSection(sec, lesson, {});
  return `<article class="reel-card t-${sec.type} ${scope}" data-i="${i}" data-key="${esc(item.key)}"><div class="card-body">${head}${body}</div>
    ${actionRow(item.key, feed, { extra: `<a class="full-link" href="${at}">Full lesson ${icon('chevronRight')}</a>` })}</article>`;
}

function reviewCard(item, i, s) {
  const q = app.lib.question(item.questionID);
  if (!q) return '';
  const topic = app.lib.topic(q.lesson.topic);
  const card = app.progress.card(item.questionID);
  return `<article class="reel-card t-check topic-scope" style="${topicStyle(topic)}" data-i="${i}"><div class="card-body">
    <div class="check review-check"><div class="eyebrow">${icon('cards')}Review${card ? ` · box ${card.box}` : ''} · ${md(q.lesson.title)}</div>
    ${questionCard(q.question, item.questionID, { picked: s.answers[item.questionID], context: 'review' })}</div>
  </div></article>`;
}
