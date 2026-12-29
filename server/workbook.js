import { get, put, BlobPreconditionFailedError } from '@vercel/blob';
import ExcelJS from 'exceljs';
import { questions } from '../src/questions.js';
import { deviceModelName } from './device.js';
import { SURVEY_ROUND } from '../src/survey-round.js';

export const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const path = 'survey/employee-feedback-v' + SURVEY_ROUND + '.xlsx';
const access = 'private';

async function decode(bytes) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes);
  return workbook;
}

function createWorkbook() {
  const workbook = new ExcelJS.Workbook();
  const responses = workbook.addWorksheet('Responses', { views: [{ state: 'frozen', xSplit: 0, ySplit: 1 }] });
  responses.columns = [
    { header: 'IP address', width: 34 },
    { header: 'Device type', width: 21 },
    { header: 'Device model', width: 24 },
    { header: 'OS version', width: 16 },
    { header: 'Browser', width: 23 },
    { header: 'Submission date (UTC)', width: 23 },
    { header: 'Submission time (UTC)', width: 23 },
    ...questions.map(q => ({ header: q.id + '. ' + q.text, width: 36 })),
  ];
  responses.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: responses.columnCount } };
  const header = responses.getRow(1);
  header.height = 61;
  header.eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF105C51' } };
    cell.alignment = { vertical: 'middle', wrapText: true };
  });
  workbook.addWorksheet('Receipts', { state: 'veryHidden' }).addRow(['Submission request ID']);
  return workbook;
}

export function addResponse(workbook, submission) {
  const responses = workbook.getWorksheet('Responses');
  const receipts = workbook.getWorksheet('Receipts');
  let recorded = false;
  receipts.getColumn(1).eachCell(cell => { if (cell.value === submission.requestId) recorded = true; });
  if (recorded) return false;
  const { device, answers, submittedAt } = submission;
  const [date, timestamp] = submittedAt.toISOString().split('T');
  const row = responses.addRow([
    device.ip, device.deviceType, device.model, device.osVersion, device.browser,
    date, timestamp.slice(0, 8),
    ...questions.map(question => answers[question.id] ?? ''),
  ]);
  row.alignment = { vertical: 'top', wrapText: true };
  receipts.addRow([submission.requestId]);
  return true;
}

export async function readWorkbook(load = get) {
  const stored = await load(path, { access, useCache: false });
  if (!stored) return { workbook: createWorkbook(), etag: null, bytes: null };
  if (stored.statusCode !== 200 || !stored.stream || !stored.blob.etag) throw new Error('Workbook read failed');
  const bytes = await new Response(stored.stream).arrayBuffer();
  const workbook = await decode(bytes);
  let modelLabelsChanged = false;
  workbook.getWorksheet('Responses').getColumn(3).eachCell((cell, row) => {
    if (row === 1 || typeof cell.value !== 'string') return;
    const name = deviceModelName(cell.value);
    if (name !== cell.value) {
      cell.value = name;
      modelLabelsChanged = true;
    }
  });
  return { workbook, etag: stored.blob.etag, bytes: modelLabelsChanged ? null : bytes };
}

export function workbookStorage(auth = {}) {
  return {
    read: () => readWorkbook((key, options) => get(key, { ...options, ...auth })),
    write: (key, contents, options) => put(key, contents, { ...options, ...auth }),
  };
}

export async function saveResponse(submission, storage = workbookStorage()) {
  for (let attempt = 0; attempt < 7; attempt += 1) {
    const { workbook, etag } = await storage.read();
    if (!addResponse(workbook, submission)) return;
    try {
      await storage.write(path, Buffer.from(await workbook.xlsx.writeBuffer()), {
        access, contentType: XLSX, addRandomSuffix: false,
        allowOverwrite: Boolean(etag),
        ...(etag ? { ifMatch: etag } : {}),
      });
      return;
    } catch (error) {
      const createdConcurrently = !etag && /already exists/i.test(error.message);
      if (!(error instanceof BlobPreconditionFailedError) && !createdConcurrently) throw error;
      if (attempt < 6) await new Promise(resolve => setTimeout(resolve, 80 * (attempt + 1) + Math.random() * 80));
    }
  }
  throw new Error('Workbook is busy');
}

export function summarize(workbook) {
  const sheet = workbook.getWorksheet('Responses');
  const devices = new Map();
  sheet.eachRow((row, number) => {
    if (number === 1) return;
    const label = String(row.getCell(2).value);
    devices.set(label, (devices.get(label) || 0) + 1);
  });
  return { count: sheet.rowCount - 1, devices };
}
