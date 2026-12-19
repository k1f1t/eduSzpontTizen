import { LibrusAuthClient } from '../api/librus/librusAuth';
import { LibrusClient } from '../api/librus/librusClient';
import {
  mapLibrusAnnouncements,
  mapLibrusAttendances,
  mapLibrusEvents,
  mapLibrusGrades,
  mapLibrusHomeworkFromApi,
  mapLibrusMeetings,
  mapLibrusNotes,
  mapLibrusSchoolDetails,
  mapLibrusTeachers,
  mapLibrusTimetable,
} from '../api/librus/mapper';
import { createNewRsaCredential, VulcanHebeClient } from '../api/vulcan/hebeClient';
import {
  mapHebeAccount,
  mapHebeAnnouncements,
  mapHebeAverages,
  mapHebeExams,
  mapHebeGrades,
  mapHebeHomework,
  mapHebeLessonsAndPresence,
  mapHebeMeetings,
  mapHebeMessages,
  mapHebeMonthStats,
  mapHebeNotes,
  mapHebeSchedule,
  mapHebeSchoolInfo,
  mapHebeSubjectStats,
  mapHebeSummaries,
  mapHebeTeachers,
  mapHebeVacations,
  mapPrometheusMessageDetails,
  mapPrometheusMessages,
} from '../api/vulcan/mapper';
import {
  PROMETHEUS_REAL_URLS,
  PrometheusLoginClient,
  PrometheusMessagesClient,
  PrometheusServerUrls,
} from '../api/vulcan/prometheusAuth';
import { decodeVulcanQr } from '../api/vulcan/qrDecoder';
import {
  LibrusCredentials,
  MessageFolder,
  MessageItem,
  PeriodInfo,
  RecipientInfo,
  StudentAccount,
  StudentDashboardData,
  VulcanCredentials,
} from '../models/unified';

const ACCOUNTS_KEY = 'eduSzpontTizen.accounts.v1';
const ACTIVE_ACCOUNT_KEY = 'eduSzpontTizen.activeAccountId.v1';

export function formatYmd(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getMondayOfWeek(date = new Date()): string {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return formatYmd(d);
}

export function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return formatYmd(dt);
}

function normalizeOptionalUrl(url?: string): string | undefined {
  const trimmed = url?.trim();
  return trimmed ? trimmed.replace(/\/+$/, '') : undefined;
}

function getLibrusSessionId(creds: LibrusCredentials): string {
  if (creds.sessionKey) return creds.sessionKey;
  const ident = creds.synergiaLogin || creds.jstCode || creds.portalEmail || 'acc';
  return `librus-${creds.loginMode}-${ident}`;
}

export class SessionManager {
  private accounts: StudentAccount[] = [];
  private activeAccountId: string | null = null;
  private prometheusMsgClients = new Map<string, PrometheusMessagesClient>();

  constructor() {
    this.loadFromStorage();
  }

  private loadFromStorage(): void {
    try {
      const raw = localStorage.getItem(ACCOUNTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as StudentAccount[];
        // Odfiltruj ewentualne stare nieobsługiwane wpisy
        this.accounts = parsed.filter(
          (a) => a.provider === 'librus' || a.provider === 'vulcan' || a.provider === 'eduvulcan',
        );
      }
      this.activeAccountId = localStorage.getItem(ACTIVE_ACCOUNT_KEY);
      if (
        this.accounts.length > 0 &&
        (!this.activeAccountId || !this.accounts.some((a) => a.id === this.activeAccountId))
      ) {
        this.activeAccountId = this.accounts[0].id;
      }
    } catch {
      this.accounts = [];
      this.activeAccountId = null;
    }
  }

