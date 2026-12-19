import { defaultTransport, SzpontHttpTransport } from '../http';
import { RsaCredentialData } from '../../models/unified';
import { generateRsaKeyPair, randomUuidV4 } from './crypto';
import {
  formatVulcanLocalDateTime,
  getHebeSignatureHeaders,
  HEBE_CE_API_BASE_URL,
  HEBE_CE_IDENTITY,
  HEBE_IDENTITY,
  HebeHttpIdentity,
  isIphoneModel,
  VULCAN_TOKEN_PREFIXES,
} from './signer';
import {
  HebeAccount,
  HebeAnnouncement,
  HebeEnvelopeResponse,
  HebeExam,
  HebeGrade,
  HebeGradeAverage,
  HebeGradeSummary,
  HebeHomework,
  HebeLesson,
  HebeLuckyNumber,
  HebeMeeting,
  HebeMessage,
  HebeMessageAddress,
  HebeNote,
  HebePresenceExtra,
  HebePresenceMonthStats,
  HebePresenceSubjectStats,
  HebeSchedule,
  HebeSchoolInfo,
  HebeTeacher,
  HebeTimeslot,
  HebeVacation,
} from './models';

const INT_MIN = -2147483648;
const DEFAULT_PAGE_SIZE = 500;
const EPOCH_START_DATETIME = '1970-01-01 01:00:00';
const API_VERSION = 1;

export class HebeApiError extends Error {
  code?: number;
  constructor(message: string, code?: number) {
    super(message);
    this.name = 'HebeApiError';
    this.code = code;
  }
}

export async function createNewRsaCredential(
  deviceOs = 'Android',
  deviceModel = 'Samsung Smart TV',
): Promise<RsaCredentialData> {
  const kp = await generateRsaKeyPair();
  return {
    type: 'RSA_PEM',
    restUrl: null,
    certificate: kp.publicKey,
    privateKey: kp.privateKey,
    fingerprint: kp.fingerprint,
    notificationToken: null,
    deviceId: randomUuidV4(),
    deviceOs,
    deviceModel,
  };
}

function normalizeRestUrl(restUrl: string): string {
  const trimmed = restUrl.replace(/\/+$/, '');
  if (trimmed.endsWith('/api')) return trimmed;
  return `${trimmed}/api`;
}

export class VulcanHebeClient {
  private credential: RsaCredentialData;
  private identity: HebeHttpIdentity;
  private transport: SzpontHttpTransport;

  constructor(
    credential: RsaCredentialData,
    isHebeCe = false,
    transport: SzpontHttpTransport = defaultTransport,
  ) {
    this.credential = credential;
    this.identity = isHebeCe ? HEBE_CE_IDENTITY : HEBE_IDENTITY;
    this.transport = transport;
  }

  getCredential(): RsaCredentialData {
    return this.credential;
  }

  private buildBody(envelope: unknown): string {
    const now = new Date();
    const isApple = isIphoneModel(this.credential.deviceModel);
    return JSON.stringify({
      AppName: this.identity.appName,
      AppVersion: isApple ? this.identity.appVersionApple : this.identity.appVersion,
      NotificationToken: this.credential.notificationToken ?? '',
      API: API_VERSION,
      RequestId: randomUuidV4(),
      Timestamp: Math.floor(now.getTime() / 1000),
      TimestampFormatted: formatVulcanLocalDateTime(now),
      Envelope: envelope,
    });
  }

