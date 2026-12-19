import { defaultTransport, SzpontHttpTransport } from '../http';
import { randomUuidV4, sha256Bytes } from './crypto';
import { PrometheusApiApResponse, PrometheusJwtPayload, PrometheusMailbox, PrometheusMessageDetails, PrometheusMessageSummary } from './models';
import { formatRfc1123Gmt, HEBE_CE_IDENTITY, isIphoneModel } from './signer';

export interface PrometheusServerUrls {
  prometheusBaseUrl: string;
  ssoBaseUrl: string;
  messagesBaseUrl: string;
  uczenBaseUrl: string;
  hebeBaseUrl: string;
}

export const PROMETHEUS_REAL_URLS: PrometheusServerUrls = {
  prometheusBaseUrl: 'https://eduvulcan.pl',
  ssoBaseUrl: 'https://dziennik-logowanie.vulcan.net.pl',
  messagesBaseUrl: 'https://wiadomosci.eduvulcan.pl',
  uczenBaseUrl: 'https://uczen.eduvulcan.pl',
  hebeBaseUrl: 'https://lekcjaplus.vulcan.net.pl',
};

/**
 * Oblicza odpowiedź Proof-of-Work CAPTCHA dla eduvulcan.pl.
 * Kolejne rundy dołączają poprzednie znalezione nonce jako prefiks w buforze ASCII.
 */
export function computePowCaptchaResponse(
  challenge: string,
  difficulty: number,
  rounds: number,
  maxAttemptsPerRound = 10_000_000,
): string {
  if (rounds < 0) throw new Error('Liczba rund CAPTCHA musi być >= 0');
  if (difficulty < 0 || difficulty > 0xffffffff) {
    throw new Error('Nieprawidłowa trudność CAPTCHA');
  }

  const buf = new Uint8Array(512);
  let len = 0;
  for (let i = 0; i < challenge.length; i++) {
    buf[len++] = challenge.charCodeAt(i) & 0xff;
  }

  function writeAsciiInt(value: number, start: number): number {
    let v = value;
    let pos = start;
    do {
      buf[pos++] = (v % 10) + 48;
      v = Math.floor(v / 10);
    } while (v !== 0);

    let i = start;
    let j = pos - 1;
    while (i < j) {
      const tmp = buf[i];
      buf[i] = buf[j];
      buf[j] = tmp;
      i++;
      j--;
    }
    return pos;
  }

  const results: number[] = [];
  for (let r = 0; r < rounds; r++) {
    let found = false;
    for (let nonce = 1; nonce <= maxAttemptsPerRound; nonce++) {
      const writeEnd = writeAsciiInt(nonce, len);
      const digest = sha256Bytes(buf.subarray(0, writeEnd));
      const val =
        ((digest[0] << 24) | (digest[1] << 16) | (digest[2] << 8) | digest[3]) >>> 0;
      if (val < difficulty) {
        results.push(nonce);
        len = writeEnd;
        found = true;
        break;
      }
    }
    if (!found) {
      throw new Error(`Nie znaleziono nonce PoW w rundzie ${r + 1}`);
    }
  }

  return results.join(';');
}

export function decodePrometheusJwt(jwt: string): PrometheusJwtPayload {
  const parts = jwt.split('.');
  if (parts.length < 2) {
    throw new Error('Nieprawidłowy format tokenu JWT');
  }
  const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const jsonText = new TextDecoder('utf-8').decode(bytes);
  return JSON.parse(jsonText) as PrometheusJwtPayload;
}

function decodeHtmlEntities(str: string): string {
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(str, 'text/html');
    return doc.documentElement.textContent || str;
  }
  return str
    .replace(/&quot;/g, '"')
    .replace(/&#34;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function extractHiddenInput(html: string, nameOrId: string): string | null {
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const el =
      doc.querySelector(`input[name="${nameOrId}"]`) ||
      doc.querySelector(`input#${nameOrId}`);
    return el?.getAttribute('value') ?? null;
  }
  const re = new RegExp(
    `<input[^>]+(?:name|id)=["']${nameOrId}["'][^>]*value=["']([^"']*)["']`,
    'i',
  );
  const m = html.match(re);
  if (m) return decodeHtmlEntities(m[1]);
  const reRev = new RegExp(
    `<input[^>]+value=["']([^"']*)["'][^>]*(?:name|id)=["']${nameOrId}["']`,
    'i',
  );
  const m2 = html.match(reRev);
  return m2 ? decodeHtmlEntities(m2[1]) : null;
}