  private saveToStorage(): void {
    try {
      localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(this.accounts));
      if (this.activeAccountId) {
        localStorage.setItem(ACTIVE_ACCOUNT_KEY, this.activeAccountId);
      } else {
        localStorage.removeItem(ACTIVE_ACCOUNT_KEY);
      }
    } catch {
      // ignore
    }
  }

  getAccounts(): StudentAccount[] {
    return this.accounts;
  }

  getActiveAccount(): StudentAccount | null {
    if (!this.activeAccountId) return this.accounts[0] ?? null;
    return this.accounts.find((a) => a.id === this.activeAccountId) ?? this.accounts[0] ?? null;
  }

  setActiveAccount(accountId: string): void {
    this.activeAccountId = accountId;
    this.saveToStorage();
  }

  addOrUpdateAccounts(newAccounts: StudentAccount[]): void {
    for (const acc of newAccounts) {
      const idx = this.accounts.findIndex((a) => a.id === acc.id);
      if (idx >= 0) {
        this.accounts[idx] = acc;
      } else {
        this.accounts.push(acc);
      }
    }
    if (newAccounts.length > 0) {
      this.activeAccountId = newAccounts[0].id;
    }
    this.saveToStorage();
  }

  removeAccount(accountId: string): void {
    this.accounts = this.accounts.filter((a) => a.id !== accountId);
    this.prometheusMsgClients.delete(accountId);
    if (this.activeAccountId === accountId) {
      this.activeAccountId = this.accounts[0]?.id ?? null;
    }
    this.saveToStorage();
  }

  async loginVulcanToken(
    token: string,
    pin: string,
    symbol: string,
    customHost?: string,
  ): Promise<StudentAccount[]> {
    const rsa = await createNewRsaCredential('Android', 'Samsung Smart TV');
    const client = new VulcanHebeClient(rsa, false);
    await client.registerByToken(token, pin, symbol, normalizeOptionalUrl(customHost));
    const hebeAccounts = await client.getAccounts();
    if (hebeAccounts.length === 0) {
      throw new Error('Brak uczniów przypisanych do tego tokenu VULCAN');
    }

    const creds: VulcanCredentials = {
      kind: 'vulcan',
      rsa,
      tenant: symbol.trim(),
    };
    const mapped = hebeAccounts.map((a) => mapHebeAccount(a, 'vulcan', creds));
    this.addOrUpdateAccounts(mapped);
    return mapped;
  }

  async loginVulcanQr(qrText: string, pin: string): Promise<StudentAccount[]> {
    const decoded = decodeVulcanQr(qrText);
    return this.loginVulcanToken(decoded.token, pin, decoded.symbol, decoded.host);
  }

  async loginEduVulcan(
    login: string,
    password: string,
    customUrls?: Partial<PrometheusServerUrls>,
  ): Promise<StudentAccount[]> {
    const urls: PrometheusServerUrls = {
      prometheusBaseUrl: normalizeOptionalUrl(customUrls?.prometheusBaseUrl) || PROMETHEUS_REAL_URLS.prometheusBaseUrl,
      hebeBaseUrl: normalizeOptionalUrl(customUrls?.hebeBaseUrl) || PROMETHEUS_REAL_URLS.hebeBaseUrl,
      ssoBaseUrl: normalizeOptionalUrl(customUrls?.ssoBaseUrl) || PROMETHEUS_REAL_URLS.ssoBaseUrl,
      messagesBaseUrl: normalizeOptionalUrl(customUrls?.messagesBaseUrl) || PROMETHEUS_REAL_URLS.messagesBaseUrl,
      uczenBaseUrl: normalizeOptionalUrl(customUrls?.uczenBaseUrl) || PROMETHEUS_REAL_URLS.uczenBaseUrl,
    };

    const promHelper = new PrometheusLoginClient(urls.prometheusBaseUrl, `prom-${Date.now()}`);
    const loginResult = await promHelper.login(login, password, 'Samsung Smart TV');

    const mappedAll: StudentAccount[] = [];
    for (const [tenant, tokens] of Object.entries(loginResult.tokensByTenant)) {
      if (tokens.length === 0) continue;
      const rsa = await createNewRsaCredential('Android', 'Samsung Smart TV');
      const client = new VulcanHebeClient(rsa, true);
      await client.registerByJwt(tokens, tenant, urls.hebeBaseUrl);
      const hebeAccounts = await client.getAccounts();

      const creds: VulcanCredentials = {
        kind: 'eduvulcan',
        rsa,
        tenant,
        prometheusBaseUrl: urls.prometheusBaseUrl,
        hebeBaseUrl: urls.hebeBaseUrl,
        messagesBaseUrl: urls.messagesBaseUrl,
        ssoBaseUrl: urls.ssoBaseUrl,
        uczenBaseUrl: urls.uczenBaseUrl,
        prometheusLogin: login.trim(),
        prometheusPassword: password,
        prometheusAccessToken: loginResult.mainAccessToken,
      };
      for (const acc of hebeAccounts) {
        mappedAll.push(mapHebeAccount(acc, 'eduvulcan', creds));
      }
    }

    if (mappedAll.length === 0) {
      throw new Error('Nie znaleziono uczniów na koncie eduVULCAN');
    }
    this.addOrUpdateAccounts(mappedAll);
    return mappedAll;
  }

  async loginLibrusPortal(email: string, password: string): Promise<StudentAccount[]> {
    const auth = new LibrusAuthClient('librus-login');
    const res = await auth.loginPortal(email, password);
    const mapped: StudentAccount[] = [];

    for (const sAcc of res.accounts) {
      const apiToken =
        sAcc.accessToken || (await auth.getFreshSynergiaToken(res.portalAccessToken, sAcc.login));
      const creds: LibrusCredentials = {
        kind: 'librus',
        loginMode: 'portal',
        sessionKey: `librus-portal-${sAcc.login || email.trim()}`,
        portalEmail: email.trim(),
        portalPassword: password,
        portalAccessToken: res.portalAccessToken,
        portalRefreshToken: res.portalRefreshToken,
        portalTokenExpiry: res.portalTokenExpiry,
        synergiaLogin: sAcc.login,
        apiAccessToken: apiToken,
        apiTokenExpiry: Math.floor(Date.now() / 1000) + 6 * 3600,
        studentName: sAcc.studentName,
        schoolName: sAcc.schoolName,
      };
      const account = await this.buildLibrusStudentAccount(creds, sAcc.id);
      mapped.push(account);
    }

    this.addOrUpdateAccounts(mapped);
    return mapped;
  }

  async loginLibrusSynergia(username: string, password: string): Promise<StudentAccount[]> {
    const cleanUser = username.trim();
    const sessionKey = `librus-synergia-${cleanUser}`;
    const auth = new LibrusAuthClient(sessionKey);
    const tok = await auth.loginSynergiaDirect(cleanUser, password);
    const creds: LibrusCredentials = {
      kind: 'librus',
      loginMode: 'synergia',
      sessionKey,
      synergiaLogin: cleanUser,
      synergiaPassword: password,
      synergiaPanelUrl: tok.synergiaPanelUrl,
      synergiaSessionId: tok.synergiaSessionId,
      synergiaSessionExpiry: tok.synergiaSessionExpiry,
      apiAccessToken: tok.apiAccessToken,
      apiRefreshToken: tok.apiRefreshToken,
      apiTokenExpiry: tok.apiTokenExpiry,
    };
    const account = await this.buildLibrusStudentAccount(creds);
    this.addOrUpdateAccounts([account]);
    return [account];
  }

  async loginLibrusJst(code: string, pin: string): Promise<StudentAccount[]> {
    const cleanCode = code.trim();
    const sessionKey = `librus-jst-${cleanCode}`;
    const auth = new LibrusAuthClient(sessionKey);
    const tok = await auth.loginJst(cleanCode, pin);
    const creds: LibrusCredentials = {
      kind: 'librus',
      loginMode: 'jst',
      sessionKey,
      jstCode: cleanCode,
      jstPin: pin.trim(),
      apiAccessToken: tok.apiAccessToken,
      apiRefreshToken: tok.apiRefreshToken,
      apiTokenExpiry: tok.apiTokenExpiry,
    };
    const account = await this.buildLibrusStudentAccount(creds);
    this.addOrUpdateAccounts([account]);
    return [account];
  }

  private async buildLibrusStudentAccount(
    creds: LibrusCredentials,
    fallbackId?: number,
  ): Promise<StudentAccount> {
    const client = new LibrusClient(creds, getLibrusSessionId(creds));
    const [meRes, schoolRes, classRes] = await Promise.allSettled([
      client.getMe(),
      client.getSchool(),
      client.getClass(),
    ]);

    if (meRes.status === 'rejected' && !creds.studentName) {
      throw meRes.reason;
    }

    const me = meRes.status === 'fulfilled' ? meRes.value : null;
    const school = schoolRes.status === 'fulfilled' ? schoolRes.value : null;
    const cls = classRes.status === 'fulfilled' ? classRes.value : null;

    const fullName =
      creds.studentName ||
      `${me?.User?.FirstName || me?.Account.FirstName || ''} ${me?.User?.LastName || me?.Account.LastName || ''}`.trim() ||
      me?.Account.Login ||
      'Uczeń Librus';
    const [firstName, ...rest] = fullName.split(' ');
    const surname = rest.join(' ');
    const className = cls ? `${cls.Number}${cls.Symbol}` : '';

    const y = new Date().getFullYear();
    const sem1Start = cls?.BeginSchoolYear || `${y}-09-01`;
    const sem1End = cls?.EndFirstSemester || `${y + 1}-01-31`;
    const sem2End = cls?.EndSchoolYear || `${y + 1}-06-30`;
    const todayStr = formatYmd(new Date());
    const inSem1 = todayStr <= sem1End;

    const periods: PeriodInfo[] = [
      { id: 1, number: 1, start: sem1Start, end: sem1End, current: inSem1, last: false },
      { id: 2, number: 2, start: sem1End, end: sem2End, current: !inSem1, last: true },
    ];

    const idNum = me?.Account.Id || fallbackId || Date.now();
    creds.isPremium = Boolean(me?.Account.IsPremium || me?.Account.IsPremiumDemo);

    return {
      id: `librus-${idNum}-${creds.synergiaLogin || creds.jstCode || idNum}`,
      provider: 'librus',
      pupilId: idNum,
      unitId: cls?.Unit?.Id || 1,
      constituentUnitId: school?.Id || 1,
      firstName,
      surname,
      fullName,
      className,
      schoolName: creds.schoolName || school?.Name || 'Librus Synergia',
      restUrl:
        creds.loginMode === 'synergia'
          ? 'https://synergia.librus.pl/gateway/api/2.0'
          : 'https://api.librus.pl/2.0',
      tenant: 'librus',
      periods,
      capabilities: creds.isPremium ? ['PREMIUM'] : [],
      credentials: client.getCredentials(),
    };
  }

  async fetchDashboardData(
    account: StudentAccount,
    weekStart: string,
  ): Promise<StudentDashboardData> {
    if (account.provider === 'librus' && account.credentials.kind === 'librus') {
      return this.fetchLibrusDashboardData(account, weekStart);
    }

    return this.fetchVulcanDashboardData(account, weekStart);
  }

  private async fetchVulcanDashboardData(
    account: StudentAccount,
    weekStart: string,
  ): Promise<StudentDashboardData> {
    const creds = account.credentials as VulcanCredentials;
    const isHebeCe = account.provider === 'eduvulcan';
    const client = new VulcanHebeClient(creds.rsa, isHebeCe);

    const restUrl = account.restUrl;
    const pupilId = account.pupilId;
    const unitId = account.unitId;
    const currentPeriod =
      account.periods.find((p) => p.current) || account.periods[account.periods.length - 1];
    const periodId = currentPeriod?.id ?? 1;

    const weekEnd = addDaysYmd(weekStart, 6);
    const todayStr = formatYmd(new Date());
    const futureTo = addDaysYmd(todayStr, 45);
    const pastFrom = addDaysYmd(todayStr, -30);

    const warnings: string[] = [];
    const safe = async <T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> => {
      try {
        return await fn();
      } catch (e) {
        warnings.push(`${label}: ${e instanceof Error ? e.message : String(e)}`);
        return fallback;
      }
    };

    const [
      lucky,
      grades,
      averages,
      summaries,
      schedule,
      lessons,
      presenceExtra,
      monthStats,
      subjectStats,
      exams,
      homework,
      notes,
      announcements,
      meetings,
      vacations,
      teachers,
      schoolInfo,
    ] = await Promise.all([
      safe('Szczęśliwy numerek', () => client.getLuckyNumber(restUrl, pupilId, account.constituentUnitId, todayStr), null),
      safe('Oceny', () => client.getGrades(restUrl, unitId, pupilId, periodId), []),
      safe('Średnie', () => client.getGradesAverages(restUrl, unitId, pupilId, periodId), []),
      safe('Podsumowanie ocen', () => client.getGradesSummary(restUrl, unitId, pupilId, periodId), []),
      safe('Plan lekcji', () => client.getSchedule(restUrl, pupilId, weekStart, weekEnd), []),
      safe('Lekcje zrealizowane', () => client.getCompletedLessons(restUrl, pupilId, pastFrom, todayStr), []),
      safe('Frekwencja', () => client.getPresenceExtra(restUrl, pupilId, pastFrom, todayStr), []),
      safe('Statystyki miesięczne', () => client.getPresenceMonthStats(restUrl, pupilId, periodId), []),
      safe('Statystyki przedmiotowe', () => client.getPresenceSubjectStats(restUrl, pupilId, periodId), []),
      safe('Sprawdziany', () => client.getExams(restUrl, pupilId, todayStr, futureTo), []),
      safe('Zadania domowe', () => client.getHomework(restUrl, pupilId, pastFrom, futureTo), []),
      safe('Uwagi', () => client.getNotes(restUrl, pupilId), []),
      safe('Ogłoszenia', () => client.getAnnouncements(restUrl, unitId, pupilId), []),
      safe('Zebrania', () => client.getMeetings(restUrl, pupilId, todayStr), []),
      safe('Dni wolne', () => client.getVacations(restUrl, pupilId, `${new Date().getFullYear()}-01-01`, `${new Date().getFullYear() + 1}-08-31`), []),
      safe('Nauczyciele', () => client.getTeachers(restUrl, periodId, pupilId), []),
      safe('Szkoła', () => client.getSchoolInfo(restUrl, pupilId), []),
    ]);

    const mappedLessons = mapHebeLessonsAndPresence(lessons, presenceExtra);
    const mappedMonth = mapHebeMonthStats(monthStats);
    const avgPercent =
      mappedMonth.length > 0
        ? Math.round(
            (mappedMonth.reduce((s, m) => s + m.percentage, 0) / mappedMonth.length) * 10,
          ) / 10
        : null;

    return {
      luckyNumber: lucky?.Number ?? null,
      luckyNumberDay: lucky?.Day,
      grades: mapHebeGrades(grades),
      averages: mapHebeAverages(averages),
      summaries: mapHebeSummaries(summaries),
      timetable: mapHebeSchedule(schedule),
      completedLessons: mappedLessons.completed.sort((a, b) => b.date.localeCompare(a.date)),
      attendance: mappedLessons.attendance.sort((a, b) => b.date.localeCompare(a.date)),
      attendanceMonthStats: mappedMonth,
      attendanceSubjectStats: mapHebeSubjectStats(subjectStats),
      overallAttendancePercent: avgPercent,
      exams: mapHebeExams(exams).sort((a, b) => a.date.localeCompare(b.date)),
      homework: mapHebeHomework(homework).sort((a, b) => a.deadline.localeCompare(b.deadline)),
      notes: mapHebeNotes(notes).sort((a, b) => b.date.localeCompare(a.date)),
      announcements: mapHebeAnnouncements(announcements),
      meetings: mapHebeMeetings(meetings),
      vacations: mapHebeVacations(vacations),
      teachers: mapHebeTeachers(teachers),
      schoolDetails: mapHebeSchoolInfo(schoolInfo, account.schoolName),
      lastSyncAt: new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }),
      syncWarnings: warnings,
    };
  }

  private async fetchLibrusDashboardData(
    account: StudentAccount,
    weekStart: string,
  ): Promise<StudentDashboardData> {
    const creds = account.credentials as LibrusCredentials;
    const client = new LibrusClient(creds, getLibrusSessionId(creds));
    const warnings: string[] = [];
    const safe = async <T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> => {
      try {
        return await fn();
      } catch (e) {
        warnings.push(`${label}: ${e instanceof Error ? e.message : String(e)}`);
        return fallback;
      }
    };

    const todayStr = formatYmd(new Date());
    const weekEnd = addDaysYmd(weekStart, 7);

    const [
      lucky,
      school,
      units,
      users,
      subjects,
      classrooms,
      lessonsMap,
      timetableRaw,
      gradesRaw,
      gradeCats,
      gradeComments,
      behGrades,
      behCats,
      attRaw,
      attTypes,
      eventsRaw,
      eventCats,
      notesRaw,
      noteCats,
      noticesRaw,
      meetingsRaw,
      hwHtml,
      studentNum,
    ] = await Promise.all([
      safe('Szczęśliwy numerek', () => client.getLuckyNumber(), null),
      safe('Szkoła', () => client.getSchool(), null),
      safe('Jednostki', () => client.getUnits(), []),
      safe('Nauczyciele', () => client.getUsers(), []),
      safe('Przedmioty', () => client.getSubjects(), []),
      safe('Sale', () => client.getClassrooms(), []),
      safe('Lekcje', () => client.getLessons(), []),
      safe('Plan lekcji', () => client.getTimetable(weekStart), {}),
      safe('Oceny', () => client.getGrades(), []),
      safe('Kategorie ocen', () => client.getGradeCategories(), []),
      safe('Komentarze ocen', () => client.getGradeComments(), []),
      safe('Zachowanie', () => client.getBehaviourGrades(), []),
      safe('Kategorie zachowania', () => client.getBehaviourGradeCategories(), []),
      safe('Frekwencja', () => client.getAttendances(), []),
      safe('Typy frekwencji', () => client.getAttendanceTypes(), []),
      safe('Terminarz', () => client.getEvents(), []),
      safe('Kategorie terminarza', () => client.getEventCategories(), []),
      safe('Uwagi', () => client.getNotes(), []),
      safe('Kategorie uwag', () => client.getNoteCategories(), []),
      safe('Ogłoszenia', () => client.getSchoolNotices(), []),
      safe('Zebrania', () => client.getPtMeetings(), []),
      safe('Zadania domowe (Synergia)', () => client.getSynergiaHomeworkHtml(todayStr, weekEnd), []),
      safe('Numer z dziennika', () => client.getSynergiaStudentNumber(), null),
    ]);

    let homeworkList = hwHtml.map((h) => ({
      id: h.id,
      deadline: h.deadline,
      addedDate: h.addedDate,
      subjectName: h.subjectName,
      content: h.topic,
      teacherName: h.teacherName,
      isAnswerRequired: false,
      answered: false,
      attachmentsCount: 0,
    }));

    if (homeworkList.length === 0 && creds.isPremium) {
      const apiHw = await safe('Zadania domowe API', () => client.getHomeworkFromApi(), []);
      homeworkList = mapLibrusHomeworkFromApi({ items: apiHw, subjects, users });
    }

    account.credentials = client.getCredentials();
    this.saveToStorage();

    const mappedGrades = mapLibrusGrades({
      grades: gradesRaw,
      categories: gradeCats,
      comments: gradeComments,
      subjects,
      users,
      behaviourGrades: behGrades,
      behaviourCategories: behCats,
      units,
      unitId: account.unitId,
    });

    const mappedAttendance = mapLibrusAttendances({
      attendances: attRaw,
      types: attTypes,
      lessons: lessonsMap,
      subjects,
      users,
      school: school || undefined,
    });

    return {
      luckyNumber: lucky?.LuckyNumber ?? null,
      luckyNumberDay: lucky?.LuckyNumberDay,
      grades: mappedGrades.grades,
      averages: mappedGrades.averages,
      summaries: mappedGrades.summaries,
      timetable: mapLibrusTimetable({
        timetable: timetableRaw,
        subjects,
        users,
        classrooms,
      }),
      completedLessons: [],
      attendance: mappedAttendance.records.sort((a, b) => b.date.localeCompare(a.date)),
      attendanceMonthStats: mappedAttendance.monthStats,
      attendanceSubjectStats: mappedAttendance.subjectStats,
      overallAttendancePercent: mappedAttendance.overallPercent,
      exams: mapLibrusEvents({
        events: eventsRaw,
        categories: eventCats,
        subjects,
        users,
      }).sort((a, b) => a.date.localeCompare(b.date)),
      homework: homeworkList.sort((a, b) => a.deadline.localeCompare(b.deadline)),
      notes: mapLibrusNotes({
        notes: notesRaw,
        categories: noteCats,
        users,
      }).sort((a, b) => b.date.localeCompare(a.date)),
      announcements: mapLibrusAnnouncements({ notices: noticesRaw, users }),
      meetings: mapLibrusMeetings(meetingsRaw, users),
      vacations: [],
      teachers: mapLibrusTeachers(users),
      schoolDetails: mapLibrusSchoolDetails(school, studentNum),
      lastSyncAt: new Date().toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }),
      syncWarnings: warnings,
    };
  }

  private getPrometheusMessagesClient(account: StudentAccount): PrometheusMessagesClient | null {
    if (account.credentials.kind !== 'eduvulcan') {
      return null;
    }
    const existing = this.prometheusMsgClients.get(account.id);
    if (existing) return existing;

    const c = account.credentials;
    if (!c.prometheusLogin || !c.prometheusPassword) return null;

    const urls: PrometheusServerUrls = {
      prometheusBaseUrl: c.prometheusBaseUrl || PROMETHEUS_REAL_URLS.prometheusBaseUrl,
      hebeBaseUrl: c.hebeBaseUrl || PROMETHEUS_REAL_URLS.hebeBaseUrl,
      ssoBaseUrl: c.ssoBaseUrl || PROMETHEUS_REAL_URLS.ssoBaseUrl,
      messagesBaseUrl: c.messagesBaseUrl || PROMETHEUS_REAL_URLS.messagesBaseUrl,
      uczenBaseUrl: c.uczenBaseUrl || PROMETHEUS_REAL_URLS.uczenBaseUrl,
    };
    const client = new PrometheusMessagesClient({
      tenant: account.tenant,
      login: c.prometheusLogin,
      password: c.prometheusPassword,
      urls,
      sessionId: `prom-msg-${account.id}`,
    });
    this.prometheusMsgClients.set(account.id, client);
    return client;
  }

  async fetchMessages(account: StudentAccount, folder: MessageFolder): Promise<MessageItem[]> {
    if (account.provider === 'librus' && account.credentials.kind === 'librus') {
      const client = new LibrusClient(account.credentials, getLibrusSessionId(account.credentials));
      const msgs = await client.getMessages(folder);
      account.credentials = client.getCredentials();
      this.saveToStorage();
      return msgs;
    }

    const promClient = this.getPrometheusMessagesClient(account);
    if (promClient) {
      let boxKey = account.messageBoxKey;
      if (!boxKey) {
        const boxes = await promClient.getMailboxes();
        boxKey = boxes[0]?.globalKey;
        if (boxKey) {
          account.messageBoxKey = boxKey;
          this.saveToStorage();
        }
      }
      if (boxKey) {
        const list = await promClient.getMessages(folder, boxKey);
        return mapPrometheusMessages(list, folder);
      }
    }

    const creds = account.credentials as VulcanCredentials;
    const hebeClient = new VulcanHebeClient(creds.rsa, account.provider !== 'vulcan');
    if (!account.messageBoxKey) return [];
    const list = await hebeClient.getMessages(
      account.restUrl,
      folder,
      account.messageBoxKey,
      account.pupilId,
    );
    return mapHebeMessages(list, folder);
  }

  async fetchMessageDetails(account: StudentAccount, msg: MessageItem): Promise<MessageItem> {
    if (account.provider === 'librus' && account.credentials.kind === 'librus') {
      const client = new LibrusClient(account.credentials, getLibrusSessionId(account.credentials));
      const details = await client.getMessageDetails(msg.id, msg.folder);
      return {
        ...msg,
        ...details,
        subject: details.subject && details.subject !== '(wiadomość)' ? details.subject : msg.subject,
        correspondent: details.correspondent || msg.correspondent,
        sentAt: details.sentAt || msg.sentAt,
      };
    }

    const promClient = this.getPrometheusMessagesClient(account);
    if (promClient) {
      const details = await promClient.getMessageDetails(msg.globalKey);
      if (msg.isUnread && msg.folder === 'received') {
        await promClient.markAsRead(msg.globalKey).catch(() => undefined);
      }
      return mapPrometheusMessageDetails(details, msg.folder);
    }

    const creds = account.credentials as VulcanCredentials;
    const hebeClient = new VulcanHebeClient(creds.rsa, account.provider !== 'vulcan');
    if (msg.isUnread && msg.folder === 'received' && account.messageBoxKey) {
      await hebeClient
        .markMessageAsRead(account.restUrl, account.messageBoxKey, msg.globalKey, account.pupilId)
        .catch(() => undefined);
    }
    return { ...msg, isUnread: false };
  }

  async fetchRecipients(account: StudentAccount): Promise<RecipientInfo[]> {
    if (account.provider === 'librus' && account.credentials.kind === 'librus') {
      const client = new LibrusClient(account.credentials, getLibrusSessionId(account.credentials));
      return client.getMessageRecipients();
    }

    const creds = account.credentials as VulcanCredentials;
    const hebeClient = new VulcanHebeClient(creds.rsa, account.provider !== 'vulcan');
    if (account.messageBoxKey) {
      try {
        const list = await hebeClient.getAddressbook(
          account.restUrl,
          account.messageBoxKey,
          account.pupilId,
        );
        if (list.length > 0) {
          return list.map((a) => ({ id: a.GlobalKey, name: a.Name, role: a.Group }));
        }
      } catch {
        // fallback na listę nauczycieli
      }
    }
    const period = account.periods.find((p) => p.current) || account.periods[0];
    if (!period) return [];
    const teachers = await hebeClient.getTeachers(account.restUrl, period.id, account.pupilId);
    return teachers
      .filter((t) => t.BoxId)
      .map((t) => ({
        id: t.BoxId!,
        name: t.DisplayName || `${t.Name || ''} ${t.Surname || ''}`.trim(),
        role: t.Position || undefined,
      }));
  }

  async sendMessage(
    account: StudentAccount,
    recipientIds: string[],
    recipientNames: string[],
    subject: string,
    content: string,
    replyToMsg?: MessageItem,
  ): Promise<void> {
    if (account.provider === 'librus' && account.credentials.kind === 'librus') {
      const client = new LibrusClient(account.credentials, getLibrusSessionId(account.credentials));
      await client.sendMessage(recipientIds, subject, content);
      return;
    }

    const promClient = this.getPrometheusMessagesClient(account);
    if (promClient && account.messageBoxKey) {
      await promClient.sendMessage({
        senderMailboxKey: account.messageBoxKey,
        recipientMailboxKeys: recipientIds,
        subject,
        content,
        replyToKey: replyToMsg?.globalKey,
        threadKey: replyToMsg?.threadKey,
      });
      return;
    }

    const creds = account.credentials as VulcanCredentials;
    const hebeClient = new VulcanHebeClient(creds.rsa, account.provider !== 'vulcan');
    if (!account.messageBoxKey) {
      throw new Error('Brak klucza skrzynki nadawczej (MessageBox)');
    }
    await hebeClient.sendMessage(account.restUrl, account.pupilId, {
      senderKey: account.messageBoxKey,
      senderName: account.messageBoxName || account.fullName,
      receiverKeys: recipientIds.map((id, i) => ({
        globalKey: id,
        name: recipientNames[i] || 'Odbiorca',
      })),
      subject,
      content,
    });
  }
}

export const sessionManager = new SessionManager();
