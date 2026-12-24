import { Check, Minus, Plus, Trash2, X } from 'lucide';
import { addDays, dayName, dayOfWeek } from '../lib/dates';
import { CARD_MAX, COURSE_MAX, MONEY_MAX, SPEND_CATS, answerCard, budget, cards, courses, dueCards, formatMoney, parseCards, parseMoney, spends, type DefterKind, type SpendCat, BOOK_MAX, HABIT_MAX, NAME_MAX, NOTE_MAX, NOTE_TEXT_MAX, PAGE_MAX, ZIKIRS, ZIKIR_MAX, books, daysToFinish, habitDone, habits, notes, readTo, removal, streak, zikirCount, zikirTotal, type Defter, type DefterPatch, type ZikirId } from '../lib/defter';
import { fk, h, icon } from './dom';

export interface DefterCtx {
  data: Defter;
  today: string;
  commit: (patch: DefterPatch) => void;
  render: () => void;
  undo: (message: string, restore: () => void) => void;
  toTask: (title: string) => void;
}

/* Yarım kalan girişler yeniden çizimde kaybolmaz (yalnız bellekte). */
const draft = { habit: '', book: '', pages: '', note: '', amount: '', spendNote: '', limit: '', course: '', hours: '', cards: '' };
let cat: SpendCat = 'Yemek';
let shownCard: string | null = null;
let zikir: ZikirId = 'subhanallah';
let target = 33;

const newId = (): string => crypto.randomUUID();
function iconBtn(node: typeof Check, label: string, key: string, run: () => void): HTMLButtonElement {
  const b = fk(h('button', { type: 'button', class: 'icon-btn', title: label, onclick: run }, icon(node)), key);
  b.setAttribute('aria-label', label);
  return b;
}
function input(key: Exclude<keyof typeof draft, 'note' | 'cards'>, placeholder: string, max: number, submit: () => void): HTMLInputElement {
  const el = fk(h('input', { type: 'text', value: draft[key], placeholder, maxLength: max }), `defter:${key}`);
  if (key === 'pages' || key === 'hours') el.inputMode = 'numeric';
  if (key === 'amount' || key === 'limit') el.inputMode = 'decimal';
  el.setAttribute('aria-label', placeholder);
  el.addEventListener('input', () => { draft[key] = el.value; });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
  return el;
}
const addBtn = (label: string, run: () => void): HTMLElement => h('button', { type: 'button', class: 'btn', onclick: run }, icon(Plus), label);
/** Siler ve silinen kayıtları olduğu gibi geri getirebilen "Geri al"ı gösterir. */
function remove(c: DefterCtx, kind: DefterKind, id: string, message: string): void {
  const patch = removal(c.data, kind, id);
  const back = Object.fromEntries(Object.keys(patch).filter((k) => k in c.data).map((k) => [k, c.data[k]]));
  c.commit(patch);
  c.undo(message, () => c.commit(back));
}

function habitSection(c: DefterCtx): Node[] {
  const all = habits(c.data), days = Array.from({ length: 7 }, (_, i) => addDays(c.today, i - 6));
  const add = (): void => {
    const name = draft.habit.trim();
    if (!name || all.length >= HABIT_MAX) return;
    draft.habit = '';
    c.commit({ [`h:${newId()}`]: { name, since: c.today } });
  };
  return [h('h2', {}, 'Alışkanlıklar'), h('div', { class: 'card list' },
    ...all.map((x) => {
      const n = streak(c.data, x.id, c.today);
      return h('div', { class: 'habit' },
        h('div', { class: 'habit-head' }, h('span', { class: 'ttitle grow' }, x.name), h('span', { class: 'meta' }, n ? `${n} gün zincir` : 'Bugün başlayın'),
          iconBtn(Trash2, `${x.name} alışkanlığını kaldır`, `hrm:${x.id}`, () => remove(c, 'h', x.id, `“${x.name}” kaldırıldı.`))),
        h('div', { class: 'habit-days' }, ...days.map((d) => {
          const done = habitDone(c.data, x.id, d);
          const b = fk(h('button', { type: 'button', class: `cell${done ? ' done' : ''}${d === c.today ? ' current' : ''}`, onclick: () => c.commit({ [`hd:${x.id}:${d}`]: done ? undefined : true }) },
            done ? icon(Check) : dayName(dayOfWeek(d))), `hd:${x.id}:${d}`);
          b.setAttribute('aria-pressed', String(done));
          b.setAttribute('aria-label', `${x.name}, ${Number(d.slice(8))} ${dayName(dayOfWeek(d))}`);
          return b;
        })));
    }),
    all.length ? null : h('p', { class: 'meta' }, 'Her gün yapmak istediğiniz bir işi ekleyin; yaptığınız güne dokundukça zincir uzar.'),
    all.length < HABIT_MAX ? h('div', { class: 'defter-add' }, input('habit', 'Yeni alışkanlık', NAME_MAX, add), addBtn('Ekle', add)) : null)];
}

