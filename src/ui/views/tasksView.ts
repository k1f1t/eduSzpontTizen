import { StudentDashboardData } from '../../models/unified';
import { esc } from '../helpers';

export function renderTasksView(data: StudentDashboardData): string {
  return `
    <div class="m3-header">
      <div>
        <div class="m3-title">Sprawdziany i Zadania</div>
        <div class="m3-subtitle">Sprawdziany (${data.exams.length}) • Zadania domowe (${data.homework.length})</div>
      </div>
    </div>

    <div class="m3-two-col">
      <div class="m3-card" data-nav-zone="tasks-left" data-nav-axis="vertical" data-zone-left="sidebar" data-zone-right="tasks-right">
        <div class="m3-card-head">Sprawdziany i kartkówki</div>
        <div class="m3-list">
          ${
            data.exams.length === 0
              ? '<div class="m3-empty">Brak zaplanowanych sprawdzianów.</div>'
              : data.exams
                  .map(
                    (e) => `
                  <div class="m3-row" data-focusable="true" data-focus-id="exam-${esc(e.id)}">
                    <div>
                      <div class="m3-row-title">${esc(e.subjectName)} <span class="m3-tag warn" style="margin-left:6px;">${esc(e.type)}</span></div>
                      <div class="m3-row-meta" style="color:var(--md-text-variant); margin-top:4px;">${esc(e.content || '(bez opisu)')}</div>
                      <div class="m3-row-meta">${esc(e.teacherName)}</div>
                    </div>
                    <span class="m3-tag primary" style="flex-shrink:0;">${esc(e.date)}</span>
                  </div>`,
                  )
                  .join('')
          }
        </div>
      </div>

      <div class="m3-card" data-nav-zone="tasks-right" data-nav-axis="vertical" data-zone-left="tasks-left">
        <div class="m3-card-head">Zadania domowe</div>
        <div class="m3-list">
          ${
            data.homework.length === 0
              ? '<div class="m3-empty">Brak zadań domowych.</div>'
              : data.homework
                  .map(
                    (h) => `
                  <div class="m3-row" data-focusable="true" data-focus-id="hw-${esc(h.id)}">
                    <div>
                      <div class="m3-row-title">${esc(h.subjectName)}</div>
                      <div class="m3-row-meta" style="color:var(--md-text-variant); white-space:pre-wrap; margin-top:4px;">${esc(h.content)}</div>
                      <div class="m3-row-meta">${esc(h.teacherName)} • dodano ${esc(h.addedDate || '—')}</div>
                    </div>
                    <span class="m3-tag" style="flex-shrink:0;">${esc(h.deadline)}</span>
                  </div>`,
                  )
                  .join('')
          }
        </div>
      </div>
    </div>
  `;
}
