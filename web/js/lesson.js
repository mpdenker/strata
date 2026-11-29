// The lesson as swipe cards (S3), the final quiz (S4) and Lesson complete (S5).
import { app, esc, md, icon, topicStyle, goalRing, streakChip, weekDots, downloadReminder } from './ui.js';
import { renderSection, questionCard } from './render/sections.js';
import { hydrate, clearRegistry } from './render/visuals.js';
import { mountReel, actionRow, syncActions, shareLink, toast, swipeHint } from './reel.js';
import { citation, correctChoice, inlineQuestions, globalID } from './content.js';
import { plural } from './text.js';


// MARK: - S3 lesson, as full-screen cards

/** A lesson as one card per section; a check with two questions becomes two cards. */
export function lessonCardList(lesson) {
  const out = [];
  for (const s of lesson.sections) {
    if (s.type === 'check' && s.questions.length > 1) s.questions.forEach(q => out.push({ s: { ...s, questions: [q] }, key: null }));
    else out.push({ s, key: s.type === 'check' ? null : `${lesson.id}/${s.id}` });
  }
  return out;
}

export function lessonScreen(root, lesson, { at = null } = {}) {
  const { lib, progress, feed } = app;
  const topic = lib.topic(lesson.topic);
  const p = progress.openLesson(lesson);
  clearRegistry();

  const items = lessonCardList(lesson);
  const sources = lesson.sources.map(s => `<li id="src-${esc(s.id)}">${esc(citation(s))}${s.url ? ` <a href="${esc(s.url)}" target="_blank" rel="noopener">Open source</a>` : ''}</li>`).join('');
  const cover = `<article class="reel-card cover" data-sid="" aria-label="${esc(lesson.title)}"><div class="card-body">
      <div class="cover-ic">${icon(topic.symbol)}</div>
      <div class="eyebrow">${esc(topic.name)} · ${lesson.minutes} min · ${items.length} cards</div>
      <h1>${md(lesson.title)}</h1>
      <p class="goal">${md(lesson.goal)}</p>
      ${topic.note ? `<p class="note">${icon('info')}<span>${esc(topic.note)}</span></p>` : ''}
    </div>${swipeHint()}</article>`;
  const cards = items.map(({ s, key }) => `<article class="reel-card t-${s.type}" data-sid="${esc(s.id)}"${key ? ` data-key="${esc(key)}"` : ''}>
      <div class="card-body">${renderSection(s, lesson, p.answers)}</div>
      ${key ? actionRow(key, feed) : ''}</article>`).join('');
  const end = `<article class="reel-card t-sources" data-sid="#sources"><div class="card-body">
      <section class="sources" aria-labelledby="sources-h"><h2 id="sources-h">Sources</h2><ol>${sources}</ol>
      ${lesson.factCheck ? `<p class="factcheck">Fact-checked ${esc(lesson.factCheck.checkedOn)}. ${esc(lesson.factCheck.notes)}</p>` : ''}</section>
    </div></article>
    <article class="reel-card t-end" data-sid="#end"><div class="card-body lesson-end">
      ${icon('sparkles', { cls: 'end-ic' })}
      <h2>That's the whole lesson</h2>
      <p>Five questions to lock it in. They join your review deck, and finishing counts toward today's goal.</p>
      <a class="btn topic block" href="#/lesson/${esc(lesson.id)}/quiz">Take the final quiz ${icon('arrowRight')}</a>
    </div></article>`;
  const total = items.length + 3;

  root.innerHTML = `<div class="lesson-screen topic-scope" style="${topicStyle(topic)}">
    <header class="reel-top">
      <a class="icon-btn" href="${esc(app.returnTo ?? '#/')}" aria-label="Close lesson">${icon('close')}</a>
      <div class="segs" role="progressbar" aria-label="Lesson progress" aria-valuemin="1" aria-valuemax="${total}" aria-valuenow="1">${'<i></i>'.repeat(total)}</div>
      <span class="left" aria-hidden="true">1/${total}</span>
    </header>
    <main class="reel" tabindex="-1">${cover}${cards}${end}</main>
    <div class="resume-pill hide" role="status"><span>Resumed where you left off</span><button type="button" data-start-over>Start over</button></div>
  </div>`;

  const screen = root.firstElementChild;
  const reel = screen.querySelector('.reel');
  const segs = [...screen.querySelectorAll('.segs i')];
  const bar = screen.querySelector('.segs');
  const left = screen.querySelector('.left');
  hydrate(reel);

  let active = 0;
  const save = () => {
    const card = reel.children[active];
    const sid = card?.dataset.sid || null;
    progress.saveResume(lesson.id, { anchorSectionID: sid, anchorFraction: 0, progress: total > 1 ? active / (total - 1) : 1 });
  };
  const ctl = mountReel(reel, {
    onActive(card, i) {
      active = i;
      segs.forEach((s, j) => s.classList.toggle('on', j <= i));
      bar.setAttribute('aria-valuenow', i + 1);
      left.textContent = `${i + 1}/${total}`;
      save();
    },
    onLike(card) { feed.toggleLike(card.dataset.key, true); syncActions(card, feed); },
  });
  const onHide = () => { if (document.visibilityState === 'hidden') save(); };
  document.addEventListener('visibilitychange', onHide);

  // Inline checks, likes, saves, shares
  reel.addEventListener('click', e => {
    const act = e.target.closest('[data-act]');
    if (act) {
      const card = act.closest('.reel-card');
      const key = card.dataset.key;
      if (act.dataset.act === 'like') feed.toggleLike(key);
      if (act.dataset.act === 'save') { if (feed.toggleSave(key)) toast('Saved to You'); }
      if (act.dataset.act === 'share') shareLink(`${location.origin}${location.pathname}#/lesson/${lesson.id}/at/${card.dataset.sid}`, plainTitle(lesson));
      syncActions(card, feed);
      return;
    }
    const btn = e.target.closest('.choice');
    const qc = btn?.closest('.qcard');
    if (!btn || !qc || btn.getAttribute('aria-disabled') === 'true') return;
    const localID = qc.dataset.local;
    const q = lesson.sections.flatMap(s => s.questions ?? []).find(x => x.id === localID);
    const choice = btn.dataset.choice;
    progress.answer({ lessonID: lesson.id, questionID: qc.dataset.q, localID, choice, correct: choice === correctChoice(q), context: 'inline' });
    qc.outerHTML = questionCard(q, qc.dataset.q, { picked: choice, context: 'inline', localID });
    reel.querySelector(`.qcard[data-q="${CSS.escape(qc.dataset.q)}"] .choice[data-choice="${CSS.escape(choice)}"]`)?.focus();
  });

  // Start at a linked card, or where you left off.
  const pill = screen.querySelector('.resume-pill');
  const want = at ?? p.anchorSectionID;
  const startIndex = want ? [...reel.children].findIndex(c => c.dataset.sid === want) : 0;
  requestAnimationFrame(() => {
    ctl.go(Math.max(0, startIndex), { instant: true });
    reel.focus({ preventScroll: true });
  });
  if (!at && startIndex > 0) {
    pill.classList.remove('hide');
    const t = setTimeout(() => pill.classList.add('hide'), 4000);
    pill.addEventListener('click', () => clearTimeout(t), { once: true });
  }
  pill.querySelector('[data-start-over]').addEventListener('click', () => {
    progress.startOver(lesson.id);
    pill.classList.add('hide');
    app.rerender();
  });

  return () => {
    save();
    ctl.destroy();
    document.removeEventListener('visibilitychange', onHide);
  };
}