function bookSection(c: DefterCtx): Node[] {
  const all = books(c.data);
  const add = (): void => {
    const title = draft.book.trim(), total = Number(draft.pages);
    if (!title || !Number.isInteger(total) || total < 1 || total > PAGE_MAX || all.length >= BOOK_MAX) return;
    draft.book = ''; draft.pages = '';
    c.commit({ [`b:${newId()}`]: { title, total, page: 0 } });
  };
  const hasQuran = all.some((b) => b.title === 'Kur’an-ı Kerim');
  return [h('h2', {}, 'Okuma'), h('div', { class: 'card list' },
    ...all.map((b) => {
      const left = daysToFinish(c.data, b, c.today), read = Number(c.data[`bp:${b.id}:${c.today}`] ?? 0), finished = b.page >= b.total;
      const page = fk(h('input', { type: 'number', class: 'num', value: String(b.page), min: '0', max: String(b.total) }), `bpage:${b.id}`);
      page.setAttribute('aria-label', `${b.title}: kaldığınız sayfa`);
      const go = (p: number): void => c.commit(readTo(c.data, b, p, c.today));
      page.addEventListener('change', () => { if (page.value !== '' && Number.isFinite(Number(page.value))) go(Number(page.value)); else c.render(); });
      const bar = h('div', { class: 'progress' }, h('span', {}));
      (bar.firstElementChild as HTMLElement).style.width = `${(b.page / b.total) * 100}%`;
      const step = (n: number): HTMLElement => fk(h('button', { type: 'button', class: 'btn small ghost', disabled: finished, onclick: () => go(b.page + n) }, `+${n}`), `bp${n}:${b.id}`);
      return h('div', { class: 'book' },
        h('div', { class: 'habit-head' }, h('span', { class: 'ttitle grow' }, b.title), iconBtn(Trash2, `${b.title} kitabını kaldır`, `brm:${b.id}`, () => remove(c, 'b', b.id, `“${b.title}” kaldırıldı.`))),
        bar,
        h('div', { class: 'book-ctrl' }, page, h('span', { class: 'meta grow' }, `/ ${b.total} sayfa`), step(1), step(5), step(10)),
        h('p', { class: 'meta' }, finished ? 'Bitti, maşallah!' : `Bugün ${read} sayfa.${left ? ` Bu hızla ${left} günde biter.` : ''}`));
    }),
    all.length < BOOK_MAX ? h('div', { class: 'defter-add book-add' }, input('book', 'Kitap adı', 120, add), input('pages', 'Sayfa sayısı', 5, add), addBtn('Ekle', add)) : null,
    hasQuran || all.length >= BOOK_MAX ? null : h('button', { type: 'button', class: 'btn small ghost', onclick: () => c.commit({ [`b:${newId()}`]: { title: 'Kur’an-ı Kerim', total: 604, page: 0 } }) }, icon(Plus), 'Kur’an-ı Kerim (604 sayfa)'))];
}