function extractCaptchaWrapper(
  html: string,
): { challenge: string; difficulty: number; rounds: number } | null {
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const el = doc.querySelector('div.captcha-wrapper');
    if (!el) return null;
    return {
      challenge: el.getAttribute('data-challenge') || '',
      difficulty: Number(el.getAttribute('data-difficulty') || '0'),
      rounds: Number(el.getAttribute('data-rounds') || '0'),
    };
  }
  const challenge = html.match(/data-challenge=["']([^"']+)["']/i)?.[1];
  const difficulty = html.match(/data-difficulty=["']([^"']+)["']/i)?.[1];
  const rounds = html.match(/data-rounds=["']([^"']+)["']/i)?.[1];
  if (!challenge || !difficulty || !rounds) return null;
  return { challenge, difficulty: Number(difficulty), rounds: Number(rounds) };
}

export interface PrometheusLoginResult {
  tokens: string[];
  tokensByTenant: Record<string, string[]>;
  mainAccessToken: string;
  apiAp: PrometheusApiApResponse;
}

export class PrometheusLoginClient {
  private baseUrl: string;
  private transport: SzpontHttpTransport;
  private sessionId: string;
  private autoAcceptConsent: boolean;

  constructor(
    baseUrl = PROMETHEUS_REAL_URLS.prometheusBaseUrl,
    sessionId = 'prometheus',
    transport: SzpontHttpTransport = defaultTransport,
    autoAcceptConsent = true,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.sessionId = sessionId;
    this.transport = transport;
    this.autoAcceptConsent = autoAcceptConsent;
  }

