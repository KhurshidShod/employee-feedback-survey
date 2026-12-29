import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LONG_ANSWER_LIMIT, sections } from './questions.js';
import './styles.css';
import { SURVEY_ROUND } from './survey-round.js';

const DRAFT = 'employee-feedback-v' + SURVEY_ROUND + '-draft';
const RECEIPT = 'employee-feedback-v' + SURVEY_ROUND + '-receipt';

function readStorage(store, key) {
  try {
    return JSON.parse(window[store].getItem(key) || 'null');
  } catch {
    return null;
  }
}

function saveStorage(store, key, value) {
  try {
    window[store].setItem(key, JSON.stringify(value));
  } catch {
    /* The form remains usable with browser storage disabled. */
  }
}

async function browserDetails() {
  const ua = navigator.userAgentData;
  if (!ua?.getHighEntropyValues) return {};
  return Promise.race([
    ua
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

function App() {
  const [draft] = useState(() => readStorage('sessionStorage', DRAFT));
  const [done, setDone] = useState(() =>
    Boolean(readStorage('localStorage', RECEIPT))
  );
  const [step, setStep] = useState(-1);
  const [answers, setAnswers] = useState(draft?.answers ?? {});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(draft?.requestId ?? '');
  const heading = useRef(null);
  const submitting = useRef(false);
  const section = sections[step];
  const answered = Object.values(answers).filter((answer) =>
    answer.trim()
  ).length;

  useEffect(() => {
    if (step >= 0 || done) {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, [step, done]);

  function update(id, answer) {
    const next = { ...answers, [id]: answer };
    setAnswers(next);
    if (!requestId.current) requestId.current = crypto.randomUUID();
    saveStorage('sessionStorage', DRAFT, {
      answers: next,
      requestId: requestId.current,
    });
    setError('');
  }

  async function next(event) {
    event.preventDefault();
    if (submitting.current) return;
    if (step < sections.length - 1) {
      setStep(step + 1);
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      if (!requestId.current) requestId.current = crypto.randomUUID();
      saveStorage('sessionStorage', DRAFT, {
        answers,
        requestId: requestId.current,
      });
      const response = await fetch('/api/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          round: SURVEY_ROUND,
          requestId: requestId.current,
          answers,
          device: await browserDetails(),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(
          result.error || 'Your response could not be saved. Please try again.'
        );
      saveStorage('localStorage', RECEIPT, true);
      try {
        sessionStorage.removeItem(DRAFT);
      } catch {
        /* Storage may be disabled. */
      }
      setDone(true);
    } catch (failure) {
      setError(failure.message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="wordmark">
          <span className="brand-mark" aria-hidden="true">
            ↗
          </span>{' '}
          Prime Termez Logistics
        </div>
      </header>
      <main className="layout">
        <aside className="outline" aria-label="Survey sections">
          <p className="small-title">Survey sections</p>
          <ol>
            {sections.map((item, i) => (
              <li
                className={
                  step === i && !done
                    ? 'current'
                    : i < step || done
                      ? 'complete'
                      : ''
                }
                key={item.title}
                aria-current={step === i && !done ? 'step' : undefined}
              >
                <span className="step-dot" aria-hidden="true">
                  {i < step || done ? '✓' : i + 1}
                </span>
                {item.title}
              </li>
            ))}
          </ol>
        </aside>
        {done ? (
          <section className="panel intro">
            <div className="done-mark" aria-hidden="true">
              ✓
            </div>
            <h1 tabIndex={-1} ref={heading}>
              Thank you for your feedback.
            </h1>
            <p>Your response has been recorded.</p>
          </section>
        ) : step < 0 ? (
          <section className="panel intro">
            <span className="eyebrow">15 questions · 5 sections</span>
            <h1 tabIndex={-1} ref={heading}>
              Employee Satisfaction Survey
            </h1>
            <p>
              Share your experience with management, your role, and company
              policies.
            </p>
          </section>
        ) : (
          <form className="panel survey" onSubmit={next}>
            <header className="section-header">
              <div className="section-meta">
                <span>
                  Section {step + 1} of {sections.length}
                </span>
                <span>{answered} of 15 answered</span>
              </div>
              <progress
                aria-label="Questions answered"
                value={answered}
                max={15}
              />
              <h1 tabIndex={-1} ref={heading}>
                {section.title}
              </h1>
            </header>
            <div className="questions">
              {section.questions.map((question) => (
                <fieldset key={question.id}>
                  <legend>
                    <span className="question-number">{question.id}.</span>{' '}
                    {question.text}
                  </legend>
                  {question.options ? (
                    <div className="options">
                      {question.options.map((option) => (
                        <label className="option" key={option}>
                          <input
                            name={'question-' + question.id}
                            type="radio"
                            required
                            disabled={busy}
                            checked={answers[question.id] === option}
                            onChange={() => update(question.id, option)}
                          />
                          <span>{option}</span>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <>
                      <textarea
                        aria-label={question.text}
                        maxLength={LONG_ANSWER_LIMIT}
                        rows={4}
                        placeholder="Write your response"
                        value={answers[question.id] ?? ''}
                        disabled={busy}
                        onChange={(event) =>
                          update(question.id, event.target.value)
                        }
                      />
                      <div className="answer-meta">
                        <span>Optional</span>
                        <span>
                          {(answers[question.id] ?? '').length} /{' '}
                          {LONG_ANSWER_LIMIT}
                        </span>
                      </div>
                    </>
                  )}
                </fieldset>
              ))}
            </div>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <footer className="form-actions">
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => {
                  setStep(step - 1);
                  setError('');
                }}
              >
                <span aria-hidden="true">←</span> Back
              </button>
              <button type="submit" className="primary" disabled={busy}>
                {busy
                  ? 'Saving…'
                  : step === sections.length - 1
                    ? 'Submit feedback'
                    : 'Continue'}{' '}
                <span aria-hidden="true">→</span>
              </button>
            </footer>
          </form>
        )}
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