function zikirSection(c: DefterCtx): Node[] {
  const count = zikirCount(c.data, zikir, c.today), key = `z:${zikir}:${c.today}`;
  const pick = fk(h('select', {}), 'zikir:pick');
  pick.setAttribute('aria-label', 'Zikir');
  for (const z of ZIKIRS) pick.append(h('option', { value: z.id, textContent: z.label, selected: z.id === zikir }));
  pick.addEventListener('change', () => { zikir = pick.value as ZikirId; c.render(); });
  const lap = count % target, laps = Math.floor(count / target);
  const press = fk(h('button', { type: 'button', class: 'zikir-btn', onclick: () => {
    const next = Math.min(ZIKIR_MAX, count + 1);
    if (next % target === 0) navigator.vibrate?.(120); // tur dolunca kısa titreşim (telefon)
    c.commit({ [key]: next });
  } }, h('strong', {}, String(lap === 0 && count > 0 ? target : lap)), h('span', {}, `/ ${target}`)), 'zikir:press');
  press.setAttribute('aria-label', `Bir kez çek; bugün ${count}`);
  const chips = h('div', { class: 'chips' }, ...[33, 99, 100].map((n) => {
    const b = fk(h('button', { type: 'button', class: 'chip', onclick: () => { target = n; c.render(); } }, String(n)), `zikir:${n}`);
    b.setAttribute('aria-pressed', String(target === n));
    b.setAttribute('aria-label', `Tur: ${n}`);
    return b;
  }));
  const back = iconBtn(Minus, 'Bir geri al', 'zikir:less', () => c.commit({ [key]: count - 1 || undefined }));
  back.disabled = count === 0;
  return [h('h2', {}, 'Zikirmatik'), h('div', { class: 'card pad zikir' }, pick, press, h('div', { class: 'zikir-row' }, chips, back),
    h('p', { class: 'meta' }, `Bugün ${count} adet, ${laps} tur. Bütün zikirler: ${zikirTotal(c.data, c.today)}.`))];
}

function noteSection(c: DefterCtx): Node[] {
  const all = notes(c.data);
  const area = fk(h('textarea', { value: draft.note, maxLength: NOTE_TEXT_MAX, placeholder: 'Aklınıza geleni yazın' }), 'defter:note');
  area.setAttribute('aria-label', 'Yeni not');
  area.addEventListener('input', () => { draft.note = area.value; });
  const add = (): void => {
    const text = draft.note.trim();
    if (!text || all.length >= NOTE_MAX) return;
    draft.note = '';
    c.commit({ [`n:${newId()}`]: { text, at: Date.now() } });
  };
  return [h('h2', {}, 'Notlar'), h('div', { class: 'card pad' }, area, h('div', { class: 'save-row' }, addBtn('Notu kaydet', add)),
    ...all.map((n) => h('div', { class: 'note' },
      h('p', {}, n.text),
      h('div', { class: 'note-foot' }, h('span', { class: 'meta grow' }, new Date(n.at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })),
        h('button', { type: 'button', class: 'btn small ghost', onclick: () => c.toTask(n.text.split('\n')[0].slice(0, 120)) }, 'Vazifeye çevir'),
        iconBtn(Trash2, 'Notu kaldır', `nrm:${n.id}`, () => remove(c, 'n', n.id, 'Not kaldırıldı.'))))))];
}

function cardSection(c: DefterCtx): Node[] {
  const all = cards(c.data), due = dueCards(c.data, c.today), now = due[0];
  const area = fk(h('textarea', { value: draft.cards, maxLength: 20000, placeholder: 'apple = elma' }), 'defter:cards');
  area.setAttribute('aria-label', 'Yeni kartlar');
  area.addEventListener('input', () => { draft.cards = area.value; });
  const add = (): void => {
    const found = parseCards(draft.cards).slice(0, CARD_MAX - all.length);
    if (!found.length) return;
    draft.cards = '';
    c.commit(Object.fromEntries(found.map((x) => [`c:${newId()}`, { ...x, box: 0, due: c.today }])));
  };
  const answer = (known: boolean): void => { shownCard = null; c.commit(answerCard(now, known, c.today)); };
  const open = now && shownCard === now.id;
  return [h('h2', {}, 'Tekrar', all.length ? h('span', { class: 'count' }, `${due.length} kart bekliyor`) : null),
    now ? h('div', { class: 'card pad flash' },
      h('strong', {}, now.q), open ? h('p', {}, now.a) : null,
      h('div', { class: 'flash-ctrl' }, ...(open
        ? [fk(h('button', { type: 'button', class: 'btn ghost', onclick: () => answer(false) }, icon(X), 'Bilemedim'), 'card:no'), fk(h('button', { type: 'button', class: 'btn', onclick: () => answer(true) }, icon(Check), 'Bildim'), 'card:yes')]
        : [fk(h('button', { type: 'button', class: 'btn', onclick: () => { shownCard = now.id; c.render(); } }, 'Cevabı göster'), 'card:show')])))
      : h('div', { class: 'card' }, h('div', { class: 'empty' }, all.length ? 'Bugünkü kartlar bitti, elinize sağlık.' : 'Kelime ya da soru kartı ekleyin; bildiğiniz kart gittikçe seyrek sorulur.')),
    h('h2', {}, 'Kart ekle'), h('div', { class: 'card pad' }, h('p', { class: 'meta' }, 'Her satıra bir kart yazın: soru = cevap'), area, h('div', { class: 'save-row' }, addBtn('Kartları ekle', add))),
    ...(all.length ? [h('details', { class: 'card fold' }, h('summary', {}, `Bütün kartlar (${all.length})`), ...all.map((x) => h('div', { class: 'row' }, h('span', { class: 'grow' }, `${x.q} = ${x.a}`), iconBtn(Trash2, `${x.q} kartını kaldır`, `crm:${x.id}`, () => remove(c, 'c', x.id, 'Kart kaldırıldı.')))))] : [])];
}

