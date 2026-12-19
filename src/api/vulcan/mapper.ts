import {
  AnnouncementItem,
  AttendanceMonthStat,
  AttendanceRecord,
  AttendanceSubjectStat,
  CompletedLesson,
  ExamItem,
  GradeAverageItem,
  GradeItem,
  GradeSummaryItem,
  HomeworkItem,
  MeetingItem,
  MessageFolder,
  MessageItem,
  NoteItem,
  PeriodInfo,
  ProviderType,
  SchoolDetails,
  StudentAccount,
  TeacherItem,
  TimetableLesson,
  VacationItem,
  VulcanCredentials,
} from '../../models/unified';
import {
  HebeAccount,
  HebeAnnouncement,
  HebeEmployee,
  HebeExam,
  HebeGrade,
  HebeGradeAverage,
  HebeGradeSummary,
  HebeHomework,
  HebeLesson,
  HebeMeeting,
  HebeMessage,
  HebeNote,
  HebePresenceExtra,
  HebePresenceMonthStats,
  HebePresenceSubjectStats,
  HebeSchedule,
  HebeSchoolInfo,
  HebeTeacher,
  HebeVacation,
  PrometheusMessageDetails,
  PrometheusMessageSummary,
} from './models';

export function normalizeVulcanDate(
  isoOrSpace?: string | null,
  dateObj?: { Date?: string } | null,
): string {
  if (isoOrSpace && isoOrSpace.trim()) {
    return isoOrSpace.trim().split('T')[0].split(' ')[0];
  }
  if (dateObj?.Date) {
    return dateObj.Date.split('T')[0].split(' ')[0];
  }
  return '';
}

export function normalizeVulcanDateTime(
  isoOrSpace?: string | null,
  dateObj?: { Date?: string; Time?: string } | null,
): string {
  if (isoOrSpace && isoOrSpace.trim()) {
    const clean = isoOrSpace.trim().replace('T', ' ').split('+')[0].replace(/Z$/, '');
    return clean.slice(0, 16);
  }
  if (dateObj?.Date) {
    return `${dateObj.Date} ${dateObj.Time ? dateObj.Time.slice(0, 5) : ''}`.trim();
  }
  return '';
}

function employeeName(emp?: HebeEmployee | null): string {
  if (!emp) return 'Nieznany';
  if (emp.DisplayName) return emp.DisplayName;
  const full = `${emp.Name || ''} ${emp.Surname || ''}`.trim();
  return full || 'Nieznany';
}

export function mapHebeAccount(
  acc: HebeAccount,
  provider: ProviderType,
  credentials: VulcanCredentials,
): StudentAccount {
  const periods: PeriodInfo[] = (acc.Periods || []).map((p) => ({
    id: p.Id,
    number: p.Number ?? 1,
    level: p.Level ?? undefined,
    start: normalizeVulcanDate(p.StartAt, p.Start),
    end: normalizeVulcanDate(p.EndAt, p.End),
    current: Boolean(p.Current),
    last: Boolean(p.Last),
  }));

  return {
    id: `${provider}-${acc.Unit.Id}-${acc.Pupil.Id}`,
    provider,
    pupilId: acc.Pupil.Id,
    unitId: acc.Unit.Id,
    constituentUnitId: acc.ConstituentUnit.Id,
    firstName: acc.Pupil.FirstName,
    surname: acc.Pupil.Surname,
    fullName: `${acc.Pupil.FirstName} ${acc.Pupil.Surname}`.trim(),
    className: acc.ClassDisplay || acc.InfoDisplay || '',
    schoolName: acc.Unit.DisplayName || acc.Unit.Name,
    schoolAddress: acc.Unit.Address || acc.ConstituentUnit.Address || undefined,
    restUrl: acc.Unit.RestURL,
    tenant: acc.Links?.Group || acc.Unit.Symbol || credentials.tenant,
    messageBoxKey: acc.MessageBox?.GlobalKey,
    messageBoxName: acc.MessageBox?.Name,
    periods,
    capabilities: acc.Capabilities || [],
    credentials: {
      ...credentials,
      rsa: { ...credentials.rsa, restUrl: acc.Unit.RestURL },
    },
  };
}

function colorIntToHex(colorInt?: number): string | undefined {
  if (colorInt === undefined || colorInt === null || colorInt === 0) return undefined;
  const hex = (colorInt >>> 0).toString(16).padStart(8, '0').slice(2);
  return `#${hex}`;
}

