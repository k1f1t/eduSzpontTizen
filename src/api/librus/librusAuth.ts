import { defaultTransport, SzpontHttpTransport } from '../http';
import { LibrusCredentials } from '../../models/unified';
import {
  LIBRUS_ACCOUNT_FRESH_PATH,
  LIBRUS_ACCOUNTS_PATH,
  LIBRUS_API_CLIENT_ID_JST,
  LIBRUS_API_SECRET_JST,
  LIBRUS_API_TOKEN_JST_URL,
  LIBRUS_API_URL,
  LIBRUS_AUTHORIZE_URL,
  LIBRUS_CLIENT_ID,
  LIBRUS_HEADER,
  LIBRUS_LOGIN_URL,
  LIBRUS_PORTAL_URL,
  LIBRUS_REDIRECT_URL,
  LIBRUS_SYNERGIA_OAUTH_AUTH_URL,
  LIBRUS_SYNERGIA_OAUTH_CAPTCHA_URL,
  LIBRUS_SYNERGIA_OAUTH_PERFORM_URL,
  LIBRUS_SYNERGIA_PORTAL_RODZINA_URL,
  LIBRUS_SYNERGIA_REFRESH_TOKEN_URL,
  LIBRUS_SYNERGIA_URL,
  LIBRUS_TOKEN_URL,
  LIBRUS_USER_AGENT,
  SYNERGIA_USER_AGENT,
} from './constants';
import { LibrusSynergiaAccount } from './models';

export class LibrusAuthError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'LibrusAuthError';
    this.code = code;
  }
}

function nowUnix(): number {
  return Math.floor(Date.now() / 1000);
}

const synergiaInitializedSessions = new Set<string>();
const synergiaRefreshInflight = new Map<string, Promise<LibrusCredentials>>();

const SYNERGIA_OAUTH_ERROR_MAP: Record<string, string> = {
  notSynergiaUser: 'Logowanie jest możliwe tylko dla użytkowników LIBRUS Synergia.',
  invalidUserType: 'Logowanie tego typu kontem nie jest obsługiwane.',
  inactiveUser: 'Użytkownik jest nieaktywny. Logowanie nie jest możliwe.',
  commercialAppDisabled: 'Dostęp aplikacji został wyłączony przez szkołę.',
  jstAppDisabled: 'Nieprawidłowy login i/lub hasło.',
  rodoUnsigned: 'Brak zgody RODO — skontaktuj się ze szkołą.',
  passwordChangeRequired: 'Wymagana zmiana hasła na stronie synergia.librus.pl.',
};

function buildBanerHeader(): string {
  const shiftDigits = (input: string): string =>
    input
      .split('')
      .map((ch) => String.fromCharCode(ch.charCodeAt(0) + 20))
      .join('');
  return `${shiftDigits(Math.random().toString())}_${shiftDigits(Date.now().toString())}`;
}

