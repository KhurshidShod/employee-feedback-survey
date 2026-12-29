import { questions, LONG_ANSWER_LIMIT } from '../src/questions.js';
import { readDevice } from '../server/device.js';
import { saveResponse } from '../server/workbook.js';

const maxBody = 65536;
const json = (body, status = 200, headers = {}) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

export async function submit(request, save = saveResponse) {
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405, { Allow: 'POST' });
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return json({ error: 'Invalid request origin.' }, 403);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) {
    return json({ error: 'Expected JSON.' }, 415);
  }
  if (Number(request.headers.get('content-length')) > maxBody) return json({ error: 'Response is too long.' }, 413);
  let body;
  try {
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > maxBody) return json({ error: 'Response is too long.' }, 413);
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return json({ error: 'Invalid response.' }, 400);
  }
  if (typeof body?.requestId !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.requestId)) {
    return json({ error: 'Invalid submission. Please reload and try again.' }, 400);
  }
  const answers = {};
  for (const question of questions) {
    const answer = body.answers?.[question.id];
    if (question.options ? !question.options.includes(answer) :
      answer !== undefined && (typeof answer !== 'string' || answer.length > LONG_ANSWER_LIMIT)) {
      return json({ error: 'Please check question ' + question.id + '.' }, 400);
    }
    answers[question.id] = typeof answer === 'string' ? answer.trim() : '';
  }
  try {
    await save({ requestId: body.requestId, answers, device: readDevice(request, body.device), submittedAt: new Date() });
    return json({ ok: true });
  } catch (error) {
    console.error('Could not save survey response', error.name);
    return json({ error: 'Your response could not be saved. Please try again.' }, 503);
  }
}

export default { fetch: request => submit(request) };