export function mapHebeGrades(grades: HebeGrade[]): GradeItem[] {
  return grades.map((g) => ({
    id: String(g.Id),
    subjectId: g.Column.Subject.Id,
    subjectName: g.Column.Subject.Name,
    valueDisplay: g.Content || g.ContentRaw || '-',
    numericValue: g.Value ?? null,
    weight: g.Column.Weight ?? 0,
    category: g.Column.Category?.Name || g.Column.Name || g.Column.Code || '',
    description: g.Column.Name || '',
    comment: g.Comment || '',
    teacherName: employeeName(g.Creator),
    date: normalizeVulcanDateTime(g.CreatedAt, g.DateCreated),
    periodId: g.Column.PeriodId,
    colorHex: colorIntToHex(g.Column.Color),
    kind: 'normal',
  }));
}

export function mapHebeAverages(averages: HebeGradeAverage[]): GradeAverageItem[] {
  return averages.map((a) => ({
    subjectId: a.Subject.Id,
    subjectName: a.Subject.Name,
    average: a.Average || '-',
    points: a.Points || undefined,
    periodId: a.PeriodId,
  }));
}

export function mapHebeSummaries(summaries: HebeGradeSummary[]): GradeSummaryItem[] {
  return summaries.map((s) => ({
    subjectId: s.Subject.Id,
    subjectName: s.Subject.Name,
    proposed: s.Entry_1 || undefined,
    finalGrade: s.Entry_2 || undefined,
    entry3: s.Entry_3 || undefined,
    periodId: s.PeriodId,
  }));
}

export function mapHebeSchedule(items: HebeSchedule[]): TimetableLesson[] {
  return items
    .filter((s) => s.Visible !== false)
    .map((s) => {
      const sub = s.Substitution;
      const baseDate = normalizeVulcanDate(s.DateAt, s.Date);
      const subDate = sub ? normalizeVulcanDate(sub.DateAt, sub.LessonDate) : '';
      const effectiveDate = subDate || baseDate;

      const isCanceled = Boolean(
        sub &&
          (sub.ClassAbsence ||
            (sub.TeacherAbsenceReasonId != null && !sub.TeacherPrimary) ||
            sub.Change?.Type === 2 ||
            (sub.TeacherAbsenceEffectName &&
              sub.TeacherAbsenceEffectName.toLowerCase().includes('odwołan'))),
      );

      const isRescheduled = Boolean(
        sub &&
          ((subDate && subDate !== baseDate) ||
            (sub.TimeSlot && sub.TimeSlot.Position !== s.TimeSlot.Position)),
      );

      const status: TimetableLesson['status'] = isCanceled
        ? 'canceled'
        : isRescheduled
          ? 'shifted'
          : sub
            ? 'replaced'
            : 'normal';

      const effTimeSlot = sub?.TimeSlot || s.TimeSlot;
      const effSubject = sub?.Subject || s.Subject;
      const effTeacher = sub?.TeacherPrimary || s.TeacherPrimary;
      const effRoom = sub?.Room || s.Room;

      const note =
        sub?.PupilNote?.trim() ||
        sub?.Reason?.trim() ||
        sub?.Description?.trim() ||
        sub?.TeacherAbsenceEffectName?.trim() ||
        s.Event?.trim() ||
        undefined;

      return {
        id: String(s.Id),
        date: effectiveDate,
        lessonNumber: effTimeSlot.Position,
        timeStart: effTimeSlot.Start.slice(0, 5),
        timeEnd: effTimeSlot.End.slice(0, 5),
        subjectName: effSubject?.Name || s.Event || 'Wydarzenie',
        teacherName: employeeName(effTeacher),
        room: effRoom?.Code || '-',
        groupName: s.Distribution?.Shortcut || s.Distribution?.Name || undefined,
        status,
        note,
        originalSubject: sub && sub.Subject && s.Subject ? s.Subject.Name : undefined,
        originalTeacher:
          sub && sub.TeacherPrimary && s.TeacherPrimary
            ? employeeName(s.TeacherPrimary)
            : undefined,
        originalRoom: sub && sub.Room && s.Room ? s.Room.Code : undefined,
      };
    });
}

export function mapPresenceCategory(
  pt?: {
    Presence?: boolean;
    Absence?: boolean;
    AbsenceJustified?: boolean;
    Late?: boolean;
    LegalAbsence?: boolean;
  } | null,
): AttendanceRecord['category'] {
  if (!pt) return 'other';
  if (pt.AbsenceJustified) return 'excused';
  if (pt.Absence) return 'absent';
  if (pt.Late) return 'late';
  if (pt.LegalAbsence) return 'released';
  if (pt.Presence) return 'present';
  return 'other';
}

