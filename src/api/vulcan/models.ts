export interface HebeEnvelopeResponse<T = unknown> {
  EnvelopeType?: string;
  Envelope?: T;
  Status: {
    Code: number;
    Message: string;
  };
  RequestId?: string;
  Timestamp?: number;
  TimestampFormatted?: string;
}

export interface HebeAccount {
  TopLevelPartition?: string | null;
  Partition?: string | null;
  Links: {
    Root: string;
    Group: string;
    Symbol: string;
    Alias?: string | null;
    QuestionnaireRoot?: string;
    ExResourcesUrl?: string;
    ExResourceUrl?: string;
  };
  ClassDisplay?: string | null;
  InfoDisplay?: string | null;
  Unit: {
    Id: number;
    Symbol: string;
    Short: string;
    RestURL: string;
    Name: string;
    Address?: string | null;
    Patron?: string | null;
    DisplayName: string;
    SchoolTopic: string;
  };
  ConstituentUnit: {
    Id: number;
    Short: string;
    Name: string;
    Address?: string | null;
    Patron?: string | null;
    SchoolTopic: string;
  };
  Capabilities?: string[] | null;
  Pupil: {
    Id: number;
    LoginId: number;
    FirstName: string;
    SecondName?: string | null;
    Surname: string;
    Sex?: boolean;
  };
  Periods?: Array<{
    Capabilities?: string[] | null;
    Id: number;
    Level?: number | null;
    Number?: number | null;
    StartAt?: string;
    EndAt?: string;
    Start?: { Date?: string };
    End?: { Date?: string };
    Current?: boolean | null;
    Last?: boolean | null;
  }> | null;
  Journal?: {
    Id: number;
    StartAt?: string;
    EndAt?: string;
    PupilNumber?: number | null;
  } | null;
  MessageBox?: {
    Id: number;
    GlobalKey: string;
    Name: string;
  } | null;
  ProfileId?: string | null;
}

export interface HebeEmployee {
  Id: number;
  Name?: string;
  Surname?: string;
  DisplayName?: string;
}

export interface HebeSubject {
  Id: number;
  Key?: string;
  Name: string;
  Kod?: string;
  Position?: number;
}

export interface HebeTimeslot {
  Id: number;
  Start: string;
  End: string;
  Display: string;
  Position: number;
}

export interface HebeRoom {
  Id: number;
  Code: string;
}

export interface HebeGrade {
  Id: number;
  Key: string;
  PupilId: number;
  ContentRaw: string;
  Content: string;
  Comment?: string | null;
  Value?: number | null;
  Numerator?: number | null;
  Denominator?: number | null;
  CreatedAt?: string;
  ModifiedAt?: string;
  DateCreated?: { Date?: string; Time?: string };
  Creator?: HebeEmployee;
  Modifier?: HebeEmployee;
  Column: {
    Id: number;
    Key: string;
    PeriodId: number;
    Name?: string;
    Code?: string;
    Group?: string;
    Number?: number;
    Color?: number;
    Weight?: number;
    Subject: HebeSubject;
    Category?: { Id: number; Name: string; Code?: string } | null;
  };
  CorrectedGrade?: string | null;
}

export interface HebeGradeAverage {
  Id: number;
  PupilId: number;
  PeriodId: number;
  Subject: HebeSubject;
  Average?: string | null;
  Points?: string | null;
  Scope?: string;
}

export interface HebeGradeSummary {
  Id: number;
  PupilId: number;
  PeriodId: number;
  Subject: HebeSubject;
  Entry_1?: string | null;
  Entry_2?: string | null;
  Entry_3?: string | null;
  ModifiedAt?: string | null;
}

export interface HebeScheduleSubstitution {
  Id: number;
  DateAt?: string | null;
  LessonDate?: { Date?: string } | null;
  ChangeDateAt?: string | null;
  PupilNote?: string | null;
  Reason?: string | null;
  Event?: string | null;
  Room?: HebeRoom | null;
  TimeSlot?: HebeTimeslot | null;
  Subject?: HebeSubject | null;
  TeacherPrimary?: HebeEmployee | null;
  TeacherAbsenceReasonId?: number | null;
  TeacherAbsenceEffectName?: string | null;
  Change?: {
    Id: number;
    Type: number;
    IsMerge?: boolean;
    Separation?: boolean;
  } | null;
  ClassAbsence?: boolean;
  NoRoom?: boolean;
  Description?: string | null;
}

export interface HebeSchedule {
  Id: number;
  MergeChangeId?: number | null;
  Event?: string | null;
  DateAt?: string;
  Date?: { Date?: string };
  Room?: HebeRoom | null;
  TimeSlot: HebeTimeslot;
  Subject?: HebeSubject | null;
  TeacherPrimary?: HebeEmployee | null;
  Clazz?: { Id: number; DisplayName?: string; Symbol?: string } | null;
  Distribution?: { Id: number; Name?: string; Shortcut?: string } | null;
  Substitution?: HebeScheduleSubstitution | null;
  Visible?: boolean;
}

export interface HebePresenceType {
  Id: number;
  Symbol: string;
  Name: string;
  CategoryId?: number;
  CategoryName?: string;
  Position?: number;
  Presence?: boolean;
  Absence?: boolean;
  LegalAbsence?: boolean;
  Late?: boolean;
  AbsenceJustified?: boolean;
  Removed?: boolean;
}

