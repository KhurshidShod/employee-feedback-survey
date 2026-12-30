import { createHash } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function removeRow2(workbook) {
  const sheet = workbook.getWorksheet('Responses');
  const row = sheet?.findRow(2);
  if (!row?.hasValues) throw new Error('There is no response in Excel row 2.');
  sheet.spliceRows(2, 1);
}

async function main() {
  const [flag, confirmation, ...extra] = process.argv.slice(2);
  if ((!flag && confirmation) || (flag && (flag !== '--apply' || !confirmation || extra.length))) {
    throw new Error('Run without arguments to preview, or use --apply followed by the preview code.');
  }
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
  const sheet = workbook.getWorksheet('Responses');
  const row = sheet?.findRow(2);
  if (!row?.hasValues) throw new Error('There is no response in Excel row 2.');
  const code = createHash('sha256').update(pathname).update(original).digest('hex').slice(0, 16);
  console.log('Active round: ' + SURVEY_ROUND);
  console.log('Excel row 2 submitted on ' + row.getCell(6).text + ' at ' + row.getCell(7).text + ' UTC.');
  if (!flag) {
    console.log('Preview only. If this is the correct submission, run again with --apply ' + code);
    return;
  }
  if (confirmation !== code) throw new Error('The workbook changed. Run a new preview and check row 2 again.');
  const backupDirectory = await mkdtemp(join(tmpdir(), 'survey-row-backup-'));
  const backup = join(backupDirectory, 'employee-feedback-original.xlsx');
  await writeFile(backup, original, { flag: 'wx', mode: 0o600 });
  console.log('Backup: ' + backup);
  removeRow2(workbook);
  await put(pathname, Buffer.from(await workbook.xlsx.writeBuffer()), {
    access: 'private',
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    allowOverwrite: true,
    addRandomSuffix: false,
    ifMatch: stored.blob.etag,
  });
  console.log('Removed row 2. Refresh /admin to see the updated response count and chart.');
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => {
    if (error.constructor?.name === 'BlobPreconditionFailedError') {
      console.error('A response arrived while you were editing. The workbook was preserved. Preview again.');
    } else {
      console.error(error.message);
    }
    process.exitCode = 1;
  });
}

