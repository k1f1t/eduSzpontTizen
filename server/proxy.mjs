import http from 'node:http';
import { URL } from 'node:url';

/**
 * Lekki serwer proxy dla trybu deweloperskiego oraz aplikacji Tizen TV.
 * Umożliwia obsługę nagłówków User-Agent/Referer, ciasteczek między domenami
 * oraz ręczne śledzenie przekierowań (np. app://librus?code=..., SSO WS-Fed).
 */

/** @typedef {{ name: string, value: string, domain: string, path: string, expires?: number }} StoredCookie */

/** @type {Map<string, StoredCookie[]>} */
const sessionJars = new Map();

/**
 * @param {string} sessionId
 * @returns {StoredCookie[]}
 */
function getJar(sessionId) {
  const key = sessionId || 'default';
  let jar = sessionJars.get(key);
  if (!jar) {
    jar = [];
    sessionJars.set(key, jar);
  }
  return jar;
}

/**
 * @param {string} sessionId
 * @param {string} host
 */
export function clearSessionCookies(sessionId, host) {
  const jar = getJar(sessionId);
  if (!host) {
    sessionJars.set(sessionId || 'default', []);
    return;
  }
  const cleanHost = host.toLowerCase().replace(/^\./, '');
  sessionJars.set(
    sessionId || 'default',
    jar.filter((c) => c.domain !== cleanHost && !cleanHost.endsWith(`.${c.domain}`)),
  );
}

/**
 * @param {string} setCookieHeader
 * @param {URL} reqUrl
 * @returns {StoredCookie | null}
 */
function parseSetCookie(setCookieHeader, reqUrl) {
  const parts = setCookieHeader.split(';').map((p) => p.trim());
  if (!parts[0]) return null;
  const eqIdx = parts[0].indexOf('=');
  if (eqIdx <= 0) return null;
  const name = parts[0].slice(0, eqIdx).trim();
  const value = parts[0].slice(eqIdx + 1).trim();

  let domain = reqUrl.hostname.toLowerCase();
  let path = '/';
  /** @type {number | undefined} */
  let expires;

  for (let i = 1; i < parts.length; i++) {
    const part = parts[i];
    const sep = part.indexOf('=');
    const attrName = (sep >= 0 ? part.slice(0, sep) : part).trim().toLowerCase();
    const attrVal = sep >= 0 ? part.slice(sep + 1).trim() : '';
    if (attrName === 'domain' && attrVal) {
      domain = attrVal.toLowerCase().replace(/^\./, '');
    } else if (attrName === 'path' && attrVal) {
      path = attrVal;
    } else if (attrName === 'max-age' && attrVal) {
      const sec = Number(attrVal);
      if (!Number.isNaN(sec)) expires = Date.now() + sec * 1000;
    } else if (attrName === 'expires' && attrVal && expires === undefined) {
      const parsed = Date.parse(attrVal);
      if (!Number.isNaN(parsed)) expires = parsed;
    }
  }

  return { name, value, domain, path, expires };
}

/**
 * @param {string} sessionId
 * @param {URL} reqUrl
 * @param {string[]} setCookieHeaders
 */
function storeCookies(sessionId, reqUrl, setCookieHeaders) {
  const jar = getJar(sessionId);
  const now = Date.now();
  for (const header of setCookieHeaders) {
    const parsed = parseSetCookie(header, reqUrl);
    if (!parsed) continue;
    const idx = jar.findIndex(
      (c) => c.name === parsed.name && c.domain === parsed.domain && c.path === parsed.path,
    );
    if (parsed.expires !== undefined && parsed.expires <= now) {
      if (idx >= 0) jar.splice(idx, 1);
      continue;
    }
    if (idx >= 0) {
      jar[idx] = parsed;
    } else {
      jar.push(parsed);
    }
  }
}

/**
 * @param {string} sessionId
 * @param {URL} reqUrl
 * @returns {string}
 */
function buildCookieHeader(sessionId, reqUrl) {
  const jar = getJar(sessionId);
  const host = reqUrl.hostname.toLowerCase();
  const path = reqUrl.pathname || '/';
  const now = Date.now();
  const matched = jar.filter((c) => {
    if (c.expires !== undefined && c.expires <= now) return false;
    const hostMatch = host === c.domain || host.endsWith(`.${c.domain}`);
    const pathMatch = path.startsWith(c.path);
    return hostMatch && pathMatch;
  });
  return matched.map((c) => `${c.name}=${c.value}`).join('; ');
}

/**
 * @param {{
 *   url: string,
 *   method?: string,
 *   headers?: Record<string, string>,
 *   body?: string | null,
 *   followRedirects?: boolean,
 *   sessionId?: string,
 *   clearCookiesForHost?: string,
 *   seedCookies?: Array<{ name: string, value: string, domain: string, path?: string }>
 * }} payload
 */
