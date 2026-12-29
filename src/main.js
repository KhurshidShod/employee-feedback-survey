import { LONG_ANSWER_LIMIT, questions, sections } from './questions.js';
import './styles.css';
import { SURVEY_ROUND } from './survey-round.js';

const key = 'employee-feedback-v' + SURVEY_ROUND;
const draftKey = key + '-draft';
const receiptKey = key + '-receipt';
const root = document.getElementById('root');
const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char]
  );

function readStorage(store, name) {
  try {
    return JSON.parse(window[store].getItem(name) || 'null');
  } catch {
    return null;
  }
}

function saveStorage(store, name, value) {
  try {
    window[store].setItem(name, JSON.stringify(value));
  } catch {
    /* The form works without browser storage. */
  }
}

const draft = readStorage('sessionStorage', draftKey);
const answers = draft?.answers ?? {};
let requestId = draft?.requestId ?? '';
let done = Boolean(readStorage('localStorage', receiptKey));
let step = -1;
let busy = false;

const answeredCount = () =>
  questions.filter((question) => Boolean(answers[question.id]?.trim())).length;

root.innerHTML = `
  <div class="shell">
    <header class="topbar">
      <div class="wordmark"><span class="brand-mark" aria-hidden="true">↗</span> Sultan Trans</div>
    </header>
    <main class="layout">
      <aside class="outline" aria-label="Survey sections">
        <p class="small-title">Survey sections</p>
        <ol></ol>
      </aside>
      <div id="survey-content"></div>
    </main>
  </div>`;
const outline = root.querySelector('.outline ol');
const content = root.querySelector('#survey-content');

function renderQuestion(question) {
  const answer = answers[question.id] ?? '';
  const name = 'question-' + question.id;
  const field = question.options
    ? `<div class="options">${question.options
        .map(
          (option) => `
      <label class="option">
        <input type="radio" name="${name}" value="${escapeHtml(option)}" data-question="${question.id}" required ${option === answer ? 'checked' : ''}>
        <span>${escapeHtml(option)}</span>
      </label>`
        )
        .join('')}</div>`
    : `<textarea aria-label="${escapeHtml(question.text)}" name="${name}" data-question="${question.id}"
        maxlength="${LONG_ANSWER_LIMIT}" rows="4" placeholder="Write your response">${escapeHtml(answer)}</textarea>
      <div class="answer-meta"><span>Optional</span><span data-counter="${question.id}">${answer.length} / ${LONG_ANSWER_LIMIT}</span></div>`;
  return `<fieldset>
    <legend><span class="question-number">${question.id}.</span> ${escapeHtml(question.text)}</legend>
    ${field}
  </fieldset>`;
}

function render(focusHeading = false) {
  outline.innerHTML = sections
    .map((section, index) => {
      const active = !done && step === index;
      const complete = done || index < step;
      return `<li class="${active ? 'current' : complete ? 'complete' : ''}" ${active ? 'aria-current="step"' : ''}>
      <span class="step-dot" aria-hidden="true">${complete ? '✓' : index + 1}</span>
      ${escapeHtml(section.title)}
    </li>`;
    })
    .join('');

  if (done) {
    content.innerHTML = `<section class="panel intro">
      <div class="done-mark" aria-hidden="true">✓</div>
      <h1 tabindex="-1">Thank you for your feedback.</h1>
      <p>Your response has been recorded.</p>
    </section>`;
  } else if (step < 0) {
    content.innerHTML = `<section class="panel intro">
      <span class="eyebrow">${questions.length} questions · ${sections.length} sections</span>
      <h1 tabindex="-1">Employee Satisfaction Survey</h1>
      <p>Share your experience with management, your role, and company policies.</p>

      <button type="button" class="primary" data-action="start">${answeredCount() ? 'Continue survey' : 'Start survey'} <span aria-hidden="true">→</span></button>
    </section>`;
  } else {
    const section = sections[step];
    content.innerHTML = `<form class="panel survey">
      <header class="section-header">
        <div class="section-meta">
          <span>Section ${step + 1} of ${sections.length}</span>
          <span id="answered-count">${answeredCount()} of ${questions.length} answered</span>
        </div>
        <progress aria-label="Questions answered" value="${answeredCount()}" max="${questions.length}"></progress>
        <h1 tabindex="-1">${escapeHtml(section.title)}</h1>
      </header>
      <div class="questions">${section.questions.map(renderQuestion).join('')}</div>
      <p id="survey-error" class="error" role="alert" hidden></p>
      <footer class="form-actions">
        <button type="button" class="secondary" data-action="back"><span aria-hidden="true">←</span> Back</button>
        <button type="submit" class="primary">
          <span id="next-label">${step === sections.length - 1 ? 'Submit feedback' : 'Continue'}</span>
          <span aria-hidden="true">→</span>
        </button>
      </footer>
    </form>`;
  }
  if (focusHeading) {
    content.querySelector('h1').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

function persistDraft() {
  if (!requestId) requestId = crypto.randomUUID();
  saveStorage('sessionStorage', draftKey, { answers, requestId });
}

function showError(message) {
  const error = content.querySelector('#survey-error');
  error.textContent = message;
  error.hidden = !message;
}

async function browserDetails() {
  if (/\biPhone\b/i.test(navigator.userAgent)) return {};
  const client = navigator.userAgentData;
  if (!client?.getHighEntropyValues) return {};
  return Promise.race([
    client
      .getHighEntropyValues(['model', 'platformVersion', 'formFactors'])
      .then((hints) => ({
        model: hints.model,
        platformVersion: hints.platformVersion,
        forms: hints.formFactors,
      }))
      .catch(() => ({})),
    new Promise((resolve) => setTimeout(() => resolve({}), 400)),
  ]);
}

content.addEventListener('click', (event) => {
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (!action || busy) return;
  step = action === 'start' ? 0 : step - 1;
  render(true);
});

content.addEventListener('input', (event) => {
  const field = event.target;
  const question = field.dataset.question;
  if (!question || (field.type === 'radio' && !field.checked)) return;
  answers[question] = field.value;
  persistDraft();

  const answered = answeredCount();
  content.querySelector('#answered-count').textContent =
    answered + ' of ' + questions.length + ' answered';
  content.querySelector('progress').value = answered;
  const counter = content.querySelector('[data-counter="' + question + '"]');
  if (counter)
    counter.textContent = field.value.length + ' / ' + LONG_ANSWER_LIMIT;
  showError('');
});

content.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy) return;
  const form = event.target;
  if (!form.reportValidity()) return;
  if (step < sections.length - 1) {
    step += 1;
    render(true);
    return;
  }

  busy = true;
  showError('');
  const controls = form.querySelectorAll('input, textarea, button');
  const nextLabel = content.querySelector('#next-label');
  controls.forEach((control) => {
    control.disabled = true;
  });
  nextLabel.textContent = 'Saving…';
  try {
    persistDraft();
    const response = await fetch('/api/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        round: SURVEY_ROUND,
        requestId,
        answers,
        device: await browserDetails(),
      }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok !== true) {
      throw new Error(
        result.error || 'Your response could not be saved. Please try again.'
      );
    }
    saveStorage('localStorage', receiptKey, true);
    try {
      sessionStorage.removeItem(draftKey);
    } catch {
      /* Storage may be disabled. */
    }
    done = true;
    render(true);
  } catch (failure) {
    showError(failure.message);
    controls.forEach((control) => {
      control.disabled = false;
    });
    nextLabel.textContent = 'Submit feedback';
  } finally {
    busy = false;
  }
});

render();
