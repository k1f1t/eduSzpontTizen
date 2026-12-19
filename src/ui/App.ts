import { setConfiguredProxyUrl, shouldUseProxy } from '../api/http';
import {
  MessageFolder,
  MessageItem,
  RecipientInfo,
  StudentDashboardData,
} from '../models/unified';
import {
  addDaysYmd,
  getMondayOfWeek,
  sessionManager,
} from '../services/sessionManager';
import { focusElement, initTvInputController } from '../tizen/tvInput';
import { esc, providerName } from './helpers';
import { iconSvg, MaterialIconName } from './icons';
import { LoginProviderTab, renderAccountsView } from './views/accountsView';
import { AttendanceTab, renderAttendanceView } from './views/attendanceView';
import { renderDashboardView } from './views/dashboardView';
import { renderGradesView } from './views/gradesView';
import { renderMessagesView } from './views/messagesView';
import { renderNotesAndSchoolView } from './views/notesView';
import { renderTasksView } from './views/tasksView';
import { renderTimetableView } from './views/timetableView';

type NavSection =
  | 'dashboard'
  | 'timetable'
  | 'grades'
  | 'attendance'
  | 'tasks'
  | 'messages'
  | 'notes'
  | 'accounts';

interface ComposeState {
  open: boolean;
  recipients: RecipientInfo[];
  selectedRecipientId: string;
  recipientPickerOpen: boolean;
  loadingRecipients: boolean;
  sending: boolean;
  replyTo?: MessageItem;
  defaultSubject: string;
}

export class EduSzpontTvApp {
  private root: HTMLElement;
  private activeSection: NavSection = 'dashboard';
  private weekStart: string = getMondayOfWeek();
  private dashboardData: StudentDashboardData | null = null;
  private isSyncing = false;

  // Grades state
  private selectedSubject: string | null = null;
  private selectedPeriodId: number | 'all' = 'all';

  // Attendance state
  private attendanceTab: AttendanceTab = 'records';

  // Messages state
  private msgFolder: MessageFolder = 'received';
  private messages: MessageItem[] = [];
  private selectedMessage: MessageItem | null = null;
  private messagesLoading = false;
  private messagesError: string | null = null;

  // Login / Accounts state
  private loginTab: LoginProviderTab = 'librus';
  private librusMode: 'portal' | 'synergia' | 'jst' = 'portal';
  private vulcanMode: 'token' | 'qr' = 'token';
  private eduCustomServerOpen = false;
  private isLoggingIn = false;
  private loginError: string | null = null;

  // Modals
  private compose: ComposeState = {
    open: false,
    recipients: [],
    selectedRecipientId: '',
    recipientPickerOpen: false,
    loadingRecipients: false,
    sending: false,
    defaultSubject: '',
  };
  private studentSwitchOpen = false;

