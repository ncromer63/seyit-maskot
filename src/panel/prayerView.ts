import { Check, X } from 'lucide';
import { dayName, dayOfWeek, formatRemaining, prayerAt } from '../lib/dates';
import { KAZA_LABELS, type FlagMap, type Kaza } from '../lib/kaza';
import type { NextPrayer } from '../lib/prayer';
import { canTickPrayer, FARD, prayerDoneKey, type PrayerDone } from '../lib/prayerlog';
import type { DayTimes, PrayerName } from '../lib/types';
import { fk, h, icon } from './dom';

export type FardName = keyof Kaza;
/** done: kılındı, missed: kazaya yazıldı, current: içinde bulunulan vakit, open: vakti geçti ve işaretsiz, later: vakti girmedi. */
export type PrayerState = 'done' | 'missed' | 'current' | 'open' | 'later';
export interface PrayerItem { name: FardName; label: string; time?: string; state: PrayerState }

const dot = (t: string): string => t.replace(':', '.');

/** Bir günün beş vakti. Vakitler bilinmiyorsa geçmiş günler işaretlenebilir, bugün işaretlenemez. */
export function prayerItems(date: string, today: string, times: DayTimes | undefined, done: PrayerDone, logged: FlagMap, now: Date): PrayerItem[] {
  const entered = (n: PrayerName): boolean => times ? canTickPrayer(date, times[n], now) : date < today;
  const last = FARD.filter(entered).at(-1);
  // Sabah vakti güneşle biter; diğerleri bir sonraki vakte kadar sürer.
  const inside = date === today && !(last === 'fajr' && times && prayerAt(date, times.sunrise) <= now) ? last : undefined;
  return (FARD as FardName[]).map((name) => {
    const key = prayerDoneKey(date, name);
    const state: PrayerState = done[key] ? 'done' : logged[key] ? 'missed' : !entered(name) ? 'later' : name === inside ? 'current' : 'open';
    return { name, label: KAZA_LABELS[name], time: times?.[name], state };
  });
}

const TOWARDS: Record<PrayerName, string> = { fajr: 'İmsaka', sunrise: 'Güneşe', dhuhr: 'Öğleye', asr: 'İkindiye', maghrib: 'Akşama', isha: 'Yatsıya' };
export const countdownText = (next: NextPrayer): string => `${TOWARDS[next.name]} ${formatRemaining(next.minutes).replace(/(dk|sa)\b/g, '$1.')} kaldı`;

const STATE_TEXT: Record<PrayerState, string> = {
  done: 'kılındı', missed: 'kazaya yazıldı', current: 'vakti içinde, işaretlenmedi', open: 'işaretlenmedi', later: 'vakti girmedi',
};
const mark = (s: PrayerState): Node => s === 'done' ? icon(Check) : s === 'missed' ? icon(X) : h('span', { class: 'ring' });

/** Taç kapı: çerçeve, köşelerde Selçuklu yıldızı, içte kaş kemer. Ölçüye göre esner, çizgi kalınlığı sabit kalır. */
function archShape(): SVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'arch-shape');
  svg.setAttribute('viewBox', '0 0 80 132');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const add = (d: string, cls?: string): void => {
    const path = document.createElementNS(ns, 'path');
    if (cls) path.setAttribute('class', cls);
    path.setAttribute('d', d);
    path.setAttribute('vector-effect', 'non-scaling-stroke');
    svg.append(path);
  };
  add('M1 4Q1 1 4 1H76Q79 1 79 4V128Q79 131 76 131H4Q1 131 1 128Z', 'arch-frame');
  add('M21.5 14L19.3 16.2L19.3 19.3L16.2 19.3L14 21.5L11.8 19.3L8.7 19.3L8.7 16.2L6.5 14L8.7 11.8L8.7 8.7L11.8 8.7L14 6.5L16.2 8.7L19.3 8.7L19.3 11.8ZM73.5 14L71.3 16.2L71.3 19.3L68.2 19.3L66 21.5L63.8 19.3L60.7 19.3L60.7 16.2L58.5 14L60.7 11.8L60.7 8.7L63.8 8.7L66 6.5L68.2 8.7L71.3 8.7L71.3 11.8Z', 'arch-star');
  add('M6 126V52C6 34 20 33 29 26C35 21 38 15 40 8C42 15 45 21 51 26C60 33 74 34 74 52V126Z');
  return svg;
}

/** Beş mihrap kemeri: her biri bir vakit düğmesi. Vakti girmemiş kemere basınca neden işaretlenemediği yazılır. */
export function archRow(items: PrayerItem[], keyPrefix: string, hintText: string, onHint: (text: string) => void, onToggle: (name: FardName, prayed: boolean) => void, stamp: { name: string; since: number } | null = null): HTMLElement {
  const hint = h('p', { class: 'arch-hint', role: 'status' }, hintText);
  return h('div', { class: 'arches-wrap' },
    h('div', { class: 'arches' }, ...items.map((p) => {
      const b = fk(h('button', { type: 'button', class: `arch ${p.state}${stamp?.name === p.name ? ' stamp' : ''}`, onclick: () => {
        if (p.state === 'later') onHint(hint.textContent = p.time ? `${p.label} vakti ${dot(p.time)}’de girer; o zaman işaretleyebilirsiniz.` : `${p.label} vakti henüz girmedi.`);
        else { onHint(''); onToggle(p.name, p.state !== 'done'); }
      } }, archShape(), h('span', { class: 'arch-mark' }, mark(p.state)), h('span', { class: 'arch-name' }, p.label), p.time ? h('span', { class: 'arch-time' }, dot(p.time)) : null), `${keyPrefix}:${p.name}`);
      if (stamp?.name === p.name) b.style.setProperty('--since', `${-Math.round(stamp.since)}ms`);
      b.setAttribute('aria-pressed', String(p.state === 'done'));
      b.setAttribute('aria-label', `${p.label} namazı, ${p.time ? `${dot(p.time)}, ` : ''}${STATE_TEXT[p.state]}`);
      if (p.state === 'later') b.setAttribute('aria-disabled', 'true');
      return b;
    })), hint);
}

/** Haftalık çizelge: sütunlar günler, satırlar vakitler; her hücre doğrudan işaretlenir. */
export function weekGrid(days: string[], itemsOf: (date: string) => PrayerItem[], onToggle: (date: string, name: FardName, prayed: boolean) => void): HTMLElement {
  const perDay = days.map((d) => ({ date: d, items: itemsOf(d) }));
  const table = h('table', { class: 'week-grid' });
  const today = days.at(-1);
  const head = h('tr', {}, h('td', {}), ...days.map((d) => h('th', { scope: 'col', class: d === today ? 'today' : '' }, h('span', {}, dayName(dayOfWeek(d))), h('strong', {}, String(Number(d.slice(8)))))));
  table.append(h('thead', {}, head), h('tbody', {}, ...(FARD as FardName[]).map((name, i) =>
    h('tr', {}, h('th', { scope: 'row' }, KAZA_LABELS[name]), ...perDay.map(({ date, items }) => {
      const p = items[i];
      const b = fk(h('button', { type: 'button', class: `cell ${p.state}`, disabled: p.state === 'later', onclick: () => onToggle(date, name, p.state !== 'done') }, mark(p.state)), `grid:${date}:${name}`);
      b.setAttribute('aria-pressed', String(p.state === 'done'));
      b.setAttribute('aria-label', `${Number(date.slice(8))} ${dayName(dayOfWeek(date))} ${p.label}: ${STATE_TEXT[p.state]}`);
      return h('td', {}, b);
    })))));
  return table;
}
