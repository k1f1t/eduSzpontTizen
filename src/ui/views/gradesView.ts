import { GradeItem, StudentAccount, StudentDashboardData } from '../../models/unified';
import { esc, gradeToneClass } from '../helpers';

export function renderGradesView(
  account: StudentAccount,
  data: StudentDashboardData,
  selectedSubject: string | null,
  selectedPeriodId: number | 'all',
): string {
  const periods = account.periods;
  const filtered =
    selectedPeriodId === 'all'
      ? data.grades
      : data.grades.filter((g) => g.periodId === selectedPeriodId);

  const bySubject = new Map<string, GradeItem[]>();
  for (const g of filtered) {
    const arr = bySubject.get(g.subjectName) || [];
    arr.push(g);
    bySubject.set(g.subjectName, arr);
  }
  const subjects = Array.from(bySubject.keys()).sort((a, b) => a.localeCompare(b, 'pl'));
  const activeSub = selectedSubject && bySubject.has(selectedSubject) ? selectedSubject : subjects[0] || null;
  const activeGrades = activeSub ? bySubject.get(activeSub) || [] : [];

  const getAvgForSubject = (subName: string): string => {
    const avgObj = data.averages.find(
      (a) =>
        a.subjectName === subName &&
        (selectedPeriodId === 'all' || a.periodId === selectedPeriodId),
    );
    if (avgObj && avgObj.average && avgObj.average !== '-') return avgObj.average;

    const list = (bySubject.get(subName) || []).filter(
      (g) => g.kind === 'normal' && g.numericValue !== null && g.weight > 0,
    );
    const sum = list.reduce((s, g) => s + g.numericValue! * g.weight, 0);
    const w = list.reduce((s, g) => s + g.weight, 0);
    return w > 0 ? (sum / w).toFixed(2) : '—';
  };

  const getSummaryForSubject = (subName: string) =>
    data.summaries.find(
      (s) =>
        s.subjectName === subName &&
        (selectedPeriodId === 'all' || s.periodId === selectedPeriodId),
    );

  return `
    <div class="m3-header">
      <div>
        <div class="m3-title">Oceny</div>
        <div class="m3-subtitle">${filtered.length} ocen • ${subjects.length} przedmiotów</div>
      </div>
      <div class="m3-actions" data-nav-zone="header" data-nav-axis="horizontal" data-zone-left="sidebar" data-zone-down="grades-subjects">
        <button class="m3-chip ${selectedPeriodId === 'all' ? 'selected' : ''}" data-focusable="true" data-focus-id="period-all" data-period="all">Wszystkie</button>
        ${periods
          .map(
            (p) => `
          <button class="m3-chip ${selectedPeriodId === p.id ? 'selected' : ''}" data-focusable="true" data-focus-id="period-${p.id}" data-period="${p.id}">
            Okres ${p.number}
          </button>`,
          )
          .join('')}
      </div>
    </div>

    ${
      subjects.length === 0
        ? '<div class="m3-card"><div class="m3-empty">Brak ocen w wybranym okresie.</div></div>'
        : `
      <div class="m3-split">
        <div class="m3-pane" data-nav-zone="grades-subjects" data-nav-axis="vertical" data-nav-remember="true" data-zone-up="header" data-zone-left="sidebar" data-zone-right="grades-details">
          ${subjects
            .map((sub) => {
              const count = bySubject.get(sub)?.length || 0;
              const avg = getAvgForSubject(sub);
              const sum = getSummaryForSubject(sub);
              const isAct = sub === activeSub;
              return `
                <button class="m3-row ${isAct ? 'selected' : ''}" data-focusable="true" data-focus-id="sub-${esc(sub)}" data-subject="${esc(sub)}">
                  <div>
                    <div class="m3-row-title">${esc(sub)}</div>
                    <div class="m3-row-meta">
                      ${count} ocen${sum?.proposed ? ` • Prop: ${esc(sum.proposed)}` : ''}${sum?.finalGrade ? ` • Końc: ${esc(sum.finalGrade)}` : ''}
                    </div>
                  </div>
                  <span class="m3-tag">${esc(avg)}</span>
                </button>`;
            })
            .join('')}
        </div>

        <div class="m3-pane" data-nav-zone="grades-details" data-nav-axis="vertical" data-zone-up="header" data-zone-left="grades-subjects">
          ${
            activeSub
              ? `
            <div class="m3-card-head" style="padding:4px 8px 10px 8px; border-bottom:1px solid var(--md-divider);">
              <span>${esc(activeSub)}</span>
              <span class="m3-tag primary">Średnia: ${esc(getAvgForSubject(activeSub))}</span>
            </div>
            <div class="m3-list">
              ${activeGrades
                .map(
                  (g) => `
                <div class="m3-row" data-focusable="true" data-focus-id="grade-${esc(g.id)}">
                  <div style="display:flex; align-items:center; gap:14px;">
                    <span class="m3-grade-box ${gradeToneClass(g.numericValue, g.valueDisplay)}">${esc(g.valueDisplay)}</span>
                    <div>
                      <div class="m3-row-title">${esc(g.category || g.description || 'Ocena')}</div>
                      <div class="m3-row-meta">${esc(g.description && g.description !== g.category ? g.description : '')}${g.comment ? ` • ${esc(g.comment)}` : ''}</div>
                      <div class="m3-row-meta">Waga: ${esc(g.weight)} • ${esc(g.teacherName || 'Nauczyciel')}</div>
                    </div>
                  </div>
                  <div class="m3-row-meta">${esc(g.date)}</div>
                </div>`,
                )
                .join('')}
            </div>`
              : '<div class="m3-empty">Wybierz przedmiot z listy po lewej.</div>'
          }
        </div>
      </div>`
    }
  `;
}
