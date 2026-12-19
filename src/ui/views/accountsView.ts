import { getConfiguredProxyUrl } from '../../api/http';
import { StudentAccount } from '../../models/unified';
import { esc, providerName } from '../helpers';
import { iconSvg } from '../icons';

export type LoginProviderTab = 'librus' | 'vulcan' | 'eduvulcan';

export function renderAccountsView(params: {
  accounts: StudentAccount[];
  activeAccountId: string | null;
  loginTab: LoginProviderTab;
  librusMode: 'portal' | 'synergia' | 'jst';
  vulcanMode: 'token' | 'qr';
  eduCustomServerOpen: boolean;
  isLoggingIn: boolean;
  loginError: string | null;
}): string {
  const {
    accounts,
    activeAccountId,
    loginTab,
    librusMode,
    vulcanMode,
    eduCustomServerOpen,
    isLoggingIn,
    loginError,
  } = params;
  const proxyUrl = getConfiguredProxyUrl();

  return `
    <div class="m3-header">
      <div>
        <div class="m3-title">Konta i Ustawienia</div>
        <div class="m3-subtitle">Librus, VULCAN, eduVULCAN oraz konfiguracja Companion Proxy</div>
      </div>
    </div>

    <div class="m3-two-col">
      <div class="m3-card">
        <div class="m3-card-head">Dodaj konto</div>
        <div class="m3-actions" data-nav-zone="login-tabs" data-nav-axis="horizontal" data-zone-left="sidebar" data-zone-down="${loginTab === 'eduvulcan' ? 'login-form' : 'login-submodes'}" data-zone-right="${accounts.length > 0 ? 'acc-row-0' : 'proxy-form'}">
          <button class="m3-chip ${loginTab === 'librus' ? 'selected' : ''}" data-focusable="true" data-focus-id="tab-librus" data-login-tab="librus">Librus</button>
          <button class="m3-chip ${loginTab === 'vulcan' ? 'selected' : ''}" data-focusable="true" data-focus-id="tab-vulcan" data-login-tab="vulcan">VULCAN</button>
          <button class="m3-chip ${loginTab === 'eduvulcan' ? 'selected' : ''}" data-focusable="true" data-focus-id="tab-eduvulcan" data-login-tab="eduvulcan">eduVULCAN</button>
        </div>

        ${loginError ? `<div class="m3-notice err">${esc(loginError)}</div>` : ''}

        ${renderLoginForm(loginTab, librusMode, vulcanMode, eduCustomServerOpen, isLoggingIn, accounts.length > 0 ? 'acc-row-0' : 'proxy-form')}
      </div>

      <div style="display:flex; flex-direction:column; gap:18px;">
        <div class="m3-card">
          <div class="m3-card-head">Zapisani uczniowie (${accounts.length})</div>
          <div class="m3-list">
            ${
              accounts.length === 0
                ? '<div class="m3-empty" style="padding:20px;">Brak zapisanych kont.</div>'
                : accounts
                    .map(
                      (a, idx) => `
                    <div class="m3-row ${a.id === activeAccountId ? 'selected' : ''}" data-nav-zone="acc-row-${idx}" data-nav-axis="horizontal" data-zone-left="login-tabs" ${idx > 0 ? `data-zone-up="acc-row-${idx - 1}"` : ''} data-zone-down="${idx < accounts.length - 1 ? `acc-row-${idx + 1}` : 'proxy-form'}">
                      <div style="min-width:0; flex:1;">
                        <div class="m3-row-title">${esc(a.fullName)} <span class="m3-tag">${esc(providerName(a.provider))}</span></div>
                        <div class="m3-row-meta">${esc(a.schoolName)} • ${esc(a.className || '—')}</div>
                      </div>
                      <div style="display:flex; gap:8px;">
                        <button class="m3-btn ${a.id === activeAccountId ? 'm3-btn-tonal' : ''}" data-focusable="true" data-focus-id="acc-sel-${esc(a.id)}" data-select-account="${esc(a.id)}">
                          ${a.id === activeAccountId ? 'Aktywny' : 'Wybierz'}
                        </button>
                        <button class="m3-btn m3-btn-danger" data-focusable="true" data-focus-id="acc-del-${esc(a.id)}" data-remove-account="${esc(a.id)}">
                          ${iconSvg('delete', 18)}
                        </button>
                      </div>
                    </div>`,
                    )
                    .join('')
            }
          </div>
        </div>

        <div class="m3-card">
          <div class="m3-card-head">Companion Proxy (Tizen TV)</div>
          <div class="m3-row-meta" style="line-height:1.5;">
            Opcjonalny adres proxy w sieci lokalnej (<code>npm run proxy</code>) dla pełnej obsługi ciasteczek między domenami (Konto Librus Portal, wiadomości Librus, SSO eduVULCAN). W trybie dev <code>localhost</code> działa automatycznie.
          </div>
          <div class="m3-form">
            <div data-nav-zone="proxy-form" data-nav-axis="vertical" ${accounts.length > 0 ? `data-zone-up="acc-row-${accounts.length - 1}"` : 'data-zone-up="login-tabs"'} data-zone-left="login-form" data-zone-down="proxy-actions">
              <label class="m3-field-label" for="proxy-url-input">Adres Proxy (np. http://192.168.1.50:8787)</label>
              <input class="m3-input" id="proxy-url-input" data-focusable="true" data-focus-id="proxy-url-input" type="text" value="${esc(proxyUrl)}" placeholder="http://192.168.1.50:8787" />
            </div>
            <div style="display:flex; gap:10px;" data-nav-zone="proxy-actions" data-nav-axis="horizontal" data-zone-up="proxy-form" data-zone-left="login-form">
              <button class="m3-btn m3-btn-tonal" data-focusable="true" data-focus-id="save-proxy" data-action="save-proxy">Zapisz</button>
              <button class="m3-btn" data-focusable="true" data-focus-id="test-proxy" data-action="test-proxy">Testuj</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderLoginForm(
  tab: LoginProviderTab,
  librusMode: 'portal' | 'synergia' | 'jst',
  vulcanMode: 'token' | 'qr',
  eduCustomServerOpen: boolean,
  isLoggingIn: boolean,
  rightZone: string,
): string {
  const disabled = isLoggingIn ? 'disabled' : '';

  if (tab === 'librus') {
    return `
      <div class="m3-actions" data-nav-zone="login-submodes" data-nav-axis="horizontal" data-zone-up="login-tabs" data-zone-down="login-form" data-zone-left="sidebar" data-zone-right="${rightZone}">
        <button class="m3-chip ${librusMode === 'portal' ? 'selected' : ''}" data-focusable="true" data-focus-id="lib-mode-portal" data-librus-mode="portal">Konto Librus (E-mail)</button>
        <button class="m3-chip ${librusMode === 'synergia' ? 'selected' : ''}" data-focusable="true" data-focus-id="lib-mode-synergia" data-librus-mode="synergia">Synergia (Login)</button>
        <button class="m3-chip ${librusMode === 'jst' ? 'selected' : ''}" data-focusable="true" data-focus-id="lib-mode-jst" data-librus-mode="jst">JST (Kod + PIN)</button>
      </div>
      <div class="m3-form" data-nav-zone="login-form" data-nav-axis="vertical" data-zone-up="login-submodes" data-zone-left="sidebar" data-zone-right="proxy-form">
        ${
          librusMode === 'portal'
            ? `
          <div>
            <label class="m3-field-label" for="inp-librus-email">E-mail Konta Librus</label>
            <input class="m3-input" id="inp-librus-email" data-focusable="true" data-focus-id="inp-librus-email" type="email" placeholder="uczen@example.com" />
          </div>
          <div>
            <label class="m3-field-label" for="inp-librus-pass">Hasło</label>
            <input class="m3-input" id="inp-librus-pass" data-focusable="true" data-focus-id="inp-librus-pass" type="password" placeholder="••••••••" />
          </div>`
            : librusMode === 'synergia'
              ? `
          <div>
            <label class="m3-field-label" for="inp-librus-login">Login Synergia (np. 1234567u)</label>
            <input class="m3-input" id="inp-librus-login" data-focusable="true" data-focus-id="inp-librus-login" type="text" placeholder="1234567u" />
          </div>
          <div>
            <label class="m3-field-label" for="inp-librus-syn-pass">Hasło Synergia</label>
            <input class="m3-input" id="inp-librus-syn-pass" data-focusable="true" data-focus-id="inp-librus-syn-pass" type="password" placeholder="••••••••" />
          </div>`
              : `
          <div>
            <label class="m3-field-label" for="inp-librus-jst-code">Kod JST</label>
            <input class="m3-input" id="inp-librus-jst-code" data-focusable="true" data-focus-id="inp-librus-jst-code" type="text" placeholder="Kod dostępu" />
          </div>
          <div>
            <label class="m3-field-label" for="inp-librus-jst-pin">PIN JST</label>
            <input class="m3-input" id="inp-librus-jst-pin" data-focusable="true" data-focus-id="inp-librus-jst-pin" type="password" placeholder="PIN" />
          </div>`
        }
        <button class="m3-btn m3-btn-filled" data-focusable="true" data-focus-id="submit-librus" data-action="submit-librus" ${disabled}>
          ${isLoggingIn ? 'Logowanie...' : 'Zaloguj do Librusa'}
        </button>
      </div>`;
  }

  if (tab === 'vulcan') {
    return `
      <div class="m3-actions" data-nav-zone="login-submodes" data-nav-axis="horizontal" data-zone-up="login-tabs" data-zone-down="login-form" data-zone-left="sidebar" data-zone-right="${rightZone}">
        <button class="m3-chip ${vulcanMode === 'token' ? 'selected' : ''}" data-focusable="true" data-focus-id="vul-mode-token" data-vulcan-mode="token">Token + PIN + Symbol</button>
        <button class="m3-chip ${vulcanMode === 'qr' ? 'selected' : ''}" data-focusable="true" data-focus-id="vul-mode-qr" data-vulcan-mode="qr">Kod QR + PIN</button>
      </div>
      <div class="m3-form" data-nav-zone="login-form" data-nav-axis="vertical" data-zone-up="login-submodes" data-zone-left="sidebar" data-zone-right="proxy-form">
        ${
          vulcanMode === 'token'
            ? `
          <div>
            <label class="m3-field-label" for="inp-vulcan-token">Token rejestracyjny (np. 3S1...)</label>
            <input class="m3-input" id="inp-vulcan-token" data-focusable="true" data-focus-id="inp-vulcan-token" type="text" placeholder="3S1XXXXX" />
          </div>
          <div>
            <label class="m3-field-label" for="inp-vulcan-symbol">Symbol szkoły</label>
            <input class="m3-input" id="inp-vulcan-symbol" data-focusable="true" data-focus-id="inp-vulcan-symbol" type="text" placeholder="krakow" />
          </div>
          <div>
            <label class="m3-field-label" for="inp-vulcan-pin">PIN</label>
            <input class="m3-input" id="inp-vulcan-pin" data-focusable="true" data-focus-id="inp-vulcan-pin" type="text" placeholder="123456" />
          </div>
          <div>
            <label class="m3-field-label" for="inp-vulcan-host">Własny adres serwera API (opcjonalnie)</label>
            <input class="m3-input" id="inp-vulcan-host" data-focusable="true" data-focus-id="inp-vulcan-host" type="url" placeholder="Domyślnie rozpoznawany z prefiksu tokenu" />
          </div>`
            : `
          <div>
            <label class="m3-field-label" for="inp-vulcan-qr">Treść kodu QR (AES Base64 lub CERT#...)</label>
            <input class="m3-input" id="inp-vulcan-qr" data-focusable="true" data-focus-id="inp-vulcan-qr" type="text" placeholder="Wklej zawartość kodu QR" />
          </div>
          <div>
            <label class="m3-field-label" for="inp-vulcan-qr-pin">PIN</label>
            <input class="m3-input" id="inp-vulcan-qr-pin" data-focusable="true" data-focus-id="inp-vulcan-qr-pin" type="text" placeholder="123456" />
          </div>`
        }
        <button class="m3-btn m3-btn-filled" data-focusable="true" data-focus-id="submit-vulcan" data-action="submit-vulcan" ${disabled}>
          ${isLoggingIn ? 'Rejestrowanie urządzenia...' : 'Zarejestruj w VULCAN'}
        </button>
      </div>`;
  }

  return `
    <div class="m3-form" data-nav-zone="login-form" data-nav-axis="vertical" data-zone-up="login-tabs" data-zone-left="sidebar" data-zone-right="proxy-form">
      <div>
        <label class="m3-field-label" for="inp-edu-login">Login / E-mail eduVULCAN</label>
        <input class="m3-input" id="inp-edu-login" data-focusable="true" data-focus-id="inp-edu-login" type="text" placeholder="jan.kowalski" />
      </div>
      <div>
        <label class="m3-field-label" for="inp-edu-pass">Hasło</label>
        <input class="m3-input" id="inp-edu-pass" data-focusable="true" data-focus-id="inp-edu-pass" type="password" placeholder="••••••••" />
      </div>
      <div>
        <button class="m3-chip ${eduCustomServerOpen ? 'selected' : ''}" data-focusable="true" data-focus-id="toggle-edu-custom" data-action="toggle-edu-custom">
          ${eduCustomServerOpen ? 'Ukryj własne adresy serwera' : 'Własny adres serwera (opcjonalnie)'}
        </button>
      </div>
      ${
        eduCustomServerOpen
          ? `
        <div>
          <label class="m3-field-label" for="inp-edu-prom-url">Adres logowania (Prometheus)</label>
          <input class="m3-input" id="inp-edu-prom-url" data-focusable="true" data-focus-id="inp-edu-prom-url" type="url" placeholder="https://eduvulcan.pl" />
        </div>
        <div>
          <label class="m3-field-label" for="inp-edu-hebe-url">Adres komunikacji API (HebeCE)</label>
          <input class="m3-input" id="inp-edu-hebe-url" data-focusable="true" data-focus-id="inp-edu-hebe-url" type="url" placeholder="https://lekcjaplus.vulcan.net.pl" />
        </div>
        <div>
          <label class="m3-field-label" for="inp-edu-sso-url">Adres SSO (opcjonalnie)</label>
          <input class="m3-input" id="inp-edu-sso-url" data-focusable="true" data-focus-id="inp-edu-sso-url" type="url" placeholder="https://dziennik-logowanie.vulcan.net.pl" />
        </div>
        <div>
          <label class="m3-field-label" for="inp-edu-msg-url">Adres wiadomości (opcjonalnie)</label>
          <input class="m3-input" id="inp-edu-msg-url" data-focusable="true" data-focus-id="inp-edu-msg-url" type="url" placeholder="https://wiadomosci.eduvulcan.pl" />
        </div>
        <div>
          <label class="m3-field-label" for="inp-edu-uczen-url">Adres ucznia (opcjonalnie)</label>
          <input class="m3-input" id="inp-edu-uczen-url" data-focusable="true" data-focus-id="inp-edu-uczen-url" type="url" placeholder="https://uczen.eduvulcan.pl" />
        </div>`
          : ''
      }
      <button class="m3-btn m3-btn-filled" data-focusable="true" data-focus-id="submit-eduvulcan" data-action="submit-eduvulcan" ${disabled}>
        ${isLoggingIn ? 'Logowanie i rejestracja...' : 'Zaloguj do eduVULCAN'}
      </button>
    </div>`;
}