export function mapHebeLessonsAndPresence(
  lessons: HebeLesson[],
  extras: HebePresenceExtra[],
): { completed: CompletedLesson[]; attendance: AttendanceRecord[] } {
  const completed: CompletedLesson[] = lessons.map((l) => ({
    id: String(l.Id),
    date: normalizeVulcanDate(l.DayAt, l.Day),
    lessonNumber: l.LessonNumber ?? l.TimeSlot.Position,
    timeDisplay: `${l.TimeSlot.Start.slice(0, 5)}-${l.TimeSlot.End.slice(0, 5)}`,
    subjectName: l.Subject?.Name || 'Lekcja',
    teacherName: employeeName(l.TeacherPrimary),
    topic: l.Topic || '(brak tematu)',
    note: l.Note || undefined,
    presenceSymbol: l.PresenceType?.Symbol,
    presenceName: l.PresenceType?.Name,
    isReplacement: Boolean(l.Replacement),
  }));

  const attendance: AttendanceRecord[] = lessons
    .filter((l) => l.PresenceType)
    .map((l) => ({
      id: `lesson-${l.Id}`,
      date: normalizeVulcanDate(l.DayAt, l.Day),
      lessonNumber: l.LessonNumber ?? l.TimeSlot.Position,
      timeDisplay: `${l.TimeSlot.Start.slice(0, 5)}-${l.TimeSlot.End.slice(0, 5)}`,
      subjectName: l.Subject?.Name || 'Lekcja',
      teacherName: employeeName(l.TeacherPrimary),
      topic: l.Topic || undefined,
      symbol: l.PresenceType!.Symbol,
      typeName: l.PresenceType!.Name,
      category: mapPresenceCategory(l.PresenceType),
      justificationStatus: l.JustificationStatus ?? null,
    }));

  const seenKeys = new Set(attendance.map((a) => `${a.date}:${a.lessonNumber}`));
  for (const ex of extras) {
    if (!ex.PresenceType) continue;
    const date = normalizeVulcanDate(ex.DayAt, ex.Day);
    const key = `${date}:${ex.TimeSlot.Position}`;
    if (seenKeys.has(key)) continue;
    attendance.push({
      id: `extra-${ex.Id}`,
      date,
      lessonNumber: ex.TimeSlot.Position,
      timeDisplay: `${ex.TimeSlot.Start.slice(0, 5)}-${ex.TimeSlot.End.slice(0, 5)}`,
      subjectName: 'Zajęcia dodatkowe',
      teacherName: '',
      symbol: ex.PresenceType.Symbol,
      typeName: ex.PresenceType.Name,
      category: mapPresenceCategory(ex.PresenceType),
    });
  }

  return { completed, attendance };
}

export function mapHebeMonthStats(stats: HebePresenceMonthStats[]): AttendanceMonthStat[] {
  return stats.map((s) => ({
    month: s.Month,
    percentage: s.PresencePercentage,
    absences: s.Absences,
    absencesJustified: s.AbsencesJustified,
    lateArrivals: s.LateArrivals,
    lateArrivalsJustified: s.LateArrivalsJustified,
    exemptions: s.Exemptions,
    absencesDueToSchool: s.AbsencesDueToSchool,
  }));
}

export function mapHebeSubjectStats(stats: HebePresenceSubjectStats[]): AttendanceSubjectStat[] {
  return stats.map((s) => ({
    subjectName: s.SubjectName,
    percentage: s.PresencePercentage,
    absences: s.Absences,
    absencesJustified: s.AbsencesJustified,
    lateArrivals: s.LateArrivals,
    lateArrivalsJustified: s.LateArrivalsJustified,
    exemptions: s.Exemptions,
  }));
}

export function mapHebeExams(exams: HebeExam[]): ExamItem[] {
  return exams.map((e) => ({
    id: String(e.Id),
    date: normalizeVulcanDate(e.DeadlineAt, e.Deadline),
    type: e.Type || 'Sprawdzian',
    subjectName: e.Subject?.Name || 'Przedmiot',
    content: e.Content || '',
    teacherName: employeeName(e.Creator),
    createdAt: normalizeVulcanDateTime(e.CreatedAt),
  }));
}

export function mapHebeHomework(items: HebeHomework[]): HomeworkItem[] {
  return items.map((h) => ({
    id: String(h.Id),
    deadline: normalizeVulcanDate(h.DeadlineAt, h.Deadline),
    addedDate: normalizeVulcanDate(h.DateAt, h.Date),
    subjectName: h.Subject?.Name || 'Przedmiot',
    content: h.Content || '',
    teacherName: employeeName(h.Creator),
    isAnswerRequired: Boolean(h.IsAnswerRequired),
    answered: Boolean(h.AnswerAt),
    attachmentsCount: h.Attachments?.length || 0,
  }));
}

