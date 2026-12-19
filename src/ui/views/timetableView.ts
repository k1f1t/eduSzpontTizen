import { StudentDashboardData, TimetableLesson } from '../../models/unified';
import { addDaysYmd, formatYmd } from '../../services/sessionManager';
import { esc, formatDayHeader } from '../helpers';
import { iconSvg } from '../icons';

export function renderTimetableView(
  data: StudentDashboardData,
  weekStart: string,
): string {
  const todayStr = formatYmd(new Date());
  const days = [0, 1, 2, 3, 4].map((offset) => addDaysYmd(weekStart, offset));
  const weekEnd = addDaysYmd(weekStart, 4);

  const byDate = new Map<string, TimetableLesson[]>();
  for (const d of days) byDate.set(d, []);
  for (const lesson of data.timetable) {
    const arr = byDate.get(lesson.date);
    if (arr) arr.push(lesson);
  }

  return `
    <div class="m3-header">
      <div>
        <div class="m3-title">Plan lekcji</div>
        <div class="m3-subtitle">${esc(weekStart)} — ${esc(weekEnd)}</div>
      </div>
      <div class="m3-actions" data-nav-zone="header" data-nav-axis="horizontal" data-zone-left="sidebar" data-zone-down="day-0">
        <button class="m3-btn" data-focusable="true" data-focus-id="week-prev" data-action="week-prev">
          ${iconSvg('chevron_left', 18)}
          <span>Poprzedni</span>
        </button>
        <button class="m3-btn" data-focusable="true" data-focus-id="week-today" data-action="week-today">Bieżący</button>
        <button class="m3-btn" data-focusable="true" data-focus-id="week-next" data-action="week-next">
          <span>Następny</span>
          ${iconSvg('chevron_right', 18)}
        </button>
      </div>
    </div>

    <div class="m3-week-grid">
      ${days
        .map((dateStr, idx) => {
          const { dayName, shortDate } = formatDayHeader(dateStr);
          const lessons = (byDate.get(dateStr) || [])
            .filter((l) => l.status !== 'no_lessons')
            .sort((a, b) => a.lessonNumber - b.lessonNumber);
          const isToday = dateStr === todayStr;
          const leftZone = idx === 0 ? 'sidebar' : `day-${idx - 1}`;
          const rightZone = idx < 4 ? `day-${idx + 1}` : '';

          return `
            <div class="m3-day-col ${isToday ? 'today' : ''}" data-nav-zone="day-${idx}" data-nav-axis="vertical" data-zone-up="header" data-zone-left="${leftZone}" ${rightZone ? `data-zone-right="${rightZone}"` : ''}>
              <div class="m3-day-head">
                <span>${esc(dayName)}</span>
                <span style="color:var(--md-text-muted); font-size:14px;">${esc(shortDate)}</span>
              </div>
              ${
                lessons.length === 0
                  ? '<div class="m3-empty" style="padding:20px 6px; font-size:14px;">Brak lekcji</div>'
                  : lessons
                      .map(
                        (l) => `
                      <button class="m3-lesson ${l.status}" data-focusable="true" data-focus-id="lesson-${esc(l.id)}">
                        <div class="m3-lesson-time">${esc(l.lessonNumber)}. ${esc(l.timeStart)}–${esc(l.timeEnd)}</div>
                        <div class="m3-lesson-sub">${esc(l.subjectName)}</div>
                        <div class="m3-row-meta">s. ${esc(l.room)}${l.groupName ? ` • ${esc(l.groupName)}` : ''}</div>
                        <div class="m3-row-meta">${esc(l.teacherName)}</div>
                        ${
                          l.note
                            ? `<div style="margin-top:4px;"><span class="m3-tag ${
                                l.status === 'canceled'
                                  ? 'err'
                                  : l.status === 'shifted'
                                    ? 'primary'
                                    : 'warn'
                              }">${esc(l.note)}</span></div>`
                            : ''
                        }
                      </button>`,
                      )
                      .join('')
              }
            </div>`;
        })
        .join('')}
    </div>
  `;
}
