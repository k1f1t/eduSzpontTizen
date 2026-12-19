import { defaultTransport, SzpontHttpTransport } from '../http';
import {
  LibrusCredentials,
  MessageFolder,
  MessageItem,
  RecipientInfo,
} from '../../models/unified';
import {
  LIBRUS_API_URL,
  LIBRUS_MESSAGES_URL,
  LIBRUS_SYNERGIA_GATEWAY_URL,
  LIBRUS_SYNERGIA_URL,
  LIBRUS_USER_AGENT,
  SYNERGIA_USER_AGENT,
} from './constants';
import { LibrusAuthClient } from './librusAuth';
import {
  LibrusAttendanceRaw,
  LibrusAttendanceTypeRaw,
  LibrusBehaviourGradeRaw,
  LibrusClassResponse,
  LibrusClassroom,
  LibrusEventCategoryRaw,
  LibrusEventRaw,
  LibrusGradeCategory,
  LibrusGradeComment,
  LibrusGradeRaw,
  LibrusHomeworkApiRaw,
  LibrusLessonMapping,
  LibrusMeResponse,
  LibrusNoteCategoryRaw,
  LibrusNoteRaw,
  LibrusPtMeetingRaw,
  LibrusSchoolNoticeRaw,
  LibrusSchoolResponse,
  LibrusSubject,
  LibrusTeacherFreeDayRaw,
  LibrusTimetableLessonRaw,
  LibrusUnit,
  LibrusUser,
} from './models';

function decodeBase64Utf8(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  if (!clean) return '';
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}

function encodeBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildXmlServiceBody(params?: Record<string, string | number>): string {
  const inner = params
    ? Object.entries(params)
        .map(([k, v]) => `<${k}>${escapeXml(String(v))}</${k}>`)
        .join('')
    : '';
  return `<service><header/><data>${inner}</data></service>`;
}

function xmlTagText(xml: string, tag: string): string {
  const re = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i');
  const m = xml.match(re);
  if (!m) return '';
  return m[1].replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '').trim();
}

function xmlAllTagBlocks(xml: string, tag: string): string[] {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'gi');
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    out.push(m[1]);
  }
  return out;
}

export class LibrusClient {
  private creds: LibrusCredentials;
  private auth: LibrusAuthClient;
  private transport: SzpontHttpTransport;
  private sessionId: string;

  constructor(
    creds: LibrusCredentials,
    sessionId = 'librus',
    transport: SzpontHttpTransport = defaultTransport,
  ) {
    this.creds = creds;
    this.sessionId = sessionId;
    this.transport = transport;
    this.auth = new LibrusAuthClient(sessionId, transport);
  }

  getCredentials(): LibrusCredentials {
    return this.creds;
  }