export interface HebeLesson {
  LessonId: number;
  PresenceType?: HebePresenceType | null;
  JustificationStatus?: number | null;
  Id: number;
  LessonClassId: number;
  DayAt?: string;
  Day?: { Date?: string };
  CalculatePresence?: boolean;
  GroupDefinition?: string | null;
  Replacement?: boolean;
  Note?: string | null;
  Topic?: string | null;
  LessonNumber?: number | null;
  TimeSlot: HebeTimeslot;
  Subject?: HebeSubject | null;
  TeacherPrimary?: HebeEmployee;
}

export interface HebePresenceExtra {
  Id: number;
  PresenceType?: HebePresenceType | null;
  DayAt?: string;
  Day?: { Date?: string };
  TimeSlot: HebeTimeslot;
  IdWeakRef?: number | null;
  Type?: number;
}

export interface HebePresenceMonthStats {
  PeriodId: number;
  Month: number;
  PresencePercentage: number;
  Absences: number;
  AbsencesJustified: number;
  LateArrivals: number;
  LateArrivalsJustified: number;
  Exemptions: number;
  AbsencesDueToSchool: number;
}

export interface HebePresenceSubjectStats {
  PeriodId: number;
  SubjectId: number;
  SubjectName: string;
  PresencePercentage: number;
  Absences: number;
  AbsencesJustified: number;
  LateArrivals: number;
  LateArrivalsJustified: number;
  Exemptions: number;
  AbsencesDueToSchool: number;
}

export interface HebeExam {
  Id: number;
  Key: string;
  Type: string;
  TypeId?: number;
  Content: string;
  CreatedAt?: string;
  DeadlineAt?: string;
  Deadline?: { Date?: string };
  Creator?: HebeEmployee;
  Subject?: HebeSubject;
  PupilId: number;
}

export interface HebeHomework {
  Id: number;
  Key: string;
  IdPupil: number;
  IdHomework: number;
  Content: string;
  IsAnswerRequired: boolean;
  CreatedAt?: string;
  DateAt?: string;
  AnswerAt?: string | null;
  DeadlineAt?: string;
  Deadline?: { Date?: string };
  Date?: { Date?: string };
  Creator?: HebeEmployee;
  Subject?: HebeSubject;
  Attachments?: Array<{ Name?: string; Link?: string }> | null;
}

export interface HebeNote {
  Id: number;
  Key: string;
  IdPupil: number;
  Positive: boolean;
  ValidAt?: string;
  DateValid?: { Date?: string };
  ModifiedAt?: string;
  Creator?: HebeEmployee;
  Category?: { Id: number; Name: string; Type?: string | null; DefaultPoints?: number | null } | null;
  Content: string;
  Points?: number | null;
}

export interface HebeAnnouncement {
  Id: number;
  IdUnit?: number;
  Title: string;
  Content: string;
  Category?: string | null;
  From?: string;
  To?: string;
  Sender?: HebeEmployee;
  CreatedAt?: string;
}

export interface HebeMeeting {
  Id: number;
  DateAt?: string;
  When?: { Date?: string; Time?: string };
  Where?: string | null;
  Why?: string | null;
  Agenda?: string | null;
  AdditionalInfo?: string | null;
  Online?: string | null;
}

export interface HebeVacation {
  Id: number;
  Name: string;
  From?: string;
  To?: string;
  DateFrom?: { Date?: string };
  DateTo?: { Date?: string };
}

export interface HebeTeacher {
  Id: number;
  Name?: string;
  Surname?: string;
  DisplayName?: string;
  Description?: string | null;
  Position?: string | null;
  BoxId?: string | null;
}

export interface HebeSchoolInfo {
  Id?: number;
  Name?: string;
  Address?: string;
  Patron?: string;
  Phone?: string;
  Email?: string;
  Website?: string;
  Principal?: string;
}

export interface HebeLuckyNumber {
  Day: string;
  Number: number;
}

export interface HebeMessageAddress {
  GlobalKey: string;
  Name: string;
  HasRead?: boolean | null;
  Group?: string;
}

export interface HebeMessage {
  Id: string | number;
  GlobalKey: string;
  ThreadKey: string;
  Subject: string;
  Content: string;
  SentAt?: string;
  DateSent?: { Date?: string; Time?: string };
  ReadAt?: string | null;
  Status: number;
  Sender: HebeMessageAddress;
  Receiver?: HebeMessageAddress[] | null;
  Attachments?: Array<{ Name?: string; Link?: string }> | null;
  Withdrawn?: boolean;
}

export interface PrometheusApiApResponse {
  Success: boolean;
  Tokens: string[];
  Alias?: string;
  Email?: string | null;
  GivenName?: string | null;
  Surname?: string | null;
  IsConsentAccepted: boolean;
  CanAcceptConsent: boolean;
  AccessToken: string;
  ErrorMessage?: string | null;
}

export interface PrometheusJwtPayload {
  name?: string;
  uid?: string;
  tenant: string;
  unituid?: string;
  uri?: string;
  nbf?: number;
  exp?: number;
  iat?: number;
}

export interface PrometheusMailbox {
  globalKey: string;
  nazwa: string;
  typUzytkownika: number;
}

export interface PrometheusMessageSummary {
  apiGlobalKey: string;
  data: string;
  id: number;
  przeczytana: boolean;
  hasZalaczniki: boolean;
  temat: string;
  korespondenci?: string | null;
  wazna?: boolean;
}

export interface PrometheusMessageDetails {
  apiGlobalKey: string;
  data: string;
  id: number;
  odczytana: boolean;
  temat: string;
  odbiorcy: string[];
  nadawca: string;
  tresc: string;
  zalaczniki?: Array<{ url?: string; idZalacznik?: number; nazwaPliku?: string }>;
}
