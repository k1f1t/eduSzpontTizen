import {
  AnnouncementItem,
  AttendanceMonthStat,
  AttendanceRecord,
  AttendanceSubjectStat,
  ExamItem,
  GradeAverageItem,
  GradeItem,
  GradeSummaryItem,
  HomeworkItem,
  MeetingItem,
  NoteItem,
  SchoolDetails,
  TeacherItem,
  TimetableLesson,
} from '../../models/unified';
import { LIBRUS_COLOR_MAP } from './constants';
import {
  LibrusAttendanceRaw,
  LibrusAttendanceTypeRaw,
  LibrusBehaviourGradeRaw,
  LibrusClassroom,
  LibrusEventCategoryRaw,
  LibrusEventRaw,
  LibrusGradeCategory,
  LibrusGradeComment,
  LibrusGradeRaw,
  LibrusHomeworkApiRaw,
  LibrusLessonMapping,
  LibrusNoteCategoryRaw,
  LibrusNoteRaw,
  LibrusPtMeetingRaw,
  LibrusSchoolNoticeRaw,
  LibrusSchoolResponse,
  LibrusSubject,
  LibrusTimetableLessonRaw,
  LibrusUnit,
  LibrusUser,
} from './models';

export function getLibrusGradeNumericValue(gradeStr: string): number | null {
  const g = gradeStr.trim();
  const map: Record<string, number> = {
    '1': 1,
    '1+': 1.5,
    '2-': 1.75,
    '2': 2,
    '2+': 2.5,
    '3-': 2.75,
    '3': 3,
    '3+': 3.5,
    '4-': 3.75,
    '4': 4,
    '4+': 4.5,
    '5-': 4.75,
    '5': 5,
    '5+': 5.5,
    '6-': 5.75,
    '6': 6,
    '6+': 6.5,
  };
  if (g in map) return map[g];
  const n = Number(g.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function userMap(users: LibrusUser[]): Map<number, string> {
  const m = new Map<number, string>();
  for (const u of users) {
    m.set(u.Id, `${u.FirstName || ''} ${u.LastName || ''}`.trim() || `Nauczyciel #${u.Id}`);
  }
  return m;
}

function subjectMap(subjects: LibrusSubject[]): Map<number, string> {
  const m = new Map<number, string>();
  m.set(1, 'Zachowanie');
  for (const s of subjects) {
    m.set(s.Id, s.Name);
  }
  return m;
}

export function mapLibrusGrades(params: {
  grades: LibrusGradeRaw[];
  categories: LibrusGradeCategory[];
  comments: LibrusGradeComment[];
  subjects: LibrusSubject[];
  users: LibrusUser[];
  behaviourGrades?: LibrusBehaviourGradeRaw[];
  behaviourCategories?: Array<{ Id: number; Name: string }>;
  units?: LibrusUnit[];
  unitId?: number;
}): {
  grades: GradeItem[];
  averages: GradeAverageItem[];
  summaries: GradeSummaryItem[];
} {
  const catMap = new Map(params.categories.map((c) => [c.Id, c]));
  const comMap = new Map(params.comments.map((c) => [c.Id, c.Text]));
  const subMap = subjectMap(params.subjects);
  const uMap = userMap(params.users);

  const mapped: GradeItem[] = [];
  const summaryMap = new Map<string, GradeSummaryItem>();

  for (const g of params.grades) {
    const subjectId = g.Subject?.Id ?? 0;
    const subjectName = subMap.get(subjectId) || `Przedmiot #${subjectId}`;
    const cat = g.Category?.Id ? catMap.get(g.Category.Id) : undefined;
    const name = (g.Grade || '').trim();
    const isNonWeighted =
      name === '-' || name === '+' || /^np$/i.test(name) || /^bz$/i.test(name);
    const weight = isNonWeighted || cat?.CountToTheAverage === false ? 0 : cat?.Weight ?? 0;
    const numericValue = getLibrusGradeNumericValue(name);
    const colorHex = cat?.Color?.Id ? LIBRUS_COLOR_MAP[cat.Color.Id] : undefined;
    const commentText = (g.Comments || [])
      .map((c) => comMap.get(c.Id))
      .filter(Boolean)
      .join(' • ');

    let kind: GradeItem['kind'] = 'normal';
    if (g.IsSemesterProposition || g.IsFinalProposition) kind = 'proposed';
    else if (g.IsSemester || g.IsFinal) kind = 'final';

    if (kind === 'proposed' || kind === 'final') {
      const key = `${subjectId}-${g.Semester}`;
      const existing = summaryMap.get(key) || {
        subjectId,
        subjectName,
        periodId: g.Semester,
      };
      if (kind === 'proposed') existing.proposed = name;
      if (kind === 'final') existing.finalGrade = name;
      summaryMap.set(key, existing);
    }

    mapped.push({
      id: String(g.Id),
      subjectId,
      subjectName,
      valueDisplay: name || '-',
      numericValue,
      weight,
      category: cat?.Name || (kind === 'proposed' ? 'Proponowana' : kind === 'final' ? 'Końcowa' : ''),
      description: commentText || cat?.Name || '',
      comment: commentText,
      teacherName: g.AddedBy?.Id ? uMap.get(g.AddedBy.Id) || '' : '',
      date: (g.AddDate || '').replace('T', ' ').slice(0, 16),
      periodId: g.Semester,
      colorHex,
      kind,
      isImprovement: Boolean(g.Improvement),
    });
  }

  // Oceny punktowe z zachowania + punkty startowe (wg LibrusApiBehaviourGrades.kt)
  if (params.behaviourGrades && params.behaviourGrades.length > 0) {
    const bCatMap = new Map((params.behaviourCategories || []).map((c) => [c.Id, c.Name]));
    const unit = params.units?.find((u) => !params.unitId || u.Id === params.unitId);
    const startS1 = unit?.BehaviourGradesSettings?.StartPoints?.Semester1 || 0;
    const startS2 = unit?.BehaviourGradesSettings?.StartPoints?.Semester2 || 0;
    if (startS1 > 0) {
      mapped.push({
        id: 'beh-start-1',
        subjectId: 1,
        subjectName: 'Zachowanie',
        valueDisplay: String(startS1),
        numericValue: startS1,
        weight: 0,
        category: 'Punkty startowe',
        description: 'Punkty na start (Semestr 1)',
        comment: '',
        teacherName: '',
        date: '',
        periodId: 1,
        kind: 'behaviour',
      });
    }
    if (startS2 > 0) {
      mapped.push({
        id: 'beh-start-2',
        subjectId: 1,
        subjectName: 'Zachowanie',
        valueDisplay: String(startS2),
        numericValue: startS2,
        weight: 0,
        category: 'Punkty startowe',
        description: 'Punkty na start (Semestr 2)',
        comment: '',
        teacherName: '',
        date: '',
        periodId: 2,
        kind: 'behaviour',
      });
    }
    for (const bg of params.behaviourGrades) {
      const behTypes: Record<number, string> = {
        1: 'wz',
        2: 'bdb',
        3: 'db',
        4: 'popr',
        5: 'ndp',
        6: 'ng',
      };
      const valStr =
        (bg.BehaviourGrade?.Id && behTypes[bg.BehaviourGrade.Id]) ||
        (bg.Value !== undefined ? `${bg.Value > 0 ? '+' : ''}${bg.Value}` : bg.ShortName || '?');
      mapped.push({
        id: `beh-${bg.Id}`,
        subjectId: 1,
        subjectName: 'Zachowanie',
        valueDisplay: valStr,
        numericValue: bg.Value ?? null,
        weight: 0,
        category: (bg.Category?.Id && bCatMap.get(bg.Category.Id)) || 'Zachowanie',
        description: bg.Text || '',
        comment: '',
        teacherName: bg.AddedBy?.Id ? uMap.get(bg.AddedBy.Id) || '' : '',
        date: (bg.AddDate || '').replace('T', ' ').slice(0, 16),
        periodId: bg.Semester ?? 1,
        colorHex:
          bg.Value !== undefined ? (bg.Value > 0 ? '#32CD32' : bg.Value < 0 ? '#DC143C' : undefined) : undefined,
        kind: 'behaviour',
      });
    }
  }

  // Wyliczanie średnich ważonych per przedmiot i okres z ocen zwykłych
  const avgGroups = new Map<string, { subjectId: number; subjectName: string; periodId: number; sum: number; weights: number }>();
  for (const g of mapped) {
    if (g.kind !== 'normal' || g.numericValue === null || g.weight <= 0) continue;
    const key = `${g.subjectId}-${g.periodId}`;
    const acc = avgGroups.get(key) || {
      subjectId: g.subjectId,
      subjectName: g.subjectName,
      periodId: g.periodId,
      sum: 0,
      weights: 0,
    };
    acc.sum += g.numericValue * g.weight;
    acc.weights += g.weight;
    avgGroups.set(key, acc);
  }

  const averages: GradeAverageItem[] = Array.from(avgGroups.values()).map((a) => ({
    subjectId: a.subjectId,
    subjectName: a.subjectName,
    average: a.weights > 0 ? (a.sum / a.weights).toFixed(2) : '-',
    periodId: a.periodId,
  }));

  return {
    grades: mapped,
    averages,
    summaries: Array.from(summaryMap.values()),
  };
}

export function mapLibrusTimetable(params: {
  timetable: Record<string, LibrusTimetableLessonRaw[][]>;
  subjects: LibrusSubject[];
  users: LibrusUser[];
  classrooms: LibrusClassroom[];
}): TimetableLesson[] {
  const subMap = subjectMap(params.subjects);
  const uMap = userMap(params.users);
  const roomMap = new Map(
    params.classrooms.map((c) => [
      c.Id,
      c.Symbol && c.Symbol !== c.Name ? `${c.Symbol} (${c.Name})` : c.Name,
    ]),
  );

  const out: TimetableLesson[] = [];

  for (const [dateStr, slots] of Object.entries(params.timetable)) {
    let anyLesson = false;
    for (const slotLessons of slots || []) {
      for (const l of slotLessons || []) {
        anyLesson = true;
        const lessonNo = Number(l.LessonNo) || 0;
        const isSub = Boolean(l.IsSubstitutionClass);
        const isCanc = Boolean(l.IsCanceled);

        const subjectName =
          (l.Subject?.Id ? subMap.get(l.Subject.Id) : undefined) ||
          l.Subject?.Name ||
          'Lekcja';
        const teacherName = l.Teacher?.Id
          ? uMap.get(l.Teacher.Id) || ''
          : `${l.Teacher?.FirstName || ''} ${l.Teacher?.LastName || ''}`.trim();
        const room =
          (l.Classroom?.Id ? roomMap.get(l.Classroom.Id) : undefined) ||
          l.Classroom?.Symbol ||
          l.Classroom?.Name ||
          '-';

        if (isSub && isCanc && l.NewDate && l.NewHourFrom) {
          // Przeniesiona - źródło (odwołane z tego terminu) i cel (nowy termin)
          out.push({
            id: `${dateStr}-${lessonNo}-${subjectName}-src`,
            date: dateStr,
            lessonNumber: lessonNo,
            timeStart: l.HourFrom.slice(0, 5),
            timeEnd: l.HourTo.slice(0, 5),
            subjectName,
            teacherName,
            room,
            status: 'canceled',
            note: `Przeniesiona na ${l.NewDate} (${l.NewHourFrom.slice(0, 5)})`,
          });
          continue;
        }

        if (isSub) {
          const isShift = Boolean(
            l.OrgDate && (l.OrgDate !== dateStr || Number(l.OrgLessonNo) !== lessonNo),
          );
          const orgSub = l.OrgSubject?.Id ? subMap.get(l.OrgSubject.Id) : l.OrgSubject?.Name;
          const orgTeacher = l.OrgTeacher?.Id ? uMap.get(l.OrgTeacher.Id) : undefined;
          out.push({
            id: `${dateStr}-${lessonNo}-${subjectName}-sub`,
            date: dateStr,
            lessonNumber: lessonNo,
            timeStart: l.HourFrom.slice(0, 5),
            timeEnd: l.HourTo.slice(0, 5),
            subjectName,
            teacherName: teacherName || 'Zastępstwo',
            room,
            status: isShift ? 'shifted' : 'replaced',
            note: isShift
              ? `Przeniesiona z ${l.OrgDate} (${l.OrgHourFrom?.slice(0, 5) || ''})`
              : orgSub && orgSub !== subjectName
                ? `Zastępstwo za: ${orgSub}`
                : 'Zastępstwo',
            originalSubject: orgSub,
            originalTeacher: orgTeacher,
          });
          continue;
        }

        if (isCanc) {
          out.push({
            id: `${dateStr}-${lessonNo}-${subjectName}-canc`,
            date: dateStr,
            lessonNumber: lessonNo,
            timeStart: l.HourFrom.slice(0, 5),
            timeEnd: l.HourTo.slice(0, 5),
            subjectName,
            teacherName,
            room,
            status: 'canceled',
            note: 'Odwołana',
          });
          continue;
        }

        out.push({
          id: `${dateStr}-${lessonNo}-${subjectName}`,
          date: dateStr,
          lessonNumber: lessonNo,
          timeStart: l.HourFrom.slice(0, 5),
          timeEnd: l.HourTo.slice(0, 5),
          subjectName,
          teacherName,
          room,
          status: 'normal',
        });
      }
    }

    if (!anyLesson) {
      out.push({
        id: `${dateStr}-empty`,
        date: dateStr,
        lessonNumber: 0,
        timeStart: '',
        timeEnd: '',
        subjectName: 'Brak lekcji',
        teacherName: '',
        room: '',
        status: 'no_lessons',
      });
    }
  }

  return out;
}

export function mapLibrusAttendances(params: {
  attendances: LibrusAttendanceRaw[];
  types: LibrusAttendanceTypeRaw[];
  lessons: LibrusLessonMapping[];
  subjects: LibrusSubject[];
  users: LibrusUser[];
  school?: LibrusSchoolResponse['School'];
}): {
  records: AttendanceRecord[];
  monthStats: AttendanceMonthStat[];
  subjectStats: AttendanceSubjectStat[];
  overallPercent: number | null;
} {
  const typeMap = new Map(params.types.map((t) => [t.Id, t]));
  const lessonMap = new Map(params.lessons.map((l) => [l.Id, l]));
  const subMap = subjectMap(params.subjects);
  const uMap = userMap(params.users);
  const ranges = params.school?.LessonsRange || [];

  const records: AttendanceRecord[] = [];
  const monthBuckets = new Map<
    number,
    { present: number; absent: number; excused: number; late: number; released: number }
  >();
  const subjectBuckets = new Map<
    string,
    { present: number; absent: number; excused: number; late: number; released: number }
  >();

  let totalPresentLike = 0;
  let totalCounted = 0;

  for (const a of params.attendances) {
    const t = a.Type?.Id ? typeMap.get(a.Type.Id) : undefined;
    const stdId = t?.StandardType?.Id ?? a.Type?.Id ?? 100;
    let category: AttendanceRecord['category'] = 'other';
    if (stdId === 1) category = 'absent';
    else if (stdId === 2) category = 'late';
    else if (stdId === 3) category = 'excused';
    else if (stdId === 4) category = 'released';
    else if (t?.Standard) category = 'present';

    const lMap = a.Lesson?.Id ? lessonMap.get(a.Lesson.Id) : undefined;
    const subjectName = lMap?.Subject?.Id ? subMap.get(lMap.Subject.Id) || 'Lekcja' : 'Lekcja';
    const teacherId = a.AddedBy?.Id || lMap?.Teacher?.Id;
    const teacherName = teacherId ? uMap.get(teacherId) || '' : '';
    const range = ranges[a.LessonNo];
    const timeDisplay = range ? `${range.From}-${range.To}` : `Lekcja ${a.LessonNo}`;

    records.push({
      id: String(a.Id),
      date: a.Date,
      lessonNumber: a.LessonNo,
      timeDisplay,
      subjectName,
      teacherName,
      symbol: t?.Short || '?',
      typeName: t?.Name || 'Nieznany',
      category,
      colorHex: t?.ColorRGB ? `#${t.ColorRGB}` : undefined,
    });

    const month = parseInt((a.Date || '').split('-')[1] || '0', 10);
    if (month > 0) {
      const mb = monthBuckets.get(month) || {
        present: 0,
        absent: 0,
        excused: 0,
        late: 0,
        released: 0,
      };
      if (category === 'present' || category === 'late') mb.present++;
      if (category === 'absent') mb.absent++;
      if (category === 'excused') mb.excused++;
      if (category === 'late') mb.late++;
      if (category === 'released') mb.released++;
      monthBuckets.set(month, mb);
    }

    const sb = subjectBuckets.get(subjectName) || {
      present: 0,
      absent: 0,
      excused: 0,
      late: 0,
      released: 0,
    };
    if (category === 'present' || category === 'late') sb.present++;
    if (category === 'absent') sb.absent++;
    if (category === 'excused') sb.excused++;
    if (category === 'late') sb.late++;
    if (category === 'released') sb.released++;
    subjectBuckets.set(subjectName, sb);

    if (category === 'present' || category === 'late') {
      totalPresentLike++;
      totalCounted++;
    } else if (category === 'absent' || category === 'excused') {
      totalCounted++;
    }
  }

  const monthStats: AttendanceMonthStat[] = Array.from(monthBuckets.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([month, b]) => {
      const denom = b.present + b.absent + b.excused;
      return {
        month,
        percentage: denom > 0 ? Math.round((b.present / denom) * 1000) / 10 : 100,
        absences: b.absent,
        absencesJustified: b.excused,
        lateArrivals: b.late,
        lateArrivalsJustified: 0,
        exemptions: b.released,
        absencesDueToSchool: 0,
      };
    });

  const subjectStats: AttendanceSubjectStat[] = Array.from(subjectBuckets.entries())
    .sort((a, b) => a[0].localeCompare(b[0], 'pl'))
    .map(([subjectName, b]) => {
      const denom = b.present + b.absent + b.excused;
      return {
        subjectName,
        percentage: denom > 0 ? Math.round((b.present / denom) * 1000) / 10 : 100,
        absences: b.absent,
        absencesJustified: b.excused,
        lateArrivals: b.late,
        lateArrivalsJustified: 0,
        exemptions: b.released,
      };
    });

  return {
    records,
    monthStats,
    subjectStats,
    overallPercent:
      totalCounted > 0 ? Math.round((totalPresentLike / totalCounted) * 1000) / 10 : null,
  };
}

export function mapLibrusEvents(params: {
  events: LibrusEventRaw[];
  categories: LibrusEventCategoryRaw[];
  subjects: LibrusSubject[];
  users: LibrusUser[];
}): ExamItem[] {
  const catMap = new Map(params.categories.map((c) => [c.Id, c.Name]));
  const subMap = subjectMap(params.subjects);
  const uMap = userMap(params.users);

  return params.events.map((e) => {
    let content = (e.Content || '').trim();
    if (e.onlineLessonUrl?.url) {
      content += `\n${e.onlineLessonUrl.text ? `${e.onlineLessonUrl.text} - ` : ''}${e.onlineLessonUrl.url}`;
    }
    return {
      id: String(e.Id),
      date: e.Date,
      type: (e.Category?.Id && catMap.get(e.Category.Id)) || e.Category?.Name || 'Wydarzenie',
      subjectName: (e.Subject?.Id && subMap.get(e.Subject.Id)) || 'Przedmiot',
      content,
      teacherName: e.CreatedBy?.Id ? uMap.get(e.CreatedBy.Id) || '' : '',
      createdAt: (e.AddDate || '').replace('T', ' ').slice(0, 16),
    };
  });
}

export function mapLibrusHomeworkFromApi(params: {
  items: LibrusHomeworkApiRaw[];
  subjects: LibrusSubject[];
  users: LibrusUser[];
}): HomeworkItem[] {
  const subMap = subjectMap(params.subjects);
  const uMap = userMap(params.users);
  return params.items.map((h) => ({
    id: String(h.Id),
    deadline: h.DueDate,
    addedDate: h.Date,
    subjectName: (h.Subject?.Id && subMap.get(h.Subject.Id)) || 'Przedmiot',
    content: `${h.Topic || ''}${h.Text ? `\n${h.Text}` : ''}`.trim(),
    teacherName: h.Teacher?.Id ? uMap.get(h.Teacher.Id) || '' : '',
    isAnswerRequired: false,
    answered: false,
    attachmentsCount: 0,
  }));
}

export function mapLibrusNotes(params: {
  notes: LibrusNoteRaw[];
  categories: LibrusNoteCategoryRaw[];
  users: LibrusUser[];
}): NoteItem[] {
  const catMap = new Map(params.categories.map((c) => [c.Id, c.CategoryName]));
  const uMap = userMap(params.users);
  return params.notes.map((n) => ({
    id: String(n.Id),
    date: n.Date,
    category: (n.Category?.Id && catMap.get(n.Category.Id)) || 'Uwaga',
    content: n.Text,
    teacherName: n.Teacher?.Id ? uMap.get(n.Teacher.Id) || '' : '',
    sentiment: n.Positive === 1 ? 'positive' : n.Positive === 0 ? 'negative' : 'neutral',
  }));
}

export function mapLibrusAnnouncements(params: {
  notices: LibrusSchoolNoticeRaw[];
  users: LibrusUser[];
}): AnnouncementItem[] {
  const uMap = userMap(params.users);
  return params.notices.map((n) => ({
    id: n.Id,
    title: n.Subject || 'Ogłoszenie',
    content: n.Content || '',
    dateFrom: n.StartDate,
    dateTo: n.EndDate,
    senderName: n.AddedBy?.Id ? uMap.get(n.AddedBy.Id) || 'Szkoła' : 'Szkoła',
    wasRead: n.WasRead,
  }));
}

export function mapLibrusMeetings(
  meetings: LibrusPtMeetingRaw[],
  users: LibrusUser[],
): MeetingItem[] {
  const uMap = userMap(users);
  return meetings.map((m) => ({
    id: String(m.Id),
    date: `${m.Date} ${m.Time ? m.Time.slice(0, 5) : ''}`.trim(),
    where: 'Szkoła',
    why: m.Topic || 'Zebranie z rodzicami',
    agenda: m.Teacher?.Id ? `Prowadzący: ${uMap.get(m.Teacher.Id) || ''}` : '',
  }));
}

export function mapLibrusTeachers(users: LibrusUser[]): TeacherItem[] {
  return users.map((u) => ({
    id: String(u.Id),
    name: `${u.FirstName || ''} ${u.LastName || ''}`.trim() || `Użytkownik #${u.Id}`,
    role: u.IsSchoolAdministrator
      ? 'Administrator szkoły'
      : u.IsPedagogue
        ? 'Pedagog'
        : 'Nauczyciel',
  }));
}

export function mapLibrusSchoolDetails(
  school: LibrusSchoolResponse['School'] | null,
  studentNumber: number | null,
): SchoolDetails | null {
  if (!school) return null;
  const addr = [school.Street, school.BuildingNumber, school.PostCode, school.Town]
    .filter(Boolean)
    .join(' ');
  return {
    name: school.Name,
    address: addr || undefined,
    phone: school.PhoneNumber || undefined,
    email: school.Email || undefined,
    studentNumberInJournal: studentNumber,
  };
}