  private async queryUserInfo(login: string): Promise<boolean> {
    try {
      const res = await this.transport.request({
        url: `${this.baseUrl}/Account/QueryUserInfo`,
        method: 'POST',
        sessionId: this.sessionId,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
        },
        body: `UserName=${encodeURIComponent(login)}&alias=${encodeURIComponent(login)}`,
      });
      const json = JSON.parse(res.body) as { data?: { ShowCaptcha?: boolean } };
      return json.data?.ShowCaptcha === true;
    } catch {
      return false;
    }
  }

  private async getApiAp(accessToken?: string, deviceModel = 'Samsung Smart TV'): Promise<string> {
    const isApple = isIphoneModel(deviceModel);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': HEBE_CE_IDENTITY.appUserAgent,
      vapi: '1',
      vcanonicalurl: 'api%2fap',
      vos: isApple ? HEBE_CE_IDENTITY.appOSApple : HEBE_CE_IDENTITY.appOS,
      vversioncode: isApple ? HEBE_CE_IDENTITY.appVersionCodeApple : HEBE_CE_IDENTITY.appVersionCode,
      vdate: formatRfc1123Gmt(new Date()),
    };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    const res = await this.transport.request({
      url: `${this.baseUrl}/api/ap`,
      method: 'GET',
      sessionId: this.sessionId,
      headers,
    });
    return res.body;
  }

  private decodeApiApHtml(html: string): PrometheusApiApResponse {
    const raw = extractHiddenInput(html, 'ap');
    if (!raw) {
      throw new Error('Nie znaleziono elementu #ap w odpowiedzi /api/ap (sprawdź dane logowania lub sesję)');
    }
    return JSON.parse(raw) as PrometheusApiApResponse;
  }

  private async acceptConsent(accessToken?: string): Promise<void> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/x-www-form-urlencoded',
    };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    await this.transport.request({
      url: `${this.baseUrl}/konto/zgody`,
      method: 'POST',
      sessionId: this.sessionId,
      headers,
      body: 'HasUnacceptedOnlyOneRegulation=true&Consent%5B0%5D.Key=6&Consent%5B0%5D.Value=true',
    });
  }

  async login(login: string, password: string, deviceModel = 'Samsung Smart TV'): Promise<PrometheusLoginResult> {
    const trimmedLogin = login.trim();
    if (!trimmedLogin || !password) {
      throw new Error('Login i hasło nie mogą być puste');
    }

    const host = new URL(this.baseUrl).hostname;
    await this.transport.clearCookies(host, this.sessionId);

    const showCaptcha = await this.queryUserInfo(trimmedLogin);

    const loginPage = await this.transport.request({
      url: `${this.baseUrl}/logowanie`,
      method: 'GET',
      sessionId: this.sessionId,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
      },
    });

    if (loginPage.body.includes('Twój adres e-mail nie został jeszcze potwierdzony.')) {
      throw new Error('Twój adres e-mail nie został jeszcze potwierdzony w eduVULCAN.');
    }

    const csrfToken = extractHiddenInput(loginPage.body, '__RequestVerificationToken');
    if (!csrfToken) {
      throw new Error('Nie znaleziono tokenu CSRF (__RequestVerificationToken) na stronie logowania');
    }

    let captchaResponse = '';
    if (showCaptcha) {
      const cap = extractCaptchaWrapper(loginPage.body);
      if (cap && cap.rounds > 0) {
        captchaResponse = computePowCaptchaResponse(cap.challenge, cap.difficulty, cap.rounds);
      }
    }

    const formBody = [
      `UserName=${encodeURIComponent(trimmedLogin)}`,
      `Password=${encodeURIComponent(password)}`,
      `captcha-response=${encodeURIComponent(captchaResponse)}`,
      `__RequestVerificationToken=${encodeURIComponent(csrfToken)}`,
    ].join('&');

    const loginRes = await this.transport.request({
      url: `${this.baseUrl}/logowanie`,
      method: 'POST',
      sessionId: this.sessionId,
      followRedirects: false,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
      },
      body: formBody,
    });

    if (loginRes.body.includes('Twój adres e-mail nie został jeszcze potwierdzony.')) {
      throw new Error('Twój adres e-mail nie został jeszcze potwierdzony.');
    }
    if (/robot|robak/i.test(loginRes.body)) {
      throw new Error('Odrzucono weryfikację CAPTCHA (ochrona przed robotami)');
    }
    // W trybie proxy mamy status 302 i nagłówek location; w bezpośrednim trybie bez proxy fetch może mieć status 0/opaqueredirect lub przekierować
    if (loginRes.status >= 200 && loginRes.status < 300 && !loginRes.headers.location) {
      throw new Error('Nieprawidłowy login lub hasło eduVULCAN');
    }

    let apiAp = this.decodeApiApHtml(await this.getApiAp(undefined, deviceModel));
    if (!apiAp.IsConsentAccepted) {
      if (!this.autoAcceptConsent) {
        throw new Error(apiAp.ErrorMessage || 'Wymagana akceptacja zgody eduVULCAN');
      }
      await this.acceptConsent(apiAp.AccessToken || undefined);
      apiAp = this.decodeApiApHtml(await this.getApiAp(apiAp.AccessToken || undefined, deviceModel));
      if (!apiAp.IsConsentAccepted) {
        throw new Error(apiAp.ErrorMessage || 'Nie udało się zaakceptować regulaminu eduVULCAN');
      }
    }

    if (!apiAp.Success) {
      throw new Error(`Błąd /api/ap: ${apiAp.ErrorMessage || 'Nieznany błąd'}`);
    }
    if (!apiAp.Tokens || apiAp.Tokens.length === 0) {
      throw new Error('Brak uczniów powiązanych z tym kontem eduVULCAN');
    }

    const tokensByTenant: Record<string, string[]> = {};
    for (const jwt of apiAp.Tokens) {
      const payload = decodePrometheusJwt(jwt);
      const t = payload.tenant || 'eduvulcan';
      if (!tokensByTenant[t]) tokensByTenant[t] = [];
      tokensByTenant[t].push(jwt);
    }

    return {
      tokens: apiAp.Tokens,
      tokensByTenant,
      mainAccessToken: apiAp.AccessToken,
      apiAp,
    };
  }
}

