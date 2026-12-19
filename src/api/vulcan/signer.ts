import { sha256Base64, signRsaSha256 } from './crypto';

export interface HebeHttpIdentity {
  appName: string;
  appVersion: string;
  appVersionApple: string;
  appOS: string;
  appOSApple: string;
  appUserAgent: string;
  appVersionCode: string;
  appVersionCodeApple: string;
}

export const HEBE_IDENTITY: HebeHttpIdentity = {
  appName: 'DzienniczekPlus 2.0',
  appVersion: '26.07.00 (G)',
  appVersionApple: '26.07.00',
  appOS: 'Android',
  appOSApple: 'iOS',
  appUserAgent: 'Dart/3.11 (dart:io)',
  appVersionCode: '988',
  appVersionCodeApple: '988',
};

export const HEBE_CE_IDENTITY: HebeHttpIdentity = {
  appName: 'DzienniczekPlus 3.0',
  appVersion: '26.06.02 (G)',
  appVersionApple: '26.06.02',
  appOS: 'Android',
  appOSApple: 'iOS',
  appUserAgent: 'Dart/3.11 (dart:io)',
  appVersionCode: '998',
  appVersionCodeApple: '998',
};

export const VULCAN_TOKEN_PREFIXES: Record<string, string> = {
  '3S1': 'https://lekcjaplus.vulcan.net.pl',
  TA1: 'https://uonetplus-komunikacja.umt.tarnow.pl',
  OP1: 'https://uonetplus-komunikacja.eszkola.opolskie.pl',
  RZ1: 'https://uonetplus-komunikacja.resman.pl',
  GD1: 'https://uonetplus-komunikacja.edu.gdansk.pl',
  KA1: 'https://uonetplus-komunikacja.mcuw.katowice.eu',
  KA2: 'https://uonetplus-komunikacja-test.mcuw.katowice.eu',
  LU1: 'https://uonetplus-komunikacja.edu.lublin.eu',
  LU2: 'https://test-uonetplus-komunikacja.edu.lublin.eu',
  P03: 'https://efeb-komunikacja-pro-efebmobile.pro.vulcan.pl',
  P01: 'http://efeb-komunikacja.pro-hudson.win.vulcan.pl',
  P02: 'http://efeb-komunikacja.pro-hudsonrc.win.vulcan.pl',
  P90: 'http://efeb-komunikacja-pro-mwujakowska.neo.win.vulcan.pl',
  KO1: 'https://uonetplus-komunikacja.eduportal.koszalin.pl',
};

export const HEBE_CE_API_BASE_URL = 'https://lekcjaplus.vulcan.net.pl';

export function isIphoneModel(deviceModel: string): boolean {
  const lower = deviceModel.toLowerCase();
  return lower.includes('iphone') || lower.includes('ios');
}

export function formatCanonicalUrl(requestPath: string): string {
  const match = requestPath.match(/(api\/mobile\/.+)/);
  if (!match) {
    throw new Error(`URL nie pasuje do wzorca (api/mobile/.+): ${requestPath}`);
  }
  return encodeURIComponent(match[1])
    .replace(/%20/g, '+')
    .replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)
    .toLowerCase();
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatRfc1123Gmt(date: Date): string {
  const d = DAYS[date.getUTCDay()];
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const m = MONTHS[date.getUTCMonth()];
  const yyyy = date.getUTCFullYear();
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${d}, ${dd} ${m} ${yyyy} ${hh}:${mm}:${ss} GMT`;
}

export function formatVulcanLocalDateTime(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`;
}

export async function getHebeSignatureHeaders(params: {
  keyId: string;
  privateKey: string;
  body: string | null;
  requestPath: string;
  timestamp: Date;
}): Promise<Record<string, string>> {
  const canonicalUrl = formatCanonicalUrl(params.requestPath);
  const digestValue = params.body !== null ? await sha256Base64(params.body) : null;
  const formattedDate = formatRfc1123Gmt(params.timestamp);

  const headerNames: string[] = ['vCanonicalUrl'];
  const values: string[] = [canonicalUrl];
  if (digestValue !== null) {
    headerNames.push('Digest');
    values.push(digestValue);
  }
  headerNames.push('vDate');
  values.push(formattedDate);

  const signatureValue = await signRsaSha256(values.join(''), params.privateKey);
  const headersStr = headerNames.join(' ');

  const out: Record<string, string> = {
    vCanonicalUrl: canonicalUrl,
    vDate: formattedDate,
    Signature: `keyId="${params.keyId}",headers="${headersStr}",algorithm="sha256",signature=Base64(sha256withrsa(${signatureValue}))`,
  };
  if (digestValue !== null) {
    out.Digest = `SHA-256=${digestValue}`;
  }
  return out;
}
