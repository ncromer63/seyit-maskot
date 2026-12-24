import { ChevronLeft, ChevronRight } from 'lucide';
import { addDays, dayOfWeek } from '../lib/dates';
import { MONTH_NAMES } from '../lib/special';
import { fk, h, icon } from './dom';

/** Bir günün takvimdeki işaretleri. */
export interface DayMarks { tasks: number; done: number; deadline: boolean; special: string[]; holy?: string }

/** Ayın görünen günleri: Pazartesi başlar, tam haftalar. */
export function monthDays(month: string): string[] {
  const first = `${month}-01`, start = addDays(first, -((dayOfWeek(first) + 6) % 7));
  const [y, m] = month.split('-').map(Number);
  const last = `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
  const out: string[] = [];
  for (let d = start; d <= last || out.length % 7; d = addDays(d, 1)) out.push(d);
  return out;
}
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number), n = y * 12 + m - 1 + by;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
}

export interface CalendarCtx {
  month: string; selected: string; today: string;
  marks: (date: string) => DayMarks;
  hijri: (d: Date) => string;
  select: (date: string) => void;
  go: (month: string) => void;
}
export function renderCalendar(c: CalendarCtx): HTMLElement {
  const [y, m] = c.month.split('-').map(Number);
  const nav = (label: string, node: typeof ChevronLeft, by: number): HTMLElement => {
    const b = fk(h('button', { type: 'button', class: 'icon-btn', title: label, onclick: () => c.go(shiftMonth(c.month, by)) }, icon(node)), `cal:${by}`);
    b.setAttribute('aria-label', label);
    return b;
  };
  const days = monthDays(c.month);
  const hijriMonths = [...new Set([c.hijri(new Date(y, m - 1, 1)), c.hijri(new Date(y, m, 0))].map((s) => s.split(' ')[1]))].filter(Boolean).join(', ');
  const grid = h('table', { class: 'cal' }, h('thead', {}, h('tr', {}, ...['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map((d) => h('th', { scope: 'col' }, d)))));
  const body = h('tbody', {});
  for (let i = 0; i < days.length; i += 7) body.append(h('tr', {}, ...days.slice(i, i + 7).map((date) => {
    const k = c.marks(date), open = k.tasks - k.done;
    const b = fk(h('button', { type: 'button', class: `cal-day${date.startsWith(c.month) ? '' : ' out'}${date === c.today ? ' today' : ''}${k.holy ? ' holy' : ''}`, onclick: () => c.select(date) },
      h('span', { class: 'cal-num' }, String(Number(date.slice(8)))),
      h('span', { class: 'cal-marks' },
        k.deadline ? h('span', { class: 'mark deadline' }) : null,
        k.tasks ? h('span', { class: `mark${open ? '' : ' full'}` }) : null,
        k.special.length ? h('span', { class: 'mark special' }) : null)), `cal:${date}`);
    b.setAttribute('aria-pressed', String(date === c.selected));
    b.setAttribute('aria-label', [`${Number(date.slice(8))} ${MONTH_NAMES[Number(date.slice(5, 7)) - 1]}`, k.tasks ? `${k.tasks} vazife, ${k.done} tamam` : 'boş', k.deadline ? 'son teslim var' : '', k.holy ?? '', ...k.special].filter(Boolean).join(', '));
    return h('td', {}, b);
  })));
  grid.append(body);
  return h('div', { class: 'card pad' },
    h('div', { class: 'cal-head' }, nav('Önceki ay', ChevronLeft, -1),
      h('div', { class: 'cal-title' }, h('strong', {}, `${MONTH_NAMES[m - 1]} ${y}`), h('span', { class: 'meta' }, hijriMonths)),
      nav('Sonraki ay', ChevronRight, 1)),
    grid,
    h('p', { class: 'cal-legend meta' }, h('span', { class: 'mark' }), 'vazife', h('span', { class: 'mark full' }), 'hepsi tamam', h('span', { class: 'mark deadline' }), 'son teslim', h('span', { class: 'mark special' }), 'özel gün'));
}
