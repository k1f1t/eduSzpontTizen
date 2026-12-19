import { StudentDashboardData } from '../../models/unified';
import { esc, monthNamePl } from '../helpers';

export type AttendanceTab = 'records' | 'months' | 'subjects' | 'lessons';

export function renderAttendanceView(
  data: StudentDashboardData,
  activeTab: AttendanceTab,
): string {
  const counts = {
    present: data.attendance.filter((a) => a.category === 'present').length,
    absent: data.attendance.filter((a) => a.category === 'absent').length,
    excused: data.attendance.filter((a) => a.category === 'excused').length,
    late: data.attendance.filter((a) => a.category === 'late').length,
  };

  return `
    <div class="m3-header">
      <div>
        <div class="m3-title">Frekwencja i Lekcje</div>
        <div class="m3-subtitle">
          Ogólna: ${data.overallAttendancePercent !== null ? `${data.overallAttendancePercent.toFixed(1)}%` : '—'} •
          NB: ${counts.absent} • Uspraw.: ${counts.excused} • Spóźnienia: ${counts.late}
        </div>
      </div>
      <div class="m3-actions" data-nav-zone="header" data-nav-axis="horizontal" data-zone-left="sidebar" data-zone-down="att-list">
        <button class="m3-chip ${activeTab === 'records' ? 'selected' : ''}" data-focusable="true" data-focus-id="att-tab-records" data-att-tab="records">Wpisy</button>
        <button class="m3-chip ${activeTab === 'months' ? 'selected' : ''}" data-focusable="true" data-focus-id="att-tab-months" data-att-tab="months">Miesiące</button>
        <button class="m3-chip ${activeTab === 'subjects' ? 'selected' : ''}" data-focusable="true" data-focus-id="att-tab-subjects" data-att-tab="subjects">Przedmioty</button>
        <button class="m3-chip ${activeTab === 'lessons' ? 'selected' : ''}" data-focusable="true" data-focus-id="att-tab-lessons" data-att-tab="lessons">Tematy lekcji</button>
      </div>
    </div>

    <div class="m3-card" data-nav-zone="att-list" data-nav-axis="vertical" data-zone-up="header" data-zone-left="sidebar">
      ${renderTabBody(data, activeTab)}
    </div>
  `;
}

function tagForCategory(cat: string, symbol: string): string {
  if (cat === 'present') return `<span class="m3-tag good">${esc(symbol)}</span>`;
  if (cat === 'absent') return `<span class="m3-tag err">${esc(symbol)}</span>`;
  if (cat === 'excused') return `<span class="m3-tag primary">${esc(symbol)}</span>`;
  if (cat === 'late') return `<span class="m3-tag warn">${esc(symbol)}</span>`;
  return `<span class="m3-tag">${esc(symbol)}</span>`;
}

function renderTabBody(data: StudentDashboardData, tab: AttendanceTab): string {
  if (tab === 'months') {
    if (data.attendanceMonthStats.length === 0) {
      return '<div class="m3-empty">Brak statystyk miesięcznych.</div>';
    }
    return `
      <div class="m3-list">
        ${data.attendanceMonthStats
          .map(
            (m) => `
          <div class="m3-row" data-focusable="true" data-focus-id="att-month-${m.month}">
            <div>
              <div class="m3-row-title">${esc(monthNamePl(m.month))}</div>
              <div class="m3-row-meta">NB: ${m.absences} • Uspraw.: ${m.absencesJustified} • Spóźnienia: ${m.lateArrivals} • Zwolnienia: ${m.exemptions}</div>
            </div>
            <span class="m3-tag ${m.percentage >= 85 ? 'good' : 'warn'}">${m.percentage.toFixed(1)}%</span>
          </div>`,
          )
          .join('')}
      </div>`;
  }

  if (tab === 'subjects') {
    if (data.attendanceSubjectStats.length === 0) {
      return '<div class="m3-empty">Brak statystyk przedmiotowych.</div>';
    }
    return `
      <div class="m3-list">
        ${data.attendanceSubjectStats
          .map(
            (s, i) => `
          <div class="m3-row" data-focusable="true" data-focus-id="att-sub-${i}">
            <div>
              <div class="m3-row-title">${esc(s.subjectName)}</div>
              <div class="m3-row-meta">NB: ${s.absences} • Uspraw.: ${s.absencesJustified} • Spóźnienia: ${s.lateArrivals}</div>
            </div>
            <span class="m3-tag ${s.percentage >= 85 ? 'good' : 'warn'}">${s.percentage.toFixed(1)}%</span>
          </div>`,
          )
          .join('')}
      </div>`;
  }

  if (tab === 'lessons') {
    if (data.completedLessons.length === 0) {
      return '<div class="m3-empty">Brak zrealizowanych lekcji w tym zakresie.</div>';
    }
    return `
      <div class="m3-list">
        ${data.completedLessons
          .slice(0, 60)
          .map(
            (l) => `
          <div class="m3-row" data-focusable="true" data-focus-id="att-lesson-${esc(l.id)}">
            <div>
              <div class="m3-row-title">${esc(l.subjectName)} — ${esc(l.topic)}</div>
              <div class="m3-row-meta">${esc(l.date)} • lekcja ${esc(l.lessonNumber)} (${esc(l.timeDisplay)}) • ${esc(l.teacherName)}</div>
            </div>
            ${l.presenceSymbol ? `<span class="m3-tag">${esc(l.presenceSymbol)}</span>` : ''}
          </div>`,
          )
          .join('')}
      </div>`;
  }

  if (data.attendance.length === 0) {
    return '<div class="m3-empty">Brak wpisów frekwencji w tym zakresie dat.</div>';
  }
  return `
    <div class="m3-list">
      ${data.attendance
        .slice(0, 80)
        .map(
          (a) => `
        <div class="m3-row" data-focusable="true" data-focus-id="att-rec-${esc(a.id)}">
          <div>
            <div class="m3-row-title">${esc(a.typeName)} — ${esc(a.subjectName)}</div>
            <div class="m3-row-meta">${esc(a.date)} • lekcja ${esc(a.lessonNumber)} (${esc(a.timeDisplay)}) • ${esc(a.teacherName)}${a.topic ? ` • ${esc(a.topic)}` : ''}</div>
          </div>
          ${tagForCategory(a.category, a.symbol)}
        </div>`,
        )
        .join('')}
    </div>`;
}