  // Toast
  private toastMsg: { text: string; isError: boolean } | null = null;
  private toastTimer: number | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    if (sessionManager.getAccounts().length === 0) {
      this.activeSection = 'accounts';
    }
    this.bindEvents();
    initTvInputController({
      onBack: () => this.handleBack(),
      onRedKey: () => void this.syncCurrentAccount(),
      onGreenKey: () => this.toggleStudentModal(),
      onYellowKey: () => this.navigate('accounts'),
      onBlueKey: () => this.navigate('messages'),
      onChannelUp: () => this.handleChannelStep(1),
      onChannelDown: () => this.handleChannelStep(-1),
    });
    this.render();
    if (sessionManager.getActiveAccount()) {
      void this.syncCurrentAccount();
    }
  }

  private showToast(text: string, isError = false): void {
    this.toastMsg = { text, isError };
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastMsg = null;
      this.render();
    }, 4000);
    this.render();
  }

  private handleBack(): void {
    if (this.compose.open) {
      if (this.compose.recipientPickerOpen) {
        this.compose.recipientPickerOpen = false;
        this.render();
        return;
      }
      this.compose.open = false;
      this.render();
      return;
    }
    if (this.studentSwitchOpen) {
      this.studentSwitchOpen = false;
      this.render();
      return;
    }
    const active = document.activeElement;
    if (active && !active.closest('#sidebar')) {
      const navItem = this.root.querySelector<HTMLElement>(
        `#sidebar .nav-item[data-nav="${this.activeSection}"]`,
      );
      focusElement(navItem);
      return;
    }
    if (this.activeSection !== 'dashboard' && sessionManager.getActiveAccount()) {
      this.navigate('dashboard');
      return;
    }
    try {
      window.tizen?.application?.getCurrentApplication()?.exit();
    } catch {
      // poza Tizenem
    }
  }

  private handleChannelStep(dir: 1 | -1): void {
    if (this.activeSection === 'timetable') {
      this.weekStart = addDaysYmd(this.weekStart, dir * 7);
      void this.syncCurrentAccount();
    } else if (this.activeSection === 'grades') {
      const acc = sessionManager.getActiveAccount();
      if (!acc || acc.periods.length === 0) return;
      const opts: Array<number | 'all'> = ['all', ...acc.periods.map((p) => p.id)];
      const idx = opts.indexOf(this.selectedPeriodId);
      const next = opts[(idx + dir + opts.length) % opts.length];
      this.selectedPeriodId = next;
      this.render();
    }
  }

  private toggleStudentModal(): void {
    if (sessionManager.getAccounts().length === 0) return;
    this.studentSwitchOpen = !this.studentSwitchOpen;
    this.render();
  }

  private navigate(section: NavSection): void {
    if (!sessionManager.getActiveAccount() && section !== 'accounts') {
      this.showToast('Najpierw dodaj konto e-dziennika.', true);
      this.activeSection = 'accounts';
      this.render();
      return;
    }
    this.activeSection = section;
    this.render();
    if (section === 'messages' && this.messages.length === 0 && !this.messagesLoading) {
      void this.loadMessages(this.msgFolder);
    }
  }

  private async syncCurrentAccount(): Promise<void> {
    const acc = sessionManager.getActiveAccount();
    if (!acc || this.isSyncing) return;

    this.isSyncing = true;
    this.render();
    try {
      const data = await sessionManager.fetchDashboardData(acc, this.weekStart);
      this.dashboardData = data;
      const curPeriod = acc.periods.find((p) => p.current);
      if (this.selectedPeriodId === 'all' && curPeriod) {
        this.selectedPeriodId = curPeriod.id;
      }
      if (this.activeSection === 'messages') {
        await this.loadMessages(this.msgFolder);
      }
    } catch (err) {
      this.showToast(
        `Błąd synchronizacji: ${err instanceof Error ? err.message : String(err)}`,
        true,
      );
    } finally {
      this.isSyncing = false;
      this.render();
    }
  }

  private async loadMessages(folder: MessageFolder): Promise<void> {
    const acc = sessionManager.getActiveAccount();
    if (!acc) return;
    this.msgFolder = folder;
    this.messagesLoading = true;
    this.messagesError = null;
    this.selectedMessage = null;
    this.render();

    try {
      const list = await sessionManager.fetchMessages(acc, folder);
      this.messages = list;
      if (list.length > 0) {
        await this.selectMessage(list[0].globalKey);
      }
    } catch (err) {
      this.messagesError = err instanceof Error ? err.message : String(err);
      this.messages = [];
    } finally {
      this.messagesLoading = false;
      this.render();
    }
  }

  private async selectMessage(globalKey: string): Promise<void> {
    const acc = sessionManager.getActiveAccount();
    const found = this.messages.find((m) => m.globalKey === globalKey);
    if (!acc || !found) return;
    this.selectedMessage = found;
    this.render();

    if (found.body === undefined) {
      try {
        const detailed = await sessionManager.fetchMessageDetails(acc, found);
        this.messages = this.messages.map((m) => (m.globalKey === globalKey ? detailed : m));
        this.selectedMessage = detailed;
        this.render();
      } catch (err) {
        this.showToast(
          `Nie udało się pobrać treści: ${err instanceof Error ? err.message : String(err)}`,
          true,
        );
      }
    }
  }

  private async openComposeModal(replyTo?: MessageItem): Promise<void> {
    const acc = sessionManager.getActiveAccount();
    if (!acc) return;
    const preselected = this.compose.recipients[0]?.id || '';
    this.compose = {
      open: true,
      recipients: this.compose.recipients,
      selectedRecipientId: preselected,
      recipientPickerOpen: false,
      loadingRecipients: this.compose.recipients.length === 0,
      sending: false,
      replyTo,
      defaultSubject: replyTo ? `RE: ${replyTo.subject.replace(/^RE:\s*/i, '')}` : '',
    };
    this.render();

    if (this.compose.recipients.length === 0) {
      try {
        const list = await sessionManager.fetchRecipients(acc);
        this.compose.recipients = list;
        if (!this.compose.selectedRecipientId && list[0]) {
          this.compose.selectedRecipientId = list[0].id;
        }
      } catch {
        this.compose.recipients = [];
      } finally {
        this.compose.loadingRecipients = false;
        this.render();
      }
    }
  }

  private async handleSendMessage(): Promise<void> {
    const acc = sessionManager.getActiveAccount();
    if (!acc) return;
    const subEl = document.getElementById('compose-subject') as HTMLInputElement | null;
    const bodyEl = document.getElementById('compose-body') as HTMLTextAreaElement | null;

    const recId = this.compose.selectedRecipientId;
    const recObj = this.compose.recipients.find((r) => r.id === recId);
    const subject = subEl?.value.trim() || '';
    const content = bodyEl?.value.trim() || '';

    if (!recId || !subject || !content) {
      this.showToast('Wybierz odbiorcę oraz wpisz temat i treść wiadomości.', true);
      return;
    }

    this.compose.sending = true;
    this.render();
    try {
      await sessionManager.sendMessage(
        acc,
        [recId],
        [recObj?.name || 'Odbiorca'],
        subject,
        content,
        this.compose.replyTo,
      );
      this.compose.open = false;
      this.showToast('Wiadomość została wysłana.');
      await this.loadMessages('sent');
    } catch (err) {
      this.showToast(
        `Błąd wysyłania: ${err instanceof Error ? err.message : String(err)}`,
        true,
      );
    } finally {
      this.compose.sending = false;
      this.render();
    }
  }

  private async handleLoginAction(action: string): Promise<void> {
    const val = (id: string) =>
      (document.getElementById(id) as HTMLInputElement | null)?.value ?? '';

    this.loginError = null;
    this.isLoggingIn = true;
    this.render();

    try {
      if (action === 'submit-librus') {
        if (this.librusMode === 'portal') {
          await sessionManager.loginLibrusPortal(val('inp-librus-email'), val('inp-librus-pass'));
        } else if (this.librusMode === 'synergia') {
          await sessionManager.loginLibrusSynergia(
            val('inp-librus-login'),
            val('inp-librus-syn-pass'),
          );
        } else {
          await sessionManager.loginLibrusJst(val('inp-librus-jst-code'), val('inp-librus-jst-pin'));
        }
      } else if (action === 'submit-vulcan') {
        if (this.vulcanMode === 'token') {
          await sessionManager.loginVulcanToken(
            val('inp-vulcan-token'),
            val('inp-vulcan-pin'),
            val('inp-vulcan-symbol'),
            val('inp-vulcan-host'),
          );
        } else {
          await sessionManager.loginVulcanQr(val('inp-vulcan-qr'), val('inp-vulcan-qr-pin'));
        }
      } else if (action === 'submit-eduvulcan') {
        await sessionManager.loginEduVulcan(val('inp-edu-login'), val('inp-edu-pass'), {
          prometheusBaseUrl: val('inp-edu-prom-url'),
          hebeBaseUrl: val('inp-edu-hebe-url'),
          ssoBaseUrl: val('inp-edu-sso-url'),
          messagesBaseUrl: val('inp-edu-msg-url'),
          uczenBaseUrl: val('inp-edu-uczen-url'),
        });
      }

      this.messages = [];
      this.selectedMessage = null;
      this.dashboardData = null;
      this.activeSection = 'dashboard';
      this.showToast('Zalogowano pomyślnie.');
      await this.syncCurrentAccount();
    } catch (err) {
      this.loginError = err instanceof Error ? err.message : String(err);
    } finally {
      this.isLoggingIn = false;
      this.render();
    }
  }

  private bindEvents(): void {
    this.root.addEventListener('click', (e) => {
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>(
        '[data-nav], [data-action], [data-period], [data-subject], [data-att-tab], [data-msg-folder], [data-msg-key], [data-login-tab], [data-librus-mode], [data-vulcan-mode], [data-select-account], [data-remove-account], [data-pick-recipient]',
      );
      if (!target) return;

      const nav = target.dataset.nav as NavSection | undefined;
      if (nav) {
        this.navigate(nav);
        return;
      }

      const period = target.dataset.period;
      if (period) {
        this.selectedPeriodId = period === 'all' ? 'all' : Number(period);
        this.render();
        return;
      }

      const subject = target.dataset.subject;
      if (subject) {
        this.selectedSubject = subject;
        this.render();
        return;
      }

      const attTab = target.dataset.attTab as AttendanceTab | undefined;
      if (attTab) {
        this.attendanceTab = attTab;
        this.render();
        return;
      }

      const msgFolder = target.dataset.msgFolder as MessageFolder | undefined;
      if (msgFolder) {
        void this.loadMessages(msgFolder);
        return;
      }

      const msgKey = target.dataset.msgKey;
      if (msgKey) {
        void this.selectMessage(msgKey);
        return;
      }

      const loginTab = target.dataset.loginTab as LoginProviderTab | undefined;
      if (loginTab) {
        this.loginTab = loginTab;
        this.loginError = null;
        this.render();
        return;
      }

      const librusMode = target.dataset.librusMode as 'portal' | 'synergia' | 'jst' | undefined;
      if (librusMode) {
        this.librusMode = librusMode;
        this.render();
        return;
      }

      const vulcanMode = target.dataset.vulcanMode as 'token' | 'qr' | undefined;
      if (vulcanMode) {
        this.vulcanMode = vulcanMode;
        this.render();
        return;
      }

      const pickRec = target.dataset.pickRecipient;
      if (pickRec !== undefined) {
        this.compose.selectedRecipientId = pickRec;
        this.compose.recipientPickerOpen = false;
        this.render();
        return;
      }

      const selAcc = target.dataset.selectAccount;
      if (selAcc) {
        sessionManager.setActiveAccount(selAcc);
        this.studentSwitchOpen = false;
        this.dashboardData = null;
        this.messages = [];
        this.selectedMessage = null;
        this.activeSection = 'dashboard';
        void this.syncCurrentAccount();
        return;
      }

      const remAcc = target.dataset.removeAccount;
      if (remAcc) {
        sessionManager.removeAccount(remAcc);
        this.dashboardData = null;
        this.messages = [];
        this.selectedMessage = null;
        this.render();
        if (sessionManager.getActiveAccount()) {
          void this.syncCurrentAccount();
        }
        return;
      }

      const action = target.dataset.action;
      if (!action) return;

      if (action === 'sync') {
        void this.syncCurrentAccount();
      } else if (action === 'week-prev') {
        this.weekStart = addDaysYmd(this.weekStart, -7);
        void this.syncCurrentAccount();
      } else if (action === 'week-next') {
        this.weekStart = addDaysYmd(this.weekStart, 7);
        void this.syncCurrentAccount();
      } else if (action === 'week-today') {
        this.weekStart = getMondayOfWeek();
        void this.syncCurrentAccount();
      } else if (action === 'toggle-edu-custom') {
        this.eduCustomServerOpen = !this.eduCustomServerOpen;
        this.render();
      } else if (action === 'compose-msg') {
        void this.openComposeModal();
      } else if (action === 'reply-msg' && this.selectedMessage) {
        void this.openComposeModal(this.selectedMessage);
      } else if (action === 'toggle-recipient-picker') {
        this.compose.recipientPickerOpen = !this.compose.recipientPickerOpen;
        this.render();
      } else if (action === 'close-compose') {
        this.compose.open = false;
        this.render();
      } else if (action === 'send-compose') {
        void this.handleSendMessage();
      } else if (action === 'open-student-switch') {
        this.toggleStudentModal();
      } else if (action === 'close-student-switch') {
        this.studentSwitchOpen = false;
        this.render();
      } else if (action === 'save-proxy') {
        const inp = document.getElementById('proxy-url-input') as HTMLInputElement | null;
        setConfiguredProxyUrl(inp?.value || '');
        this.showToast('Zapisano ustawienia Proxy.');
      } else if (action === 'test-proxy') {
        void this.testProxyConnection();
      } else if (
        action === 'submit-librus' ||
        action === 'submit-vulcan' ||
        action === 'submit-eduvulcan'
      ) {
        void this.handleLoginAction(action);
      }
    });
  }

  private async testProxyConnection(): Promise<void> {
    const inp = document.getElementById('proxy-url-input') as HTMLInputElement | null;
    if (inp) setConfiguredProxyUrl(inp.value);
    const { useProxy, baseUrl } = shouldUseProxy(false);
    if (!useProxy) {
      this.showToast('Proxy nie jest skonfigurowane (tryb bezpośredni Tizen TV).', true);
      return;
    }
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      const json = (await res.json()) as { ok?: boolean };
      if (json.ok) {
        this.showToast('Połączenie z Companion Proxy działa poprawnie.');
      } else {
        this.showToast('Proxy odpowiedziało, ale status jest nieznany.', true);
      }
    } catch (err) {
      this.showToast(
        `Brak połączenia z Proxy: ${err instanceof Error ? err.message : String(err)}`,
        true,
      );
    }
  }

  private getSidebarRightZone(): string {
    const acc = sessionManager.getActiveAccount();
    if (!acc || this.activeSection === 'accounts') return 'login-tabs';
    if (this.activeSection === 'messages') return 'header';
    if (!this.dashboardData) return 'header';
    switch (this.activeSection) {
      case 'dashboard':
      case 'timetable':
      case 'grades':
      case 'attendance':
        return 'header';
      case 'tasks':
        return 'tasks-left';
      case 'notes':
        return 'notes-left';
      default:
        return 'header';
    }
  }

  private renderMainContent(): string {
    const acc = sessionManager.getActiveAccount();
    if (!acc || this.activeSection === 'accounts') {
      return renderAccountsView({
        accounts: sessionManager.getAccounts(),
        activeAccountId: acc?.id ?? null,
        loginTab: this.loginTab,
        librusMode: this.librusMode,
        vulcanMode: this.vulcanMode,
        eduCustomServerOpen: this.eduCustomServerOpen,
        isLoggingIn: this.isLoggingIn,
        loginError: this.loginError,
      });
    }

    if (this.activeSection === 'messages') {
      return renderMessagesView({
        folder: this.msgFolder,
        messages: this.messages,
        selectedMessage: this.selectedMessage,
        loading: this.messagesLoading,
        error: this.messagesError,
      });
    }

    if (!this.dashboardData) {
      return `
        <div class="m3-header">
          <div>
            <div class="m3-title">${this.isSyncing ? 'Synchronizacja...' : 'Brak pobranych danych'}</div>
            <div class="m3-subtitle">${esc(acc.fullName)} • ${esc(acc.schoolName)}</div>
          </div>
          <div class="m3-actions" data-nav-zone="header" data-nav-axis="horizontal" data-zone-left="sidebar">
            <button class="m3-btn m3-btn-filled" data-focusable="true" data-focus-id="empty-sync" data-action="sync">
              ${iconSvg('refresh', 18)}
              <span>Pobierz dane</span>
            </button>
          </div>
        </div>
        <div class="m3-card"><div class="m3-empty">${this.isSyncing ? 'Łączenie z serwerem dziennika...' : 'Naciśnij Pobierz dane lub czerwony przycisk na pilocie.'}</div></div>
      `;
    }

    if (this.activeSection === 'dashboard') {
      const unread = this.messages.filter((m) => m.isUnread).length;
      return renderDashboardView(acc, this.dashboardData, unread);
    }
    if (this.activeSection === 'timetable') {
      return renderTimetableView(this.dashboardData, this.weekStart);
    }
    if (this.activeSection === 'grades') {
      return renderGradesView(acc, this.dashboardData, this.selectedSubject, this.selectedPeriodId);
    }
    if (this.activeSection === 'attendance') {
      return renderAttendanceView(this.dashboardData, this.attendanceTab);
    }
    if (this.activeSection === 'tasks') {
      return renderTasksView(this.dashboardData);
    }
    return renderNotesAndSchoolView(this.dashboardData);
  }

  private renderModals(): string {
    const accounts = sessionManager.getAccounts();
    const active = sessionManager.getActiveAccount();

    const studentModal = this.studentSwitchOpen
      ? `
      <div class="modal-overlay open">
        <div class="modal-dialog">
          <div class="m3-header" style="margin-bottom:14px;">
            <div class="m3-title" style="font-size:24px;">Przełącz ucznia</div>
            <div class="m3-actions" data-nav-zone="modal-header" data-nav-axis="horizontal" data-zone-down="modal-students">
              <button class="m3-btn" data-focusable="true" data-focus-id="close-student-switch" data-action="close-student-switch">
                ${iconSvg('close', 18)}
                <span>Zamknij</span>
              </button>
            </div>
          </div>
          <div class="m3-list" data-nav-zone="modal-students" data-nav-axis="vertical" data-zone-up="modal-header">
            ${accounts
              .map(
                (a) => `
              <button class="m3-row ${a.id === active?.id ? 'selected' : ''}" data-focusable="true" data-focus-id="modal-acc-${esc(a.id)}" data-select-account="${esc(a.id)}">
                <div>
                  <div class="m3-row-title">${esc(a.fullName)} <span class="m3-tag">${esc(providerName(a.provider))}</span></div>
                  <div class="m3-row-meta">${esc(a.schoolName)} • ${esc(a.className || '—')}</div>
                </div>
                <span class="m3-tag ${a.id === active?.id ? 'good' : ''}">${a.id === active?.id ? 'Aktywny' : 'Wybierz'}</span>
              </button>`,
              )
              .join('')}
          </div>
        </div>
      </div>`
      : '';

    const selectedRec = this.compose.recipients.find(
      (r) => r.id === this.compose.selectedRecipientId,
    );

    const composeModal = this.compose.open
      ? `
      <div class="modal-overlay open">
        <div class="modal-dialog">
          <div class="m3-header" style="margin-bottom:14px;">
            <div class="m3-title" style="font-size:24px;">${this.compose.replyTo ? 'Odpowiedz na wiadomość' : 'Nowa wiadomość'}</div>
            <div class="m3-actions" data-nav-zone="compose-head" data-nav-axis="horizontal" data-zone-down="compose-form">
              <button class="m3-btn" data-focusable="true" data-focus-id="close-compose" data-action="close-compose">
                ${iconSvg('close', 18)}
                <span>Anuluj</span>
              </button>
            </div>
          </div>

          <div class="m3-form" data-nav-zone="compose-form" data-nav-axis="vertical" data-zone-up="compose-head">
            <div>
              <span class="m3-field-label">Odbiorca</span>
              <button class="m3-btn" style="width:100%; justify-content:space-between;" data-focusable="true" data-focus-id="compose-rec-toggle" data-action="toggle-recipient-picker">
                <span>${
                  this.compose.loadingRecipients
                    ? 'Ładowanie odbiorców...'
                    : esc(selectedRec ? selectedRec.name : 'Wybierz odbiorcę')
                }</span>
                <span>${this.compose.recipientPickerOpen ? '▲' : '▼'}</span>
              </button>
            </div>

            ${
              this.compose.recipientPickerOpen
                ? `<div class="m3-card" style="max-height:220px; overflow-y:auto; padding:8px;">
                    ${
                      this.compose.recipients.length === 0
                        ? '<div class="m3-empty" style="padding:14px;">Brak listy odbiorców</div>'
                        : this.compose.recipients
                            .map(
                              (r) => `
                            <button class="m3-row ${r.id === this.compose.selectedRecipientId ? 'selected' : ''}" data-focusable="true" data-focus-id="rec-${esc(r.id)}" data-pick-recipient="${esc(r.id)}">
                              <span class="m3-row-title">${esc(r.name)}</span>
                              ${r.role ? `<span class="m3-row-meta">${esc(r.role)}</span>` : ''}
                            </button>`,
                            )
                            .join('')
                    }
                  </div>`
                : ''
            }

            <div>
              <label class="m3-field-label" for="compose-subject">Temat</label>
              <input class="m3-input" id="compose-subject" data-focusable="true" data-focus-id="compose-subject" type="text" value="${esc(this.compose.defaultSubject)}" placeholder="Temat wiadomości" />
            </div>
            <div>
              <label class="m3-field-label" for="compose-body">Treść</label>
              <textarea class="m3-textarea" id="compose-body" data-focusable="true" data-focus-id="compose-body" placeholder="Wpisz treść wiadomości..."></textarea>
            </div>
            <button class="m3-btn m3-btn-filled" data-focusable="true" data-focus-id="send-compose" data-action="send-compose" ${this.compose.sending ? 'disabled' : ''}>
              ${iconSvg('send', 18)}
              <span>${this.compose.sending ? 'Wysyłanie...' : 'Wyślij wiadomość'}</span>
            </button>
          </div>
        </div>
      </div>`
      : '';

    return studentModal + composeModal;
  }

  render(): void {
    // Zachowaj fokus oraz pozycję przewijania przed przebudową DOM
    const prevFocus = document.activeElement as HTMLElement | null;
    const prevFocusId = prevFocus?.getAttribute('data-focus-id') || null;
    const prevMainScroll = document.getElementById('main-content')?.scrollTop || 0;

    // Zachowaj wpisane wartości pól w formularzach logowania i wiadomości przed przeładowaniem (np. po rozwinięciu sekcji)
    const preservedInputs = new Map<string, string>();
    this.root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input[id], textarea[id]').forEach((el) => {
      preservedInputs.set(el.id, el.value);
    });

    const acc = sessionManager.getActiveAccount();
    const navItems: Array<{ id: NavSection; icon: MaterialIconName; label: string }> = [
      { id: 'dashboard', icon: 'home', label: 'Pulpit' },
      { id: 'timetable', icon: 'calendar', label: 'Plan lekcji' },
      { id: 'grades', icon: 'grades', label: 'Oceny' },
      { id: 'attendance', icon: 'attendance', label: 'Frekwencja' },
      { id: 'tasks', icon: 'tasks', label: 'Sprawdziany' },
      { id: 'messages', icon: 'mail', label: 'Wiadomości' },
      { id: 'notes', icon: 'campaign', label: 'Uwagi i Szkoła' },
      { id: 'accounts', icon: 'settings', label: 'Konta i Proxy' },
    ];

    this.root.innerHTML = `
      <div class="tv-shell">
        <aside id="sidebar" data-nav-zone="sidebar" data-nav-axis="vertical" data-nav-remember="true" data-zone-right="${this.getSidebarRightZone()}">
          <div class="rail-header">
            <div class="rail-title">eduSzpont</div>
            <div class="rail-subtitle">Tizen TV</div>
          </div>
          ${
            acc
              ? `
            <button class="student-chip" data-focusable="true" data-focus-id="student-switcher" data-action="open-student-switch">
              <div style="min-width:0;">
                <div class="student-chip-name">${esc(acc.fullName)}</div>
                <div class="student-chip-meta">${esc(providerName(acc.provider))} • ${esc(acc.className || 'Uczeń')}</div>
              </div>
              ${iconSvg('swap', 18)}
            </button>`
              : ''
          }
          <nav class="nav-list">
            ${navItems
              .map(
                (n) => `
              <button class="nav-item ${this.activeSection === n.id ? 'active' : ''}" data-focusable="true" data-focus-id="nav-${n.id}" data-nav="${n.id}">
                ${iconSvg(n.icon, 20)}
                <span>${n.label}</span>
              </button>`,
              )
              .join('')}
          </nav>
        </aside>

        <main id="main-content">
          ${this.renderMainContent()}
        </main>
      </div>

      <footer class="tv-legend">
        <div class="legend-group">
          <span>▲▼◀▶ Nawigacja</span>
          <span><strong>OK</strong> Wybierz</span>
          <span><strong>BACK</strong> Wstecz</span>
          <span><strong>CH±</strong> Tydzień / Okres</span>
        </div>
        <div class="legend-group">
          <span><i class="dot dot-red"></i>Odśwież</span>
          <span><i class="dot dot-green"></i>Uczeń</span>
          <span><i class="dot dot-yellow"></i>Konta</span>
          <span><i class="dot dot-blue"></i>Wiadomości</span>
        </div>
      </footer>

      ${this.renderModals()}
      ${this.toastMsg ? `<div class="toast ${this.toastMsg.isError ? 'error' : ''}">${esc(this.toastMsg.text)}</div>` : ''}
    `;

    // Przywróć wartości pól tekstowych
    preservedInputs.forEach((val, id) => {
      const el = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null;
      if (el && !el.value) el.value = val;
    });

    const mainEl = document.getElementById('main-content');
    if (mainEl) mainEl.scrollTop = prevMainScroll;

    // Przywróć fokus deterministycznie według data-focus-id
    let nextFocus: HTMLElement | null = null;
    if (this.compose.open || this.studentSwitchOpen) {
      if (prevFocusId) {
        nextFocus = this.root.querySelector<HTMLElement>(
          `.modal-overlay.open [data-focus-id="${CSS.escape(prevFocusId)}"]`,
        );
      }
      if (!nextFocus) {
        nextFocus = this.root.querySelector<HTMLElement>('.modal-overlay.open [data-focusable="true"]');
      }
    } else if (prevFocusId) {
      nextFocus = this.root.querySelector<HTMLElement>(
        `[data-focus-id="${CSS.escape(prevFocusId)}"]`,
      );
    }

    if (!nextFocus) {
      nextFocus = this.root.querySelector<HTMLElement>(
        `#sidebar .nav-item[data-nav="${this.activeSection}"]`,
      );
    }
    focusElement(nextFocus);
  }
}