  private buildApiHeaders(includeJson = false): Record<string, string> {
    if (this.creds.loginMode === 'synergia') {
      const headers: Record<string, string> = {
        'User-Agent': SYNERGIA_USER_AGENT,
        'X-Requested-With': 'XMLHttpRequest',
        Referer: this.creds.synergiaPanelUrl || `${LIBRUS_SYNERGIA_URL}/rodzic/index`,
      };
      if (includeJson) headers['Content-Type'] = 'application/json';
      return headers;
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.creds.apiAccessToken}`,
      'User-Agent': LIBRUS_USER_AGENT,
    };
    if (includeJson) headers['Content-Type'] = 'application/json';
    return headers;
  }

  private getApiBaseUrl(): string {
    return this.creds.loginMode === 'synergia' ? LIBRUS_SYNERGIA_GATEWAY_URL : LIBRUS_API_URL;
  }

  async apiGet<T>(endpoint: string): Promise<T> {
    this.creds = await this.auth.ensureApiToken(this.creds);
    const url = `${this.getApiBaseUrl()}/${endpoint.replace(/^\/+/, '')}`;
    let res = await this.transport.request({
      url,
      method: 'GET',
      sessionId: this.sessionId,
      headers: this.buildApiHeaders(false),
    });

    if (res.status === 401) {
      if (this.creds.loginMode === 'synergia') {
        this.creds = await this.auth.ensureSynergiaGatewaySession(this.creds, true);
      } else {
        this.creds.apiTokenExpiry = 0;
        this.creds = await this.auth.ensureApiToken(this.creds);
      }
      res = await this.transport.request({
        url,
        method: 'GET',
        sessionId: this.sessionId,
        headers: this.buildApiHeaders(false),
      });
    }

    if (res.status === 503) {
      throw new Error('Przerwa techniczna API Librus');
    }

    if (res.status !== 200) {
      let msg = `HTTP ${res.status}`;
      try {
        const errJson = JSON.parse(res.body) as { Code?: string; Message?: string };
        msg = errJson.Message || errJson.Code || msg;
      } catch {
        // ignore
      }
      throw new Error(`Błąd Librus API (${endpoint}): ${msg}`);
    }

    return JSON.parse(res.body) as T;
  }

  async apiPost<T>(endpoint: string, payload?: unknown): Promise<T> {
    this.creds = await this.auth.ensureApiToken(this.creds);
    const url = `${this.getApiBaseUrl()}/${endpoint.replace(/^\/+/, '')}`;
    let res = await this.transport.request({
      url,
      method: 'POST',
      sessionId: this.sessionId,
      headers: this.buildApiHeaders(Boolean(payload)),
      body: payload ? JSON.stringify(payload) : undefined,
    });
    if (res.status === 401) {
      if (this.creds.loginMode === 'synergia') {
        this.creds = await this.auth.ensureSynergiaGatewaySession(this.creds, true);
      } else {
        this.creds.apiTokenExpiry = 0;
        this.creds = await this.auth.ensureApiToken(this.creds);
      }
      res = await this.transport.request({
        url,
        method: 'POST',
        sessionId: this.sessionId,
        headers: this.buildApiHeaders(Boolean(payload)),
        body: payload ? JSON.stringify(payload) : undefined,
      });
    }
    if (res.status !== 200 && res.status !== 201) {
      throw new Error(`Błąd Librus API POST (${endpoint}): HTTP ${res.status}`);
    }
    return (res.body ? JSON.parse(res.body) : {}) as T;
  }

  async getMe(): Promise<LibrusMeResponse['Me']> {
    return (await this.apiGet<LibrusMeResponse>('Me')).Me;
  }

  async getSchool(): Promise<LibrusSchoolResponse['School']> {
    return (await this.apiGet<LibrusSchoolResponse>('Schools')).School;
  }

  async getClass(): Promise<LibrusClassResponse['Class']> {
    return (await this.apiGet<LibrusClassResponse>('Classes')).Class;
  }

  async getUnits(): Promise<LibrusUnit[]> {
    return (await this.apiGet<{ Units?: LibrusUnit[] }>('Units')).Units || [];
  }

  async getUsers(): Promise<LibrusUser[]> {
    return (await this.apiGet<{ Users?: LibrusUser[] }>('Users')).Users || [];
  }

  async getSubjects(): Promise<LibrusSubject[]> {
    return (await this.apiGet<{ Subjects?: LibrusSubject[] }>('Subjects')).Subjects || [];
  }

  async getClassrooms(): Promise<LibrusClassroom[]> {
    return (await this.apiGet<{ Classrooms?: LibrusClassroom[] }>('Classrooms')).Classrooms || [];
  }

  async getLessons(): Promise<LibrusLessonMapping[]> {
    return (await this.apiGet<{ Lessons?: LibrusLessonMapping[] }>('Lessons')).Lessons || [];
  }

  async getTimetable(weekStart: string): Promise<Record<string, LibrusTimetableLessonRaw[][]>> {
    const res = await this.apiGet<{ Timetable?: Record<string, LibrusTimetableLessonRaw[][]> }>(
      `Timetables?weekStart=${encodeURIComponent(weekStart)}`,
    );
    return res.Timetable || {};
  }

  async getGrades(): Promise<LibrusGradeRaw[]> {
    return (await this.apiGet<{ Grades?: LibrusGradeRaw[] }>('Grades')).Grades || [];
  }

  async getGradeCategories(): Promise<LibrusGradeCategory[]> {
    return (
      (await this.apiGet<{ Categories?: LibrusGradeCategory[] }>('Grades/Categories')).Categories ||
      []
    );
  }

  async getGradeComments(): Promise<LibrusGradeComment[]> {
    return (
      (await this.apiGet<{ Comments?: LibrusGradeComment[] }>('Grades/Comments')).Comments || []
    );
  }

  async getBehaviourGrades(): Promise<LibrusBehaviourGradeRaw[]> {
    return (
      (await this.apiGet<{ Grades?: LibrusBehaviourGradeRaw[] }>('BehaviourGrades/Points')).Grades ||
      []
    );
  }

  async getBehaviourGradeCategories(): Promise<Array<{ Id: number; Name: string }>> {
    return (
      (
        await this.apiGet<{ Categories?: Array<{ Id: number; Name: string }> }>(
          'BehaviourGrades/Points/Categories',
        )
      ).Categories || []
    );
  }

  async getAttendances(): Promise<LibrusAttendanceRaw[]> {
    return (await this.apiGet<{ Attendances?: LibrusAttendanceRaw[] }>('Attendances')).Attendances || [];
  }

  async getAttendanceTypes(): Promise<LibrusAttendanceTypeRaw[]> {
    return (
      (await this.apiGet<{ Types?: LibrusAttendanceTypeRaw[] }>('Attendances/Types')).Types || []
    );
  }

  async getEvents(): Promise<LibrusEventRaw[]> {
    return (await this.apiGet<{ HomeWorks?: LibrusEventRaw[] }>('HomeWorks')).HomeWorks || [];
  }

  async getEventCategories(): Promise<LibrusEventCategoryRaw[]> {
    return (
      (await this.apiGet<{ Categories?: LibrusEventCategoryRaw[] }>('HomeWorks/Categories'))
        .Categories || []
    );
  }

  async getHomeworkFromApi(): Promise<LibrusHomeworkApiRaw[]> {
    return (
      (await this.apiGet<{ HomeWorkAssignments?: LibrusHomeworkApiRaw[] }>('HomeWorkAssignments'))
        .HomeWorkAssignments || []
    );
  }

  async getNotes(): Promise<LibrusNoteRaw[]> {
    return (await this.apiGet<{ Notes?: LibrusNoteRaw[] }>('Notes')).Notes || [];
  }

  async getNoteCategories(): Promise<LibrusNoteCategoryRaw[]> {
    return (
      (await this.apiGet<{ Categories?: LibrusNoteCategoryRaw[] }>('Notes/Categories')).Categories ||
      []
    );
  }

  async getSchoolNotices(): Promise<LibrusSchoolNoticeRaw[]> {
    return (
      (await this.apiGet<{ SchoolNotices?: LibrusSchoolNoticeRaw[] }>('SchoolNotices'))
        .SchoolNotices || []
    );
  }

  async markSchoolNoticeRead(idString: string): Promise<void> {
    await this.apiPost(`SchoolNotices/MarkAsRead/${encodeURIComponent(idString)}`);
  }

  async getLuckyNumber(): Promise<{ LuckyNumber: number; LuckyNumberDay: string } | null> {
    const res = await this.apiGet<{
      LuckyNumber?: { LuckyNumber?: number; LuckyNumberDay?: string };
    }>('LuckyNumbers');
    if (!res.LuckyNumber || !res.LuckyNumber.LuckyNumber) return null;
    return {
      LuckyNumber: res.LuckyNumber.LuckyNumber,
      LuckyNumberDay: res.LuckyNumber.LuckyNumberDay || '',
    };
  }

  async getPtMeetings(): Promise<LibrusPtMeetingRaw[]> {
    return (
      (
        await this.apiGet<{ ParentTeacherConferences?: LibrusPtMeetingRaw[] }>(
          'ParentTeacherConferences',
        )
      ).ParentTeacherConferences || []
    );
  }

  async getTeacherFreeDays(): Promise<LibrusTeacherFreeDayRaw[]> {
    return (
      (await this.apiGet<{ TeacherFreeDays?: LibrusTeacherFreeDayRaw[] }>('TeacherFreeDays'))
        .TeacherFreeDays || []
    );
  }

  /**
   * Pobiera numer z dziennika oraz zadania domowe ze scrapera Synergii (bez wymaganego Premium!).
   */
  async getSynergiaStudentNumber(): Promise<number | null> {
    const ok = await this.auth.ensureSynergiaWebSession(this.creds);
    if (!ok) return null;
    const res = await this.transport.request({
      url: `${LIBRUS_SYNERGIA_URL}/informacja`,
      method: 'GET',
      sessionId: this.sessionId,
      headers: {
        'User-Agent': this.creds.loginMode === 'synergia' ? SYNERGIA_USER_AGENT : LIBRUS_USER_AGENT,
      },
    });
    if (res.body.includes('stop.png')) return null;
    if (typeof DOMParser !== 'undefined') {
      const doc = new DOMParser().parseFromString(res.body, 'text/html');
      const rows = doc.querySelectorAll('table.form tbody tr');
      const numText = rows[2]?.querySelector('td')?.textContent?.trim();
      const parsed = numText ? parseInt(numText, 10) : NaN;
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  }

  async getSynergiaHomeworkHtml(
    dateFrom: string,
    dateTo: string,
  ): Promise<
    Array<{
      id: string;
      subjectName: string;
      teacherName: string;
      topic: string;
      addedDate: string;
      deadline: string;
    }>
  > {
    const ok = await this.auth.ensureSynergiaWebSession(this.creds);
    if (!ok) return [];

    const body = `dataOd=${encodeURIComponent(dateFrom)}&dataDo=${encodeURIComponent(dateTo)}&przedmiot=-1`;
    const res = await this.transport.request({
      url: `${LIBRUS_SYNERGIA_URL}/moje_zadania`,
      method: 'POST',
      sessionId: this.sessionId,
      headers: {
        'User-Agent': this.creds.loginMode === 'synergia' ? SYNERGIA_USER_AGENT : LIBRUS_USER_AGENT,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });
    if (res.body.includes('stop.png')) return [];

    return parseSynergiaHomeworkHtml(res.body);
  }

  /**
   * Wiadomości XML (wiadomosci.librus.pl/module/...) z automatycznym fallbackiem na HTML Synergii.
   */
  private async messagesXmlRequest(
    module: string,
    parameters?: Record<string, string | number>,
  ): Promise<string> {
    const res = await this.transport.request({
      url: `${LIBRUS_MESSAGES_URL}/${module}`,
      method: 'POST',
      sessionId: this.sessionId,
      headers: {
        'User-Agent': SYNERGIA_USER_AGENT,
        'Content-Type': 'application/xml',
      },
      body: buildXmlServiceBody(parameters),
    });

    const xml = res.body;
    if (
      xml.includes('stop.png') ||
      xml.includes('eAccessDeny') ||
      xml.includes('<status>error</status>') ||
      xml.includes('eVarWhitThisNameNotExists')
    ) {
      throw new Error('Brak dostępu do modułu wiadomości Librus XML');
    }
    return xml;
  }

  async getMessages(folder: MessageFolder): Promise<MessageItem[]> {
    if (folder === 'deleted') return [];
    const msgOk = await this.auth.ensureMessagesWebSession(this.creds);
    if (msgOk) {
      try {
        const endpoint = folder === 'sent' ? 'Outbox/action/GetList' : 'Inbox/action/GetList';
        const xml = await this.messagesXmlRequest(endpoint, { archive: 0 });
        return parseLibrusXmlMessageList(xml, folder);
      } catch {
        // fallback na Synergia HTML poniżej
      }
    }

    const synOk = await this.auth.ensureSynergiaWebSession(this.creds);
    if (!synOk) {
      throw new Error('Nie udało się otworzyć sesji wiadomości Librus');
    }
    const synFolder = folder === 'sent' ? '6' : '5';
    const res = await this.transport.request({
      url: `${LIBRUS_SYNERGIA_URL}/wiadomosci/${synFolder}`,
      method: 'GET',
      sessionId: this.sessionId,
      headers: {
        'User-Agent': this.creds.loginMode === 'synergia' ? SYNERGIA_USER_AGENT : LIBRUS_USER_AGENT,
      },
    });
    if (res.body.includes('stop.png')) {
      throw new Error('Sesja Synergia wygasła podczas pobierania wiadomości');
    }
    return parseSynergiaMessagesHtml(res.body, folder);
  }

  async getMessageDetails(messageId: string, folder: MessageFolder): Promise<MessageItem> {
    const msgOk = await this.auth.ensureMessagesWebSession(this.creds);
    if (msgOk) {
      try {
        const xml = await this.messagesXmlRequest('GetMessage', {
          messageId,
          archive: 0,
        });
        const dataBlock = xmlTagText(xml, 'data') || xml;
        const encodedBody = xmlTagText(dataBlock, 'Message');
        const body = decodeBase64Utf8(encodedBody)
          .replace(/<!\[CDATA\[/g, '')
          .replace(/\]\]>/g, '')
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<[^>]+>/g, '')
          .trim();

        const attBlocks = xmlAllTagBlocks(dataBlock, 'ArrayItem');
        const attachments = attBlocks
          .map((b) => ({
            id: xmlTagText(b, 'id'),
            name: xmlTagText(b, 'filename'),
          }))
          .filter((a) => a.name);

        const subject = xmlTagText(dataBlock, 'topic') || '(brak tematu)';
        const sendDate = xmlTagText(dataBlock, 'sendDate');
        const senderName = `${xmlTagText(dataBlock, 'senderFirstName')} ${xmlTagText(dataBlock, 'senderLastName')}`.trim();
        const senderId = xmlTagText(dataBlock, 'senderId');

        return {
          id: messageId,
          globalKey: messageId,
          folder,
          subject,
          correspondent: senderName || 'Nadawca',
          sentAt: sendDate.slice(0, 16),
          isUnread: false,
          hasAttachments: attachments.length > 0,
          body,
          attachments,
          senderKey: senderId || undefined,
        };
      } catch {
        // fallback na HTML Synergii
      }
    }

    const synFolder = folder === 'sent' ? '6' : '5';
    const res = await this.transport.request({
      url: `${LIBRUS_SYNERGIA_URL}/wiadomosci/1/${synFolder}/${messageId}/f0`,
      method: 'GET',
      sessionId: this.sessionId,
      headers: {
        'User-Agent': this.creds.loginMode === 'synergia' ? SYNERGIA_USER_AGENT : LIBRUS_USER_AGENT,
      },
    });

    const content = extractSynergiaMessageContentHtml(res.body);
    return {
      id: messageId,
      globalKey: messageId,
      folder,
      subject: '(wiadomość)',
      correspondent: '',
      sentAt: '',
      isUnread: false,
      hasAttachments: false,
      body: content,
    };
  }

  async getMessageRecipients(): Promise<RecipientInfo[]> {
    const msgOk = await this.auth.ensureMessagesWebSession(this.creds);
    if (!msgOk) return [];
    const typesXml = await this.messagesXmlRequest('Receivers/action/GetTypes', {
      includeClass: 1,
    });
    const typeItems = xmlAllTagBlocks(typesXml, 'ArrayItem')
      .map((b) => ({ id: xmlTagText(b, 'id'), name: xmlTagText(b, 'name') }))
      .filter((t) => t.id && t.id !== 'contactsGroups');

    const recipients: RecipientInfo[] = [];
    const seen = new Set<string>();
    for (const t of typeItems) {
      try {
        const listXml = await this.messagesXmlRequest('Receivers/action/GetListForType', {
          receiverType: t.id,
        });
        const items = xmlAllTagBlocks(listXml, 'ArrayItem');
        for (const item of items) {
          if (item.includes('<list>')) continue;
          const id = xmlTagText(item, 'id');
          const label = xmlTagText(item, 'label');
          if (id && label && !seen.has(id)) {
            seen.add(id);
            recipients.push({ id, name: label, role: t.name });
          }
        }
      } catch {
        // pomiń typ z błędem
      }
    }
    return recipients;
  }

  async sendMessage(recipientIds: string[], subject: string, text: string): Promise<void> {
    const msgOk = await this.auth.ensureMessagesWebSession(this.creds);
    if (!msgOk) {
      throw new Error('Wysyłanie wiadomości w Librus wymaga sesji wiadomosci.librus.pl');
    }
    const xml = await this.messagesXmlRequest('SendMessage', {
      topic: encodeBase64Utf8(subject),
      message: encodeBase64Utf8(text),
      receivers: recipientIds.join(','),
      actions: encodeBase64Utf8('<Actions/>'),
    });
    const status = xmlTagText(xml, 'status');
    if (status !== 'ok') {
      throw new Error('Nie udało się wysłać wiadomości w Librus');
    }
  }
}

export function parseLibrusXmlMessageList(xml: string, folder: MessageFolder): MessageItem[] {
  const dataMatch = xml.match(/<GetList>[\s\S]*?<data>([\s\S]*?)<\/data>/i);
  const block = dataMatch ? dataMatch[1] : xml;
  const items = xmlAllTagBlocks(block, 'ArrayItem');
  return items
    .map((el): MessageItem | null => {
      const id = xmlTagText(el, 'messageId');
      if (!id) return null;
      const subject = xmlTagText(el, 'topic') || '(brak tematu)';
      const readDate = xmlTagText(el, 'readDate');
      const sendDate = xmlTagText(el, 'sendDate');
      const first = xmlTagText(
        el,
        folder === 'sent' ? 'receiverFirstName' : 'senderFirstName',
      );
      const last = xmlTagText(
        el,
        folder === 'sent' ? 'receiverLastName' : 'senderLastName',
      );
      const hasAtt = xmlTagText(el, 'isAnyFileAttached') === '1';

      return {
        id,
        globalKey: id,
        folder,
        subject,
        correspondent: `${first} ${last}`.trim() || 'Nieznany',
        sentAt: sendDate.slice(0, 16),
        isUnread: folder === 'received' && !readDate,
        hasAttachments: hasAtt,
      };
    })
    .filter((m): m is MessageItem => m !== null);
}

export function parseSynergiaMessagesHtml(html: string, folder: MessageFolder): MessageItem[] {
  const out: MessageItem[] = [];
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('.decorated.stretch tbody > tr').forEach((tr) => {
      const cells = tr.querySelectorAll('td');
      if (cells.length < 5) return;
      const link = cells[3].querySelector('a');
      if (!link) return;
      const href = link.getAttribute('href') || '';
      const idMatch = href.match(/\/wiadomosci\/\d+\/\d+\/(\d+)/) || href.match(/\/(\d+)\//);
      const id = idMatch ? idMatch[1] : href.split('/').pop() || '';
      if (!id) return;
      const subject = (link.textContent || '').trim();
      const sender = (cells[2].textContent || '').split('(')[0].trim();
      const dateStr = (cells[4].textContent || '').trim().slice(0, 16);
      const isUnread = Boolean(cells[2].getAttribute('style')) || tr.classList.contains('unread');
      const hasAtt = cells[1].querySelectorAll('img').length > 0;

      out.push({
        id,
        globalKey: id,
        folder,
        subject,
        correspondent: sender,
        sentAt: dateStr,
        isUnread,
        hasAttachments: hasAtt,
      });
    });
  }
  return out;
}

export function extractSynergiaMessageContentHtml(html: string): string {
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const el = doc.querySelector('.container-message-content');
    if (el) {
      return (el.innerHTML || '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]*>/g, '')
        .trim();
    }
  }
  const m = html.match(/class=["'][^"']*container-message-content[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  if (!m) return '';
  return m[1]
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .trim();
}

export function parseSynergiaHomeworkHtml(
  html: string,
): Array<{
  id: string;
  subjectName: string;
  teacherName: string;
  topic: string;
  addedDate: string;
  deadline: string;
}> {
  const out: Array<{
    id: string;
    subjectName: string;
    teacherName: string;
    topic: string;
    addedDate: string;
    deadline: string;
  }> = [];

  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('table.myHomeworkTable > tbody > tr').forEach((tr) => {
      const tds = tr.querySelectorAll('td');
      if (tds.length < 10) return;
      const onclick = tds[9].querySelector('input')?.getAttribute('onclick') || '';
      const idMatch = onclick.match(/\/podglad\/([0-9]+)'/);
      if (!idMatch) return;
      out.push({
        id: idMatch[1],
        subjectName: (tds[0].textContent || '').trim(),
        teacherName: (tds[1].textContent || '').trim(),
        topic: (tds[2].textContent || '').trim(),
        addedDate: (tds[4].textContent || '').trim(),
        deadline: (tds[6].textContent || '').trim(),
      });
    });
    return out;
  }

  // Fallback regex dla testów Node bez DOMParser
  const tbodyMatch = html.match(/<table[^>]*myHomeworkTable[^>]*>[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/i);
  if (!tbodyMatch) return out;
  const trRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let trM: RegExpExecArray | null;
  while ((trM = trRe.exec(tbodyMatch[1])) !== null) {
    const tds: string[] = [];
    const tdRe = /<td[^>]*>([\s\S]*?)<\/td>/gi;
    let tdM: RegExpExecArray | null;
    while ((tdM = tdRe.exec(trM[1])) !== null) {
      tds.push(tdM[1]);
    }
    if (tds.length < 10) continue;
    const idMatch = tds[9].match(/\/podglad\/([0-9]+)'/);
    if (!idMatch) continue;
    const strip = (s: string) => s.replace(/<[^>]+>/g, '').trim();
    out.push({
      id: idMatch[1],
      subjectName: strip(tds[0]),
      teacherName: strip(tds[1]),
      topic: strip(tds[2]),
      addedDate: strip(tds[4]),
      deadline: strip(tds[6]),
    });
  }
  return out;
}
