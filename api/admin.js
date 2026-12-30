import { createHash, timingSafeEqual } from 'node:crypto';
import { workbookStorage, summarize, XLSX } from '../server/workbook.js';
import { blobAuth, logWorkbookFailure } from '../server/blob-connection.js';
import { satisfactionScopes, summarizeSatisfaction } from '../server/satisfaction.js';

const headers = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' };
const hash = value => createHash('sha256').update(value).digest();
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });

function renderSatisfaction(result) {
  let position = 0;
  const stops = [];
  const legend = result.levels.map(({ label, color, count }) => {
    const fraction = result.total ? count / result.total : 0;
    if (count) {
      const start = position;
      position += count;
      stops.push(`${color} ${start / result.total * 100}% ${position / result.total * 100}%`);
    }
    return `<li>
      <span class="legend-label"><span class="swatch" style="background:${color}" aria-hidden="true"></span>${label}</span>
      <span class="legend-value">${count.toLocaleString('en')} <strong>${percent.format(fraction)}</strong></span>
    </li>`;
  }).join('');
  const filters = satisfactionScopes.map(({id, label}) =>
    `<a href="?satisfaction=${id}" ${id === result.scope.id ? 'aria-current="true"' : ''}>${label}</a>`
  ).join('');
  const selection = result.questionCount === 12 ? '12 questions' : `${result.questionCount} questions in this section`;
  return `<section class="satisfaction" aria-labelledby="satisfaction-title">
    <h2 id="satisfaction-title">Employee satisfaction</h2>
    <nav class="scope-picker" aria-label="Satisfaction chart scope">${filters}</nav>
    ${result.total ? `
      <p class="chart-summary"><strong>${result.total.toLocaleString('en')}</strong> scored answers from
        <strong>${result.respondents.toLocaleString('en')}</strong> ${result.respondents === 1 ? 'respondent' : 'respondents'} across ${selection}.</p>
      <div class="chart-grid">
        <div class="pie" style="background:conic-gradient(${stops.join(',')})" aria-hidden="true"></div>
        <ul class="chart-legend" aria-label="Answer counts and percentages">${legend}</ul>
      </div>
      <p class="chart-note">Percentages are based on answers. Optional comments, “Prefer not to answer,” and “I don't have enough information” are excluded.</p>
    ` : '<p class="chart-summary">No scored answers for this selection yet.</p>'}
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
    const satisfaction = summarizeSatisfaction(workbook, params.get('satisfaction'));
    const deviceRows = [...devices].map(([device, total]) =>
      '<li><span>' + escapeHtml(device) + '</span><strong>' + total + '</strong></li>').join('');
    return new Response(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sultan Trans Survey Administration</title>
<style>
body{background:#fff;color:#132b3b;margin:0;padding:28px;font:16px/1.45 system-ui,sans-serif}
main{background:white;border:1px solid #d5e5ee;border-radius:18px;max-width:660px;margin:35px auto;padding:clamp(18px,5vw,42px)}
p{color:#445f71}h1{margin:0;font-size:clamp(26px,5vw,40px);letter-spacing:-.04em}
.metric{border:1px solid #d5e5ee;border-radius:10px;padding:14px;display:flex;justify-content:space-between;gap:10px}
a{display:inline-block;background:#368ABE;color:#061b2b;text-decoration:none;border-radius:8px;padding:11px 15px;font-weight:700;margin-top:18px}
ul{padding:0;list-style:none}li{display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid #d5e5ee}h2{font-size:16px}
.satisfaction{margin-top:26px;padding:18px;border:1px solid #d5e5ee;border-radius:13px;background:#f7fbfe}
.satisfaction h2{margin:0 0 10px;font-size:20px;letter-spacing:-.02em}
.scope-picker{display:flex;flex-wrap:wrap;gap:6px}
.scope-picker a{margin:0;padding:6px 10px;border:1px solid #c9deec;background:#fff;color:#24475d;font-size:13px}
.scope-picker a[aria-current]{background:#e1f1fb;border-color:#368abe;color:#143d56}
a:focus-visible{outline:3px solid #368abe;outline-offset:3px}
.chart-summary,.chart-note{font-size:13px}
.chart-summary{margin:12px 0 14px}
.chart-note{margin:14px 0 0}
.chart-grid{display:grid;grid-template-columns:minmax(130px,200px) minmax(210px,1fr);align-items:center;gap:18px}
.pie{width:100%;max-width:200px;aspect-ratio:1;border-radius:50%;outline:1px solid #132b3b15;justify-self:center}
.chart-legend{margin:0}
.legend-label,.legend-value{display:inline-flex;align-items:center;gap:8px}
.legend-value{color:#445f71;white-space:nowrap;font-variant-numeric:tabular-nums}
.legend-value strong{color:#132b3b;min-width:48px;text-align:right}
.swatch{display:inline-block;flex:none;width:11px;height:11px;border-radius:3px}
@media(max-width:570px){body{padding:12px}main{margin:12px auto}.chart-grid{grid-template-columns:1fr}.pie{max-width:160px}.scope-picker a{padding:5px 8px}}
</style></head>
<body><main><h1>Survey administration</h1><p>Sultan Trans employee survey</p>
<div class="metric"><span>Total submissions</span><strong>${count}</strong></div>
${renderSatisfaction(satisfaction)}
${devices.size ? '<h2>Responses by device type</h2><ul>' + deviceRows + '</ul>' : '<p>No responses have been recorded yet.</p>'}
<a href="?download=1">Download Excel workbook</a></main></body></html>`, {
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