function spendSection(c: DefterCtx): Node[] {
  const month = c.today.slice(0, 7), all = spends(c.data, month), total = all.reduce((n, x) => n + x.amt, 0), limit = budget(c.data);
  const add = (): void => {
    const amt = parseMoney(draft.amount);
    if (amt === null) { c.render(); return; }
    const note = draft.spendNote.trim();
    draft.amount = ''; draft.spendNote = '';
    c.commit({ [`m:${newId()}`]: { d: c.today, amt, cat, ...(note ? { note } : {}) } });
  };
  const amount = input('amount', 'Tutar (₺)', 14, add);
  const bad = draft.amount.trim() !== '' && parseMoney(draft.amount) === null;
  amount.setAttribute('aria-invalid', String(bad));
  const chips = h('div', { class: 'chips' }, ...SPEND_CATS.map((x) => {
    const b = fk(h('button', { type: 'button', class: 'chip', onclick: () => { cat = x; c.render(); } }, x), `cat:${x}`);
    b.setAttribute('aria-pressed', String(cat === x));
    return b;
  }));
  const setLimit = (): void => { const v = parseMoney(draft.limit); if (v !== null && v <= MONEY_MAX) { draft.limit = ''; c.commit({ 'mb:limit': v }); } };
  const byCat = SPEND_CATS.map((x) => ({ x, n: all.filter((s) => s.cat === x).reduce((n, s) => n + s.amt, 0) })).filter((r) => r.n).sort((a, b) => b.n - a.n);
  const left = Number(new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate()) - Number(c.today.slice(8)) + 1;
  const bar = h('div', { class: `progress${limit && total > limit ? ' over' : ''}` }, h('span', {}));
  (bar.firstElementChild as HTMLElement).style.width = `${limit ? Math.min(100, (total / limit) * 100) : 0}%`;
  return [h('h2', {}, 'Harcama yaz'), h('div', { class: 'card pad' }, chips, h('div', { class: 'defter-add' }, amount, input('spendNote', 'Not (isteğe bağlı)', 80, add), addBtn('Yaz', add)), bad ? h('p', { class: 'field-err', role: 'alert' }, 'Tutarı 45 ya da 45,50 biçiminde yazın.') : null),
    h('h2', {}, 'Bu ay'), h('div', { class: 'card pad' },
      h('div', { class: 'money' }, h('strong', {}, formatMoney(total)), limit ? h('span', { class: 'meta' }, `bütçe ${formatMoney(limit)}`) : null),
      limit ? bar : null,
      limit ? h('p', { class: 'meta' }, total > limit ? `Bütçe ${formatMoney(total - limit)} aşıldı.` : `Ay sonuna dek günde ${formatMoney(Math.floor((limit - total) / left / 100) * 100)} harcayabilirsiniz.`) : null,
      ...byCat.map((r) => h('div', { class: 'row' }, h('span', { class: 'grow' }, r.x), h('span', {}, formatMoney(r.n)))),
      h('div', { class: 'defter-add' }, input('limit', limit ? 'Bütçeyi değiştir (₺)' : 'Aylık bütçe (₺)', 14, setLimit), h('button', { type: 'button', class: 'btn ghost', onclick: setLimit }, 'Bütçeyi kaydet'))),
    ...(all.length ? [h('h2', {}, 'Kayıtlar'), h('div', { class: 'card list' }, ...all.slice(0, 60).map((s) => h('div', { class: 'row' },
      h('span', { class: 'meta' }, `${Number(s.d.slice(8))}.${s.d.slice(5, 7)}`), h('span', { class: 'grow' }, s.note ? `${s.note} (${s.cat})` : s.cat), h('span', {}, formatMoney(s.amt)),
      iconBtn(Trash2, 'Harcamayı kaldır', `mrm:${s.id}`, () => remove(c, 'm', s.id, 'Harcama kaldırıldı.')))))] : [])];
}

