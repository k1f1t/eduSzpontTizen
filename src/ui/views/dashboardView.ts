import { StudentAccount, StudentDashboardData } from '../../models/unified';
import { formatYmd } from '../../services/sessionManager';
import { esc, gradeToneClass, providerName } from '../helpers';
import { iconSvg } from '../icons';

export function renderDashboardView(
  account: StudentAccount,
  data: StudentDashboardData,
  unreadCount: number,
): string {
  const todayStr = formatYmd(new Date());
  const todaysLessons = data.timetable
    .filter((l) => l.date === todayStr && l.status !== 'no_lessons')
    .sort((a, b) => a.lessonNumber - b.lessonNumber);
  const previewLessons =
    todaysLessons.length > 0
      ? todaysLessons
      : data.timetable.filter((l) => l.status !== 'no_lessons').slice(0, 6);

  const recentGrades = data.grades.slice(0, 6);
  const upcomingExams = data.exams.slice(0, 4);
  const upcomingHw = data.homework.slice(0, 4);

  return `
    <div class="m3-header">
      <div>
        <div class="m3-title">Pulpit</div>
        <div class="m3-subtitle">${esc(account.schoolName)} • ${esc(providerName(account.provider))} • Klasa ${esc(account.className || '—')} • ${esc(data.lastSyncAt)}</div>
      </div>
      <div class="m3-actions" data-nav-zone="header" data-nav-axis="horizontal" data-zone-left="sidebar" data-zone-down="dash-left">
        <button class="m3-btn m3-btn-tonal" data-focusable="true" data-focus-id="dash-sync" data-action="sync">
          ${iconSvg('refresh', 18)}
          <span>Odśwież</span>
        </button>
      </div>
    </div>

    <div class="m3-kpi-grid">
      <div class="m3-kpi">
        <div class="m3-kpi-label">Szczęśliwy numerek</div>
        <div class="m3-kpi-value">${data.luckyNumber !== null ? esc(data.luckyNumber) : '—'}</div>
      </div>
      <div class="m3-kpi">
        <div class="m3-kpi-label">Frekwencja</div>
        <div class="m3-kpi-value">${data.overallAttendancePercent !== null ? `${data.overallAttendancePercent.toFixed(1)}%` : '—'}</div>
      </div>
      <div class="m3-kpi">
        <div class="m3-kpi-label">Nowe wiadomości</div>
        <div class="m3-kpi-value">${unreadCount}</div>
      </div>
      <div class="m3-kpi">
        <div class="m3-kpi-label">Sprawdziany i zadania</div>
        <div class="m3-kpi-value">${data.exams.length + data.homework.length}</div>
      </div>
    </div>

    <div class="m3-two-col">
      <div class="m3-card" data-nav-zone="dash-left" data-nav-axis="vertical" data-zone-up="header" data-zone-left="sidebar" data-zone-right="dash-right">
        <div class="m3-card-head">
          <span>${todaysLessons.length > 0 ? 'Dzisiejsze lekcje' : 'Najbliższe lekcje'}</span>
          <button class="m3-chip" data-focusable="true" data-focus-id="dash-open-timetable" data-nav="timetable">Pełny plan</button>
        </div>
        <div class="m3-list">
          ${
            previewLessons.length === 0
              ? '<div class="m3-empty">Brak lekcji w wybranym zakresie.</div>'
              : previewLessons
                  .map(
                    (l) => `
                  <div class="m3-row" data-focusable="true" data-focus-id="dash-lesson-${esc(l.id)}">
                    <div>
                      <div class="m3-row-title">${esc(l.lessonNumber)}. ${esc(l.subjectName)}</div>
                      <div class="m3-row-meta">${esc(l.date)} • ${esc(l.timeStart)}–${esc(l.timeEnd)} • sala ${esc(l.room)} • ${esc(l.teacherName)}</div>
                    </div>
                    ${
                      l.status === 'canceled'
                        ? '<span class="m3-tag err">Odwołana</span>'
                        : l.status === 'replaced'
                          ? '<span class="m3-tag warn">Zastępstwo</span>'
                          : l.status === 'shifted'
                            ? '<span class="m3-tag primary">Przesunięta</span>'
                            : '<span class="m3-tag">Planowa</span>'
                    }
                  </div>`,
                  )
                  .join('')
          }
        </div>
      </div>

      <div class="m3-card" data-nav-zone="dash-right" data-nav-axis="vertical" data-zone-up="header" data-zone-left="dash-left">
        <div class="m3-card-head">
          <span>Ostatnie oceny</span>
          <button class="m3-chip" data-focusable="true" data-focus-id="dash-open-grades" data-nav="grades">Wszystkie</button>
        </div>
        <div class="m3-list">
          ${
            recentGrades.length === 0
              ? '<div class="m3-empty">Brak ocen w bieżącym okresie.</div>'
              : recentGrades
                  .map(
                    (g) => `
                  <div class="m3-row" data-focusable="true" data-focus-id="dash-grade-${esc(g.id)}">
                    <div style="display:flex; align-items:center; gap:14px;">
                      <span class="m3-grade-box ${gradeToneClass(g.numericValue, g.valueDisplay)}">${esc(g.valueDisplay)}</span>
                      <div>
                        <div class="m3-row-title">${esc(g.subjectName)}</div>
                        <div class="m3-row-meta">${esc(g.category || g.description || 'Ocena')} • waga ${esc(g.weight)}</div>
                      </div>
                    </div>
                    <div class="m3-row-meta">${esc(g.date.slice(0, 10))}</div>
                  </div>`,
                  )
                  .join('')
          }
        </div>

        <div class="m3-card-head" style="margin-top:6px; padding-top:12px; border-top:1px solid var(--md-divider);">
          <span>Najbliższe terminy</span>
          <button class="m3-chip" data-focusable="true" data-focus-id="dash-open-tasks" data-nav="tasks">Terminarz</button>
        </div>
        <div class="m3-list">
          ${
            upcomingExams.length === 0 && upcomingHw.length === 0
              ? '<div class="m3-empty" style="padding:18px;">Brak zaplanowanych sprawdzianów i zadań.</div>'
              : [
                  ...upcomingExams.map(
                    (e) => `
                    <div class="m3-row" data-focusable="true" data-focus-id="dash-exam-${esc(e.id)}">
                      <div>
                        <div class="m3-row-title">${esc(e.type)}: ${esc(e.subjectName)}</div>
                        <div class="m3-row-meta">${esc(e.content.slice(0, 72))}</div>
                      </div>
                      <span class="m3-tag warn">${esc(e.date)}</span>
                    </div>`,
                  ),
                  ...upcomingHw.map(
                    (h) => `
                    <div class="m3-row" data-focusable="true" data-focus-id="dash-hw-${esc(h.id)}">
                      <div>
                        <div class="m3-row-title">Zadanie: ${esc(h.subjectName)}</div>
                        <div class="m3-row-meta">${esc(h.content.slice(0, 72))}</div>
                      </div>
                      <span class="m3-tag primary">${esc(h.deadline)}</span>
                    </div>`,
                  ),
                ].join('')
          }
        </div>
      </div>
    </div>
    ${
      data.syncWarnings.length > 0
        ? `<div class="m3-notice" style="margin-top:14px;">Ostrzeżenia: ${esc(data.syncWarnings.slice(0, 3).join(' | '))}</div>`
        : ''
    }
  `;
}