  async request<T = unknown>(params: {
    method: 'GET' | 'POST' | 'DELETE';
    endpoint: string;
    restUrl: string;
    pupilId?: number | null;
    query?: Record<string, string | number | boolean | null | undefined>;
    payload?: unknown;
    verifyResponse?: boolean;
  }): Promise<T | null> {
    const cleanRestUrl = normalizeRestUrl(params.restUrl);
    const cleanEndpoint = params.endpoint.replace(/^\/+/, '');
    const url = `${cleanRestUrl}/${cleanEndpoint}`;
    const body = params.payload !== undefined ? this.buildBody(params.payload) : null;
    const now = new Date();

    const sigHeaders = await getHebeSignatureHeaders({
      keyId: this.credential.fingerprint,
      privateKey: this.credential.privateKey,
      body,
      requestPath: url,
      timestamp: now,
    });

    const isApple = isIphoneModel(this.credential.deviceModel);
    const os = isApple ? this.identity.appOSApple : this.credential.deviceOs;
    const versionCode = isApple ? this.identity.appVersionCodeApple : this.identity.appVersionCode;

    const headers: Record<string, string> = {
      vOS: os,
      vVersionCode: versionCode,
      vAPI: String(API_VERSION),
      'User-Agent': this.identity.appUserAgent,
      'Content-Type': body !== null ? 'application/json; charset=utf-8' : 'application/json',
      ...sigHeaders,
    };
    if (params.pupilId !== null && params.pupilId !== undefined) {
      headers.vHint = String(params.pupilId);
    }

    const res = await this.transport.request({
      url,
      method: params.method,
      headers,
      body,
      query: params.query,
    });

    if (res.status !== 200) {
      throw new HebeApiError(`HTTP ${res.status}: ${res.body.slice(0, 300)}`, res.status);
    }

    if (res.body.includes('!DOCTYPE')) {
      throw new HebeApiError('Serwer zwrócił HTML zamiast JSON (nieprawidłowy typ odpowiedzi)');
    }

    if (params.verifyResponse === false) {
      return null;
    }

    const parsed = JSON.parse(res.body) as HebeEnvelopeResponse<T>;
    this.checkEnvelopeStatus(parsed.Status.Code, parsed.Status.Message);
    return (parsed.Envelope ?? null) as T | null;
  }

  private checkEnvelopeStatus(code: number, message: string): void {
    if (code === 0) return;
    const map: Record<number, string> = {
      [-1]: 'Błąd wewnętrzny serwera VULCAN',
      100: 'Nieprawidłowy podpis żądania (InvalidSignature)',
      101: 'Nieprawidłowy model zapytania',
      102: 'Brakujący nagłówek HTTP',
      103: 'Nieprawidłowy nagłówek HTTP',
      104: 'Nieprawidłowy symbol szkoły',
      154: 'Certyfikat urządzenia nie został odnaleziony — zaloguj się ponownie',
      200: 'Nie znaleziono encji',
      201: 'Ten token został już zużyty — wygeneruj nowy w dzienniku',
      202: 'Nieprawidłowy token rejestracyjny',
      203: 'Nieprawidłowy PIN',
      204: 'Token rejestracyjny wygasł',
      206: 'Nieprawidłowa wartość parametru',
      214: 'Naruszenie ograniczeń po stronie serwera',
    };
    const prefix = map[code] || `Błąd VULCAN (${code})`;
    throw new HebeApiError(`${prefix}: ${message}`, code);
  }

  async registerByToken(
    securityToken: string,
    pin: string,
    tenant: string,
    customHostUrl?: string,
  ): Promise<string> {
    const token = securityToken.trim().toUpperCase();
    const prefix = token.slice(0, 3);
    const baseUrl = customHostUrl?.trim() || VULCAN_TOKEN_PREFIXES[prefix];
    if (!baseUrl) {
      throw new HebeApiError(`Nieznany prefiks tokenu: ${prefix}. Możesz podać własny adres hosta.`);
    }
    const restUrl = `${baseUrl.replace(/\/+$/, '')}/${tenant.replace(/^\/+|\/+$/g, '')}/api`;
    const os = isIphoneModel(this.credential.deviceModel) ? 'iOS' : this.credential.deviceOs;

    await this.request({
      method: 'POST',
      endpoint: 'mobile/register/token',
      restUrl,
      payload: {
        OS: os,
        Certificate: this.credential.certificate,
        CertificateType: this.credential.type,
        DeviceModel: this.credential.deviceModel,
        SelfIdentifier: this.credential.deviceId,
        CertificateThumbprint: this.credential.fingerprint,
        SecurityToken: token,
        PIN: pin.trim(),
      },
    });

    this.credential.restUrl = restUrl;
    return restUrl;
  }

