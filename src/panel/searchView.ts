import { books, cards, notes, type Defter } from '../lib/defter';
import { shortDate } from '../lib/format';
import { isEnded } from '../lib/areas';
import { toDateStr } from '../lib/dates';
import { isClosed } from '../lib/recurrence';
import { liveSteps } from '../lib/steps';
import type { Task } from '../lib/types';
import { fk, h } from './dom';

export interface SearchHit { kind: string; title: string; detail: string; open: () => void }
const fold = (s: string): string => s.toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');

/** Vazife, not, kitap ve kartlarda arar; Türkçe harfler ve büyük/küçük fark etmez, bütün sözcükler geçmelidir. */
export function search(query: string, tasks: Task[], defter: Defter, openTask: (t: Task) => void, openDefter: (section: string) => void, today = toDateStr(new Date())): SearchHit[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const has = (...parts: Array<string | undefined>): boolean => { const all = fold(parts.filter(Boolean).join(' ')); return words.every((w) => all.includes(w)); };
  return [
    ...tasks.filter((t) => !t.deleted && has(t.title, t.note, t.category, ...liveSteps(t).map((s) => s.t))).map((t) => ({ kind: 'Vazife', title: t.title, detail: isClosed(t) ? 'Kapalı' : isEnded(t, today) ? 'Bitti' : t.repeat.kind === 'none' ? shortDate(t.date) : 'Tekrarlı', open: () => openTask(t) })),
    ...notes(defter).filter((n) => has(n.text)).map((n) => ({ kind: 'Not', title: n.text.split('\n')[0].slice(0, 120), detail: '', open: () => openDefter('notlar') })),
    ...books(defter).filter((b) => has(b.title)).map((b) => ({ kind: 'Kitap', title: b.title, detail: `${b.page}/${b.total}`, open: () => openDefter('okuma') })),
    ...cards(defter).filter((c) => has(c.q, c.a)).map((c) => ({ kind: 'Kart', title: c.q, detail: c.a, open: () => openDefter('kartlar') })),
  ].slice(0, 60);
}

export function renderSearch(query: string, onQuery: (q: string) => void, find: (q: string) => SearchHit[]): Node[] {
  const list = h('div', { class: 'card list', role: 'status' });
  const show = (q: string): void => {
    const hits = find(q);
    list.hidden = !q.trim();
    list.replaceChildren(...(hits.length ? hits.map((x) => h('button', { type: 'button', class: 'hit', onclick: x.open },
      h('span', { class: 'meta' }, x.kind), h('span', { class: 'ttitle grow' }, x.title), h('span', { class: 'meta' }, x.detail))) : [h('div', { class: 'empty' }, 'Bulunamadı. Daha kısa bir sözcük deneyin.')]));
  };
  const input = fk(h('input', { type: 'search', value: query, placeholder: 'Vazife, not, kitap ya da kart arayın' }), 'search');
  input.setAttribute('aria-label', 'Ara');
  input.addEventListener('input', () => { onQuery(input.value); show(input.value); });
  show(query);
  queueMicrotask(() => input.focus());
  return [h('h2', {}, 'Ara'), input, list];
}