export function mapHebeNotes(notes: HebeNote[]): NoteItem[] {
  return notes.map((n) => ({
    id: String(n.Id),
    date: normalizeVulcanDate(n.ValidAt, n.DateValid),
    category: n.Category?.Name || 'Uwaga',
    content: n.Content || '',
    teacherName: employeeName(n.Creator),
    sentiment: n.Positive ? 'positive' : 'negative',
    points: n.Points ?? null,
  }));
}

export function mapHebeAnnouncements(items: HebeAnnouncement[]): AnnouncementItem[] {
  return items.map((a) => ({
    id: String(a.Id),
    title: a.Title || 'Ogłoszenie',
    content: a.Content || '',
    dateFrom: normalizeVulcanDate(a.From),
    dateTo: normalizeVulcanDate(a.To),
    senderName: employeeName(a.Sender),
  }));
}

export function mapHebeMeetings(items: HebeMeeting[]): MeetingItem[] {
  return items.map((m) => ({
    id: String(m.Id),
    date: normalizeVulcanDateTime(m.DateAt, m.When),
    where: m.Where || '-',
    why: m.Why || 'Zebranie z rodzicami',
    agenda: m.Agenda || '',
    additionalInfo: m.AdditionalInfo || undefined,
    online: m.Online || undefined,
  }));
}

export function mapHebeVacations(items: HebeVacation[]): VacationItem[] {
  return items.map((v) => ({
    id: String(v.Id),
    name: v.Name,
    from: normalizeVulcanDate(v.From, v.DateFrom),
    to: normalizeVulcanDate(v.To, v.DateTo),
  }));
}

export function mapHebeTeachers(items: HebeTeacher[]): TeacherItem[] {
  return items.map((t) => ({
    id: String(t.Id),
    name: t.DisplayName || `${t.Name || ''} ${t.Surname || ''}`.trim() || 'Nauczyciel',
    role: t.Description || t.Position || 'Nauczyciel',
    boxId: t.BoxId || undefined,
  }));
}

export function mapHebeSchoolInfo(items: HebeSchoolInfo[], fallbackName: string): SchoolDetails {
  const first = items[0];
  return {
    name: first?.Name || fallbackName,
    address: first?.Address || undefined,
    principal: first?.Principal || undefined,
    phone: first?.Phone || undefined,
    website: first?.Website || undefined,
    email: first?.Email || undefined,
  };
}

export function mapHebeMessages(items: HebeMessage[], folder: MessageFolder): MessageItem[] {
  return items.map((m) => ({
    id: String(m.Id),
    globalKey: m.GlobalKey,
    threadKey: m.ThreadKey,
    folder,
    subject: m.Subject || '(brak tematu)',
    correspondent:
      folder === 'sent'
        ? (m.Receiver || []).map((r) => r.Name).join(', ') || 'Odbiorca'
        : m.Sender?.Name || 'Nadawca',
    sentAt: normalizeVulcanDateTime(m.SentAt, m.DateSent),
    isUnread: !m.ReadAt && m.Status === 0,
    hasAttachments: (m.Attachments?.length || 0) > 0,
    body: m.Content,
    recipients: (m.Receiver || []).map((r) => r.Name),
    attachments: (m.Attachments || []).map((a) => ({ name: a.Name || 'Załącznik', url: a.Link })),
    senderKey: m.Sender?.GlobalKey,
  }));
}

export function mapPrometheusMessages(
  items: PrometheusMessageSummary[],
  folder: MessageFolder,
): MessageItem[] {
  return items.map((m) => ({
    id: String(m.id),
    globalKey: m.apiGlobalKey,
    folder,
    subject: m.temat || '(brak tematu)',
    correspondent: m.korespondenci || 'Nieznany',
    sentAt: normalizeVulcanDateTime(m.data),
    isUnread: !m.przeczytana,
    isImportant: m.wazna,
    hasAttachments: m.hasZalaczniki,
  }));
}

export function mapPrometheusMessageDetails(
  d: PrometheusMessageDetails,
  folder: MessageFolder,
): MessageItem {
  return {
    id: String(d.id),
    globalKey: d.apiGlobalKey,
    folder,
    subject: d.temat || '(brak tematu)',
    correspondent: folder === 'sent' ? d.odbiorcy.join(', ') : d.nadawca,
    sentAt: normalizeVulcanDateTime(d.data),
    isUnread: !d.odczytana,
    hasAttachments: (d.zalaczniki?.length || 0) > 0,
    body: d.tresc,
    recipients: d.odbiorcy,
    attachments: (d.zalaczniki || []).map((a) => ({
      name: a.nazwaPliku || 'Załącznik',
      url: a.url,
      id: a.idZalacznik !== undefined ? String(a.idZalacznik) : undefined,
    })),
  };
}
