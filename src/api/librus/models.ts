export interface LibrusSynergiaAccount {
  id: number;
  login: string;
  accessToken?: string;
  studentName: string;
  schoolName?: string;
  group?: string;
  state?: string;
}

export interface LibrusMeResponse {
  Me: {
    Account: {
      Id: number;
      Login: string;
      GroupId: number;
      FirstName?: string;
      LastName?: string;
      IsPremium?: boolean;
      IsPremiumDemo?: boolean;
    };
    User?: {
      FirstName?: string;
      LastName?: string;
    };
  };
}

export interface LibrusSchoolResponse {
  School: {
    Id: number;
    Name: string;
    Town?: string;
    Street?: string;
    BuildingNumber?: string;
    PostCode?: string;
    PhoneNumber?: string;
    Email?: string;
    LessonsRange?: Array<{ From: string; To: string }>;
  };
}

export interface LibrusClassResponse {
  Class: {
    Id: number;
    Number: number;
    Symbol: string;
    ClassTutor?: { Id: number };
    Unit?: { Id: number };
    BeginSchoolYear?: string;
    EndFirstSemester?: string;
    EndSchoolYear?: string;
  };
}

export interface LibrusUnit {
  Id: number;
  BehaviourGradesSettings?: {
    StartPoints?: {
      Semester1?: number;
      Semester2?: number;
    };
  };
}

export interface LibrusUser {
  Id: number;
  FirstName?: string;
  LastName?: string;
  IsSchoolAdministrator?: boolean;
  IsPedagogue?: boolean;
}

export interface LibrusSubject {
  Id: number;
  Name: string;
  Short?: string;
}

export interface LibrusClassroom {
  Id: number;
  Name: string;
  Symbol?: string;
}

export interface LibrusLessonMapping {
  Id: number;
  Teacher?: { Id: number };
  Subject?: { Id: number };
  Class?: { Id: number };
}

export interface LibrusTimetableLessonRaw {
  LessonNo: number | string;
  HourFrom: string;
  HourTo: string;
  Subject?: { Id: number; Name?: string };
  Teacher?: { Id: number; FirstName?: string; LastName?: string };
  Classroom?: { Id: number; Name?: string; Symbol?: string };
  Class?: { Id: number };
  VirtualClass?: { Id: number };
  IsSubstitutionClass?: boolean;
  IsCanceled?: boolean;
  NewDate?: string;
  NewLessonNo?: number | string;
  NewHourFrom?: string;
  NewHourTo?: string;
  NewSubject?: { Id: number; Name?: string };
  NewTeacher?: { Id: number; FirstName?: string; LastName?: string };
  NewClassroom?: { Id: number; Name?: string };
  OrgDate?: string;
  OrgLessonNo?: number | string;
  OrgHourFrom?: string;
  OrgHourTo?: string;
  OrgSubject?: { Id: number; Name?: string };
  OrgTeacher?: { Id: number; FirstName?: string; LastName?: string };
  OrgClassroom?: { Id: number; Name?: string };
}

export interface LibrusGradeCategory {
  Id: number;
  Name: string;
  CountToTheAverage?: boolean;
  Weight?: number;
  Color?: { Id: number };
}

export interface LibrusGradeComment {
  Id: number;
  Text: string;
}

export interface LibrusGradeRaw {
  Id: number;
  Grade: string;
  Semester: number;
  AddDate?: string;
  Category?: { Id: number };
  AddedBy?: { Id: number };
  Subject?: { Id: number };
  Comments?: Array<{ Id: number }>;
  IsConstituent?: boolean;
  IsSemester?: boolean;
  IsSemesterProposition?: boolean;
  IsFinal?: boolean;
  IsFinalProposition?: boolean;
  Improvement?: { Id: number };
}

export interface LibrusBehaviourGradeRaw {
  Id: number;
  Value?: number;
  ShortName?: string;
  Text?: string;
  Semester?: number;
  AddDate?: string;
  AddedBy?: { Id: number };
  Category?: { Id: number };
  BehaviourGrade?: { Id: number };
  Comments?: Array<{ Id: number }>;
}

export interface LibrusAttendanceTypeRaw {
  Id: number;
  Name: string;
  Short: string;
  ColorRGB?: string;
  Standard?: boolean;
  StandardType?: { Id: number };
}

export interface LibrusAttendanceRaw {
  Id: number | string;
  Lesson?: { Id: number };
  LessonNo: number;
  Date: string;
  AddedBy?: { Id: number };
  Semester: number;
  Type?: { Id: number };
  AddDate?: string;
}

export interface LibrusEventRaw {
  Id: number;
  Date: string;
  Content?: string;
  Category?: { Id: number; Name?: string };
  CreatedBy?: { Id: number };
  Subject?: { Id: number };
  LessonNo?: number;
  TimeFrom?: string;
  AddDate?: string;
  onlineLessonUrl?: { text?: string; url?: string };
}

export interface LibrusEventCategoryRaw {
  Id: number;
  Name: string;
  Color?: { Id: number };
}

export interface LibrusHomeworkApiRaw {
  Id: number;
  DueDate: string;
  Date: string;
  Topic?: string;
  Text?: string;
  Teacher?: { Id: number };
  Subject?: { Id: number };
}

export interface LibrusNoteRaw {
  Id: number;
  Text: string;
  Category?: { Id: number };
  Teacher?: { Id: number };
  Date: string;
  Positive: number; // 0 = neg, 1 = pos, 2 = neutral
}

export interface LibrusNoteCategoryRaw {
  Id: number;
  CategoryName: string;
}

export interface LibrusSchoolNoticeRaw {
  Id: string;
  Subject: string;
  Content: string;
  StartDate: string;
  EndDate: string;
  AddedBy?: { Id: number };
  CreationDate?: string;
  WasRead?: boolean;
}

export interface LibrusPtMeetingRaw {
  Id: number;
  Topic?: string;
  Date: string;
  Time?: string;
  Teacher?: { Id: number };
}

export interface LibrusTeacherFreeDayRaw {
  Id: number;
  Teacher?: { Id: number };
  DateFrom: string;
  DateTo: string;
  TimeFrom?: string;
  TimeTo?: string;
}
