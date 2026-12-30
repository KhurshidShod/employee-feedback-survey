import { createHash, timingSafeEqual } from 'node:crypto';
import { workbookStorage, summarize, XLSX } from '../server/workbook.js';
import { blobAuth, logWorkbookFailure } from '../server/blob-connection.js';
import { summarizeQuestions } from '../server/satisfaction.js';

const headers = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' };
const hash = value => createHash('sha256').update(value).digest();
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });

function renderQuestionChart(question) {
  let position = 0;
  const stops = [];
  const legend = question.options.map(({ label, color, count }) => {
    const fraction = question.total ? count / question.total : 0;
    if (count) {
      const start = position;
      position += count;
      stops.push(`${color} ${start / question.total * 100}% ${position / question.total * 100}%`);
    }
    return `<li>
      <span class="legend-label"><span class="swatch" style="background:${color}" aria-hidden="true"></span>${escapeHtml(label)}</span>
      <span class="legend-value">${count.toLocaleString('en')} <strong>${question.total ? percent.format(fraction) : '—'}</strong></span>
    </li>`;
  }).join('');

  return `<article class="question-chart" aria-labelledby="question-${question.id}">
    <h3 id="question-${question.id}">${question.id}. ${escapeHtml(question.text)}</h3>
    <div class="chart-grid">
      ${question.total
        ? `<div class="pie" style="background:conic-gradient(${stops.join(',')})" aria-hidden="true"></div>`
        : '<p class="chart-empty">No responses yet.</p>'}
      <ul class="chart-legend" aria-label="Answer counts and percentages">${legend}</ul>
    </div>
    ${question.written ? '<p class="chart-note">The Excel workbook contains the written answers.</p>' : ''}
  </article>`;
}

function renderQuestionResults(groups) {
  return `<section class="satisfaction" aria-labelledby="satisfaction-title">
    <h2 id="satisfaction-title">Results by question</h2>
    <p class="chart-note">Percentages use the submissions counted for each question.</p>
    ${groups.map(group => `<section class="question-group">
      <h3 class="group-title">${escapeHtml(group.title)}</h3>
      <div class="question-grid">${group.questions.map(renderQuestionChart).join('')}</div>
    </section>`).join('')}
  </section>`;
}

export async function admin(request, load = () => workbookStorage(blobAuth(request)).read()) {
  if (request.method !== 'GET') return new Response('Method not allowed.', { status: 405, headers: { ...headers, Allow: 'GET' } });
  const password = process.env.ADMIN_PASSWORD;
  if (!password || password.length < 24) return new Response('Admin access is not configured.', { status: 503, headers });
  const authorization = request.headers.get('authorization') || '';
  const supplied = /^Basic /i.test(authorization) ? Buffer.from(authorization.slice(6), 'base64').toString('utf8') : '';
  if (!timingSafeEqual(hash(supplied), hash('admin:' + password))) {
    return new Response('Administrator sign-in required.', {
      status: 401, headers: { ...headers, 'WWW-Authenticate': 'Basic realm="Sultan Trans", charset="UTF-8"' },
    });
  }

  try {
    const { workbook, bytes } = await load();
    const params = new URL(request.url).searchParams;
    if (params.get('download') === '1') {
      return new Response(bytes || Buffer.from(await workbook.xlsx.writeBuffer()), {
        headers: { ...headers, 'Content-Type': XLSX, 'Content-Disposition': 'attachment; filename="employee-feedback.xlsx"' },
      });
    }
    const { count, devices } = summarize(workbook);
    const results = summarizeQuestions(workbook);
    const deviceRows = [...devices].map(([device, total]) =>
      '<li><span>' + escapeHtml(device) + '</span><strong>' + total + '</strong></li>').join('');
    return new Response(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sultan Trans Survey Administration</title>
<style>
body{background:#fff;color:#132b3b;margin:0;padding:28px;font:16px/1.45 system-ui,sans-serif}
main{background:white;border:1px solid #d5e5ee;border-radius:18px;max-width:1080px;margin:35px auto;padding:clamp(18px,5vw,42px)}
p{color:#445f71}h1{margin:0;font-size:clamp(26px,5vw,40px);letter-spacing:-.04em}
.metric{border:1px solid #d5e5ee;border-radius:10px;padding:14px;display:flex;justify-content:space-between;gap:10px}
a{display:inline-block;background:#368ABE;color:#061b2b;text-decoration:none;border-radius:8px;padding:11px 15px;font-weight:700;margin-top:18px}
ul{padding:0;list-style:none}li{display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid #d5e5ee}h2{font-size:16px}
.satisfaction{margin-top:26px}
.satisfaction h2{margin:0;font-size:23px;letter-spacing:-.02em}
.chart-note,.chart-empty{font-size:13px}
.chart-note{margin:6px 0 0}
.question-group{margin-top:26px}
.group-title{margin:0 0 10px;font-size:17px}
.question-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.question-chart{min-width:0;padding:16px;border:1px solid #d5e5ee;border-radius:12px;background:#f7fbfe}
.question-chart h3{margin:0 0 14px;font-size:15px;line-height:1.4}
.chart-grid{display:grid;grid-template-columns:minmax(68px,130px) minmax(0,1fr);align-items:center;gap:14px}
.pie{width:100%;max-width:130px;aspect-ratio:1;border-radius:50%;outline:1px solid #132b3b15;justify-self:center}
.chart-legend{margin:0;font-size:13px}
.chart-legend li{padding:6px 0}
.legend-label{display:inline-flex;align-items:center;gap:6px}
.legend-value{display:inline-flex;gap:7px;align-items:center;color:#445f71;white-space:nowrap;font-variant-numeric:tabular-nums}
.legend-value strong{color:#132b3b;min-width:44px;text-align:right}
.swatch{display:inline-block;flex:none;width:10px;height:10px;border-radius:3px}
a:focus-visible{outline:3px solid #368abe;outline-offset:3px}
@media(max-width:900px){.question-grid{grid-template-columns:1fr}}
@media(max-width:520px){body{padding:12px}main{margin:12px auto}.chart-grid{grid-template-columns:1fr}.pie{max-width:130px}}
</style></head>
<body><main><h1>Survey administration</h1><p>Sultan Trans employee survey</p>
<div class="metric"><span>Total submissions</span><strong>${count}</strong></div>
<a href="?download=1">Download Excel workbook</a>
${renderQuestionResults(results)}
${devices.size ? '<h2>Responses by device type</h2><ul>' + deviceRows + '</ul>' : '<p>No responses have been recorded yet.</p>'}
</main></body></html>`, {
      headers: {
        ...headers, 'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
      },
    });
  } catch (error) {
    logWorkbookFailure('admin', request, error);
    return new Response('The workbook could not be loaded. Please try again.', { status: 503, headers });
  }
}

export default { fetch: request => admin(request) };
