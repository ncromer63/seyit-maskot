import { addDays, dayOfWeek, isValidDateStr } from './dates';
import type { Repeat } from './types';

export interface QuickParse {
  title: string;
  date?: string;
  time?: string;
  endTime?: string;
  repeat?: Repeat;
  deadline?: true;
  important?: true;
}

const DAYS: Record<string, number> = { pazar: 0, pazartesi: 1, salı: 2, çarşamba: 3, perşembe: 4, cuma: 5, cumartesi: 6 };
const MONTHS = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
const DAY = 'pazartesi|pazar|salı|çarşamba|perşembe|cumartesi|cuma';
const L = '(?<![\\p{L}\\p{N}])', R = '(?![\\p{L}\\p{N}])';
/** Gün adından sonra gelebilen ekler: "cumaya", "salı günü", "pazartesiye kadar". */
const DAY_END = '(?:[’\']?(?:ya|ye|yı|yi|a|e|den|dan))?(?:\\s+günü)?(?:\\s+kadar)?';
const pad = (n: number | string): string => String(n).padStart(2, '0');
const time = (h: number, m: number): string | undefined => (h <= 23 && m <= 59 ? `${pad(h)}:${pad(m)}` : undefined);

/**
 * Yazıdan gün, saat, tekrar ve son teslim çıkarır: "yarın 14.00 fizik ödevi teslim", "her salı 10.00 ders".
 * Anlaşılmayan hiçbir şey atılmaz; başlıkta kalır.
 */
