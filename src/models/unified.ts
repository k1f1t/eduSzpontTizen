export type ProviderType = 'vulcan' | 'eduvulcan' | 'librus';

export type LibrusLoginMethodType = 'portal' | 'synergia' | 'jst';

export interface RsaCredentialData {
  type: string;
  restUrl: string | null;
  certificate: string;
  privateKey: string;
  fingerprint: string;
  notificationToken: string | null;
  deviceId: string;
  deviceOs: string;
  deviceModel: string;
}

export interface VulcanCredentials {
  kind: 'vulcan' | 'eduvulcan';
  rsa: RsaCredentialData;
  tenant: string;
  prometheusBaseUrl?: string;
  hebeBaseUrl?: string;
  messagesBaseUrl?: string;
  ssoBaseUrl?: string;
  uczenBaseUrl?: string;
  prometheusLogin?: string;
  prometheusPassword?: string;
  prometheusAccessToken?: string;
}

export interface LibrusCredentials {
  kind: 'librus';
  loginMode: LibrusLoginMethodType;
  sessionKey?: string;
  portalEmail?: string;
  portalPassword?: string;
  portalAccessToken?: string;
  portalRefreshToken?: string;
  portalTokenExpiry?: number;
  synergiaLogin?: string;
  synergiaPassword?: string;
  synergiaPanelUrl?: string;
  jstCode?: string;
  jstPin?: string;
  apiAccessToken?: string;
  apiRefreshToken?: string;
  apiTokenExpiry?: number;
  synergiaSessionId?: string;
  synergiaSessionExpiry?: number;
  messagesSessionId?: string;
  messagesSessionExpiry?: number;
  studentName?: string;
  schoolName?: string;
  isPremium?: boolean;
}

export type ProviderCredentials = VulcanCredentials | LibrusCredentials;

export interface PeriodInfo {
  id: number;
  number: number;
  level?: number;
  start: string;
  end: string;
  current: boolean;
  last: boolean;
}

export interface StudentAccount {
  id: string;
  provider: ProviderType;
  pupilId: number;
  unitId: number;
  constituentUnitId: number;
  firstName: string;
  surname: string;
  fullName: string;
  className: string;
  schoolName: string;
  schoolAddress?: string;
  restUrl: string;
  tenant: string;
  messageBoxKey?: string;
  messageBoxName?: string;
  periods: PeriodInfo[];
  capabilities: string[];
  credentials: ProviderCredentials;
}

export interface GradeItem {
  id: string;
  subjectId: number;
  subjectName: string;
  valueDisplay: string;
  numericValue: number | null;
  weight: number;
  category: string;
  description: string;
  comment: string;
  teacherName: string;
  date: string;
  periodId: number;
  colorHex?: string;
  kind: 'normal' | 'proposed' | 'final' | 'behaviour' | 'point' | 'descriptive';
  isImprovement?: boolean;
}

export interface GradeAverageItem {
  subjectId: number;
  subjectName: string;
  average: string;
  points?: string;
  periodId: number;
}

export interface GradeSummaryItem {
  subjectId: number;
  subjectName: string;
  proposed?: string;
  finalGrade?: string;
  entry3?: string;
  periodId: number;
}

export interface TimetableLesson {
  id: string;
  date: string; // YYYY-MM-DD
  lessonNumber: number;
  timeStart: string; // HH:MM
  timeEnd: string; // HH:MM
  subjectName: string;
  teacherName: string;
  room: string;
  groupName?: string;
  status: 'normal' | 'replaced' | 'canceled' | 'shifted' | 'no_lessons';
  note?: string;
  originalSubject?: string;
  originalTeacher?: string;
  originalRoom?: string;
  originalTime?: string;
}

export interface AttendanceRecord {
  id: string;
  date: string; // YYYY-MM-DD
  lessonNumber: number;
  timeDisplay: string;
  subjectName: string;
  teacherName: string;
  topic?: string;
  symbol: string;
  typeName: string;
  category: 'present' | 'absent' | 'excused' | 'late' | 'released' | 'other';
  colorHex?: string;
  justificationStatus?: number | null;
}

export interface AttendanceMonthStat {
  month: number;
  percentage: number;
  absences: number;
  absencesJustified: number;
  lateArrivals: number;
  lateArrivalsJustified: number;
  exemptions: number;
  absencesDueToSchool: number;
}

export interface AttendanceSubjectStat {
  subjectName: string;
  percentage: number;
  absences: number;
  absencesJustified: number;
  lateArrivals: number;
  lateArrivalsJustified: number;
  exemptions: number;
}

export interface CompletedLesson {
  id: string;
  date: string;
  lessonNumber: number;
  timeDisplay: string;
  subjectName: string;
  teacherName: string;
  topic: string;
  note?: string;
  presenceSymbol?: string;
  presenceName?: string;
  isReplacement: boolean;
}

export interface ExamItem {
  id: string;
  date: string; // YYYY-MM-DD
  type: string;
  subjectName: string;
  content: string;
  teacherName: string;
  createdAt: string;
}

export interface HomeworkItem {
  id: string;
  deadline: string; // YYYY-MM-DD
  addedDate: string;
  subjectName: string;
  content: string;
  teacherName: string;
  isAnswerRequired: boolean;
  answered: boolean;
  attachmentsCount: number;
}

export interface NoteItem {
  id: string;
  date: string;
  category: string;
  content: string;
  teacherName: string;
  sentiment: 'positive' | 'negative' | 'neutral';
  points?: number | null;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  content: string;
  dateFrom: string;
  dateTo: string;
  senderName: string;
  wasRead?: boolean;
}

export interface MeetingItem {
  id: string;
  date: string;
  where: string;
  why: string;
  agenda: string;
  additionalInfo?: string;
  online?: string;
}

export interface VacationItem {
  id: string;
  name: string;
  from: string;
  to: string;
}

export interface TeacherItem {
  id: string;
  name: string;
  role: string;
  boxId?: string;
}

export interface SchoolDetails {
  name: string;
  address?: string;
  principal?: string;
  phone?: string;
  website?: string;
  email?: string;
  studentNumberInJournal?: number | null;
}

export type MessageFolder = 'received' | 'sent' | 'deleted';

export interface MailboxInfo {
  key: string;
  name: string;
}

export interface RecipientInfo {
  id: string;
  name: string;
  role?: string;
}

export interface MessageAttachment {
  name: string;
  url?: string;
  id?: string;
}

export interface MessageItem {
  id: string;
  globalKey: string;
  threadKey?: string;
  folder: MessageFolder;
  subject: string;
  correspondent: string;
  sentAt: string;
  isUnread: boolean;
  isImportant?: boolean;
  hasAttachments: boolean;
  body?: string;
  recipients?: string[];
  attachments?: MessageAttachment[];
  senderKey?: string;
}

export interface StudentDashboardData {
  luckyNumber: number | null;
  luckyNumberDay?: string;
  grades: GradeItem[];
  averages: GradeAverageItem[];
  summaries: GradeSummaryItem[];
  timetable: TimetableLesson[];
  completedLessons: CompletedLesson[];
  attendance: AttendanceRecord[];
  attendanceMonthStats: AttendanceMonthStat[];
  attendanceSubjectStats: AttendanceSubjectStat[];
  overallAttendancePercent: number | null;
  exams: ExamItem[];
  homework: HomeworkItem[];
  notes: NoteItem[];
  announcements: AnnouncementItem[];
  meetings: MeetingItem[];
  vacations: VacationItem[];
  teachers: TeacherItem[];
  schoolDetails: SchoolDetails | null;
  lastSyncAt: string;
  syncWarnings: string[];
}
