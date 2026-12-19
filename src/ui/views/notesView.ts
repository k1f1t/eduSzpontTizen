import { StudentDashboardData } from '../../models/unified';
import { esc } from '../helpers';

export function renderNotesAndSchoolView(data: StudentDashboardData): string {
  return `
    <div class="m3-header">
      <div>
        <div class="m3-title">Uwagi i Szkoła</div>
        <div class="m3-subtitle">${esc(data.schoolDetails?.name || 'Informacje szkolne')}</div>
      </div>
    </div>

    <div class="m3-two-col">
      <div class="m3-card" data-nav-zone="notes-left" data-nav-axis="vertical" data-zone-left="sidebar" data-zone-right="notes-right">
        <div class="m3-card-head">Uwagi (${data.notes.length})</div>
        <div class="m3-list">
          ${
            data.notes.length === 0
              ? '<div class="m3-empty">Brak wpisanych uwag.</div>'
              : data.notes
                  .map(
                    (n) => `
                  <div class="m3-row" data-focusable="true" data-focus-id="note-${esc(n.id)}">
                    <div>
                      <div class="m3-row-title">${esc(n.category)}</div>
                      <div class="m3-row-meta" style="color:var(--md-text-variant); margin-top:3px;">${esc(n.content)}</div>
                      <div class="m3-row-meta">${esc(n.teacherName)} • ${esc(n.date)}</div>
                    </div>
                    <span class="m3-tag ${n.sentiment === 'positive' ? 'good' : n.sentiment === 'negative' ? 'err' : ''}">
                      ${n.points !== null && n.points !== undefined ? (n.points > 0 ? `+${n.points}` : n.points) : n.sentiment === 'positive' ? 'Pozytywna' : n.sentiment === 'negative' ? 'Negatywna' : 'Neutralna'}
                    </span>
                  </div>`,
                  )
                  .join('')
          }
        </div>

        <div class="m3-card-head" style="margin-top:6px; padding-top:12px; border-top:1px solid var(--md-divider);">Zebrania i dni wolne</div>
        <div class="m3-list">
          ${
            data.meetings.length === 0 && data.vacations.length === 0
              ? '<div class="m3-empty" style="padding:18px;">Brak zaplanowanych zebrań ani przerw.</div>'
              : [
                  ...data.meetings.map(
                    (m) => `
                    <div class="m3-row" data-focusable="true" data-focus-id="meet-${esc(m.id)}">
                      <div>
                        <div class="m3-row-title">${esc(m.why)}</div>
                        <div class="m3-row-meta">${esc(m.date)} • ${esc(m.where)}${m.agenda ? ` • ${esc(m.agenda)}` : ''}</div>
                      </div>
                      <span class="m3-tag warn">Zebranie</span>
                    </div>`,
                  ),
                  ...data.vacations.map(
                    (v) => `
                    <div class="m3-row" data-focusable="true" data-focus-id="vac-${esc(v.id)}">
                      <div>
                        <div class="m3-row-title">${esc(v.name)}</div>
                        <div class="m3-row-meta">${esc(v.from)} — ${esc(v.to)}</div>
                      </div>
                      <span class="m3-tag good">Wolne</span>
                    </div>`,
                  ),
                ].join('')
          }
        </div>
      </div>

      <div class="m3-card" data-nav-zone="notes-right" data-nav-axis="vertical" data-zone-left="notes-left">
        <div class="m3-card-head">Ogłoszenia (${data.announcements.length})</div>
        <div class="m3-list">
          ${
            data.announcements.length === 0
              ? '<div class="m3-empty">Brak ogłoszeń szkolnych.</div>'
              : data.announcements
                  .map(
                    (a) => `
                  <div class="m3-row" data-focusable="true" data-focus-id="ann-${esc(a.id)}" style="flex-direction:column; align-items:flex-start;">
                    <div class="m3-row-title">${esc(a.title)}</div>
                    <div class="m3-row-meta" style="color:var(--md-text-variant); white-space:pre-wrap; margin-top:4px;">${esc(a.content)}</div>
                    <div class="m3-row-meta">${esc(a.senderName)} • ${esc(a.dateFrom)} – ${esc(a.dateTo)}</div>
                  </div>`,
                  )
                  .join('')
          }
        </div>

        <div class="m3-card-head" style="margin-top:6px; padding-top:12px; border-top:1px solid var(--md-divider);">Szkoła i nauczyciele</div>
        ${
          data.schoolDetails
            ? `<div class="m3-row-meta" style="line-height:1.6; color:var(--md-text-variant);">
                <div><strong>${esc(data.schoolDetails.name)}</strong></div>
                ${data.schoolDetails.address ? `<div>Adres: ${esc(data.schoolDetails.address)}</div>` : ''}
                ${data.schoolDetails.principal ? `<div>Dyrektor: ${esc(data.schoolDetails.principal)}</div>` : ''}
                ${data.schoolDetails.studentNumberInJournal ? `<div>Numer z dziennika: ${esc(data.schoolDetails.studentNumberInJournal)}</div>` : ''}
              </div>`
            : ''
        }
        <div class="m3-list">
          ${data.teachers
            .slice(0, 12)
            .map(
              (t) => `
            <div class="m3-row" data-focusable="true" data-focus-id="teach-${esc(t.id)}">
              <span class="m3-row-title">${esc(t.name)}</span>
              <span class="m3-row-meta">${esc(t.role)}</span>
            </div>`,
            )
            .join('')}
        </div>
      </div>
    </div>
  `;
}