  async registerByJwt(
    tokens: string[],
    tenant: string,
    hebeCeBaseUrl = HEBE_CE_API_BASE_URL,
  ): Promise<string> {
    const restUrl = `${hebeCeBaseUrl.replace(/\/+$/, '')}/${tenant.replace(/^\/+|\/+$/g, '')}/api`;
    const os = isIphoneModel(this.credential.deviceModel) ? 'iOS' : this.credential.deviceOs;

    await this.request({
      method: 'POST',
      endpoint: 'mobile/register/jwt',
      restUrl,
      payload: {
        OS: os,
        Certificate: this.credential.certificate,
        CertificateType: this.credential.type,
        DeviceModel: this.credential.deviceModel,
        SelfIdentifier: this.credential.deviceId,
        CertificateThumbprint: this.credential.fingerprint,
        Tokens: tokens,
      },
    });

    this.credential.restUrl = restUrl;
    return restUrl;
  }

  async getAccounts(pupilId?: number): Promise<HebeAccount[]> {
    const restUrl = this.credential.restUrl;
    if (!restUrl) throw new HebeApiError('Brak restUrl — zarejestruj urządzenie najpierw');
    return (
      (await this.request<HebeAccount[]>({
        method: 'GET',
        restUrl,
        endpoint: 'mobile/register/hebe',
        query: { mode: 2 },
        pupilId,
      })) || []
    );
  }

  async getLuckyNumber(
    restUrl: string,
    pupilId: number,
    constituentUnitId: number,
    day = '1970-01-01',
  ): Promise<HebeLuckyNumber | null> {
    return await this.request<HebeLuckyNumber>({
      method: 'GET',
      restUrl,
      endpoint: 'mobile/school/lucky',
      query: { pupilId, constituentId: constituentUnitId, day },
      pupilId,
    });
  }

  async getGrades(restUrl: string, unitId: number, pupilId: number, periodId: number): Promise<HebeGrade[]> {
    return (
      (await this.request<HebeGrade[]>({
        method: 'GET',
        restUrl,
        endpoint: 'mobile/grade/byPupil',
        query: {
          unitId,
          pupilId,
          periodId,
          lastSyncDate: EPOCH_START_DATETIME,
          lastId: INT_MIN,
          pageSize: DEFAULT_PAGE_SIZE,
        },
        pupilId,
      })) || []
    );
  }

  async getGradesAverages(
    restUrl: string,
    unitId: number,
    pupilId: number,
    periodId: number,
  ): Promise<HebeGradeAverage[]> {
    return (
      (await this.request<HebeGradeAverage[]>({
        method: 'GET',
        restUrl,
        endpoint: 'mobile/grade/average/byPupil',
        query: {
          unitId,
          pupilId,
          periodId,
          lastId: INT_MIN,
          pageSize: DEFAULT_PAGE_SIZE,
          scope: 'auto',
        },
        pupilId,
      })) || []
    );
  }

  async getGradesSummary(
    restUrl: string,
    unitId: number,
    pupilId: number,
    periodId: number,
  ): Promise<HebeGradeSummary[]> {
    return (
      (await this.request<HebeGradeSummary[]>({
        method: 'GET',
        restUrl,
        endpoint: 'mobile/grade/summary/byPupil',
        query: {
          unitId,
          pupilId,
          periodId,
          lastId: INT_MIN,
          pageSize: DEFAULT_PAGE_SIZE,
        },
        pupilId,
      })) || []
    );
  }

  async getSchedule(
    restUrl: string,
    pupilId: number,
    dateFrom: string,
    dateTo: string,
  ): Promise<HebeSchedule[]> {
    return (
      (await this.request<HebeSchedule[]>({
        method: 'GET',
        restUrl,
        endpoint: 'mobile/schedule/withchanges/byPupil',
        query: {
          pupilId,
          dateFrom,
          dateTo,
          lastId: INT_MIN,
          pageSize: DEFAULT_PAGE_SIZE,
          lastSyncDate: EPOCH_START_DATETIME,
        },
        pupilId,
      })) || []
    );
  }

  async getCompletedLessons(
    restUrl: string,
    pupilId: number,
    dateFrom: string,
    dateTo: string,
  ): Promise<HebeLesson[]> {
    return (
      (await this.request<HebeLesson[]>({
        method: 'GET',
        restUrl,
        endpoint: 'mobile/lesson/byPupil',
        query: {
          pupilId,
          dateFrom,
          dateTo,
          lastSyncDate: EPOCH_START_DATETIME,
          lastId: INT_MIN,
          pageSize: DEFAULT_PAGE_SIZE,
        },
        pupilId,
      })) || []
    );
  }

