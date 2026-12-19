import { ProviderType } from '../models/unified';

export function esc(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const WEEKDAYS_PL = ['Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'];
const MONTHS_PL = [
  '',
  'Styczeń',
  'Luty',
  'Marzec',
  'Kwiecień',
  'Maj',
  'Czerwiec',
  'Lipiec',
  'Sierpień',
  'Wrzesień',
  'Październik',
  'Listopad',
  'Grudzień',
];

export function monthNamePl(month: number): string {
  return MONTHS_PL[month] || `Miesiąc ${month}`;
}

export function formatDayHeader(ymd: string): { dayName: string; shortDate: string } {
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return { dayName: ymd, shortDate: '' };
  }
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return {
    dayName: WEEKDAYS_PL[dt.getDay()] || ymd,
    shortDate: `${String(parts[2]).padStart(2, '0')}.${String(parts[1]).padStart(2, '0')}`,
  };
}

export function gradeToneClass(numericValue: number | null, display: string): string {
  const val = numericValue ?? parseFloat(display.replace(',', '.'));
  if (!Number.isFinite(val)) return '';
  if (val >= 4.75) return 'good';
  if (val >= 3.0) return 'warn';
  return 'err';
}

export function providerName(provider: ProviderType): string {
  const labels: Record<ProviderType, string> = {
    librus: 'Librus',
    vulcan: 'VULCAN',
    eduvulcan: 'eduVULCAN',
  };
  return labels[provider];
}