const plainTitle = lesson => lesson.title.replace(/[*_`]/g, '');

// MARK: - S4 final quiz

export function quizScreen(root, lesson) {
  const { lib, progress } = app;
  const topic = lib.topic(lesson.topic);
  const qs = lesson.finalQuiz;
  let index = 0, score = 0, picked = null;

  const draw = () => {
    const q = qs[index];
    const gid = globalID(lesson.id, q.id);
    root.innerHTML = `<div class="topic-scope" style="${topicStyle(topic)}">
      <header class="topbar">
        <a class="icon-btn" href="#/lesson/${esc(lesson.id)}" aria-label="Back to the lesson">${icon('chevronLeft')}</a>
        <div class="dots" style="flex:1" role="img" aria-label="Question ${index + 1} of ${qs.length}">${qs.map((_, i) => `<i class="${i < index ? 'done' : i === index ? 'now' : ''}"></i>`).join('')}</div>
        <span class="left">${index + 1} / ${qs.length}</span>
      </header>
      <main class="quiz">
        <div class="eyebrow">Final quiz · ${md(lesson.title)}</div>
        <div style="margin-top:14px">${questionCard(q, gid, { picked, context: 'final', headingLevel: 1 })}</div>
        <div class="quiz-foot">${picked !== null
          ? `<button class="btn topic block" type="button" data-next>${index + 1 < qs.length ? 'Next question' : 'See results'} ${icon('arrowRight')}</button>` : ''}</div>
      </main></div>`;
    scrollTo(0, 0);
    root.querySelector(picked !== null ? '[data-next]' : 'h1')?.focus?.({ preventScroll: true });
  };

  root.addEventListener('click', onClick);
  function onClick(e) {
    const q = qs[index];
    const btn = e.target.closest('.choice');
    if (btn && picked === null) {
      picked = btn.dataset.choice;
      const correct = picked === correctChoice(q);
      if (correct) score += 1;
      progress.answer({ lessonID: lesson.id, questionID: globalID(lesson.id, q.id), localID: q.id, choice: picked, correct, context: 'final' });
      draw();
      return;
    }
    if (e.target.closest('[data-next]')) {
      if (index + 1 < qs.length) { index += 1; picked = null; draw(); return; }
      const result = progress.completeLesson(lesson, { score, inlineQuestionIDs: inlineQuestions(lesson) });
      app.lastResult = { lessonID: lesson.id, score, total: qs.length, ...result };
      app.go(`#/lesson/${lesson.id}/done`);
    }
  }
  draw();
  return () => root.removeEventListener('click', onClick);
}