  async getPresenceExtra(
    restUrl: string,
    pupilId: number,
    dateFrom: string,
    dateTo: string,
  ): Promise<HebePresenceExtra[]> {
    return (
      (await this.request<HebePresenceExtra[]>({
        method: 'GET',
        restUrl,
        endpoint: 'mobile/presence/extra/byPupil',
        query: {
          pupilId,
          dateFrom,
          dateTo,
          lastSyncDate: EPOCH_START_DATETIME,
          lastId: INT_MIN,
          pageSize: DEFAULT_PAGE_SIZE,
        },
        pupilId,
      })) || []
    );
  }

  async getPresenceMonthStats(
    restUrl: string,
    pupilId: number,
    periodId: number,
  ): Promise<HebePresenceMonthStats[]> {
    return (
      (await this.request<HebePresenceMonthStats[]>({
        method: 'GET',
        restUrl,
        endpoint: 'mobile/presence/stats/perMonth',
        query: { pupilId, periodId },
        pupilId,
      })) || []
    );
  }

  async getPresenceSubjectStats(
    restUrl: string,
    pupilId: number,
    periodId: number,
  ): Promise<HebePresenceSubjectStats[]> {
    return (
      (await this.request<HebePresenceSubjectStats[]>({
        method: 'GET',
        restUrl,
        endpoint: 'mobile/presence/stats/perSubject',
        query: { pupilId, periodId },
        pupilId,
      })) || []
    );
  }

  async getExams(restUrl: string, pupilId: number, dateFrom: string, dateTo: string): Promise<HebeExam[]> {
    return (
      (await this.request<HebeExam[]>({
        method: 'GET',
        restUrl,
        endpoint: 'mobile/exam/byPupil',
        query: {
          pupilId,
          dateFrom,
          dateTo,
          lastSyncDate: EPOCH_START_DATETIME,
          lastId: INT_MIN,
          pageSize: DEFAULT_PAGE_SIZE,
        },
        pupilId,
      })) || []
    );
  }

  async getHomework(
    restUrl: string,
    pupilId: number,
    dateFrom: string,
    dateTo: string,
  ): Promise<HebeHomework[]> {
    return (
      (await this.request<HebeHomework[]>({
        method: 'GET',
        restUrl,
        endpoint: 'mobile/homework/byPupil',
        query: {
          pupilId,
          dateFrom,
          dateTo,
          lastSyncDate: EPOCH_START_DATETIME,
          lastId: INT_MIN,
          pageSize: DEFAULT_PAGE_SIZE,
        },
        pupilId,
      })) || []
    );
  }

  async getNotes(restUrl: string, pupilId: number): Promise<HebeNote[]> {
    return (
      (await this.request<HebeNote[]>({
        method: 'GET',
        restUrl,
        endpoint: 'mobile/note/byPupil',
        query: {
          pupilId,
          lastId: INT_MIN,
          pageSize: DEFAULT_PAGE_SIZE,
          lastSyncDate: EPOCH_START_DATETIME,
        },
        pupilId,
      })) || []
    );
  }

  async getAnnouncements(restUrl: string, unitId: number, pupilId: number): Promise<HebeAnnouncement[]> {
    return (
      (await this.request<HebeAnnouncement[]>({
        method: 'GET',
        restUrl,
        endpoint: 'mobile/announcement/byPupil',
        query: {
          unitId,
          pupilId,
          view: 6,
          lastId: INT_MIN,
          pageSize: DEFAULT_PAGE_SIZE,
        },
        pupilId,
      })) || []
    );
  }

  async getMeetings(restUrl: string, pupilId: number, dateFrom: string): Promise<HebeMeeting[]> {
    return (
      (await this.request<HebeMeeting[]>({
        method: 'GET',
        restUrl,
        endpoint: 'mobile/meetings/byPupil',
        query: {
          pupilId,
          from: dateFrom,
          lastId: INT_MIN,
          pageSize: DEFAULT_PAGE_SIZE,
          lastSyncDate: EPOCH_START_DATETIME,
        },
        pupilId,
      })) || []
    );
  }