export class PrometheusMessagesClient {
  private tenant: string;
  private login: string;
  private password: string;
  private urls: typeof PROMETHEUS_REAL_URLS;
  private transport: SzpontHttpTransport;
  private sessionId: string;
  private antiForgeryToken = '';
  private appGuid = '';
  private initialized = false;

  constructor(params: {
    tenant: string;
    login: string;
    password: string;
    urls?: typeof PROMETHEUS_REAL_URLS;
    sessionId?: string;
    transport?: SzpontHttpTransport;
  }) {
    this.tenant = params.tenant;
    this.login = params.login;
    this.password = params.password;
    this.urls = params.urls || PROMETHEUS_REAL_URLS;
    this.sessionId = params.sessionId || `prom-msg-${params.tenant}`;
    this.transport = params.transport || defaultTransport;
  }

  private extractFirstForm(html: string): { action: string; fields: Record<string, string> } | null {
    if (typeof DOMParser !== 'undefined') {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const form = doc.querySelector('form');
      if (!form) return null;
      const action = form.getAttribute('action')?.trim() || '';
      if (!action) return null;
      const fields: Record<string, string> = {};
      form.querySelectorAll('input[type="hidden"]').forEach((inp) => {
        const name = inp.getAttribute('name');
        if (name) fields[name] = inp.getAttribute('value') ?? '';
      });
      return { action, fields };
    }
    const formMatch = html.match(/<form[^>]+action=["']([^"']+)["'][^>]*>([\s\S]*?)<\/form>/i);
    if (!formMatch) return null;
    const action = decodeHtmlEntities(formMatch[1]);
    const fields: Record<string, string> = {};
    const inpRe = /<input[^>]+type=["']hidden["'][^>]*>/gi;
    let m: RegExpExecArray | null;
    while ((m = inpRe.exec(formMatch[2])) !== null) {
      const tag = m[0];
      const name = tag.match(/name=["']([^"']+)["']/i)?.[1];
      const value = tag.match(/value=["']([^"']*)["']/i)?.[1] ?? '';
      if (name) fields[name] = decodeHtmlEntities(value);
    }
    return { action, fields };
  }

  private async authorizeWsFed(startUrl: string): Promise<void> {
    const res1 = await this.transport.request({
      url: startUrl,
      method: 'GET',
      sessionId: this.sessionId,
      followRedirects: true,
    });
    const form1 = this.extractFirstForm(res1.body);
    if (!form1) return;
    const body1 = Object.entries(form1.fields)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');
    const res2 = await this.transport.request({
      url: form1.action,
      method: 'POST',
      sessionId: this.sessionId,
      followRedirects: true,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body1,
    });
    const form2 = this.extractFirstForm(res2.body);
    if (!form2) return;
    const body2 = Object.entries(form2.fields)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');
    await this.transport.request({
      url: form2.action,
      method: 'POST',
      sessionId: this.sessionId,
      followRedirects: true,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body2,
    });
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;

    const loginHelper = new PrometheusLoginClient(
      this.urls.prometheusBaseUrl,
      this.sessionId,
      this.transport,
      true,
    );
    await loginHelper.login(this.login, this.password);

    const pEnc = encodeURIComponent(this.urls.prometheusBaseUrl);
    const sEnc = encodeURIComponent(this.urls.ssoBaseUrl);
    const uEnc = encodeURIComponent(this.urls.uczenBaseUrl);

    const firstAuthUrl =
      `${this.urls.prometheusBaseUrl}/fs/ls?wa=wsignin1.0&wtrealm=${sEnc}%2F${this.tenant}%2FFs%2FLs%3Fwa%3Dwsignin1.0%26wtrealm%3D${uEnc}%2F${this.tenant}%2FAccount%2FLogin%3FreturnUrl%3D${pEnc}%26wctx%3Dauth%3DstudentEV%26nslo%3D1&wctx=nslo%3D1`;
    await this.authorizeWsFed(firstAuthUrl);

    const msgAuthUrl =
      `${this.urls.ssoBaseUrl}/${this.tenant}/Fs/Ls?wa=wsignin1.0&wtrealm=${this.urls.messagesBaseUrl}/${this.tenant}/Account/Login?returnUrl=/${this.tenant}/App&wctx=auth=studentEV&nslo=1`;
    await this.authorizeWsFed(msgAuthUrl);

    const appRes = await this.transport.request({
      url: `${this.urls.messagesBaseUrl}/${this.tenant}/App`,
      method: 'GET',
      sessionId: this.sessionId,
    });

    this.antiForgeryToken = appRes.body.match(/antiForgeryToken:\s*'([^']*)'/)?.[1] || '';
    this.appGuid = appRes.body.match(/appGuid:\s*'([^']*)'/)?.[1] || '';
    this.initialized = true;
  }

  private apiHeaders(): Record<string, string> {
    const h: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.appGuid) h['X-V-AppGuid'] = this.appGuid;
    if (this.antiForgeryToken) h['X-V-RequestVerificationToken'] = this.antiForgeryToken;
    return h;
  }

  async getMailboxes(): Promise<PrometheusMailbox[]> {
    await this.initialize();
    const res = await this.transport.request({
      url: `${this.urls.messagesBaseUrl}/${this.tenant}/api/Skrzynki`,
      method: 'GET',
      sessionId: this.sessionId,
      headers: this.apiHeaders(),
    });
    return JSON.parse(res.body) as PrometheusMailbox[];
  }

  async getMessages(
    folder: 'received' | 'sent' | 'deleted',
    mailboxKey: string,
    pageSize = 50,
    lastMessageId = 0,
  ): Promise<PrometheusMessageSummary[]> {
    await this.initialize();
    const endpoint =
      folder === 'received'
        ? 'OdebraneSkrzynka'
        : folder === 'sent'
          ? 'WyslaneSkrzynka'
          : 'UsunieteSkrzynka';
    const res = await this.transport.request({
      url: `${this.urls.messagesBaseUrl}/${this.tenant}/api/${endpoint}`,
      method: 'GET',
      sessionId: this.sessionId,
      headers: this.apiHeaders(),
      query: {
        globalKeySkrzynka: mailboxKey,
        idLastWiadomosc: lastMessageId,
        pageSize,
      },
    });
    return JSON.parse(res.body) as PrometheusMessageSummary[];
  }

  async getMessageDetails(apiGlobalKey: string): Promise<PrometheusMessageDetails> {
    await this.initialize();
    const res = await this.transport.request({
      url: `${this.urls.messagesBaseUrl}/${this.tenant}/api/WiadomoscSzczegoly`,
      method: 'GET',
      sessionId: this.sessionId,
      headers: this.apiHeaders(),
      query: { apiGlobalKey },
    });
    return JSON.parse(res.body) as PrometheusMessageDetails;
  }

  async markAsRead(apiGlobalKey: string): Promise<void> {
    await this.initialize();
    await this.transport.request({
      url: `${this.urls.messagesBaseUrl}/${this.tenant}/api/WiadomoscSzczegoly`,
      method: 'PUT',
      sessionId: this.sessionId,
      headers: this.apiHeaders(),
      body: JSON.stringify({ apiGlobalKey }),
    });
  }

  async sendMessage(params: {
    senderMailboxKey: string;
    recipientMailboxKeys: string[];
    subject: string;
    content: string;
    replyToKey?: string;
    threadKey?: string;
  }): Promise<void> {
    await this.initialize();
    const endpoint = params.replyToKey ? 'WiadomoscOdpowiedzPrzekaz' : 'WiadomoscNowa';
    const globalKey = randomUuidV4();
    await this.transport.request({
      url: `${this.urls.messagesBaseUrl}/${this.tenant}/api/${endpoint}`,
      method: 'POST',
      sessionId: this.sessionId,
      headers: this.apiHeaders(),
      body: JSON.stringify({
        globalKey,
        watekGlobalKey: params.threadKey || globalKey,
        nadawcaSkrzynkaGlobalKey: params.senderMailboxKey,
        adresaciSkrzynkiGlobalKeys: params.recipientMailboxKeys,
        tytul: params.subject,
        tresc: params.content,
        zalaczniki: [],
        powitalna: false,
        odpowiedziana: params.replyToKey || null,
        przekazana: null,
      }),
    });
  }
}
