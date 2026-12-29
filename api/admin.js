import { createHash, timingSafeEqual } from 'node:crypto';
import { workbookStorage, summarize, XLSX } from '../server/workbook.js';
import { blobAuth, logWorkbookFailure } from '../server/blob-connection.js';

const headers = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' };
const hash = value => createHash('sha256').update(value).digest();
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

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
    if (new URL(request.url).searchParams.get('download') === '1') {
      return new Response(bytes || Buffer.from(await workbook.xlsx.writeBuffer()), {
        headers: { ...headers, 'Content-Type': XLSX, 'Content-Disposition': 'attachment; filename="employee-feedback.xlsx"' },
      });
    }
    const { count, devices } = summarize(workbook);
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
</style></head>
<body><main><h1>Survey administration</h1><p>Sultan Trans employee survey</p>
<div class="metric"><span>Total submissions</span><strong>${count}</strong></div>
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