export async function executeProxyRequest(payload) {
  const sessionId = payload.sessionId || 'default';
  if (payload.clearCookiesForHost) {
    clearSessionCookies(sessionId, payload.clearCookiesForHost);
  }
  if (Array.isArray(payload.seedCookies)) {
    const jar = getJar(sessionId);
    for (const sc of payload.seedCookies) {
      const domain = String(sc.domain || '').toLowerCase().replace(/^\./, '');
      const path = sc.path || '/';
      if (!domain || !sc.name) continue;
      const idx = jar.findIndex((c) => c.name === sc.name && c.domain === domain && c.path === path);
      const entry = { name: sc.name, value: sc.value, domain, path };
      if (idx >= 0) jar[idx] = entry;
      else jar.push(entry);
    }
  }

  const followRedirects = payload.followRedirects ?? true;
  let currentUrl = payload.url;
  let currentMethod = (payload.method || 'GET').toUpperCase();
  let currentBody = payload.body ?? undefined;
  const maxRedirects = followRedirects ? 10 : 0;

  /** @type {Record<string, string>} */
  const baseHeaders = {};
  if (payload.headers) {
    for (const [k, v] of Object.entries(payload.headers)) {
      if (v !== undefined && v !== null) baseHeaders[k] = String(v);
    }
  }

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const parsedUrl = new URL(currentUrl);
    const reqHeaders = { ...baseHeaders };

    const cookieStr = buildCookieHeader(sessionId, parsedUrl);
    if (cookieStr) {
      const existingCookieKey = Object.keys(reqHeaders).find((k) => k.toLowerCase() === 'cookie');
      reqHeaders[existingCookieKey || 'Cookie'] = existingCookieKey
        ? `${reqHeaders[existingCookieKey]}; ${cookieStr}`
        : cookieStr;
    }

    const res = await fetch(parsedUrl.toString(), {
      method: currentMethod,
      headers: reqHeaders,
      body: currentMethod === 'GET' || currentMethod === 'HEAD' ? undefined : currentBody,
      redirect: 'manual',
    });

    const setCookies =
      typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    if (setCookies.length > 0) {
      storeCookies(sessionId, parsedUrl, setCookies);
    }

    const resHeaders = {};
    res.headers.forEach((value, key) => {
      resHeaders[key.toLowerCase()] = value;
    });

    const isRedirect = res.status >= 300 && res.status < 400 && resHeaders.location;
    if (isRedirect && followRedirects && hop < maxRedirects) {
      const loc = resHeaders.location;
      if (!/^https?:/i.test(loc) && !loc.startsWith('/')) {
        // Niestandardowy schemat (np. app://librus?code=...) - zwracamy bez dalszego śledzenia
        const text = await res.text();
        return {
          status: res.status,
          headers: resHeaders,
          body: text,
          finalUrl: parsedUrl.toString(),
          cookies: getJar(sessionId),
        };
      }
      currentUrl = new URL(loc, parsedUrl).toString();
      if (res.status === 301 || res.status === 302 || res.status === 303) {
        currentMethod = 'GET';
        currentBody = undefined;
      }
      continue;
    }

    const text = await res.text();
    return {
      status: res.status,
      headers: resHeaders,
      body: text,
      finalUrl: parsedUrl.toString(),
      cookies: getJar(sessionId),
    };
  }

  throw new Error('Przekroczono limit przekierowań w proxy');
}

/**
 * Middleware dla Vite dev server lub Node HTTP server.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @returns {Promise<boolean>}
 */
export async function handleProxyHttp(req, res) {
  const urlPath = (req.url || '').split('?')[0];
  if (!urlPath.startsWith('/api/proxy') && urlPath !== '/api/health') {
    return false;
  }

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }

  if (urlPath === '/api/health') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ ok: true, service: 'eduSzpontTizen-proxy' }));
    return true;
  }

  if (urlPath === '/api/proxy/cookies/clear' && req.method === 'POST') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bodyText = Buffer.concat(chunks).toString('utf8');
    const json = bodyText ? JSON.parse(bodyText) : {};
    clearSessionCookies(json.sessionId || 'default', json.host);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ ok: true }));
    return true;
  }

  if (urlPath === '/api/proxy' && req.method === 'POST') {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const bodyText = Buffer.concat(chunks).toString('utf8');
      const payload = JSON.parse(bodyText);
      const result = await executeProxyRequest(payload);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(result));
    } catch (err) {
      res.statusCode = 502;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }
    return true;
  }

  res.statusCode = 404;
  res.end('Not found');
  return true;
}

const isMain = process.argv[1] && new URL(import.meta.url).pathname === process.argv[1];
if (isMain) {
  const port = Number(process.env.PORT || 8787);
  const host = process.env.HOST || '0.0.0.0';
  const server = http.createServer((req, res) => {
    handleProxyHttp(req, res).then((handled) => {
      if (!handled) {
        res.statusCode = 404;
        res.end('eduSzpontTizen Companion Proxy');
      }
    });
  });
  server.listen(port, host, () => {
    console.log(`eduSzpontTizen Companion Proxy nasłuchuje na http://${host}:${port}`);
  });
}
