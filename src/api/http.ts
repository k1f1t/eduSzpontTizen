export interface HttpRequestOptions {
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  headers?: Record<string, string>;
  body?: string | null;
  query?: Record<string, string | number | boolean | null | undefined>;
  followRedirects?: boolean;
  sessionId?: string;
  clearCookiesForHost?: string;
  seedCookies?: Array<{ name: string; value: string; domain: string; path?: string }>;
  forceDirect?: boolean;
}

export interface HttpResponseData {
  status: number;
  headers: Record<string, string>;
  body: string;
  finalUrl: string;
  cookies?: Array<{ name: string; value: string; domain: string; path: string }>;
}

const PROXY_STORAGE_KEY = 'eduSzpontTizen.proxyUrl';

export function getConfiguredProxyUrl(): string {
  try {
    const saved = localStorage.getItem(PROXY_STORAGE_KEY);
    if (saved !== null) return saved.trim();
  } catch {
    // ignore in non-browser test env
  }
  if (typeof window !== 'undefined') {
    const proto = window.location.protocol;
    const host = window.location.hostname;
    if ((proto === 'http:' || proto === 'https:') && (host === 'localhost' || host === '127.0.0.1')) {
      return ''; // relative /api/proxy in Vite dev server
    }
  }
  return '';
}

export function setConfiguredProxyUrl(url: string): void {
  try {
    localStorage.setItem(PROXY_STORAGE_KEY, url.trim());
  } catch {
    // ignore
  }
}

export function shouldUseProxy(forceDirect?: boolean): { useProxy: boolean; baseUrl: string } {
  if (forceDirect) return { useProxy: false, baseUrl: '' };

  let saved = '';
  try {
    saved = (localStorage.getItem(PROXY_STORAGE_KEY) || '').trim();
  } catch {
    // ignore
  }
  if (saved) {
    return { useProxy: true, baseUrl: saved.replace(/\/+$/, '') };
  }

  if (typeof window !== 'undefined') {
    const proto = window.location.protocol;
    const host = window.location.hostname;
    if ((proto === 'http:' || proto === 'https:') && (host === 'localhost' || host === '127.0.0.1')) {
      return { useProxy: true, baseUrl: '' };
    }
  }

  return { useProxy: false, baseUrl: '' };
}

export function buildUrlWithQuery(
  rawUrl: string,
  query?: Record<string, string | number | boolean | null | undefined>,
): string {
  if (!query) return rawUrl;
  const entries = Object.entries(query).filter(([, v]) => v !== null && v !== undefined);
  if (entries.length === 0) return rawUrl;
  const sep = rawUrl.includes('?') ? '&' : '?';
  const qs = entries
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return `${rawUrl}${sep}${qs}`;
}

export class SzpontHttpTransport {
  private defaultSessionId: string;

  constructor(defaultSessionId = 'default') {
    this.defaultSessionId = defaultSessionId;
  }

  async request(opts: HttpRequestOptions): Promise<HttpResponseData> {
    const fullUrl = buildUrlWithQuery(opts.url, opts.query);
    const { useProxy, baseUrl } = shouldUseProxy(opts.forceDirect);

    if (useProxy) {
      const proxyEndpoint = `${baseUrl}/api/proxy`;
      const res = await fetch(proxyEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: fullUrl,
          method: opts.method || 'GET',
          headers: opts.headers || {},
          body: opts.body ?? null,
          followRedirects: opts.followRedirects ?? true,
          sessionId: opts.sessionId || this.defaultSessionId,
          clearCookiesForHost: opts.clearCookiesForHost,
          seedCookies: opts.seedCookies,
        }),
      });
      const json = (await res.json()) as HttpResponseData & { error?: string };
      if (!res.ok || json.error) {
        throw new Error(json.error || `Błąd proxy HTTP ${res.status}`);
      }
      return json;
    }

    // Tryb bezpośredni (Tizen TV WebView z <access origin="*"/> lub testy Node)
    const cleanHeaders: Record<string, string> = {};
    if (opts.headers) {
      for (const [k, v] of Object.entries(opts.headers)) {
        const lower = k.toLowerCase();
        // W przeglądarce / WebView User-Agent i Referer bywają zablokowane jako forbidden headers
        if (typeof window !== 'undefined' && (lower === 'user-agent' || lower === 'referer' || lower === 'cookie')) {
          continue;
        }
        cleanHeaders[k] = v;
      }
    }

    const res = await fetch(fullUrl, {
      method: opts.method || 'GET',
      headers: cleanHeaders,
      body: opts.method === 'GET' || !opts.method ? undefined : opts.body ?? undefined,
      redirect: opts.followRedirects === false ? 'manual' : 'follow',
      credentials: 'include',
    });

    const headers: Record<string, string> = {};
    res.headers.forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });

    const body = await res.text();
    return {
      status: res.status,
      headers,
      body,
      finalUrl: res.url || fullUrl,
    };
  }

  async clearCookies(host?: string, sessionId?: string): Promise<void> {
    const { useProxy, baseUrl } = shouldUseProxy(false);
    if (!useProxy) return;
    await fetch(`${baseUrl}/api/proxy/cookies/clear`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: sessionId || this.defaultSessionId,
        host,
      }),
    });
  }
}

export const defaultTransport = new SzpontHttpTransport('main');