function extractSynergiaPanelUrl(html: string): string | null {
  const matches = html.matchAll(/https?:\\?\/\\?\/synergia\.librus\.pl\\?\/(?:rodzic|uczen)\\?\/index/gi);
  for (const m of matches) {
    const candidate = m[0].replace(/\\\//g, '/');
    if (candidate.endsWith('/rodzic/index') || candidate.endsWith('/uczen/index')) {
      return candidate;
    }
  }
  return null;
}

function parseCsrfAndHiddenInputs(html: string): {
  csrfToken: string | null;
  loginUrl: string;
  hiddenParams: Record<string, string>;
} {
  let csrfToken: string | null = null;
  let loginUrl = LIBRUS_LOGIN_URL;
  const hiddenParams: Record<string, string> = {};

  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    csrfToken = doc.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ?? null;
    const form = doc.querySelector('form[action*="login"]');
    if (form) {
      const action = form.getAttribute('action');
      if (action) loginUrl = action;
      form.querySelectorAll('input[type="hidden"]').forEach((inp) => {
        const name = inp.getAttribute('name');
        if (name) hiddenParams[name] = inp.getAttribute('value') ?? '';
      });
    }
    return { csrfToken, loginUrl, hiddenParams };
  }

  csrfToken = html.match(/name=["']csrf-token["']\s+content=["']([^"']+)["']/i)?.[1] ?? null;
  const formMatch = html.match(/<form[^>]+action=["']([^"']*login[^"']*)["'][^>]*>([\s\S]*?)<\/form>/i);
  if (formMatch) {
    loginUrl = formMatch[1];
    const inpRe = /<input[^>]+type=["']hidden["'][^>]*>/gi;
    let m: RegExpExecArray | null;
    while ((m = inpRe.exec(formMatch[2])) !== null) {
      const name = m[0].match(/name=["']([^"']+)["']/i)?.[1];
      const val = m[0].match(/value=["']([^"']*)["']/i)?.[1] ?? '';
      if (name) hiddenParams[name] = val;
    }
  }
  return { csrfToken, loginUrl, hiddenParams };
}

function checkPortalHtmlError(html: string): void {
  if (html.includes('librus_account_settings_main')) return;
  if (html.includes('Sesja logowania wygasła')) {
    throw new LibrusAuthError('Sesja logowania Librus wygasła — spróbuj ponownie.', 'CSRF_EXPIRED');
  }
  if (
    html.includes('Upewnij się, że nie') ||
    html.includes('Podany adres e-mail jest nieprawidłowy.')
  ) {
    throw new LibrusAuthError('Nieprawidłowy e-mail lub hasło Konta Librus.', 'INVALID_LOGIN');
  }
  if (html.includes('robotem') || html.includes('g-recaptcha') || html.includes('captchaValidate')) {
    throw new LibrusAuthError(
      'Portal Librus wymaga weryfikacji reCAPTCHA — zaloguj się z przeglądarki lub trybem Synergia (login + hasło).',
      'CAPTCHA_REQUIRED',
    );
  }
}

export class LibrusAuthClient {
  private transport: SzpontHttpTransport;
  private sessionId: string;

  constructor(sessionId = 'librus', transport: SzpontHttpTransport = defaultTransport) {
    this.sessionId = sessionId;
    this.transport = transport;
  }

  /**
   * Tryb 1: Konto Librus Portal (email + hasło) wg szkolny-android (LibrusLoginPortal).
   */
  async loginPortal(
    email: string,
    password: string,
  ): Promise<{ portalAccessToken: string; portalRefreshToken: string; portalTokenExpiry: number; accounts: LibrusSynergiaAccount[] }> {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      throw new LibrusAuthError('E-mail i hasło nie mogą być puste');
    }

    await this.transport.clearCookies('portal.librus.pl', this.sessionId);

    const authCode = await this.authorizeStep(LIBRUS_AUTHORIZE_URL, undefined, trimmedEmail, password, false);
    const tokenJson = await this.exchangePortalToken(authCode, null);

    const portalAccessToken = tokenJson.access_token;
    const portalRefreshToken = tokenJson.refresh_token || '';
    const portalTokenExpiry = nowUnix() + (tokenJson.expires_in || 86400);

    const accounts = await this.getSynergiaAccounts(portalAccessToken);
    if (accounts.length === 0) {
      throw new LibrusAuthError('Brak powiązanych kont Synergia na tym Koncie Librus.');
    }

    return { portalAccessToken, portalRefreshToken, portalTokenExpiry, accounts };
  }

  private async authorizeStep(
    url: string,
    referer: string | undefined,
    email: string,
    password: string,
    loginPerformed: boolean,
    depth = 0,
  ): Promise<string> {
    if (depth > 8) {
      throw new LibrusAuthError('Przekroczono limit kroków autoryzacji Librus Portal');
    }

    const headers: Record<string, string> = {
      'User-Agent': LIBRUS_USER_AGENT,
      'X-Requested-With': LIBRUS_HEADER,
    };
    if (referer) headers.Referer = referer;

    const res = await this.transport.request({
      url,
      method: 'GET',
      sessionId: this.sessionId,
      followRedirects: false,
      headers,
    });

    const location = res.headers.location;
    if (location) {
      const codeMatch = location.match(/^app:\/\/librus\?code=([^&?]+)/);
      if (codeMatch) return codeMatch[1];
      if (location.includes('rejected_client')) {
        throw new LibrusAuthError('Odrzucony client_id przez Portal Librus');
      }
      if (location === `${LIBRUS_REDIRECT_URL}?command=close`) {
        throw new LibrusAuthError('Przerwa techniczna Portalu Librus');
      }
      const nextUrl = location.startsWith('/') ? `https://portal.librus.pl${location}` : location;
      return this.authorizeStep(nextUrl, url, email, password, loginPerformed, depth + 1);
    }

    checkPortalHtmlError(res.body);

    if (loginPerformed) {
      throw new LibrusAuthError('Nie udało się zalogować do Portalu Librus. Sprawdź dane.');
    }

    const { csrfToken, loginUrl, hiddenParams } = parseCsrfAndHiddenInputs(res.body);
    const params = new URLSearchParams();
    params.set('email', email);
    params.set('password', password);
    for (const [k, v] of Object.entries(hiddenParams)) {
      params.set(k, v);
    }

    const postHeaders: Record<string, string> = {
      'User-Agent': LIBRUS_USER_AGENT,
      'X-Requested-With': LIBRUS_HEADER,
      Referer: url,
      'Content-Type': 'application/x-www-form-urlencoded',
    };
    if (csrfToken) postHeaders['X-CSRF-TOKEN'] = csrfToken;

    const postUrl = loginUrl.startsWith('/') ? `https://portal.librus.pl${loginUrl}` : loginUrl;
    const loginRes = await this.transport.request({
      url: postUrl,
      method: 'POST',
      sessionId: this.sessionId,
      followRedirects: false,
      headers: postHeaders,
      body: params.toString(),
    });

    const loginLoc = loginRes.headers.location;
    if (loginLoc === `${LIBRUS_REDIRECT_URL}?command=close`) {
      throw new LibrusAuthError('Przerwa techniczna Portalu Librus');
    }
    const nextTarget = loginLoc
      ? loginLoc.startsWith('/')
        ? `https://portal.librus.pl${loginLoc}`
        : loginLoc
      : LIBRUS_AUTHORIZE_URL;

    return this.authorizeStep(nextTarget, url, email, password, true, depth + 1);
  }

  async exchangePortalToken(
    code: string | null,
    refreshToken: string | null,
  ): Promise<{ access_token: string; refresh_token?: string; expires_in?: number }> {
    const params = new URLSearchParams();
    params.set('client_id', LIBRUS_CLIENT_ID);
    if (code) {
      params.set('grant_type', 'authorization_code');
      params.set('code', code);
      params.set('redirect_uri', LIBRUS_REDIRECT_URL);
    } else if (refreshToken) {
      params.set('grant_type', 'refresh_token');
      params.set('refresh_token', refreshToken);
    } else {
      throw new LibrusAuthError('Brak code lub refresh_token do wymiany w Librus Portal');
    }

    const res = await this.transport.request({
      url: LIBRUS_TOKEN_URL,
      method: 'POST',
      sessionId: this.sessionId,
      headers: {
        'User-Agent': LIBRUS_USER_AGENT,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });

    const json = JSON.parse(res.body) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      hint?: string;
      error?: string;
    };
    if (res.status !== 200 || !json.access_token) {
      throw new LibrusAuthError(json.hint || json.error || `Błąd tokenu Librus Portal (${res.status})`);
    }
    return {
      access_token: json.access_token,
      refresh_token: json.refresh_token,
      expires_in: json.expires_in,
    };
  }

  async getSynergiaAccounts(portalAccessToken: string): Promise<LibrusSynergiaAccount[]> {
    const res = await this.transport.request({
      url: `${LIBRUS_PORTAL_URL}${LIBRUS_ACCOUNTS_PATH}`,
      method: 'GET',
      sessionId: this.sessionId,
      headers: {
        Authorization: `Bearer ${portalAccessToken}`,
        'User-Agent': LIBRUS_USER_AGENT,
        'X-Requested-With': LIBRUS_HEADER,
      },
    });
    const json = JSON.parse(res.body) as {
      accounts?: LibrusSynergiaAccount[];
      reason?: string;
      message?: string;
      hint?: string;
    };
    if (res.status !== 200 || !json.accounts) {
      throw new LibrusAuthError(json.message || json.reason || json.hint || 'Błąd pobierania kont Synergia');
    }
    return json.accounts;
  }

  async getFreshSynergiaToken(portalAccessToken: string, accountLogin: string): Promise<string> {
    const res = await this.transport.request({
      url: `${LIBRUS_PORTAL_URL}${LIBRUS_ACCOUNT_FRESH_PATH}${encodeURIComponent(accountLogin)}`,
      method: 'GET',
      sessionId: this.sessionId,
      headers: {
        Authorization: `Bearer ${portalAccessToken}`,
        'User-Agent': LIBRUS_USER_AGENT,
        'X-Requested-With': LIBRUS_HEADER,
      },
    });
    const json = JSON.parse(res.body) as { accessToken?: string; message?: string; hint?: string };
    if (res.status !== 200 || !json.accessToken) {
      throw new LibrusAuthError(json.message || json.hint || 'Nie udało się odświeżyć tokenu Synergii');
    }
    return json.accessToken;
  }

  /**
   * Tryb 2: Logowanie Synergia (login + hasło) przez portalRodzina i OAuth client_id=46
   * (zgodnie z transactions-librus.har i szkolny-android Issue #230 — endpoint OAuth/Token grant_type=password wycofany).
   */
  async loginSynergiaDirect(
    username: string,
    password: string,
  ): Promise<{
    synergiaSessionId: string;
    synergiaSessionExpiry: number;
    synergiaPanelUrl: string;
    apiAccessToken: string;
    apiRefreshToken: string;
    apiTokenExpiry: number;
  }> {
    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      throw new LibrusAuthError('Login i hasło Synergii nie mogą być puste');
    }

    await this.transport.clearCookies('synergia.librus.pl', this.sessionId);
    await this.transport.clearCookies('api.librus.pl', this.sessionId);

    const initUrl = `${LIBRUS_SYNERGIA_PORTAL_RODZINA_URL}?v=${nowUnix()}`;
    const initRes = await this.transport.request({
      url: initUrl,
      method: 'GET',
      sessionId: this.sessionId,
      followRedirects: true,
      headers: {
        'User-Agent': SYNERGIA_USER_AGENT,
      },
    });
    const authFormUrl = initRes.finalUrl || LIBRUS_SYNERGIA_OAUTH_AUTH_URL;

    // Krok opcjonalny sprawdzający reCAPTCHA (jak w Authorization.js)
    try {
      const capRes = await this.transport.request({
        url: LIBRUS_SYNERGIA_OAUTH_CAPTCHA_URL,
        method: 'POST',
        sessionId: this.sessionId,
        headers: {
          'User-Agent': SYNERGIA_USER_AGENT,
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest',
          Referer: authFormUrl,
        },
        body: new URLSearchParams({ username: trimmedUser, is_needed: '1' }).toString(),
      });
      if (capRes.status === 200) {
        const capJson = JSON.parse(capRes.body) as { is_needed?: boolean };
        if (capJson.is_needed) {
          throw new LibrusAuthError(
            'Librus wymaga weryfikacji reCAPTCHA — użyj logowania przez Konto Librus (E-mail) lub spróbuj ponownie później.',
            'CAPTCHA_REQUIRED',
          );
        }
      }
    } catch (err) {
      if (err instanceof LibrusAuthError) throw err;
    }

    const authParams = new URLSearchParams();
    authParams.set('action', 'login');
    authParams.set('login', trimmedUser);
    authParams.set('pass', password);

    const authRes = await this.transport.request({
      url: LIBRUS_SYNERGIA_OAUTH_AUTH_URL,
      method: 'POST',
      sessionId: this.sessionId,
      headers: {
        'User-Agent': SYNERGIA_USER_AGENT,
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        Referer: authFormUrl,
        'x-baner': buildBanerHeader(),
      },
      body: authParams.toString(),
    });

    type SynergiaOAuthStepResponse = {
      status?: string;
      goTo?: string;
      errors?: Array<{ code?: string; message?: string }>;
      actions?: Array<{ code?: string; message?: string }>;
    };

    let authJson: SynergiaOAuthStepResponse = {};
    try {
      authJson = JSON.parse(authRes.body) as SynergiaOAuthStepResponse;
    } catch {
      throw new LibrusAuthError(`Nieoczekiwana odpowiedź logowania Synergii (HTTP ${authRes.status})`);
    }

    if (authJson.status === 'actionRequired') {
      const blocking = (authJson.actions || []).some((a) => a.code === 'passwordChangeRequired');
      if (blocking) {
        throw new LibrusAuthError(
          'Librus wymaga obowiązkowej zmiany hasła w przeglądarce (synergia.librus.pl).',
          'PASSWORD_CHANGE_REQUIRED',
        );
      }
      const skipRes = await this.transport.request({
        url: LIBRUS_SYNERGIA_OAUTH_AUTH_URL,
        method: 'POST',
        sessionId: this.sessionId,
        headers: {
          'User-Agent': SYNERGIA_USER_AGENT,
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest',
          Referer: authFormUrl,
        },
        body: new URLSearchParams({ action: 'requiredActions', skip: 'true' }).toString(),
      });
      try {
        authJson = JSON.parse(skipRes.body) as SynergiaOAuthStepResponse;
      } catch {
        // zachowaj poprzedni stan
      }
    }

    if (authRes.status >= 400 || authJson.status !== 'ok' || !authJson.goTo) {
      const errMsgs = (authJson.errors || [])
        .map((e) => e.message || (e.code ? SYNERGIA_OAUTH_ERROR_MAP[e.code] || e.code : ''))
        .filter(Boolean);
      const errCode = authJson.errors?.[0]?.code || authJson.status;
      throw new LibrusAuthError(
        errMsgs.join(' ') || 'Nieprawidłowy login lub hasło Synergii.',
        errCode,
      );
    }

    const goToUrl = authJson.goTo.startsWith('http')
      ? authJson.goTo
      : `https://api.librus.pl${authJson.goTo.startsWith('/') ? '' : '/'}${authJson.goTo}`;

    let postAuthRes = await this.transport.request({
      url: goToUrl,
      method: 'GET',
      sessionId: this.sessionId,
      followRedirects: true,
      headers: {
        'User-Agent': SYNERGIA_USER_AGENT,
        Referer: authFormUrl,
      },
    });

    // Jeśli PerformLogin zwrócił formularz dodatkowych akcji (np. ostrzeżenie o haśle), spróbuj pominąć
    if (
      postAuthRes.body.includes('ShowNextStepForm') &&
      !postAuthRes.finalUrl.includes('synergia.librus.pl')
    ) {
      if (postAuthRes.body.includes('passwordChangeRequired')) {
        throw new LibrusAuthError(
          'Librus wymaga obowiązkowej zmiany hasła w przeglądarce (synergia.librus.pl).',
          'PASSWORD_CHANGE_REQUIRED',
        );
      }
      const skipPerformRes = await this.transport.request({
        url: LIBRUS_SYNERGIA_OAUTH_PERFORM_URL,
        method: 'POST',
        sessionId: this.sessionId,
        headers: {
          'User-Agent': SYNERGIA_USER_AGENT,
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest',
          Referer: postAuthRes.finalUrl || LIBRUS_SYNERGIA_OAUTH_PERFORM_URL,
        },
        body: new URLSearchParams({ action: 'requiredActions', skip: 'true' }).toString(),
      });
      try {
        const sj = JSON.parse(skipPerformRes.body) as SynergiaOAuthStepResponse;
        if (sj.goTo) {
          const nextUrl = sj.goTo.startsWith('http')
            ? sj.goTo
            : `https://api.librus.pl${sj.goTo.startsWith('/') ? '' : '/'}${sj.goTo}`;
          postAuthRes = await this.transport.request({
            url: nextUrl,
            method: 'GET',
            sessionId: this.sessionId,
            followRedirects: true,
            headers: {
              'User-Agent': SYNERGIA_USER_AGENT,
              Referer: LIBRUS_SYNERGIA_OAUTH_PERFORM_URL,
            },
          });
        }
      } catch {
        // zignoruj, jeśli nie JSON
      }
    }

    const extractedPanel = extractSynergiaPanelUrl(postAuthRes.body);
    const panelCandidates = Array.from(
      new Set(
        [
          extractedPanel,
          `${LIBRUS_SYNERGIA_URL}/uczen/index`,
          `${LIBRUS_SYNERGIA_URL}/rodzic/index`,
        ].filter((u): u is string => Boolean(u)),
      ),
    );

    let activePanelUrl = extractedPanel || `${LIBRUS_SYNERGIA_URL}/rodzic/index`;
    let sessionCookie = (postAuthRes.cookies || []).find(
      (c) => c.domain.includes('synergia.librus.pl') && c.name === 'DZIENNIKSID',
    )?.value;

    for (const candidateUrl of panelCandidates) {
      const panelRes = await this.transport.request({
        url: candidateUrl,
        method: 'GET',
        sessionId: this.sessionId,
        followRedirects: false,
        headers: {
          'User-Agent': SYNERGIA_USER_AGENT,
          Referer: `${LIBRUS_SYNERGIA_PORTAL_RODZINA_URL}`,
        },
      });
      const panelSid = (panelRes.cookies || []).find(
        (c) => c.domain.includes('synergia.librus.pl') && c.name === 'DZIENNIKSID',
      )?.value;
      if (panelSid) sessionCookie = panelSid;

      if (panelRes.status === 200 && panelRes.body.includes('wyloguj')) {
        activePanelUrl = candidateUrl;
        break;
      }
    }

    await this.transport
      .request({
        url: LIBRUS_SYNERGIA_REFRESH_TOKEN_URL,
        method: 'GET',
        sessionId: this.sessionId,
        headers: {
          'User-Agent': SYNERGIA_USER_AGENT,
          'X-Requested-With': 'XMLHttpRequest',
          Referer: activePanelUrl,
        },
      })
      .catch(() => undefined);

    synergiaInitializedSessions.add(this.sessionId);
    const now = nowUnix();

    return {
      synergiaSessionId: sessionCookie || 'cookie-jar-active',
      synergiaSessionExpiry: now + 45 * 60,
      synergiaPanelUrl: activePanelUrl,
      apiAccessToken: 'cookie-session',
      apiRefreshToken: '',
      apiTokenExpiry: now + 45 * 60,
    };
  }

  /**
   * Odświeża lub wznawia sesję ciasteczkową Synergii (z deduplikacją równoległych wywołań).
   */
  async ensureSynergiaGatewaySession(
    creds: LibrusCredentials,
    forceReauth = false,
  ): Promise<LibrusCredentials> {
    if (
      !forceReauth &&
      synergiaInitializedSessions.has(this.sessionId) &&
      creds.synergiaSessionExpiry &&
      creds.synergiaSessionExpiry - 60 > nowUnix()
    ) {
      return creds;
    }

    const existing = synergiaRefreshInflight.get(this.sessionId);
    if (existing) return existing;

    const job = (async () => {
      const panelUrl = creds.synergiaPanelUrl || `${LIBRUS_SYNERGIA_URL}/rodzic/index`;
      if (!forceReauth || !synergiaInitializedSessions.has(this.sessionId)) {
        try {
          const refRes = await this.transport.request({
            url: LIBRUS_SYNERGIA_REFRESH_TOKEN_URL,
            method: 'GET',
            sessionId: this.sessionId,
            headers: {
              'User-Agent': SYNERGIA_USER_AGENT,
              'X-Requested-With': 'XMLHttpRequest',
              Referer: panelUrl,
            },
          });
          if (refRes.status === 200) {
            synergiaInitializedSessions.add(this.sessionId);
            const now = nowUnix();
            return {
              ...creds,
              synergiaSessionId: creds.synergiaSessionId || 'cookie-jar-active',
              synergiaSessionExpiry: now + 45 * 60,
              apiAccessToken: 'cookie-session',
              apiTokenExpiry: now + 45 * 60,
            };
          }
        } catch {
          // Przejdź do pełnego logowania poniżej
        }
      }

      if (creds.synergiaLogin && creds.synergiaPassword) {
        const fresh = await this.loginSynergiaDirect(creds.synergiaLogin, creds.synergiaPassword);
        return { ...creds, ...fresh };
      }

      throw new LibrusAuthError('Sesja Synergii wygasła — zaloguj się ponownie.');
    })();

    synergiaRefreshInflight.set(this.sessionId, job);
    try {
      return await job;
    } finally {
      synergiaRefreshInflight.delete(this.sessionId);
    }
  }

  /**
   * Tryb 3: Librus JST (kod + PIN) wg szkolny-android (LibrusLoginApi).
   */
  async loginJst(
    code: string,
    pin: string,
  ): Promise<{ apiAccessToken: string; apiRefreshToken: string; apiTokenExpiry: number }> {
    const params = new URLSearchParams();
    params.set('grant_type', 'implicit_grant');
    params.set('client_id', LIBRUS_API_CLIENT_ID_JST);
    params.set('secret', LIBRUS_API_SECRET_JST);
    params.set('code', code.trim());
    params.set('pin', pin.trim());
    params.set('librus_rules_accepted', '1');
    params.set('librus_mobile_rules_accepted', '1');
    params.set('librus_long_term_token', '1');

    const res = await this.transport.request({
      url: LIBRUS_API_TOKEN_JST_URL,
      method: 'POST',
      sessionId: this.sessionId,
      headers: {
        'User-Agent': LIBRUS_USER_AGENT,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });

    return this.parseOAuthTokenResponse(res.status, res.body);
  }

  private parseOAuthTokenResponse(
    status: number,
    body: string,
  ): { apiAccessToken: string; apiRefreshToken: string; apiTokenExpiry: number } {
    if (status === 503) {
      throw new LibrusAuthError('Przerwa techniczna Librus API', 'MAINTENANCE');
    }
    const json = JSON.parse(body) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };
    if (status !== 200 || !json.access_token) {
      const errMap: Record<string, string> = {
        librus_captcha_needed: 'Librus wymaga CAPTCHA — użyj logowania przez Konto Librus',
        invalid_grant: 'Nieprawidłowy login lub hasło Synergii / kod JST',
        librus_password_change_required: 'Wymagana zmiana hasła w portalu Librus',
        librus_reg_accept_needed: 'Wymagana akceptacja regulaminu w portalu Librus',
      };
      const msg = (json.error && errMap[json.error]) || json.error_description || json.error || 'Błąd logowania Librus API';
      throw new LibrusAuthError(msg, json.error);
    }
    return {
      apiAccessToken: json.access_token,
      apiRefreshToken: json.refresh_token || '',
      apiTokenExpiry: nowUnix() + (json.expires_in || 86400),
    };
  }

  /**
   * Zapewnia ważny apiAccessToken (odświeżając z Portal lub Refresh Token jeśli wygasł).
   */
  async ensureApiToken(creds: LibrusCredentials): Promise<LibrusCredentials> {
    const now = nowUnix();
    if (creds.apiAccessToken && creds.apiTokenExpiry && creds.apiTokenExpiry - 60 > now) {
      return creds;
    }

    if (creds.loginMode === 'portal') {
      let portalToken = creds.portalAccessToken;
      let portalRefresh = creds.portalRefreshToken;
      let portalExpiry = creds.portalTokenExpiry || 0;

      if (!portalToken || portalExpiry - 60 <= now) {
        if (portalRefresh) {
          try {
            const refreshed = await this.exchangePortalToken(null, portalRefresh);
            portalToken = refreshed.access_token;
            portalRefresh = refreshed.refresh_token || portalRefresh;
            portalExpiry = now + (refreshed.expires_in || 86400);
          } catch {
            if (creds.portalEmail && creds.portalPassword) {
              const relogin = await this.loginPortal(creds.portalEmail, creds.portalPassword);
              portalToken = relogin.portalAccessToken;
              portalRefresh = relogin.portalRefreshToken;
              portalExpiry = relogin.portalTokenExpiry;
            } else {
              throw new LibrusAuthError('Sesja Librus Portal wygasła — zaloguj się ponownie');
            }
          }
        } else if (creds.portalEmail && creds.portalPassword) {
          const relogin = await this.loginPortal(creds.portalEmail, creds.portalPassword);
          portalToken = relogin.portalAccessToken;
          portalRefresh = relogin.portalRefreshToken;
          portalExpiry = relogin.portalTokenExpiry;
        }
      }

      if (!portalToken || !creds.synergiaLogin) {
        throw new LibrusAuthError('Brak tokenu Librus Portal lub loginu Synergii');
      }

      const freshApi = await this.getFreshSynergiaToken(portalToken, creds.synergiaLogin);
      return {
        ...creds,
        portalAccessToken: portalToken,
        portalRefreshToken: portalRefresh,
        portalTokenExpiry: portalExpiry,
        apiAccessToken: freshApi,
        apiTokenExpiry: now + 6 * 3600,
      };
    }

    if (creds.loginMode === 'synergia') {
      return this.ensureSynergiaGatewaySession(creds, false);
    }

    if (creds.loginMode === 'jst' && creds.jstCode && creds.jstPin) {
      const r = await this.loginJst(creds.jstCode, creds.jstPin);
      return { ...creds, ...r };
    }

    throw new LibrusAuthError('Nie można odświeżyć tokenu Librus — zaloguj się ponownie');
  }

  /**
   * Ustanawia sesję webową synergia.librus.pl (DZIENNIKSID) przez AutoLoginToken (Portal/JST)
   * lub z aktywnej sesji bramki portalRodzina (Synergia).
   */
  async ensureSynergiaWebSession(creds: LibrusCredentials): Promise<string | null> {
    const now = nowUnix();
    if (creds.loginMode === 'synergia') {
      if (
        synergiaInitializedSessions.has(this.sessionId) &&
        creds.synergiaSessionId &&
        creds.synergiaSessionExpiry &&
        creds.synergiaSessionExpiry - 30 > now
      ) {
        return creds.synergiaSessionId;
      }
      const refreshed = await this.ensureSynergiaGatewaySession(creds, true);
      Object.assign(creds, refreshed);
      return creds.synergiaSessionId || 'cookie-jar-active';
    }

    if (creds.synergiaSessionId && creds.synergiaSessionExpiry && creds.synergiaSessionExpiry - 30 > now) {
      return creds.synergiaSessionId;
    }
    if (!creds.apiAccessToken) return null;

    await this.transport.clearCookies('synergia.librus.pl', this.sessionId);

    const tokRes = await this.transport.request({
      url: `${LIBRUS_API_URL}/AutoLoginToken`,
      method: 'POST',
      sessionId: this.sessionId,
      headers: {
        Authorization: `Bearer ${creds.apiAccessToken}`,
        'User-Agent': LIBRUS_USER_AGENT,
      },
    });
    if (tokRes.status !== 200) return null;
    const tokJson = JSON.parse(tokRes.body) as { Token?: string };
    if (!tokJson.Token) return null;

    const loginRes = await this.transport.request({
      url: `${LIBRUS_SYNERGIA_URL}/loguj/token/${tokJson.Token}/przenies/uczen/widok/centrum_powiadomien`,
      method: 'GET',
      sessionId: this.sessionId,
      followRedirects: false,
      headers: { 'User-Agent': LIBRUS_USER_AGENT },
    });

    const loc = loginRes.headers.location || '';
    if (!loc.endsWith('centrum_powiadomien')) {
      return null;
    }

    const cookie = (loginRes.cookies || []).find(
      (c) => c.domain.includes('synergia.librus.pl') && c.name === 'DZIENNIKSID',
    );
    if (cookie) {
      creds.synergiaSessionId = cookie.value;
      creds.synergiaSessionExpiry = now + 45 * 60;
      return cookie.value;
    }
    creds.synergiaSessionExpiry = now + 45 * 60;
    return 'cookie-jar-active';
  }

  /**
   * Ustanawia sesję wiadomosci.librus.pl (DZIENNIKSID) przez /wiadomosci2 SSO.
   */
  async ensureMessagesWebSession(creds: LibrusCredentials): Promise<boolean> {
    const now = nowUnix();
    if (creds.messagesSessionId && creds.messagesSessionExpiry && creds.messagesSessionExpiry - 30 > now) {
      return true;
    }

    const synOk = await this.ensureSynergiaWebSession(creds);
    if (!synOk) return false;

    await this.transport.clearCookies('wiadomosci.librus.pl', this.sessionId);

    let url = `${LIBRUS_SYNERGIA_URL}/wiadomosci2`;
    for (let hop = 0; hop < 6; hop++) {
      const res = await this.transport.request({
        url,
        method: 'GET',
        sessionId: this.sessionId,
        followRedirects: false,
        headers: {
          'User-Agent': SYNERGIA_USER_AGENT,
          Referer: creds.synergiaPanelUrl || `${LIBRUS_SYNERGIA_URL}/rodzic/index`,
        },
      });

      const loc = res.headers.location;
      if (loc && loc.includes('MultiDomainLogon')) {
        url = loc;
        continue;
      }
      if ((loc && loc.includes('AutoLogon')) || res.body.includes('<status>ok</status>')) {
        const cookie = (res.cookies || []).find(
          (c) => c.domain.includes('wiadomosci.librus.pl') && c.name === 'DZIENNIKSID',
        );
        if (cookie) {
          creds.messagesSessionId = cookie.value.replace(/-?MAINT/g, '');
          creds.messagesSessionExpiry = now + 45 * 60;
          return true;
        }
        return true;
      }
      if (res.body.includes('grecaptcha.ready') || res.body.includes('eAccessDeny')) {
        return false; // fallback na scraping Synergia HTML
      }
      break;
    }
    return false;
  }
}