// MARK: - S5 lesson complete

export function completeScreen(root, lesson) {
  const { lib, progress } = app;
  const topic = lib.topic(lesson.topic);
  const r = app.lastResult?.lessonID === lesson.id ? app.lastResult : null;
  const pl = progress.lesson(lesson.id);
  const score = r?.score ?? pl.lastScore ?? 0;
  const today = progress.today();
  const streak = progress.streak();
  const next = lib.nextInTopic(lesson);
  const offerReminder = !progress.flag('reminderOffered');

  root.innerHTML = `<main class="complete topic-scope" style="${topicStyle(topic)}">
    <svg class="big-check" viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="48" cy="48" r="42" pathLength="1"/><path d="M30 50l12 12 24-26" pathLength="1"/></svg>
    <div><div class="eyebrow" style="justify-content:center">${icon(topic.symbol)}${esc(topic.name)}</div>
      <h1 tabindex="-1">${md(lesson.title)}</h1></div>
    <div><div class="score">${score}/${lesson.finalQuiz.length}</div><p class="muted">on the final quiz</p></div>
    ${r ? `<p><strong>+${plural(r.added, 'card')}</strong> added to your review deck</p>` : ''}
    <div class="card" style="width:100%">
      <div class="row spread">
        <div class="row">${goalRing(today.lessonsCompleted, today.goal)}<div style="text-align:left">
          <strong>${today.goalMet ? 'Daily goal met' : `${today.lessonsCompleted} of ${today.goal} today`}</strong>
          <div class="muted small">${today.goalMet ? 'See you tomorrow.' : `${today.goal - today.lessonsCompleted} more to meet today's goal.`}</div></div></div>
        ${streakChip(streak)}
      </div>
      <div style="margin-top:16px">${weekDots(streak, today.day, progress.clock.firstDay())}</div>
      <p class="muted small" style="margin-top:10px">${streak.freezeAvailableThisWeek ? 'Your weekly freeze is ready: one missed day this week won\'t break your streak.' : 'This week\'s freeze is used.'}</p>
    </div>
    ${offerReminder ? `<div class="card" style="width:100%;text-align:left" data-reminder-offer>
      <div class="row" style="align-items:flex-start">${icon('bell')}<div><strong>Want a daily reminder?</strong>
      <p class="muted small" style="margin-top:4px">Adds a repeating event at ${String(progress.settings.reminderHour).padStart(2, '0')}:${String(progress.settings.reminderMinute).padStart(2, '0')} to your calendar. You can change the time in You.</p></div></div>
      <div class="row" style="margin-top:12px"><button class="btn" type="button" data-add-reminder>Add to calendar</button><button class="btn quiet" type="button" data-no-reminder>Not now</button></div></div>` : ''}
    <div class="full-actions">
      ${next ? `<a class="btn topic block" href="#/lesson/${esc(next.id)}">Next: ${md(next.title)}</a>` : ''}
      <a class="btn quiet block" href="${esc(app.returnTo ?? '#/')}">Done</a>
    </div></main>`;
  root.querySelector('h1')?.focus({ preventScroll: true });
  scrollTo(0, 0);
  const offer = root.querySelector('[data-reminder-offer]');
  offer?.addEventListener('click', e => {
    if (e.target.closest('[data-add-reminder]')) downloadReminder(progress.settings);
    if (e.target.closest('[data-add-reminder],[data-no-reminder]')) { progress.setFlag('reminderOffered'); offer.remove(); }
  });
}