export function quickParse(input: string, today: string): QuickParse {
  let text = input.trim();
  const out: QuickParse = { title: text };
  /** Kalıbı bulur; `use` true dönerse metinden çıkarır. Türkçe küçük harfte aranır, konum aynı kalır. */
  const take = (pattern: string, use: (m: RegExpExecArray) => boolean): boolean => {
    const low = [...text].map((c) => { const x = c.toLocaleLowerCase('tr'); return x.length === c.length ? x : c; }).join('');
    const m = new RegExp(L + pattern + R, 'u').exec(low);
    if (!m || !use(m)) return false;
    text = `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim();
    return true;
  };
  const nextDay = (dow: number, from: string): string => addDays(from, (dow - dayOfWeek(from) + 7) % 7);

  if (/(^|\s)!+(\s|$)/.test(text)) { out.important = true; text = text.replace(/(^|\s)!+(?=\s|$)/g, ' ').trim(); }

  // Tekrar
  void (take('hafta içi(?: her gün)?', () => { out.repeat = { kind: 'weekdays' }; return true; })
    || take('her gün', () => { out.repeat = { kind: 'daily' }; return true; })
    || take('her ay(?:ın)?(?:\\s+(\\d{1,2})(?![.:]\\d)[’\']?(?:si|sı|i|ı|u|ü|inde|ında|unda|ünde|sinde|sında)?)?', (m) => {
      const day = Number(m[1] ?? 0);
      if (m[1] && (day < 1 || day > 28)) return false;
      out.repeat = { kind: 'monthly' };
      if (day) {
        const at = `${today.slice(0, 8)}${pad(day)}`;
        out.date = at >= today ? at : nextMonth(at);
      }
      return true;
    })
    || take(`her\\s+((?:${DAY})(?:(?:\\s*,\\s*|\\s+ve\\s+|\\s+)(?:${DAY}))*)(?:\\s+günü)?`, (m) => {
      const days = [...new Set(m[1].match(new RegExp(DAY, 'gu'))!.map((d) => DAYS[d]))];
      out.repeat = { kind: 'weekly', days };
      out.date = days.map((d) => nextDay(d, today)).sort()[0];
      return true;
    }));

  // Gün
  if (!out.repeat) {
    void (take('bugün(?:e kadar)?', () => { out.date = today; return true; })
      || take('yarın(?:a kadar|a)?', () => { out.date = addDays(today, 1); return true; })
      || take('öbür gün', () => { out.date = addDays(today, 2); return true; })
      || take('(\\d{1,3}) gün sonra', (m) => { out.date = addDays(today, Number(m[1])); return true; })
      || take('(\\d{1,2}) hafta sonra', (m) => { out.date = addDays(today, 7 * Number(m[1])); return true; })
      || take(`(?:haftaya|gelecek hafta|önümüzdeki hafta)\\s+(${DAY})${DAY_END}`, (m) => {
        const monday = addDays(today, 7 - ((dayOfWeek(today) + 6) % 7));
        out.date = addDays(monday, (DAYS[m[1]] + 6) % 7);
        return true;
      })
      || take('haftaya', () => { out.date = addDays(today, 7); return true; })
      || take(`(\\d{1,2}) (${MONTHS.join('|')})(?: (\\d{4}))?(?:[’\']?(?:a|e|ta|te|da|de))?(?: kadar)?`, (m) => setDate(Number(m[1]), MONTHS.indexOf(m[2]) + 1, m[3]))
      || take('(\\d{1,2})[./](\\d{1,2})[./](\\d{4})', (m) => setDate(Number(m[1]), Number(m[2]), m[3]))
      || take('(\\d{1,2})/(\\d{1,2})', (m) => setDate(Number(m[1]), Number(m[2])))
      || take(`(${DAY})${DAY_END}`, (m) => { const d = nextDay(DAYS[m[1]], today); out.date = d === today ? addDays(d, 7) : d; return true; }));
  }

  // Saat
  const clock = (h: string, m: string | undefined): string | undefined => time(Number(h), Number(m ?? 0));
  const SUFFIX = '(?:[’\']?(?:de|da|te|ta|e|a|ye|ya))?';
  void (take(`(?:saat )?(\\d{1,2})[.:](\\d{2})\\s*[-–]\\s*(\\d{1,2})[.:](\\d{2})`, (m) => {
    const a = clock(m[1], m[2]), b = clock(m[3], m[4]);
    if (!a || !b || b <= a) return false;
    out.time = a; out.endTime = b;
    return true;
  })
    || take(`(sabah|öğlen|öğleden sonra|akşam|gece) (?:saat )?(\\d{1,2})(?:[.:](\\d{2})|(?![.:]\\d))${SUFFIX}`, (m) => {
      const h = Number(m[2]), late = m[1] !== 'sabah' && h < 12 && !(m[1] === 'gece' && h < 6) && !(m[1] === 'öğlen' && h >= 11);
      return !!(out.time = clock(String(m[1] === 'gece' && h === 12 ? 0 : late ? h + 12 : h), m[3]));
    })
    || take(`(?:saat )?(\\d{1,2})[.:](\\d{2})${SUFFIX}`, (m) => !!(out.time = clock(m[1], m[2])))
    || take(`saat (\\d{1,2})(?![.:]\\d)${SUFFIX}`, (m) => !!(out.time = clock(m[1], undefined))));

  // Son teslim (yalnız tekrarsız)
  if (!out.repeat && take('(?:son teslim|son gün|teslimi|teslim)(?: tarihi)?', () => true)) out.deadline = true;

  out.title = text.replace(/^[\s,;:-]+|[\s,;:-]+$/g, '');
  if (!out.title) return { title: input.trim() }; // yalnız tarih yazıldıysa başlık olarak bırakılır
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined)) as unknown as QuickParse;

  function setDate(d: number, m: number, year?: string): boolean {
    let y = Number(year ?? today.slice(0, 4));
    let date = `${y}-${pad(m)}-${pad(d)}`;
    if (!year && date < today) date = `${++y}-${pad(m)}-${pad(d)}`;
    if (!isValidDateStr(date)) return false;
    out.date = date;
    return true;
  }
}

function nextMonth(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return m === 12 ? `${y + 1}-01-${pad(d)}` : `${y}-${pad(m + 1)}-${pad(d)}`;
}
