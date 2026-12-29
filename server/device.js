import { isIP } from 'node:net';
import { ipAddress } from '@vercel/functions';
import UAParser from 'ua-parser-js';

const unknown = 'Unknown';
const clean = value => typeof value === 'string' ? value.trim().slice(0, 100) : '';

const modelNames = new Map([
  ['SM-G981N', 'Samsung Galaxy S20 5G'],
  ['IPHONE', 'Apple iPhone'],
  ['IPAD', 'Apple iPad'],
  // Apple hardware identifiers: https://appledb.dev/device-list.html
  ['IPHONE12,1', 'Apple iPhone 11'],
  ['IPHONE12,3', 'Apple iPhone 11 Pro'],
  ['IPHONE12,5', 'Apple iPhone 11 Pro Max'],
  ['IPHONE12,8', 'Apple iPhone SE (2nd generation)'],
  ['IPHONE13,1', 'Apple iPhone 12 mini'],
  ['IPHONE13,2', 'Apple iPhone 12'],
  ['IPHONE13,3', 'Apple iPhone 12 Pro'],
  ['IPHONE13,4', 'Apple iPhone 12 Pro Max'],
  ['IPHONE14,2', 'Apple iPhone 13 Pro'],
  ['IPHONE14,3', 'Apple iPhone 13 Pro Max'],
  ['IPHONE14,4', 'Apple iPhone 13 mini'],
  ['IPHONE14,5', 'Apple iPhone 13'],
  ['IPHONE14,6', 'Apple iPhone SE (3rd generation)'],
  ['IPHONE14,7', 'Apple iPhone 14'],
  ['IPHONE14,8', 'Apple iPhone 14 Plus'],
  ['IPHONE15,2', 'Apple iPhone 14 Pro'],
  ['IPHONE15,3', 'Apple iPhone 14 Pro Max'],
  ['IPHONE15,4', 'Apple iPhone 15'],
  ['IPHONE15,5', 'Apple iPhone 15 Plus'],
  ['IPHONE16,1', 'Apple iPhone 15 Pro'],
  ['IPHONE16,2', 'Apple iPhone 15 Pro Max'],
  ['IPHONE17,1', 'Apple iPhone 16 Pro'],
  ['IPHONE17,2', 'Apple iPhone 16 Pro Max'],
  ['IPHONE17,3', 'Apple iPhone 16'],
  ['IPHONE17,4', 'Apple iPhone 16 Plus'],
  ['IPHONE17,5', 'Apple iPhone 16e'],
  ['IPHONE18,1', 'Apple iPhone 17 Pro'],
  ['IPHONE18,2', 'Apple iPhone 17 Pro Max'],
  ['IPHONE18,3', 'Apple iPhone 17'],
  ['IPHONE18,4', 'Apple iPhone Air'],
  ['IPHONE18,5', 'Apple iPhone 17e'],
  ['IPHONE19,2', 'Apple iPhone 18 Pro'],
  ['IPHONE19,3', 'Apple iPhone 18 Pro Max'],
  ['IPHONE19,4', 'Apple iPhone Duo'],
  ['IPHONE19,7', 'Apple iPhone 18 Pro Max'],
]);

export function deviceModelName(model) {
  return modelNames.get(model.trim().toUpperCase()) ?? model;
}

function visitorIp(request) {
  // This handler is hosted on Vercel, which supplies these request headers at ingress.
  const candidates = [
    request.headers.get('x-vercel-forwarded-for'),
    ipAddress(request),
    request.headers.get('x-forwarded-for'),
  ];
  for (const candidate of candidates) {
    const address = candidate?.split(',', 1)[0].trim();
    if (address && isIP(address)) return address;
  }
  return unknown;
}

export function readDevice(request, hints = {}) {
  const userAgent = request.headers.get('user-agent')?.slice(0, 1024) || '';
  const result = new UAParser(userAgent).getResult();
  const hintModel = clean(hints?.model);
  const reportedModel = clean(result.device.model);
  const iphoneIdentifier = /\biPhone\d{1,2},\d{1,2}\b/i.exec(hintModel + ' ' + userAgent)?.[0];
  const namedIphone = /\biPhone (?:Air|Duo|SE(?: \([^)]+\))?|\d{1,2}(?:e| (?:Pro Max|Pro|Plus|mini))?)(?![\w.,])/i.exec(hintModel + ' ' + userAgent)?.[0];
  const iphone = Boolean(iphoneIdentifier || namedIphone) || /^iPhone$/i.test(reportedModel) || /\biPhone\b/i.test(userAgent);
  const model = iphoneIdentifier || (namedIphone ? 'Apple ' + namedIphone : iphone ? 'iPhone' : hintModel || reportedModel);
  const forms = Array.isArray(hints?.forms) ? hints.forms : [];
  const ipad = model === 'iPad' || forms.includes('Tablet');
  const deviceType = ipad || result.device.type === 'tablet' ? 'Tablet'
    : iphone || result.device.type === 'mobile' || forms.includes('Mobile') ? 'Phone'
    : result.device.type ? 'Other'
    : /Windows|Mac OS|Linux|Chromium OS/i.test(result.os.name || '') || forms.includes('Desktop')
      ? 'Desktop / laptop' : 'Unknown';
  const exactModel = !model || /^(ipod|macintosh|android|k|unknown|generic|x86|x64)$/i.test(model)
    ? unknown : deviceModelName(model);
  const hintedVersion = clean(hints?.platformVersion);
  const version = /^\d+(\.\d+){0,3}$/.test(hintedVersion) && result.os.name !== 'Windows'
    ? hintedVersion : clean(result.os.version);
  const browser = [result.browser.name, result.browser.version].filter(Boolean).join(' ') || unknown;
  const address = visitorIp(request);
  if (deviceType === 'Desktop / laptop') return { ip: address, deviceType, model: '', osVersion: '', browser: '' };
  return { ip: address, deviceType, model: exactModel, osVersion: version || unknown, browser };
}
