import { isIP } from 'node:net';
import { ipAddress } from '@vercel/functions';
import UAParser from 'ua-parser-js';

const unknown = 'Unknown';
const clean = value => typeof value === 'string' ? value.trim().slice(0, 100) : '';

export function readDevice(request, hints = {}) {
  const result = new UAParser(request.headers.get('user-agent')?.slice(0, 1024) || '').getResult();
  const hintModel = clean(hints?.model);
  const model = hintModel || clean(result.device.model);
  const forms = Array.isArray(hints?.forms) ? hints.forms : [];
  const ipad = model === 'iPad' || forms.includes('Tablet');
  const deviceType = ipad || result.device.type === 'tablet' ? 'Tablet'
    : result.device.type === 'mobile' || forms.includes('Mobile') ? 'Phone'
    : result.device.type ? 'Other'
    : /Windows|Mac OS|Linux|Chromium OS/i.test(result.os.name || '') || forms.includes('Desktop')
      ? 'Desktop / laptop' : 'Unknown';
  const exactModel = !model || /^(iphone|ipad|ipod|macintosh|android|k|unknown|generic|x86|x64)$/i.test(model)
    ? unknown : model;
  const hintedVersion = clean(hints?.platformVersion);
  const version = /^\d+(\.\d+){0,3}$/.test(hintedVersion) && result.os.name !== 'Windows'
    ? hintedVersion : clean(result.os.version);
  const browser = [result.browser.name, result.browser.version].filter(Boolean).join(' ') || unknown;
  const ip = process.env.VERCEL === '1' ? ipAddress(request) : undefined;
  const address = ip && isIP(ip) ? ip : unknown;
  if (deviceType === 'Desktop / laptop') return { ip: address, deviceType, model: '', osVersion: '', browser: '' };
  return { ip: ip && isIP(ip) ? ip : unknown, deviceType, model: exactModel, osVersion: version || unknown, browser };
}