  async getVacations(restUrl: string, pupilId: number, dateFrom: string, dateTo: string): Promise<HebeVacation[]> {
    return (
      (await this.request<HebeVacation[]>({
        method: 'GET',
        restUrl,
        endpoint: 'mobile/school/vacation',
        query: {
          pupilId,
          dateFrom,
          dateTo,
          lastId: INT_MIN,
          pageSize: DEFAULT_PAGE_SIZE,
          lastSyncDate: EPOCH_START_DATETIME,
        },
        pupilId,
      })) || []
    );
  }

  async getTeachers(restUrl: string, periodId: number, pupilId: number): Promise<HebeTeacher[]> {
    return (
      (await this.request<HebeTeacher[]>({
        method: 'GET',
        restUrl,
        endpoint: 'mobile/teacher/byPeriod',
        query: {
          periodId,
          pupilId,
          lastId: INT_MIN,
          pageSize: DEFAULT_PAGE_SIZE,
          lastSyncDate: EPOCH_START_DATETIME,
        },
        pupilId,
      })) || []
    );
  }

  async getSchoolInfo(restUrl: string, pupilId: number): Promise<HebeSchoolInfo[]> {
    return (
      (await this.request<HebeSchoolInfo[]>({
        method: 'GET',
        restUrl,
        endpoint: 'mobile/school/info',
        query: { pupilId, lastSyncDate: EPOCH_START_DATETIME },
        pupilId,
      })) || []
    );
  }

  async getTimeslots(pupilId?: number): Promise<HebeTimeslot[]> {
    const restUrl = this.credential.restUrl;
    if (!restUrl) throw new HebeApiError('Brak restUrl');
    return (
      (await this.request<HebeTimeslot[]>({
        method: 'GET',
        restUrl,
        endpoint: 'mobile/dictionary/timeslot',
        query: pupilId !== undefined ? { pupilId } : undefined,
        pupilId,
      })) || []
    );
  }

  async getAddressbook(restUrl: string, box: string, pupilId?: number): Promise<HebeMessageAddress[]> {
    return (
      (await this.request<HebeMessageAddress[]>({
        method: 'GET',
        restUrl,
        endpoint: 'mobile/addressbook',
        query: { box },
        pupilId,
      })) || []
    );
  }

  async getMessages(
    restUrl: string,
    folder: 'received' | 'sent' | 'deleted',
    box: string,
    pupilId: number,
  ): Promise<HebeMessage[]> {
    return (
      (await this.request<HebeMessage[]>({
        method: 'GET',
        restUrl,
        endpoint: `mobile/messages/${folder}/byBox`,
        query: {
          box,
          pupilId,
          lastId: INT_MIN,
          pageSize: DEFAULT_PAGE_SIZE,
          lastSyncDate: EPOCH_START_DATETIME,
        },
        pupilId,
      })) || []
    );
  }

  async markMessageAsRead(restUrl: string, boxKey: string, messageKey: string, pupilId?: number): Promise<void> {
    await this.request({
      method: 'POST',
      restUrl,
      endpoint: 'mobile/messages/status',
      pupilId,
      payload: {
        BoxKey: boxKey,
        MessageKey: messageKey,
        Status: 1,
      },
    });
  }

  async sendMessage(
    restUrl: string,
    pupilId: number,
    params: {
      senderKey: string;
      senderName: string;
      receiverKeys: Array<{ globalKey: string; name: string }>;
      subject: string;
      content: string;
      partition?: string;
    },
  ): Promise<void> {
    const now = new Date();
    const globalKey = randomUuidV4();
    await this.request({
      method: 'POST',
      restUrl,
      endpoint: 'mobile/messages',
      pupilId,
      payload: {
        Id: 0,
        GlobalKey: globalKey,
        Partition: params.partition || '',
        ThreadKey: globalKey,
        Subject: params.subject,
        Content: params.content,
        Status: 1,
        Owner: params.senderKey,
        SentAt: formatVulcanLocalDateTime(now),
        Sender: {
          GlobalKey: params.senderKey,
          Name: params.senderName,
        },
        Receiver: params.receiverKeys.map((r) => ({
          GlobalKey: r.globalKey,
          Name: r.name,
        })),
        Attachments: [],
        Importance: false,
        Withdrawn: false,
        Folder: 2,
      },
    });
  }
}
