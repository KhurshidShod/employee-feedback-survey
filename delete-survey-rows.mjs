import { createHash } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function parseArguments(args) {
  let rows;
  let confirmation;
  for (let index = 0; index < args.length; index += 2) {
    const [flag, value] = args.slice(index, index + 2);
    if (flag === '--rows' && !rows && /^\d+(?:,\d+)*$/.test(value ?? '')) {
      rows = [...new Set(value.split(',').map(Number))].sort((a, b) => a - b);
    } else if (flag === '--apply' && !confirmation && /^[a-f0-9]{16}$/.test(value ?? '')) {
      confirmation = value;
    } else {
      throw new Error('Usage: node .\\delete-survey-rows.mjs --rows 2,3 [--apply PREVIEW_CODE]');
    }
  }
  if (!rows?.length || rows.some(row => !Number.isSafeInteger(row) || row < 2 || row > 1048576)) {
    throw new Error('Specify Excel response rows with --rows. Row 1 is the header.');
  }
  return { rows, confirmation };
}

function responseRows(workbook, rowNumbers) {
  const sheet = workbook.getWorksheet('Responses');
  const rows = rowNumbers.map(number => {
    const row = sheet?.findRow(number);
    if (!row?.hasValues) throw new Error('There is no response in Excel row ' + number + '.');
    return row;
  });
  return { sheet, rows };
}

export function removeResponseRows(workbook, rowNumbers) {
  const { sheet } = responseRows(workbook, rowNumbers);
  for (const number of [...rowNumbers].sort((a, b) => b - a)) sheet.spliceRows(number, 1);
}

async function main() {
  const { rows, confirmation } = parseArguments(process.argv.slice(2));
  const repo = process.cwd();
  const require = createRequire(join(repo, 'package.json'));
  const { get, put } = require('@vercel/blob');
  const ExcelJS = require('exceljs');
  const { SURVEY_ROUND } = await import(pathToFileURL(join(repo, 'src/survey-round.js')).href);
  if (!Number.isSafeInteger(SURVEY_ROUND) || SURVEY_ROUND < 2) throw new Error('Invalid active survey round.');
  const pathname = 'survey/employee-feedback-v' + SURVEY_ROUND + '.xlsx';
  const stored = await get(pathname, { access: 'private', useCache: false });
  if (!stored?.stream || !stored.blob.etag) throw new Error('The active private workbook could not be read.');
  const original = Buffer.from(await new Response(stored.stream).arrayBuffer());
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(original);
  const matching = responseRows(workbook, rows);
  const selection = rows.join(',');
  const code = createHash('sha256').update(pathname + ':' + selection + ':').update(original).digest('hex').slice(0, 16);

  console.log('Active round: ' + SURVEY_ROUND);
  for (const row of matching.rows) {
    console.log('Excel row ' + row.number + ' submitted on ' + row.getCell(6).text + ' at ' + row.getCell(7).text + ' UTC.');
  }
  if (!confirmation) {
    console.log('Preview only. Check the timestamps, then run:');
    console.log('node .\\delete-survey-rows.mjs --rows ' + selection + ' --apply ' + code);
    return;
  }
  if (confirmation !== code) throw new Error('The workbook or row selection changed. Run a new preview and verify the timestamps.');
  const backupDirectory = await mkdtemp(join(tmpdir(), 'survey-row-backup-'));
  const backup = join(backupDirectory, 'employee-feedback-original.xlsx');
  await writeFile(backup, original, { flag: 'wx', mode: 0o600 });
  console.log('Backup: ' + backup);

  removeResponseRows(workbook, rows);
  await put(pathname, Buffer.from(await workbook.xlsx.writeBuffer()), {
    access: 'private',
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    allowOverwrite: true,
    addRandomSuffix: false,
    ifMatch: stored.blob.etag,
  });
  console.log('Removed Excel rows ' + selection + '. Refresh /admin to see the updated response count and chart.');
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => {
    if (error.constructor?.name === 'BlobPreconditionFailedError') {
      console.error('The workbook changed while you were editing. No deletion was applied. Preview again.');
    } else {
      console.error(error.message);
    }
    process.exitCode = 1;
  });
}