function courseSection(c: DefterCtx): Node[] {
  const all = courses(c.data);
  const add = (): void => {
    const name = draft.course.trim(), limit = Number(draft.hours);
    if (!name || !Number.isInteger(limit) || limit < 1 || limit > 500 || all.length >= COURSE_MAX) return;
    draft.course = ''; draft.hours = '';
    c.commit({ [`a:${newId()}`]: { name, limit, used: 0 } });
  };
  return [h('h2', {}, 'Devamsızlık'), h('div', { class: 'card list' },
    ...all.map((x) => {
      const left = x.limit - x.used;
      const set = (used: number): void => c.commit({ [`a:${x.id}`]: { name: x.name, limit: x.limit, used } });
      const less = iconBtn(Minus, `${x.name}: bir saat geri al`, `a-:${x.id}`, () => set(x.used - 1));
      less.disabled = x.used === 0;
      return h('div', { class: 'row' },
        h('div', { class: 'grow' }, h('div', { class: 'ttitle' }, x.name), h('div', { class: left <= 2 ? 'overdue' : 'meta' }, left < 0 ? `Sınır ${-left} saat aşıldı (${x.used}/${x.limit})` : `${left} saat hakkınız kaldı (${x.used}/${x.limit})`)),
        less, fk(h('button', { type: 'button', class: 'btn small ghost', disabled: x.used >= 500, onclick: () => set(x.used + 1) }, icon(Plus), '1 saat'), `a+:${x.id}`),
        iconBtn(Trash2, `${x.name} dersini kaldır`, `arm:${x.id}`, () => remove(c, 'a', x.id, `“${x.name}” kaldırıldı.`)));
    }),
    all.length ? null : h('p', { class: 'meta' }, 'Dersi ve devamsızlık sınırını yazın; gelmediğiniz saatleri işledikçe kalan hakkınızı görürsünüz.'),
    all.length < COURSE_MAX ? h('div', { class: 'defter-add' }, input('course', 'Ders adı', NAME_MAX, add), input('hours', 'Sınır (saat)', 3, add), addBtn('Ekle', add)) : null)];
}

const SECTIONS: Array<{ id: string; label: string; view: (c: DefterCtx) => Node[] }> = [
  { id: 'aliskanlik', label: 'Alışkanlık', view: habitSection }, { id: 'okuma', label: 'Okuma', view: bookSection },
  { id: 'kartlar', label: 'Kartlar', view: cardSection }, { id: 'notlar', label: 'Notlar', view: noteSection },
  { id: 'zikir', label: 'Zikir', view: zikirSection }, { id: 'harcama', label: 'Harcama', view: spendSection }, { id: 'dersler', label: 'Dersler', view: courseSection },
];
let section = localStorage.getItem('seyit-defter') ?? 'aliskanlik';
export function openSection(id: string): void { section = id; localStorage.setItem('seyit-defter', id); }

export function renderDefter(c: DefterCtx): Node[] {
  const current = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];
  const due = dueCards(c.data, c.today).length;
  const bar = h('div', { class: 'chips defter-nav', role: 'group' }, ...SECTIONS.map((s) => {
    const b = fk(h('button', { type: 'button', class: 'chip', onclick: () => { openSection(s.id); c.render(); } }, s.id === 'kartlar' && due ? `Kartlar ${due}` : s.label), `sec:${s.id}`);
    b.setAttribute('aria-pressed', String(s === current));
    return b;
  }));
  bar.setAttribute('aria-label', 'Defter bölümleri');
  return [bar, h('div', { class: 'narrow' }, ...current.view(c))];
}
