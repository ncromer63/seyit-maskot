import { daysLeft, deadlineLabel, pendingDeadlines } from '../lib/deadline';
import { EVENING_CHOICES, draftPatch, eveningDefaults, setCompletion, type Evening, type EveningLog } from '../lib/evening';
import { DEFAULT_GOALS, goalTargets, weeklyGoals, goalTrend } from '../lib/goals';
import { taskCommitter, writeLocalBatch } from '../sync/client';
import {
  AREA_NAME_MAX, SECTIONS, activeWaterGoal, addArea, applyAreas, areaGoal, areaOf, customGoals, diffAreas, endBefore, patchAreas, isEnded, isHidden, listAreas, openTask as reopenTask, ownGoal as ownGoalOf,
  removeArea, renameArea, retire, sameName, setAreaGoal, setAreaState, setHidden, standardGoal, stateOf, type AreaRow, type Areas, type AreasPatch, type AreaState, type Section,
} from '../lib/areas';
import { platform, invoke, emit, listen, disable, enable } from '../platform';
import { prayerAnswer } from '../platform/prayer';
import { getSync } from '../sync/client';
import { disablePush, enablePush, getPushPrefs, pushState, savePushPrefs, uploadPushTimes, type PushPrefs, type PushState } from '../sync/push';
import { quickParse, type QuickParse } from '../lib/quickParse';
import { holyDay } from '../lib/holy';
import { fallsOn } from '../lib/special';
import { renderCalendar } from './calendarView';
import { renderSearch, search } from './searchView';
import {
  Armchair, BedDouble, BookOpen, CalendarDays, ChevronDown, ChevronUp, CookingPot, Dumbbell, Ellipsis, Flame, Footprints,
  GlassWater, Hourglass, Laptop, ListChecks, Minus, Moon, NotebookPen, Pause, Pencil, Play, Plus, RefreshCw, Search, Settings as SettingsIcon, SkipForward, SprayCan, Square, Star,
  Sun, Sunrise, Timer, Trash2, type IconNode,
} from 'lucide';
import { ACT_CHOICES, activityOf, currentActivity, type Activity } from '../lib/activity';
import { addDays, dayName, isValidDateStr, isValidTime, toDateStr } from '../lib/dates';
import { repeatLabel, shortDate } from '../lib/format';
import { nextPrayer } from '../lib/prayer';
import { address } from '../lib/address';
import { hijriDateString } from '../lib/hijri';
import { ramadanActive, ramadanCountdown } from '../lib/ramadan';
import {
  ASK_DAYS, EMPTY_KAZA, KAZA_LABELS, KAZA_MAX, kazaTotal, missedPrayers, type FlagMap, type Kaza,
} from '../lib/kaza';
import { PRAYER_WEEK_TOTAL, verdict, weeklyReport } from '../lib/report';
import { MONTH_NAMES, SPECIAL_KINDS, SPECIAL_MAX, SPECIAL_NAME_MAX, validMonthDay, type SpecialDay, type SpecialKind } from '../lib/special';
import { weekPrayerStats, type PrayerDone } from '../lib/prayerlog';
import { PROVINCES } from '../lib/provinces';
import { isClosed, isDone, overdueTasks, tasksForDate, upcoming } from '../lib/recurrence';
import { scoreDelta, weekScore, weekStart } from '../lib/score';
import {
  DEFAULT_REMIND, HONORIFICS, RAMADAN_MODES, type DayTimes, type RemindOffset, type Repeat, type Settings, type Task,
} from '../lib/types';
import { liveSteps, removeStep, setStep, stepIsDone } from '../lib/steps';
import { focusByTask, patchDefter, type Defter, type DefterPatch } from '../lib/defter';
import { programToTasks, type ProgramItem } from '../lib/program';
import { backupLabel, backupStamp, buildBackup, validateBackup } from '../lib/backup';
import { collectBackup, restoreBackup } from '../backupFile';
import {
  FOCUS_LIMITS, FOCUS_PRESETS, focusConfig, focusStats, formatFocus, remainingMs, type FocusConfig, type FocusLog, type FocusState,
  addFocusLog,
} from '../lib/focus';
import { dayPart } from '../lib/greeting';
import { DAY_TABS, dateForWeekday, groupByBand, groupWeekly, nextTabIndex, type DayTab } from './days';
import { showUndo } from './undo';
import { fk, h, icon } from './dom';
import { archRow, countdownText, prayerItems, weekGrid, type PrayerItem } from './prayerView';
import { formatWord, type WordKind } from '../lib/words';
import {
  getAreas, editAreas, editTasks, getDefter, editDefter, getFocusTask, logFocusTask, setFocusTask, type FocusTask, getLastWord, getWater, setLastWord, setWater, getPrayerDone, getSettings,
  getKaza, getKazaLogged, getSpecialDays, getTasks, getWeekScores, REACT_EVENT,
  setSettings, setSpecialDays, STATE_EVENT, type LastWord,
  FOCUS_CMD_EVENT, FOCUS_EVENT, getFocusLogAll, getFocusLogPhone, getFocusSession, setFocusLogPhone, setFocusSession, type FocusCmd,
} from '../state';
import { createLocalFocus } from '../mobile/focusLocal';
import { daysFrom, loadTimes, type TimesSource } from '../timetable';
import './panel.css';

type Tab = 'today' | 'tasks' | 'prayers' | 'defter' | 'focus' | 'settings' | 'search';

const TABS: Array<{ id: Tab; label: string; icon: IconNode }> = [
  { id: 'today', label: 'Bugün', icon: Sun },
  { id: 'tasks', label: 'Vazifeler', icon: ListChecks },
  { id: 'prayers', label: 'Namaz', icon: Moon },
  { id: 'defter', label: 'Defter', icon: NotebookPen },
  { id: 'focus', label: 'Odak', icon: Timer },
];

const ACT_ICONS: Record<Activity, IconNode> = {
  sleep: BedDouble, water: GlassWater, stir: CookingPot, chores: SprayCan, walk: Footprints, dumbbell: Dumbbell,
  laptop: Laptop, book: BookOpen, rest: Armchair, pray: Moon, busy: Hourglass,
};

/* Tema cihaza özeldir (eşitlenmez): localStorage, anında uygulanır. */
type Theme = 'light' | 'dark' | 'auto';
const THEME_KEY = 'seyit-theme';
const THEME_LABELS: Record<Theme, string> = { light: 'Açık', dark: 'Koyu', auto: 'Sisteme göre' };
const readTheme = (): Theme => { const v = localStorage.getItem(THEME_KEY); return v === 'dark' || v === 'auto' ? v : 'light'; };
function applyTheme(t: Theme = readTheme()): void {
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme());

/* ---------- durum ---------- */
const initialTab = new URLSearchParams(location.search).get('tab');
let tab: Tab = initialTab === 'quick' ? 'tasks' : initialTab === 'settings' ? 'settings' : TABS.find((t) => t.id === initialTab)?.id ?? 'today';
let prayerDone: PrayerDone = {};
let lastWord: LastWord | null = null;
let water: Record<string, number> = {};
let defter: Defter = {};
let focusTask: FocusTask | null = null;
let tasks: Task[] = [];
let areas: Areas = {};
let settings: Settings;
let weekScores: Record<string, number> = {};
let kaza: Kaza = { ...EMPTY_KAZA };
let kazaDraft: { base: Kaza; value: Kaza } | null = null;
let kazaLogged: FlagMap = {};
let specialDays: SpecialDay[] = [];
let focusState: FocusState | null = null;
let focusLog: FocusLog = {};
/** "Sonra" denen vakitler: pencere yeniden odaklanınca tekrar sorulur. */
const snoozed = new Set<string>();
let eveningLog: EveningLog = {};
const eveningDrafts: Record<string, { base: Evening; value: Evening }> = {};
const eveningOpen: Record<string, boolean> = {};
const settingsDrafts: Record<string, { base: Settings; value: Settings }> = {};
const savedUntil: Record<string, number> = {};
const saving = new Set<string>();
const saveErrors: Record<string, string> = {};
const numberDrafts = new Map<string, string>();
let specialDraft = { name: '', date: '', kind: 'dogum' as SpecialKind };
let timesByDate = new Map<string, DayTimes>();
let source: TimesSource | null = null;
let editingId: string | null = null;
let dayTab: DayTab = 'all';
let draft = emptyDraft();
let taskBaseline = structuredClone(draft);
/** Form açıldığındaki vazife: yalnız formda değiştirilen alanlar yazılır. */
let editOrigin: Task | null = null;
/** Öğüt kartı açık mı (yalnız bellekte). */
let ogutOpen = false;
/** Az önce işaretlenen kutu: yalnız o kutuda mühür efekti oynar. */
let stampKey: string | null = null;
/** Yeni kılınan vakit. Kayıt sırasında ekran birkaç kez çizilir; başlangıç anı tutulur ki canlandırma kesilmeden sürsün. */
let archStamp: { name: string; at: number | null } | null = null;
const ARCH_STAMP_MS = 450;
function archStampNow(items: PrayerItem[]): { name: string; since: number } | null {
  if (!archStamp || !items.some((p) => p.name === archStamp?.name && p.state === 'done')) return null;
  archStamp.at ??= performance.now();
  const since = performance.now() - archStamp.at;
  if (since < ARCH_STAMP_MS) return { name: archStamp.name, since };
  return archStamp = null;
}

/** Gün sekmesine göre yeni vazife taslağı: hafta günü sekmesinde haftalık + o gün işaretli, "Bugün"de tekrarsız. */
function draftForTab(id: DayTab) {
  const d = emptyDraft();
  if (id !== 'all' && id !== 'week') {
    d.date = dateForWeekday(toDateStr(new Date()), id);
    d.repeatKind = 'weekly';
    d.days = [id];
  }
  return d;
}

function emptyDraft() {
  return {
    title: '', date: toDateStr(new Date()), time: '', endTime: '', category: '', note: '', deadline: false, until: '',
    repeatKind: 'none' as Repeat['kind'], days: [] as number[], remind: [...DEFAULT_REMIND] as RemindOffset[],
    act: 'auto' as NonNullable<Task['act']>,
  };
}

const todayStr = (): string => toDateStr(new Date());
const view = document.getElementById('view') as HTMLElement;
const tabsEl = document.getElementById('tabs') as HTMLElement;
const ogutEl = document.getElementById('ogut') as HTMLElement;

let shownDay = ''; // vakitleri yüklü olan gün
async function reload(): Promise<void> {
  const revision = taskCommits.revision, pending = taskCommits.pending;
  [settings, tasks, weekScores, prayerDone, lastWord, water, kaza, kazaLogged, specialDays, focusState, focusLog, defter, focusTask, areas] = await Promise.all([
    getSettings(), getTasks(), getWeekScores(), getPrayerDone(), getLastWord(), getWater(), getKaza(), getKazaLogged(), getSpecialDays(),
    getFocusSession(), getFocusLogAll(), getDefter(), getFocusTask(), getAreas(),
  ]);
  if (pending || taskCommits.pending || revision !== taskCommits.revision) tasks = optimisticTasks;
  eveningLog = await (await platform.store()).get<EveningLog>('evening') ?? {};
  initHeader();
  render(); // yerel defter hemen görünür; vakit ağı arayüzün açılışını bekletmez
  const wk = weekStart(todayStr());
  const res = await loadTimes(settings, [...new Set([...daysFrom(wk, 7), ...daysFrom(addDays(todayStr(), -ASK_DAYS), ASK_DAYS), ...daysFrom(todayStr(), 2)])]);
  timesByDate = new Map([...res].map(([d, r]) => [d, r.times]));
  source = res.get(todayStr())?.source ?? null;
  shownDay = todayStr();
  initHeader();
  render();
  void syncPushTimes();
}

let optimisticTasks: Task[] = [];
const taskCommits = taskCommitter(() => tasks, next => { tasks = next; optimisticTasks = next; render(); }, editTasks, getTasks);
const commitTasks = (next: Task[]): Promise<void> => taskCommits.commit(next);

async function commitSettings(next: Settings): Promise<void> {
  const changedPlace = next.province !== settings.province || next.district !== settings.district;
  settings = next;
  await setSettings(next);
  if (changedPlace) await reload();
  else render();
}

/* ---------- ortak parçalar ---------- */
function settingDraft(key: string) {
  const draft = settingsDrafts[key] ??= { base: structuredClone(settings), value: structuredClone(settings) };
  const patch = draftPatch(draft.base, draft.value);
  draft.base = structuredClone(settings);
  draft.value = { ...structuredClone(settings), ...patch };
  return draft;
}

function saveRow(key: string, dirty: () => boolean, save: () => Promise<void>, cancel: () => void, valid = () => true) {
  const status = h('span', { class: 'saved', role: 'status' });
  const submit = h('button', { type: 'button', class: 'btn', onclick: () => {
    if (saving.has(key) || !valid() || !Array.from((submit.closest('.card') ?? el.parentElement ?? el).querySelectorAll('input')).every(i => i.reportValidity())) return;
    saving.add(key); delete saveErrors[key]; refresh();
    void save().then(() => {
      clearNumbers();
      savedUntil[key] = Date.now() + 2500;
      render();
      window.setTimeout(() => { if (savedUntil[key] <= Date.now()) { delete savedUntil[key]; render(); } }, 2600);
    }).catch(() => { saveErrors[key] = 'Kaydedilemedi. Yeniden deneyiniz.'; }).finally(() => { saving.delete(key); render(); });
  } }, 'Kaydet');
  const discard = h('button', { type: 'button', class: 'btn ghost', onclick: () => { clearNumbers(); cancel(); } }, 'Vazgeç');
  const el = h('div', { class: 'save-row' }, submit, discard, status);
  function clearNumbers(): void {
    for (const input of (el.closest('.card') ?? el).querySelectorAll<HTMLInputElement>('input[data-number-draft]')) numberDrafts.delete(input.dataset.numberDraft!);
  }
  function refresh(): void {
    const busy = saving.has(key);
    const card = el.closest('.card');
    const invalidNumber = card && Array.from(card.querySelectorAll<HTMLInputElement>('input[type="number"]')).some(i => !i.validity.valid);
    const changed = dirty() || !!invalidNumber;
    submit.disabled = busy || !changed || !valid() || !!invalidNumber;
    discard.hidden = !changed; discard.disabled = busy;
    status.textContent = saveErrors[key] ?? ((savedUntil[key] ?? 0) > Date.now() ? 'Kaydedildi.' : '');
  }
  refresh();
  queueMicrotask(() => {
    const card = el.closest('.card');
    card?.addEventListener('input', refresh);
    card?.addEventListener('change', refresh);
    refresh();
  });
  return { el, refresh };
}

function settingsSave(key: string) {
  const draft = settingDraft(key);
  return saveRow(key, () => Object.keys(draftPatch(draft.base, draft.value)).length > 0, async () => {
    const patch = draftPatch(draft.base, draft.value);
    await commitSettings({ ...await getSettings(), ...patch });
    delete settingsDrafts[key];
  }, () => { delete settingsDrafts[key]; render(); });
}

/** Akşam sorularının bağlı olduğu hedef alanları; hepsi kapalıysa soru sorulmaz. */
const EVENING_GOALS: Record<string, string[]> = { university: ['Üniversite'], cyber: ['Siber'], ai: ['AI'], english: ['İngilizce'], projects: ['Hacı'], sport: ['Ağırlık', 'Yürüyüş'], book: ['Kitap'] };
function eveningSection(date: string): HTMLElement {
  const saved = eveningLog[date] ?? {};
  const state = eveningDrafts[date] ??= { base: structuredClone(saved), value: structuredClone(saved) };
  const patch = draftPatch(state.base, state.value);
  state.base = structuredClone(saved);
  state.value = { ...saved, ...patch };
  const draft = state.value;
  const defaults = eveningDefaults(date, prayerDone, water);
  const key = `evening:${date}`;
  const actions = saveRow(key, () => Object.keys(draftPatch(saved, draft)).length > 0 || !eveningLog[date], async () => {
    const store = await platform.store();
    const latest = await store.get<EveningLog>('evening') ?? {};
    const edited = { ...latest[date], ...draftPatch(saved, draft) };
    const next: Evening = JSON.parse(JSON.stringify({ ...edited, prayers: edited.prayers ?? defaults.prayers, water: defaults.water }));
    if (await writeLocalBatch(store, { evening: { ...latest, [date]: next } })) await emit('sync-local');
    eveningLog = { ...latest, [date]: next };
    delete eveningDrafts[date];
    await emit(STATE_EVENT);
  }, () => { delete eveningDrafts[date]; render(); });
  const chips = (label: string, name: keyof Evening, choices: readonly string[], selected?: number): HTMLElement => {
    const group = h('div', { class: 'chips', role: 'radiogroup' });
    group.setAttribute('aria-label', label);
    choices.forEach((text, i) => {
      const chip = h('button', { type: 'button', role: 'radio', class: 'chip', onclick: () => {
        if (draft[name] === i) delete draft[name];
        else Object.assign(draft, { [name]: i });
        render();
      } }, text);
      chip.setAttribute('aria-checked', String((draft[name] ?? selected) === i));
      chip.setAttribute('aria-pressed', String((draft[name] ?? selected) === i));
      group.append(chip);
    });
    return h('div', { class: 'field' }, label, group);
  };
  const labels: Record<keyof typeof EVENING_CHOICES, string> = { university: 'Üniversite', cyber: 'Siber', ai: 'AI', english: 'İngilizce', projects: 'Hacı ve projeler', sport: 'Spor', book: 'Kitap', reels: 'Reels', rested: 'Dinlenmişlik', energy: 'Enerji' };
  const note = fk(h('textarea', { value: draft.note ?? '', maxLength: 2000 }), key + ':note');
  note.addEventListener('input', () => { draft.note = note.value; actions.refresh(); });
  const card = h('details', { class: 'card pad', open: eveningOpen[date] ?? new Date().getHours() >= 21 },
    h('summary', {}, 'Gün Sonu'),
    h('p', { class: 'meta' }, 'Boş bıraktığınız alanlar değerlendirmeye alınmaz.'),
    hidden('prayers') ? null : chips('Namaz', 'prayers', ['0', '1', '2', '3', '4', '5'], defaults.prayers),
    ...Object.entries(EVENING_CHOICES).filter(([name]) => !EVENING_GOALS[name]?.every(goalClosed)).map(([name, choices]) => chips(labels[name as keyof typeof labels], name as keyof Evening, choices)),
    hidden('water') ? null : h('p', {}, `Su: ${defaults.water} bardak (sayaçtan)`),
    field('Yatış saati', timeInput(draft.bedtime ?? '', v => { if (v) draft.bedtime = v; else delete draft.bedtime; actions.refresh(); }, true)),
    field('Kalkış saati', timeInput(draft.wakeTime ?? '', v => { if (v) draft.wakeTime = v; else delete draft.wakeTime; actions.refresh(); }, true)),
    field('Not (isteğe bağlı)', note), actions.el);
  card.addEventListener('toggle', () => { if (card.isConnected) eveningOpen[date] = card.open; });
  return card;
}

/** Ekran geçişi: içerik, dokunulan sekmenin yönünden gelir. Yalnız sekme değişince oynar, yeniden çizimde değil. */
function playEnter(from: number, to: number): void {
  delete view.dataset.enter;
  void view.offsetWidth; // art arda dokunuşta geçiş baştan başlasın
  view.dataset.enter = from < 0 || to < 0 ? 'open' : to > from ? 'next' : 'prev';
}
view.addEventListener('animationend', (e) => { if (e.target === view) delete view.dataset.enter; });
// Açılır bölüm: içeriği yalnız kullanıcı açtığında belirir
view.addEventListener('click', (e) => { (e.target as Element).closest('summary')?.parentElement?.classList.add('opening'); });

function selectTab(next: Tab): void {
  const shown = visibleTabs();
  const from = shown.findIndex((t) => t.id === tab), to = shown.findIndex((t) => t.id === next);
  const moved = next !== tab;
  tab = next;
  openTask = null;
  render();
  if (moved) playEnter(from, to);
  if (platform.mobile) window.scrollTo(0, 0);
  else view.scrollTop = 0;
}

function renderTabs(): void {
  document.getElementById('gear')?.setAttribute('aria-pressed', String(tab === 'settings'));
  document.getElementById('find')?.setAttribute('aria-pressed', String(tab === 'search'));
  // Seçili sekmenin kemeri tek parçadır ve sekmeden sekmeye kayar
  const shown = visibleTabs();
  const at = shown.findIndex((t) => t.id === tab);
  tabsEl.style.setProperty('--n', String(shown.length));
  tabsEl.classList.toggle('none', at < 0);
  if (at >= 0) tabsEl.style.setProperty('--at', String(at));
  tabsEl.replaceChildren(
    ...shown.map((t, i) => {
      const b = fk(h('button', { type: 'button', role: 'tab', onclick: () => selectTab(t.id) }, icon(t.icon), h('span', {}, t.label)), `nav:${t.id}`);
      b.setAttribute('aria-selected', String(tab === t.id));
      b.setAttribute('aria-controls', 'view');
      b.tabIndex = tab === t.id || ((tab === 'settings' || tab === 'search') && i === 0) ? 0 : -1;
      b.addEventListener('keydown', (e) => {
        const n = nextTabIndex(i, e.key, shown.length);
        if (n === null) return;
        e.preventDefault();
        selectTab(shown[n].id);
        document.querySelector<HTMLElement>(`[data-fk="nav:${shown[n].id}"]`)?.focus();
      });
      return b;
    }),
  );
}

function iconButton(node: IconNode, label: string, onClick: () => void): HTMLButtonElement {
  const b = h('button', { type: 'button', class: 'icon-btn', title: label, onclick: onClick }, icon(node));
  b.setAttribute('aria-label', label);
  return b;
}

/** Özel onay kutusu (≥32 px tıklama alanı); işaretlenince yalnız bu kutuda mühür efekti. */
function tickBox(key: string, checked: boolean, label: string, onChange: (v: boolean) => void, disabled = false): HTMLElement {
  const box = fk(h('input', { type: 'checkbox', class: `tick${stampKey === key ? ' stamp' : ''}`, checked, disabled }), key);
  box.setAttribute('aria-label', label);
  box.addEventListener('change', () => {
    stampKey = box.checked ? key : null;
    onChange(box.checked);
  });
  return h('label', { class: 'tickwrap' }, box);
}

/** Eylemleri açık olan vazife satırı ("kimlik:gün"). */
let openTask: string | null = null;

const capitalize = (s: string): string => (s ? s[0].toLocaleUpperCase('tr') + s.slice(1) : s);

function removeTask(task: Task): void {
  const restored: Task = { ...task };
  delete restored.deleted;
  if (editingId === task.id) {
    editingId = null;
    draft = draftForTab(dayTab);
    taskBaseline = structuredClone(draft);
  }
  const ended = retire(task, todayStr());
  if (ended) { // işaretli tekrarlı vazife silinmez, biter: geçmiş puanlar bozulmaz
    void commitTasks(tasks.map((t) => (t.id === task.id ? ended : t)));
    showUndo(`“${task.title}” kaldırıldı; geçmiş kayıtları duruyor.`, () => void commitTasks(tasks.map((t) => (t.id === task.id ? { ...t, until: task.until } : t))));
    return;
  }
  void commitTasks(tasks.filter((t) => t.id !== task.id));
  showUndo(`“${task.title}” kaldırıldı.`, () => {
    void commitTasks(tasks.some((t) => t.id === restored.id) ? tasks : [...tasks, restored]);
  });
}

function skipTaskForDate(task: Task, date: string): void {
  void commitTasks(tasks.map((t) => (t.id === task.id ? { ...t, skip: { ...t.skip, [date]: true } } : t)));
  showUndo(`“${task.title}” bugün için atlandı.`, () => {
    void commitTasks(tasks.map((t) => {
      if (t.id !== task.id || !t.skip?.[date]) return t;
      const nextSkip = { ...t.skip };
      delete nextSkip[date];
      return { ...t, skip: Object.keys(nextSkip).length ? nextSkip : undefined };
    }));
  });
}

/** Alt adımlar: işaretlenir, eklenir, çıkarılır. */
const stepDrafts: Record<string, string> = {};
function stepList(task: Task, date: string, update: (change: (t: Task) => Task) => void): HTMLElement {
  const add = (): void => {
    const text = (stepDrafts[task.id] ?? '').trim();
    if (!text) return;
    delete stepDrafts[task.id];
    update((t) => ({ ...t, steps: [...(t.steps ?? []), { id: crypto.randomUUID().slice(0, 8), t: text }] }));
  };
  const input = fk(h('input', { type: 'text', value: stepDrafts[task.id] ?? '', placeholder: 'Adım ekle', maxLength: 200 }), `step:${task.id}`);
  input.setAttribute('aria-label', `${task.title}: adım ekle`);
  input.addEventListener('input', () => { stepDrafts[task.id] = input.value; });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  return h('div', { class: 'steps' }, ...liveSteps(task).map((s) => {
    return h('div', { class: 'step' },
      checkRow(s.t, stepIsDone(task, date, s.id), (v) => update((t) => setStep(t, date, s.id, v))),
      iconButton(Trash2, `${s.t} adımını kaldır`, () => update((t) => removeStep(t, s.id))));
  }), liveSteps(task).length < 30 && (task.steps?.length ?? 0) < 100 ? h('div', { class: 'step-add' }, input, h('button', { type: 'button', class: 'btn small ghost', onclick: add }, icon(Plus), 'Ekle')) : null);
}

async function focusOn(task: Task): Promise<void> {
  focusTask = { id: task.id, title: task.title };
  await setFocusTask(focusTask);
  selectTab('focus');
  if (!focusState) focusCmd('start');
}

/** "…" altında açılan, yazılı düğmeler. */
function taskActions(task: Task, date: string, done: boolean): HTMLElement {
  const partial = !!task.partial?.[date];
  const act = (node: IconNode, label: string, run: () => void): HTMLElement =>
    h('button', { type: 'button', class: 'btn small ghost', onclick: () => { openTask = null; run(); } }, icon(node), label);
  const update = (change: (t: Task) => Task): void => void commitTasks(tasks.map((t) => (t.id === task.id ? change(t) : t)));
  const minutes = focusByTask(defter).get(task.id);
  return h('div', { class: 'tacts' },
    stepList(task, date, update),
    minutes ? h('p', { class: 'meta wide' }, `Bu vazifeye ${formatFocus(minutes)} odaklandınız.`) : null,
    !done && !hidden('focus') ? act(Timer, 'Odaklan', () => void focusOn(task)) : null,
    !done && task.repeat.kind === 'none' ? act(Sunrise, 'Yarına al', () => { const from = task.date; update((t) => ({ ...t, date: addDays(todayStr(), 1) })); showUndo(`“${task.title}” yarına alındı.`, () => update((t) => ({ ...t, date: from }))); }) : null,
    act(Star, task.important ? 'Önemli işaretini kaldır' : 'Önemli', () => update(({ important, ...t }) => (important ? t : { ...t, important: true }))),
    !done ? act(Hourglass, partial ? 'Kısmen işaretini kaldır' : 'Kısmen yaptım', () => void commitTasks(tasks.map((t) => (t.id === task.id ? setCompletion(t, date, partial ? 'none' : 'partial', todayStr()) : t)))) : null,
    !done && task.repeat.kind !== 'none' ? act(SkipForward, 'Bu gün atla', () => skipTaskForDate(task, date)) : null,
    act(Pencil, 'Düzenle', () => { tab = 'tasks'; renderTabs(); startEdit(task); }),
    act(Trash2, 'Kaldır', () => removeTask(task)));
}

/** Vazife satırı: tik, saat, başlık ve rozetler; diğer işlemler "…" altında. */
function taskRow(task: Task, date: string, opts: { late?: boolean; now?: boolean } = {}): HTMLElement {
  const done = isDone(task, date);
  const tick = tickBox(`${tab}:t:${task.id}:${date}`, done, `${task.title} eda edildi`, (v) => {
    if (v && !platform.mobile) void emit(REACT_EVENT, 'task');
    void commitTasks(tasks.map((t) => (t.id === task.id ? setCompletion(t, date, v ? 'done' : 'none', todayStr()) : t)));
  });
  const act = activityOf(task);
  const actLabel = ACT_CHOICES.find((c) => c.id === act)?.label;
  const actEl = act !== 'busy' && actLabel ? h('span', { class: 'act', title: actLabel }, icon(ACT_ICONS[act])) : null;
  if (actEl) { actEl.setAttribute('role', 'img'); actEl.setAttribute('aria-label', actLabel ?? ''); }
  const rep = repeatLabel(task.repeat);
  const isNow = Boolean(opts.now) && !done;
  const noteText = task.note?.trim();
  // Başlığa dokunmak da işaretler (büyük dokunma alanı); klavye ve ekran okuyucu onay kutusunu kullanır.
  const title = h('div', { class: 'tbody', onclick: () => tick.querySelector('input')?.click() },
    h('span', { class: 'ttitle' }, task.title),
    noteText ? h('span', { class: 'meta tnote', textContent: noteText }) : null,
    h('span', { class: 'tmeta' },
      isNow ? h('span', { class: 'now-badge' }, 'Şimdi') : null,
      opts.late ? h('span', { class: 'badge late' }, shortDate(date)) : null,
      task.deadline && !done ? h('span', { class: `badge${daysLeft(task.date, todayStr()) <= 1 ? ' late' : ''}` }, deadlineLabel(daysLeft(task.date, todayStr()))) : null,
      task.partial?.[date] && !done ? h('span', { class: 'badge' }, 'Kısmen yapıldı') : null,
      rep ? h('span', { class: 'badge' }, capitalize(rep)) : null,
      actEl));
  const id = `${task.id}:${date}`, steps = liveSteps(task);
  if (steps.length) title.querySelector('.tmeta')?.prepend(h('span', { class: 'badge' }, `${steps.filter((s) => stepIsDone(task, date, s.id)).length}/${steps.length} adım`));
  if (task.important) { const star = h('span', { class: 'star', title: 'Önemli' }, icon(Star)); title.querySelector('.ttitle')?.prepend(star); }
  const expanded = openTask === id;
  const more = fk(iconButton(Ellipsis, `${task.title}: diğer işlemler`, () => { openTask = expanded ? null : id; render(); }), `more:${id}`);
  more.setAttribute('aria-expanded', String(expanded));
  const row = h('div', { class: `trow${opts.late ? ' late' : ''}${done ? ' done' : ''}${isNow ? ' now' : ''}` },
    tick, task.time ? h('span', { class: 'ttime' }, task.time.replace(':', '.')) : null, title, more);
  if (expanded) row.append(taskActions(task, date, done));
  return row;
}

/** Bir günün vazifeleri vakit bantlarında (Sabah…Yatsı, Saatsiz); bant içinde yapılanlar sona. */
function bandedList(dayTasks: Task[], date: string, emptyText: string): HTMLElement[] {
  if (dayTasks.length === 0) return [h('div', { class: 'empty' }, emptyText)];
  const nowId = date === todayStr() ? currentActivity(tasks, date, new Date())?.task.id : undefined;
  return groupByBand(dayTasks, timesByDate.get(date) ?? timesByDate.get(todayStr())).flatMap((b) => {
    const doneCount = b.items.filter((t) => isDone(t, date)).length;
    const rank = (t: Task): number => (isDone(t, date) ? 2 : t.important ? 0 : 1);
    const ordered = [...b.items].sort((x, y) => rank(x) - rank(y)); // önemliler başta, yapılanlar sonda
    const count = h('span', { class: 'band-count' }, `${doneCount}/${b.items.length}`);
    count.setAttribute('aria-label', `${b.items.length} vazifeden ${doneCount} eda edildi`);
    return [
      h('h3', { class: 'band' }, h('span', {}, b.label), count),
      ...ordered.map((t) => taskRow(t, date, { now: t.id === nowId })),
    ];
  });
}

/** Aynı gömülü (olduğu gibi) veriden rastgele bir ayet/hadis seçer; son nasihat olur. Üretilmiş metin yoktur. */
async function anotherWord(): Promise<void> {
  const kind: WordKind = Math.random() < 0.5 ? 'ayet' : 'hadis';
  try {
    const items = JSON.parse(await invoke<string>('data_json', { name: kind === 'ayet' ? 'ayetler' : 'hadisler' })) as Array<{ text: string; source: string; ref?: string; attribution?: string; grade?: string }>;
    const w = items[Math.floor(Math.random() * items.length)];
    if (!w) return;
    const f = formatWord(kind, w);
    lastWord = { kind, title: f.title, text: w.text, source: f.source, date: todayStr() };
    await setLastWord(lastWord);
    render();
  } catch {
    /* veri okunamazsa mevcut nasihat kalır */
  }
}

/* ---------- Öğüt kartuşu: her sekmede üstte sabit ---------- */
let autoWordTried = false;
function renderOgut(): void {
  const more = fk(iconButton(RefreshCw, 'Bir nasihat daha', () => void anotherWord()), 'ogut:more');
  ogutEl.classList.toggle('open', ogutOpen);
  if (!lastWord) {
    // Telefonda maskot yok: nasihat beklemeden gömülü veriden bir tane seçilir (oturum başına bir kez).
    if (!autoWordTried) { autoWordTried = true; void anotherWord(); }
    ogutEl.replaceChildren(h('p', { class: 'ogut-text empty' }, 'Bugün henüz nasihat gelmedi.'), h('div', { class: 'ogut-foot' }, h('span', {}), more));
    return;
  }
  const text = h('p', { class: 'ogut-text', id: 'ogut-text' }, lastWord.text);
  const toggle = fk(iconButton(ogutOpen ? ChevronUp : ChevronDown, ogutOpen ? 'Öğüdü kısalt' : 'Öğüdün tamamını göster', () => {
    ogutOpen = !ogutOpen;
    keepFocus(renderOgut);
  }), 'ogut:toggle');
  toggle.setAttribute('aria-expanded', String(ogutOpen));
  toggle.setAttribute('aria-controls', 'ogut-text');
  ogutEl.replaceChildren(
    h('div', { class: 'ogut-head' }, h('strong', {}, lastWord.title), more, toggle),
    text,
    h('small', { class: 'ogut-source' }, lastWord.source),
  );
}

/* ---------- Kaza namazı: hiçbir vakit kendiliğinden kazaya yazılmaz; yalnız kullanıcı "kılamadım" der ---------- */
async function commitKaza(name: keyof Kaza, value?: number): Promise<void> {
  const changes = value === undefined ? { kazaPayment: name } : { kazaEdit: { name, value } };
  if (await writeLocalBatch(await platform.store(), changes)) await emit('sync-local');
  kaza = await getKaza();
  await emit(STATE_EVENT);
  render();
}

async function resolveMissed(date: string, name: keyof Kaza, prayed: boolean): Promise<void> {
  await answerPrayer(date, name, prayed ? 'prayed' : 'missed');
}

async function answerPrayer(date: string, name: keyof Kaza, answer: 'prayed' | 'missed' | 'unknown'): Promise<void> {
  const records = prayerAnswer(prayerDone, kazaLogged, kaza, date, name, answer);
  ({ prayerDone, kazaLogged, kaza } = records);
  if (await writeLocalBatch(await platform.store(), { prayerEdit: { date, name, answer } })) await emit('sync-local');
  [prayerDone, kazaLogged, kaza] = await Promise.all([getPrayerDone(), getKazaLogged(), getKaza()]);
  await emit(STATE_EVENT);
  if (answer === 'prayed' && !platform.mobile) void emit(REACT_EVENT, 'prayer');
  render();
}

const itemsOf = (date: string): PrayerItem[] => prayerItems(date, todayStr(), timesByDate.get(date), prayerDone, kazaLogged, new Date());

/** Memleket seçilmeden vakit bilinemez: seçim burada, sekmeden çıkarmadan yapılır. */
function provinceCard(): HTMLElement {
  const sel = fk(h('select', {}), 'province:quick');
  sel.setAttribute('aria-label', 'Memleket');
  sel.append(h('option', { value: '', textContent: 'İlinizi seçiniz' }));
  for (const p of PROVINCES) sel.append(h('option', { value: p.id, textContent: p.name }));
  sel.addEventListener('change', () => { if (sel.value) void commitSettings({ ...settings, province: sel.value }); });
  return h('div', { class: 'card pad' }, h('p', {}, 'Namaz vakitlerini gösterebilmek için ilinizi seçiniz.'), sel);
}

let archHint = '';
/** Günün namazları: kalan süre ve beş kemer. */
function prayerHero(): HTMLElement {
  if (!settings.province) return provinceCard();
  const today = todayStr(), times = timesByDate.get(today);
  const next = nextPrayer((d) => timesByDate.get(d), new Date());
  const items = itemsOf(today);
  const count = items.filter((p) => p.state === 'done').length;
  return h('section', { class: 'hero' },
    h('div', { class: 'hero-head' },
      h('strong', {}, next ? countdownText(next) : 'Vakitler hazırlanıyor…'),
      h('span', { class: 'meta' }, `${count}/5 kılındı${times ? `, güneş ${times.sunrise.replace(':', '.')}` : ''}`)),
    archRow(items, 'arch', archHint, (t) => { archHint = t; }, (name, prayed) => { archStamp = prayed ? { name, at: null } : null; void answerPrayer(today, name, prayed ? 'prayed' : 'unknown'); }, archStampNow(items)));
}

function prayerHistory(): HTMLElement[] {
  const days = Array.from({ length: 7 }, (_, i) => addDays(todayStr(), i - 6));
  return [h('h2', {}, 'Son yedi gün'), h('div', { class: 'card pad' },
    weekGrid(days, itemsOf, (date, name, prayed) => void answerPrayer(date, name, prayed ? 'prayed' : 'unknown')),
    h('p', { class: 'meta' }, 'Kıldığınız vakte dokununuz; yeniden dokununca işaret kalkar. Çarpı, kazaya yazılan vakittir.'))];
}

let missedAll = false;
const MISSED_SHOWN = 3;
/** Son 7 günün tiklenmemiş vakitleri: Kıldım / Kılamadım (kazaya yaz) / Sonra. En yeni 3'ü gösterilir, gerisi istenince. */
function missedSection(today: string): HTMLElement[] {
  const list = missedPrayers(today, new Date(), (d) => timesByDate.get(d), prayerDone, kazaLogged).filter((m) => !snoozed.has(`${m.date}:${m.name}`));
  if (list.length === 0) return [];
  const btn = (label: string, onClick: () => void, ghost = true): HTMLButtonElement =>
    h('button', { type: 'button', class: `btn small${ghost ? ' ghost' : ''}`, onclick: onClick }, label);
  return [
    h('h2', {}, 'Kıldınız mı?'),
    h('div', { class: 'card missed' },
      ...(missedAll ? list : list.slice(0, MISSED_SHOWN)).map((m) => h('div', { class: 'row' },
        h('span', { class: 'grow' }, `${shortDate(m.date)}, ${KAZA_LABELS[m.name]}`),
        h('span', { class: 'acts' },
          btn('Kıldım', () => void resolveMissed(m.date, m.name, true), false),
          btn('Kazaya yaz', () => void resolveMissed(m.date, m.name, false)),
          btn('Sonra', () => { snoozed.add(`${m.date}:${m.name}`); render(); })))),
      list.length > MISSED_SHOWN ? btn(missedAll ? 'Daha az göster' : `Hepsini göster (${list.length})`, () => { missedAll = !missedAll; render(); }) : null),
  ];
}

/** Kaza namazları kartı: vakit başına düzenlenebilir sayaç, −1 (kıldım), +1; hiçbir zaman negatif olmaz. */
function kazaSection(): HTMLElement[] {
  kazaDraft ??= { base: { ...kaza }, value: { ...kaza } };
  const draft = kazaDraft;
  const patch = draftPatch(draft.base, draft.value);
  draft.base = { ...kaza }; draft.value = { ...kaza, ...patch };
  const actions = saveRow('kaza', () => Object.keys(draftPatch(draft.base, draft.value)).length > 0, async () => {
    for (const [name, value] of Object.entries(draftPatch(draft.base, draft.value))) await commitKaza(name as keyof Kaza, value);
    kazaDraft = null;
  }, () => { kazaDraft = null; render(); });
  const rows = (Object.keys(KAZA_LABELS) as Array<keyof Kaza>).map((name) => {
    const count = numInput(draft.value[name], 0, KAZA_MAX, 1, v => { draft.value[name] = v; actions.refresh(); });
    count.className = 'num';
    count.setAttribute('aria-label', `${KAZA_LABELS[name]} kaza sayısı`);
    const minus = h('button', { type: 'button', class: 'btn small ghost', disabled: kaza[name] <= 0, onclick: () => void commitKaza(name) }, '−1 (kıldım)');
    const plus = h('button', { type: 'button', class: 'btn small ghost', onclick: () => void commitKaza(name, kaza[name] + 1) }, '+1');
    minus.setAttribute('aria-label', `${KAZA_LABELS[name]}: bir kaza kıldım`);
    plus.setAttribute('aria-label', `${KAZA_LABELS[name]}: bir kaza ekle`);
    return h('div', { class: 'row' }, h('span', { class: 'grow' }, KAZA_LABELS[name]), count, minus, plus);
  });
  return [h('h2', {}, 'Kaza namazları'), h('div', { class: 'card kaza' }, ...rows, h('div', { class: 'meta' }, `Toplam: ${kazaTotal(kaza)}`), actions.el)];
}

/** Haftanın karnesi: puan, vazife oranı, namaz /35, su, en iyi gün, hüküm. */
function karneSection(today: string): HTMLElement[] {
  const r = weeklyReport(tasks, prayerDone, water, activeWaterGoal(areas, settings.waterGoal), today);
  const goals = weeklyGoals(tasks, focusLog, weekStart(today), settings.weeklyGoals, customGoals(areas, addDays(weekStart(today), 6)));
  const previous = weeklyGoals(tasks, focusLog, addDays(weekStart(today), -7), settings.weeklyGoals, customGoals(areas, addDays(weekStart(today), -1)));
  return [
    h('h2', {}, 'Haftanın karnesi'),
    h('div', { class: 'card karne' },
      h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Puan'), h('strong', {}, r.score === null ? '—' : `${r.score}/100`)),
      h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Vazife bitirme'), h('span', {}, r.taskRate === null ? '—' : `%${r.taskRate} (${r.tasksDone}/${r.tasksTotal})`)),
      hidden('prayers') ? null : h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Namaz'), h('span', {}, `${r.prayers}/${PRAYER_WEEK_TOTAL}`)),
      h('div', { class: 'row' }, h('span', { class: 'grow' }, 'En iyi gün'), h('span', {}, r.bestDay ?? '—')),
      h('div', { class: 'meta' }, verdict(r.score, address(settings))),
      h('h3', {}, 'Haftalık hedefler · planlanan / gerçekleşen'),
      ...goals.rows.map(r => h('div', { class: 'row' }, h('span', { class: 'grow' }, r.area), h('span', {}, `${r.planned} / ${r.actual} dk.`))),
      h('p', { class: 'meta' }, `Alanı belirtilmemiş odak: ${goals.focusMinutes} dk. Vazife süreleriyle çakışabileceği için alan toplamlarına eklenmez.`),
      h('p', { class: 'meta' }, goalTrend(goals, previous))),
  ];
}

/* ---------- Özel günler (Vazifeler sekmesi) ---------- */
function specialSection(): HTMLElement[] {
  const sorted = [...specialDays].sort((a, b) => a.month - b.month || a.day - b.day);
  const kindLabel = (k: SpecialKind): string => SPECIAL_KINDS.find((x) => x.id === k)?.label ?? '';
  const name = h('input', { type: 'text', value: specialDraft.name, placeholder: 'Ad (ör. Ahmet, düğün)', maxLength: SPECIAL_NAME_MAX });
  name.setAttribute('aria-label', 'Özel gün adı');
  name.addEventListener('input', () => { specialDraft.name = name.value; });
  const date = h('input', { type: 'date', value: specialDraft.date });
  date.setAttribute('aria-label', 'Özel gün tarihi (yıl önemsiz)');
  date.addEventListener('change', () => { specialDraft.date = date.value; });
  const kind = h('select', {});
  for (const k of SPECIAL_KINDS) kind.append(h('option', { value: k.id, textContent: k.label, selected: specialDraft.kind === k.id }));
  kind.addEventListener('change', () => { specialDraft.kind = kind.value as SpecialKind; });
  const actions = saveRow('special', () => !!(specialDraft.name || specialDraft.date || specialDraft.kind !== 'dogum'), async () => { await addSpecial(); }, () => { specialDraft = { name: '', date: '', kind: 'dogum' }; render(); }, () => !!specialDraft.name.trim() && isValidDateStr(specialDraft.date) && specialDays.length < SPECIAL_MAX);
  for (const control of [name, date, kind]) { control.addEventListener('input', () => actions.refresh()); control.addEventListener('change', () => actions.refresh()); }
  return [
    h('h2', {}, 'Özel günler'),
    h('div', { class: 'card' },
      ...(sorted.length
        ? sorted.map((d) => h('div', { class: 'row' },
          h('span', { class: 'meta' }, `${d.day} ${MONTH_NAMES[d.month - 1]}`), h('span', { class: 'grow' }, d.name), h('span', { class: 'badge' }, kindLabel(d.kind)),
          iconButton(Trash2, `${d.name} özel gününü kaldır`, () => {
            const removed = d;
            void commitSpecial(specialDays.filter((x) => x.id !== removed.id));
            showUndo(`“${removed.name}” kaldırıldı.`, () => {
              if (specialDays.some((x) => x.id === removed.id) || specialDays.length >= SPECIAL_MAX) return;
              void commitSpecial([...specialDays, removed]);
            });
          })))
        : [h('div', { class: 'empty' }, 'Deftere yazılmış özel gün yok; doğum günlerini buraya kaydedebilirsiniz.')])),
    h('div', { class: 'card pad' }, h('div', { class: 'grid' }, field('Ad', name), field('Gün (yıl önemsiz)', date), field('Tür', kind)), actions.el),
  ];
}

async function commitSpecial(next: SpecialDay[]): Promise<void> {
  specialDays = next;
  await setSpecialDays(next);
  render();
}

async function addSpecial(): Promise<void> {
  const name = specialDraft.name.trim().slice(0, SPECIAL_NAME_MAX);
  const [, m, d] = specialDraft.date.split('-').map(Number);
  if (!name || !isValidDateStr(specialDraft.date) || !validMonthDay(m, d) || specialDays.length >= SPECIAL_MAX) return;
  const kind = specialDraft.kind;
  await commitSpecial([...specialDays, { id: crypto.randomUUID(), name, month: m, day: d, kind }]);
  specialDraft = { name: '', date: '', kind: 'dogum' };
}

/* ---------- Bugün ---------- */
function renderToday(): void {
  const today = todayStr();
  const ws = weekStart(today);
  const cur = weekScore(tasks, ws, today);
  const prevStart = addDays(ws, -7);
  const prev = weekScore(tasks, prevStart, today) ?? weekScores[prevStart] ?? null; // canlı hesap önce (geç tamamlama)
  const delta = scoreDelta(cur, prev);
  const stats = weekPrayerStats(ws, new Date(), (d) => timesByDate.get(d), prayerDone);
  const score = h(
    'div', { class: 'score' },
    h('div', { class: 'seal', title: 'Haftalık karne' }, h('strong', {}, cur === null ? '—' : String(cur))),
    h('div', { class: 'score-side' },
      h('strong', {}, 'Haftanın puanı'),
      h('div', {}, `Geçen hafta ${prev === null ? '—' : prev}${delta ? ` (${delta})` : ''}`),
      hidden('prayers') ? null : h('div', {}, `Namaz ${stats.done}/${stats.total}`)),
  );

  const drunk = water[today] ?? 0;
  const drink = (n: number): void => { water = { ...water, [today]: Math.max(0, n) }; render(); void setWater(water); };
  const less = fk(iconButton(Minus, 'Bir bardak geri al', () => drink(drunk - 1)), 'water:less');
  less.disabled = drunk <= 0;
  const waterBar = h('div', { class: 'water-bar', role: 'img' }, ...Array.from({ length: settings.waterGoal }, (_, i) => h('span', { class: i < drunk ? 'full' : '' })));
  waterBar.setAttribute('aria-label', `${settings.waterGoal} bardaktan ${drunk} içildi`);
  const waterSection = [h('h2', {}, 'Su'), h('div', { class: 'card pad water' },
    h('div', { class: 'water-read' }, h('strong', {}, `${drunk}/${settings.waterGoal} bardak`), h('span', { class: 'meta' }, `${drunk * settings.waterMl} ml`)),
    waterBar, less, fk(h('button', { type: 'button', class: 'btn', onclick: () => drink(drunk + 1) }, icon(GlassWater), 'İçtim'), 'water:more'))];

  const late = overdueTasks(tasks, today);
  const todays = tasksForDate(tasks, today);
  const ups = upcoming(tasks, today, 7);

  const nowD = new Date();
  const rc = ramadanCountdown(nowD, (d) => timesByDate.get(d), (d) => ramadanActive(settings.ramadanMode, d));
  const clock = rc?.at.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' });
  const ramadanCard = rc
    ? h('div', { class: 'card ramadan' }, h('strong', {}, 'Ramazan-ı şerif'), h('div', {}, `${rc.text} (${clock})`))
    : null;
  const hijri = hijriDateString(nowD);

  const deadlines = pendingDeadlines(tasks).filter((t) => t.date > today); // bugünküler listede, geçenler "Geciken"de
  const doneCount = todays.filter((t) => isDone(t, today)).length;
  const evening = eveningSection(today);
  const isEvening = nowD.getHours() >= 21;
  view.replaceChildren(
    h('p', { class: 'dateline' }, nowD.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' }), hijri ? h('span', {}, hijri) : null),
    ...(ramadanCard ? [ramadanCard] : []),
    ...(hidden('prayers') ? [] : [prayerHero()]),
    quickAdd(today),
    ...(isEvening && !hidden('evening') ? [evening] : []),
    h('div', { class: 'cols' },
      h('div', { class: 'col' },
        h('h2', {}, 'Bugünün vazifeleri', todays.length ? h('span', { class: 'count' }, `${doneCount}/${todays.length}`) : null),
        h('div', { class: 'card list' }, ...bandedList(todays, today, 'Bugün defter boş; vakit sizindir, maşallah!')),
        ...(late.length ? [h('h2', { class: 'overdue' }, 'Geciken vazifeler'), h('div', { class: 'card list' }, ...late.map((t) => taskRow(t, t.date, { late: true })))] : []),
        ...(deadlines.length ? [h('h2', {}, 'Son teslimler'), h('div', { class: 'card list' }, ...deadlines.map((t) => taskRow(t, t.date)))] : []),
        fold('ups', `Yaklaşanlar, yedi gün (${ups.length})`,
          ...(ups.length
            ? ups.map((u) => h('div', { class: 'row' }, h('span', { class: 'meta' }, shortDate(u.date)), h('span', { class: 'grow' }, u.task.title), u.task.time ? h('span', { class: 'meta' }, u.task.time.replace(':', '.')) : null))
            : [h('div', { class: 'empty' }, 'Önümüzdeki yedi gün sakin görünüyor.')]))),
      h('div', { class: 'col' },
        ...(hidden('prayers') ? [] : missedSection(today)),
        ...(hidden('water') ? [] : waterSection),
        ...(isEvening || hidden('evening') ? [] : [h('h2', {}, 'Günün muhasebesi'), evening]),
        h('h2', {}, 'Hafta'),
        score,
        ...(hidden('karne') ? [] : [fold('karne', 'Haftanın karnesi ve hedefler', ...karneSection(today).slice(1))]))),
  );
}

/** Açılır bölüm; açık/kapalı hâli yeniden çizimde korunur (yalnız bellekte). */
const foldOpen: Record<string, boolean> = {};
function fold(key: string, title: string, ...kids: Node[]): HTMLElement {
  const el = h('details', { class: 'card fold', open: !!foldOpen[key] }, h('summary', {}, title), ...kids);
  el.addEventListener('toggle', () => { if (el.isConnected) foldOpen[key] = el.open; });
  return el;
}

/* ---------- Görevler ---------- */
function buildRepeat(): Repeat {
  if (draft.repeatKind === 'weekly') return { kind: 'weekly', days: draft.days.length ? draft.days : [new Date(draft.date + 'T00:00').getDay()] };
  return { kind: draft.repeatKind } as Repeat;
}

const endTimeInvalid = (): boolean => isValidTime(draft.time) && isValidTime(draft.endTime) && draft.endTime <= draft.time;
const untilInvalid = (): boolean => draft.repeatKind !== 'none' && isValidDateStr(draft.until) && draft.until < draft.date;
/** Yazılan alan adı; harf büyüklüğü farklıysa var olan alanın yazımı kullanılır. */
function draftCategory(): string {
  const raw = draft.category.trim().slice(0, 40);
  return listAreas(tasks, areas).find((a) => sameName(a.name, raw))?.name ?? raw;
}
/** Kapalı alana yeni vazife yazılamaz; zaten o alandaki vazife düzenlenebilir. */
function areaClosed(): boolean {
  const name = draftCategory();
  if (!name || stateOf(areas, name) === 'on') return false;
  const old = editingId ? tasks.find((t) => t.id === editingId) : undefined;
  return !old || areaOf(old) !== name;
}

/** Yeni vazifede yazıdan anlaşılanlar, elle değiştirilmemiş alanlara uygulanır. */
function applyParse(): true | undefined {
  const p = quickParse(draft.title, todayStr()), same = (k: keyof typeof draft): boolean => JSON.stringify(draft[k]) === JSON.stringify(taskBaseline[k]);
  draft.title = p.title;
  if (p.date && same('date')) draft.date = p.date;
  if (p.time && !draft.time) { draft.time = p.time; if (p.endTime && !draft.endTime) draft.endTime = p.endTime; }
  if (same('repeatKind') && same('days')) {
    if (p.repeat) { draft.repeatKind = p.repeat.kind; draft.days = p.repeat.kind === 'weekly' ? p.repeat.days : []; }
    else if (p.date) { draft.repeatKind = 'none'; draft.days = []; } // yazıda tek gün var: sekmenin haftalık varsayılanı geçmez
  }
  if (p.deadline && draft.repeatKind === 'none') draft.deadline = true;
  return p.important;
}

async function submitTask(): Promise<void> {
  const important = editingId ? undefined : applyParse();
  const title = draft.title.trim();
  if (!title || endTimeInvalid() || areaClosed()) return;
  const date = isValidDateStr(draft.date) ? draft.date : todayStr();
  const time = isValidTime(draft.time) ? draft.time : undefined;
  const endTime = time && isValidTime(draft.endTime) && draft.endTime > time ? draft.endTime : undefined;
  if (untilInvalid()) return renderTasks(true);
  const category = draftCategory() || undefined;
  const note = draft.note.trim().slice(0, 500) || undefined;
  const base = {
    title, date, time, endTime, category, note,
    deadline: draft.deadline && draft.repeatKind === 'none' ? true as const : undefined,
    until: draft.repeatKind !== 'none' && isValidDateStr(draft.until) && draft.until >= date ? draft.until : undefined,
    repeat: buildRepeat(), remind: time ? draft.remind : [], act: draft.act === 'auto' ? undefined : draft.act,
  };
  if (editingId) {
    const id = editingId, origin = editOrigin as Record<string, unknown> | null;
    const edited = Object.fromEntries(Object.entries(base).filter(([k, v]) => JSON.stringify(origin?.[k]) !== JSON.stringify(v)));
    await commitTasks(tasks.map((t) => {
      if (t.id !== id) return t;
      const moved = 'category' in edited && areaOf(t) !== (category ?? '') && isClosed(t); // kapalı alandan açık alana geçen vazife de açılır
      return { ...(moved ? reopenTask(t, todayStr()) : t), ...edited };
    }));
  } else {
    await commitTasks([...tasks, { id: crypto.randomUUID(), done: {}, important, ...base }]);
  }
  editingId = null;
  draft = draftForTab(dayTab);
  taskBaseline = structuredClone(draft);
  renderTasks();
}

function startEdit(t: Task): void {
  editingId = t.id;
  editOrigin = t;
  draft = {
    title: t.title, date: t.date, time: t.time ?? '', endTime: t.endTime ?? '', category: t.category ?? '', note: t.note ?? '',
    deadline: !!t.deadline, until: t.until ?? '', repeatKind: t.repeat.kind,
    days: t.repeat.kind === 'weekly' ? [...t.repeat.days] : [], remind: [...t.remind], act: t.act ?? 'auto',
  };
  taskBaseline = structuredClone(draft);
  renderTasks(true);
  const title = view.querySelector<HTMLElement>('[data-fk="qa:title"]');
  title?.focus();
  title?.scrollIntoView({ block: 'nearest' });
}

function field(label: string, control: HTMLElement, wide = false): HTMLElement {
  if (control instanceof HTMLInputElement && control.type === 'number') {
    const key = `${tab}:${label}`;
    control.dataset.numberDraft = key;
    if (numberDrafts.has(key)) control.value = numberDrafts.get(key)!;
    control.addEventListener('input', () => { if (control.validity.valid) numberDrafts.delete(key); else numberDrafts.set(key, control.value); });
  }
  const l = h('label', { class: `field${wide ? ' wide' : ''}` }, label, control);
  return l;
}

function selectDay(next: DayTab): void {
  dayTab = next;
  if (!editingId && !Object.keys(draftPatch(taskBaseline, draft)).length) {
    draft = draftForTab(next);
    taskBaseline = structuredClone(draft);
  }
  renderTasks(editingId !== null);
}

function dayTabs(): HTMLElement {
  const todayDow = new Date().getDay();
  const bar = h('div', { class: 'daytabs', role: 'tablist' });
  bar.setAttribute('aria-label', 'Haftanın günleri');
  DAY_TABS.forEach((d, i) => {
    const ic = d.id === 'all' ? icon(Sun) : d.id === 'week' ? icon(CalendarDays) : null;
    const b = h('button', { type: 'button', role: 'tab', class: d.id === todayDow ? 'today' : '' }, ic, h('span', {}, d.label));
    b.setAttribute('aria-selected', String(dayTab === d.id));
    b.setAttribute('aria-controls', 'daypanel');
    b.tabIndex = dayTab === d.id ? 0 : -1;
    if (d.id === todayDow) b.setAttribute('aria-current', 'date');
    b.addEventListener('click', () => selectDay(d.id));
    b.addEventListener('keydown', (e) => {
      const n = nextTabIndex(i, e.key, DAY_TABS.length);
      if (n === null) return;
      e.preventDefault();
      selectDay(DAY_TABS[n].id);
      (document.querySelectorAll('.daytabs button')[n] as HTMLElement | undefined)?.focus();
    });
    bar.append(b);
  });
  return bar;
}

/** Haftalık plan: Her gün, Pazartesi…Pazar, Aylık ve Tek seferlik grupları; satıra basınca düzenleme formu açılır. */
function renderWeeklyPlan(list: HTMLElement): void {
  const plan = groupWeekly(tasks, todayStr());
  const planRow = (t: Task, badge: string): HTMLElement => {
    const b = h('button', { type: 'button', class: 'plan', onclick: () => startEdit(t) },
      h('span', { class: 'ttime' }, t.time?.replace(':', '.') ?? ''), h('span', { class: 'ttitle' }, t.title), badge ? h('span', { class: 'badge' }, badge) : null);
    b.setAttribute('aria-label', `${t.title}${t.time ? `, ${t.time}` : ''} vazifesini düzenle`);
    return h('div', { class: 'trow' }, b, iconButton(Trash2, `${t.title} vazifesini kaldır`, () => removeTask(t)));
  };
  const group = (title: string, items: Task[], badge: (t: Task) => string, note?: string): void => {
    list.append(h('h3', { class: 'band' }, h('span', {}, note ? `${title} (${note})` : title), h('span', { class: 'band-count' }, String(items.length))));
    if (items.length === 0) list.append(h('div', { class: 'empty' }, '—'));
    for (const t of items) list.append(planRow(t, badge(t)));
  };
  const hasWeekdays = plan.daily.some((t) => t.repeat.kind === 'weekdays');
  group('Her gün', plan.daily, (t) => capitalize(repeatLabel(t.repeat)), hasWeekdays ? 'hafta içi olanlar işaretli' : undefined);
  for (const d of plan.days) group(dayName(d.dow), d.tasks, () => 'Haftalık');
  group('Aylık', plan.monthly, (t) => `Her ay ${Number(t.date.slice(8, 10))}. gün`);
  group('Tek seferlik', plan.once, (t) => shortDate(t.date));
}

/* ---------- Yazarak ekleme ---------- */
const relDay = (d: string): string => { const n = daysLeft(d, todayStr()); return n === 0 ? 'Bugün' : n === 1 ? 'Yarın' : shortDate(d); };
function describeParse(p: QuickParse, fallback?: string): string {
  const date = p.date ?? fallback;
  return [p.repeat ? capitalize(repeatLabel(p.repeat)) : date ? relDay(date) : '', p.time ? p.time.replace(':', '.') + (p.endTime ? `-${p.endTime.replace(':', '.')}` : '') : '',
    p.deadline ? 'son teslim' : '', p.important ? 'önemli' : ''].filter(Boolean).join(', ');
}
let quickText = '';
/** Tek satır: yaz, Enter'a bas. Gün, saat, tekrar ve teslim yazıdan anlaşılır. */
function quickAdd(date: string): HTMLElement {
  const input = fk(h('input', { type: 'text', value: quickText, placeholder: 'Örn. yarın 14.00 fizik ödevi teslim', maxLength: 160, enterKeyHint: 'done' }), 'quick');
  input.setAttribute('aria-label', 'Vazife ekle');
  const hint = h('p', { class: 'meta quick-hint', role: 'status' });
  const show = (): void => { hint.textContent = quickText.trim() ? describeParse(quickParse(quickText, todayStr()), date) : ''; };
  const add = (): void => {
    if (!quickText.trim()) { input.focus(); return; }
    const p = quickParse(quickText, todayStr());
    const task: Task = {
      id: crypto.randomUUID(), title: p.title.slice(0, 120), date: p.date ?? date, time: p.time, endTime: p.endTime, repeat: p.repeat ?? { kind: 'none' },
      remind: p.time ? [...DEFAULT_REMIND] : [], deadline: p.deadline, important: p.important, done: {},
    };
    quickText = '';
    void commitTasks([...tasks, task]);
    showUndo(`Eklendi: ${task.title} (${describeParse(p, date)})`, () => void commitTasks(tasks.filter((t) => t.id !== task.id)));
  };
  input.addEventListener('input', () => { quickText = input.value; show(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  show();
  return h('div', { class: 'quick' }, h('div', { class: 'quick-row' }, input, h('button', { type: 'button', class: 'btn', onclick: add }, icon(Plus), 'Ekle')), hint);
}

/* ---------- Takvim ---------- */
let listMode: 'days' | 'calendar' = localStorage.getItem('seyit-liste') === 'calendar' ? 'calendar' : 'days';
let calDate = toDateStr(new Date()), calMonth = calDate.slice(0, 7);
function modeSwitch(): HTMLElement {
  const bar = h('div', { class: 'chips mode', role: 'group' }, ...([['days', 'Gün gün'], ['calendar', 'Takvim']] as const).map(([id, label]) => {
    const b = fk(h('button', { type: 'button', class: 'chip', onclick: () => { listMode = id; localStorage.setItem('seyit-liste', id); render(); } }, label), `mode:${id}`);
    b.setAttribute('aria-pressed', String(listMode === id));
    return b;
  }));
  bar.setAttribute('aria-label', 'Görünüm');
  return bar;
}
function calendarSection(): Node[] {
  const holyOn = (d: string): string | undefined => { const x = holyDay(new Date(`${d}T12:00:00`)); return x && x.kind !== 'cuma' ? x.name : undefined; };
  const specialsOn = (d: string): string[] => specialDays.filter((s) => fallsOn(s, d)).map((s) => s.name);
  const list = tasksForDate(tasks, calDate), names = [holyOn(calDate), ...specialsOn(calDate)].filter((x): x is string => !!x);
  const chosen = new Date(`${calDate}T12:00:00`);
  return [
    renderCalendar({
      month: calMonth, selected: calDate, today: todayStr(), hijri: hijriDateString,
      marks: (d) => { const day = tasksForDate(tasks, d); return { tasks: day.length, done: day.filter((t) => isDone(t, d)).length, deadline: day.some((t) => t.deadline && !isDone(t, d)), special: specialsOn(d), holy: holyOn(d) }; },
      select: (d) => { calDate = d; calMonth = d.slice(0, 7); render(); },
      go: (m) => { calMonth = m; render(); },
    }),
    h('h2', {}, chosen.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' }), h('span', { class: 'count' }, hijriDateString(chosen))),
    ...(names.length ? [h('p', { class: 'day-names' }, names.join(', '))] : []),
    quickAdd(calDate),
    h('div', { class: 'card list' }, ...bandedList(list, calDate, 'Bu gün boş.')),
  ];
}

/** Vazifeler sekmesinin başındaki son teslim hatırlatıcıları (masaüstü ve telefonda aynı). */
function deadlineCard(): Node[] {
  const today = todayStr(), list = pendingDeadlines(tasks);
  return [h('h2', {}, 'Son teslimler'),
    h('div', { class: 'card' }, ...(list.length ? list.map(t => {
      const n = daysLeft(t.date, today);
      return h('div', { class: n < 0 ? 'trow late' : 'trow' },
        h('div', { class: 'tbody' }, h('div', { class: 'ttitle' }, t.title),
          h('div', { class: n < 0 ? 'overdue' : 'meta' }, `${shortDate(t.date)}, ${deadlineLabel(n)}`)));
    }) : [h('div', { class: 'empty' }, 'Son teslim yok; vazife eklerken “Son teslim”i işaretleyiniz.')]))];
}

function renderTasks(openDetails = false): void {
  const title = fk(h('input', { type: 'text', value: draft.title, placeholder: 'Yeni vazife yazınız', maxLength: 120 }), 'qa:title');
  title.setAttribute('aria-label', 'Vazife başlığı');
  const parsedHint = h('p', { class: 'meta quick-hint', role: 'status' });
  const showParsed = (): void => { parsedHint.textContent = editingId || !draft.title.trim() ? '' : describeParse(quickParse(draft.title, todayStr())); };
  title.addEventListener('input', () => { draft.title = title.value; showParsed(); });
  showParsed();
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); actions.el.querySelector('button')?.click(); } });

  const time = h('input', { type: 'time', value: draft.time, class: 'qa-time' });
  time.setAttribute('aria-label', 'Vakit (isteğe bağlı)');
  time.title = 'Vakit (isteğe bağlı)';
  time.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); actions.el.querySelector('button')?.click(); } });

  const date = h('input', { type: 'date', value: draft.date });
  date.addEventListener('change', () => { draft.date = date.value; syncUntil(); });

  const endTimeInput = h('input', { type: 'time', value: draft.endTime });
  const endTimeErr = h('span', { id: 'qa-end-err', class: 'field-err', role: 'alert', hidden: true }, 'Bitiş, başlangıçtan sonra olmalı.');
  endTimeInput.setAttribute('aria-describedby', endTimeErr.id);
  endTimeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); actions.el.querySelector('button')?.click(); } });
  const endField = field('Bitiş', endTimeInput);
  endField.append(endTimeErr);

  const repeat = h('select', {});
  for (const [v, l] of [['none', 'Yok'], ['daily', 'Her gün'], ['weekdays', 'Hafta içi'], ['weekly', 'Haftalık'], ['monthly', 'Her ay']] as const) {
    repeat.append(h('option', { value: v, textContent: l, selected: draft.repeatKind === v }));
  }
  const daysBox = h('div', { class: 'checks' });
  const daysWrap = h('div', { class: 'field wide' }, daysBox);
  const syncDays = (): void => { daysWrap.hidden = draft.repeatKind !== 'weekly'; };
  for (const d of [1, 2, 3, 4, 5, 6, 0]) {
    const cb = h('input', { type: 'checkbox', checked: draft.days.includes(d) });
    cb.addEventListener('change', () => { draft.days = cb.checked ? [...draft.days, d] : draft.days.filter((x) => x !== d); });
    daysBox.append(h('label', { class: 'check' }, cb, dayName(d)));
  }
  repeat.addEventListener('change', () => { draft.repeatKind = repeat.value as Repeat['kind']; syncDays(); deadlineBox.hidden = draft.repeatKind !== 'none'; syncUntil(); });
  syncDays();

  const untilInput = h('input', { type: 'date', value: draft.until });
  const untilErr = h('span', { id: 'qa-until-err', class: 'field-err', role: 'alert', hidden: true }, 'Bitiş günü, başlangıçtan önce olamaz.');
  untilInput.setAttribute('aria-describedby', untilErr.id);
  const untilField = field('Bitiş günü (isteğe bağlı)', untilInput);
  untilField.append(untilErr);
  const syncUntil = (): void => {
    untilField.hidden = draft.repeatKind === 'none';
    untilErr.hidden = !untilInvalid();
    untilInput.setAttribute('aria-invalid', String(untilInvalid()));
  };
  for (const ev of ['input', 'change']) untilInput.addEventListener(ev, () => { draft.until = untilInput.value; syncUntil(); });
  syncUntil();

  const catListId = 'task-categories';
  const categories = [...new Set([
    ...listAreas(tasks, areas).filter((a) => a.state === 'on').map((a) => a.name),
    ...Object.keys(DEFAULT_GOALS).filter((g) => stateOf(areas, g) === 'on' && !goalClosed(g)),
  ])].sort((a, b) => a.localeCompare(b, 'tr'));
  const catList = h('datalist', { id: catListId }, ...categories.map((c) => h('option', { value: c })));
  const categoryInput = h('input', { type: 'text', value: draft.category, maxLength: 40, placeholder: 'İsteğe bağlı' });
  categoryInput.setAttribute('list', catListId);
  const categoryErr = h('span', { id: 'qa-cat-err', class: 'field-err', role: 'alert', hidden: true });
  categoryInput.setAttribute('aria-describedby', categoryErr.id);
  const syncCategory = (): void => {
    const bad = areaClosed();
    categoryErr.hidden = !bad;
    categoryErr.textContent = bad ? `“${draftCategory()}” kapalı. Önce Tercihler’den açınız.` : '';
    categoryInput.setAttribute('aria-invalid', String(bad));
  };
  categoryInput.addEventListener('input', () => { draft.category = categoryInput.value; syncCategory(); });
  const categoryField = field('Alan', categoryInput);
  categoryField.append(catList, categoryErr);
  syncCategory();

  const noteInput = h('textarea', { value: draft.note, maxLength: 500, placeholder: 'İsteğe bağlı' });
  noteInput.addEventListener('input', () => { draft.note = noteInput.value; });

  const remindBox = h('div', { class: 'checks' });
  for (const [o, l] of [[30, '30 dk. önce'], [10, '10 dk. önce'], [0, 'Saatinde']] as const) {
    const cb = h('input', { type: 'checkbox', checked: draft.remind.includes(o) });
    cb.addEventListener('change', () => { draft.remind = cb.checked ? [...draft.remind, o] : draft.remind.filter((x) => x !== o); });
    remindBox.append(h('label', { class: 'check' }, cb, l));
  }

  const actSel = h('select', {});
  for (const c of ACT_CHOICES) actSel.append(h('option', { value: c.id, textContent: c.label, selected: draft.act === c.id }));
  actSel.addEventListener('change', () => { draft.act = actSel.value as typeof draft.act; });

  const deadlineBox = checkRow('Son teslim', draft.deadline, v => { draft.deadline = v; });
  deadlineBox.hidden = draft.repeatKind !== 'none';
  const details = h('details', { open: openDetails, class: 'qa-more' },
    h('summary', {}, 'Gün, tekrar, ihtar'),
    h('div', { class: 'grid' },
      field('Gün', date), endField,
      field('Tekrar', repeat), categoryField,
      deadlineBox, untilField, daysWrap,
      field('Not', noteInput, true),
      h('div', { class: 'field wide' }, 'İhtar (vakit girilirse)', remindBox),
      field('Seyit ne yapsın?', actSel, true)));

  const syncEndErr = (): void => {
    const bad = endTimeInvalid();
    endTimeErr.hidden = !bad;
    endTimeInput.setAttribute('aria-invalid', String(bad));
    if (bad) details.open = true;
  };
  const onTime = (): void => { draft.time = time.value; syncEndErr(); };
  const onEndTime = (): void => { draft.endTime = endTimeInput.value; syncEndErr(); };
  time.addEventListener('input', onTime);
  time.addEventListener('change', onTime);
  endTimeInput.addEventListener('input', onEndTime);
  endTimeInput.addEventListener('change', onEndTime);
  syncEndErr();

  const actions = saveRow('task', () => Object.keys(draftPatch(taskBaseline, draft)).length > 0, submitTask, () => {
    editingId = null; draft = draftForTab(dayTab); taskBaseline = structuredClone(draft); renderTasks();
  }, () => !!draft.title.trim() && isValidDateStr(draft.date) && !endTimeInvalid() && !untilInvalid() && !areaClosed());

  const list = h('div', { class: 'card list' });
  list.id = 'daypanel';
  list.setAttribute('role', 'tabpanel');
  if (dayTab === 'week') {
    renderWeeklyPlan(list);
  } else {
    // "Bugün" ve hafta günü sekmeleri yalnız o günün vazifelerini gösterir (vakit bantlarında; yapılanlar bant sonunda, soluk).
    const dayDate = dayTab === 'all' ? todayStr() : dateForWeekday(todayStr(), dayTab);
    list.append(...bandedList(tasksForDate(tasks, dayDate), dayDate, dayTab === 'all' ? 'Bugün defter boş; vakit sizindir, maşallah!' : 'Bu güne yazılmış vazife yok.'));
  }

  const qa = h('div', { class: `card qa${editingId ? ' editing' : ''}` },
    editingId ? h('div', { class: 'meta' }, 'Vazifeyi düzenledikten sonra kaydediniz.') : null,
    h('div', { class: 'add' }, title, time), parsedHint, details, actions.el);
  qa.addEventListener('input', () => actions.refresh());
  qa.addEventListener('change', () => actions.refresh());

  view.replaceChildren(
    h('div', { class: 'cols' },
      h('div', { class: 'col' }, ...(listMode === 'calendar' && !editingId ? [modeSwitch(), ...calendarSection()] : [qa, modeSwitch(), dayTabs(), list, ...deadlineCard()])),
      h('div', { class: 'col' }, ...specialSection())),
  );
  if (!openDetails && !platform.mobile && listMode === 'days') title.focus(); // telefonda klavye kendiliğinden açılmasın
}

/* ---------- Defter: kodu yalnız sekme açılınca yüklenir ---------- */
let searchText = '';
let defterView: typeof import('./defterView') | null = null;
function commitDefter(patch: DefterPatch): void {
  defter = patchDefter(defter, patch);
  render();
  void editDefter(patch);
}
function renderDefterTab(): void {
  if (!defterView) {
    view.replaceChildren(h('div', { class: 'empty' }, 'Defter açılıyor…'));
    void import('./defterView').then((m) => { defterView = m; if (tab === 'defter') render(); })
      .catch(() => { if (tab === 'defter') view.replaceChildren(h('div', { class: 'empty' }, 'Defter açılamadı. Bağlantınızı kontrol edip sekmeye yeniden dokununuz.')); });
    return;
  }
  view.replaceChildren(...defterView.renderDefter({
    data: defter, today: todayStr(), commit: commitDefter, render, undo: showUndo,
    toTask: (title) => { editingId = null; draft = { ...emptyDraft(), title }; taskBaseline = emptyDraft(); dayTab = 'all'; selectTab('tasks'); },
  }));
}

/* ---------- Odak: cep saati ---------- */
const SVG_NS = 'http://www.w3.org/2000/svg';
function sv<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, ...kids: Array<SVGElement | string>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const k of kids) el.append(k);
  return el;
}
const OTTOMAN_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const ottoman = (n: number): string => String(n).replace(/\d/g, (d) => OTTOMAN_DIGITS[Number(d)]);
const CX = 100;
const CY = 132;

let watchTimer: number | undefined;
let watchParts: { arc: SVGCircleElement; hand: SVGLineElement; read: HTMLElement } | null = null;

/** Cep saati: altın kasa, taç halkası, Osmanlı rakamlı kadran; kalan süre yay ve ibreyle. */
function pocketWatch(read: HTMLElement): SVGSVGElement {
  const svg = sv('svg', { viewBox: '0 0 200 232', class: 'watch', 'aria-hidden': 'true' });
  svg.append(
    sv('circle', { cx: CX, cy: 20, r: 13, fill: 'none', stroke: '#8a6516', 'stroke-width': 5 }),
    sv('circle', { cx: CX, cy: 20, r: 13, fill: 'none', stroke: '#e3c675', 'stroke-width': 1.5 }),
    sv('rect', { x: 90, y: 30, width: 20, height: 14, rx: 4, fill: '#b8892b', stroke: '#7a5a18' }),
    sv('circle', { cx: CX, cy: CY, r: 90, fill: '#b8892b', stroke: '#7a5a18', 'stroke-width': 2 }),
    sv('circle', { cx: CX, cy: CY, r: 83, fill: 'none', stroke: '#e3c675', 'stroke-width': 2, 'stroke-dasharray': '2 3' }),
    sv('circle', { cx: CX, cy: CY, r: 78, fill: '#fbf5e6', stroke: '#7a5a18' }),
  );
  for (let i = 0; i < 60; i++) {
    const a = (i * Math.PI) / 30;
    const r1 = i % 5 === 0 ? 68 : 72;
    svg.append(sv('line', {
      x1: (CX + r1 * Math.sin(a)).toFixed(1), y1: (CY - r1 * Math.cos(a)).toFixed(1),
      x2: (CX + 75 * Math.sin(a)).toFixed(1), y2: (CY - 75 * Math.cos(a)).toFixed(1),
      stroke: '#1f2a44', 'stroke-width': i % 5 === 0 ? 1.6 : 0.6,
    }));
  }
  for (let n = 1; n <= 12; n++) {
    const a = (n * Math.PI) / 6;
    svg.append(sv('text', { x: (CX + 57 * Math.sin(a)).toFixed(1), y: (CY - 57 * Math.cos(a) + 5).toFixed(1), 'text-anchor': 'middle', class: 'numeral' }, ottoman(n)));
  }
  // Kadranın göbeğinde sekiz köşeli yıldız
  svg.append(sv('path', { d: 'M131 132L121.92 141.08L121.92 153.92L109.08 153.92L100 163L90.92 153.92L78.08 153.92L78.08 141.08L69 132L78.08 122.92L78.08 110.08L90.92 110.08L100 101L109.08 110.08L121.92 110.08L121.92 122.92Z', fill: 'none', stroke: '#b8892b', 'stroke-width': 1.2, opacity: 0.55 }));
  const arc = sv('circle', {
    cx: CX, cy: CY, r: 38, fill: 'none', class: 'arc', 'stroke-width': 7, pathLength: 100, 'stroke-dasharray': '0 100',
    transform: `rotate(-90 ${CX} ${CY})`, 'stroke-linecap': 'round',
  });
  const hand = sv('line', { x1: CX, y1: CY + 10, x2: CX, y2: CY - 62, stroke: '#1f2a44', 'stroke-width': 2.6, 'stroke-linecap': 'round' });
  svg.append(
    sv('circle', { cx: CX, cy: CY, r: 38, fill: 'none', stroke: '#eadcb8', 'stroke-width': 7 }),
    arc, hand,
    sv('circle', { cx: CX, cy: CY, r: 5, fill: '#b8892b', stroke: '#7a5a18' }),
  );
  watchParts = { arc, hand, read };
  return svg;
}

const mmss = (ms: number): string => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

/** Yalnız ibre, yay ve sayaç metnini günceller (tüm görünümü yeniden çizmez). */
function updateWatch(): void {
  if (!watchParts || !watchParts.read.isConnected) return;
  const cfg = focusConfig(settings);
  const total = focusState ? focusState.durMs : cfg.focusMin * 60_000;
  const left = focusState ? remainingMs(focusState, Date.now()) : total;
  const frac = total > 0 ? Math.min(1, Math.max(0, left / total)) : 0;
  watchParts.arc.setAttribute('stroke-dasharray', `${(frac * 100).toFixed(2)} 100`);
  watchParts.hand.setAttribute('transform', `rotate(${((1 - frac) * 360).toFixed(1)} ${CX} ${CY})`);
  watchParts.read.textContent = mmss(left);
}

/** Saniyelik güncelleme: yalnız Odak sekmesi görünürken ve sayaç çalışırken; rAF yok. */
function scheduleWatch(): void {
  window.clearTimeout(watchTimer);
  watchTimer = undefined;
  if (tab !== 'focus' || document.hidden || !focusState || focusState.pausedLeft !== null) return;
  watchTimer = window.setTimeout(() => {
    updateWatch();
    scheduleWatch();
  }, 1000 - (Date.now() % 1000) + 15);
}

/** Telefonda maskot yok: odağı panel yürütür (ayrı defter). Bilgisayarda komut maskota gider. */
const phoneFocus = platform.mobile ? createLocalFocus({
  now: () => Date.now(),
  cfg: () => focusConfig(settings),
  load: getFocusSession,
  save: async (s, minutes) => {
    if (minutes >= 1) await setFocusLogPhone(addFocusLog(await getFocusLogPhone(), todayStr(), minutes));
    await setFocusSession(s);
    await logFocusTask(minutes, todayStr(), s === null);
    [focusState, focusLog, focusTask] = await Promise.all([getFocusSession(), getFocusLogAll(), getFocusTask()]);
    render();
  },
  notify: (text) => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') void navigator.serviceWorker?.ready.then((r) => r.showNotification('Seyit', { body: text, icon: './icon-192.png', tag: 'seyit-odak' })).catch(() => undefined); // Android'de new Notification() çalışmaz
    else if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  },
}) : null;
const focusCmd = (cmd: FocusCmd): void => {
  if (!phoneFocus) { void emit(FOCUS_CMD_EVENT, cmd); return; }
  if (cmd === 'start' && typeof Notification !== 'undefined' && Notification.permission === 'default') void Notification.requestPermission();
  void phoneFocus.command(cmd);
};
if (phoneFocus) {
  void phoneFocus.tick();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void phoneFocus.tick(); });
}

/** Odaklanılacak vazife: bugünün bitmemişlerinden seçilir; süre o vazifeye de yazılır. */
function focusPicker(): HTMLElement {
  const sel = fk(h('select', {}), 'focus:task');
  sel.append(h('option', { value: '', textContent: 'Vazife seçmeden' }));
  const open = tasksForDate(tasks, todayStr()).filter((t) => !isDone(t, todayStr()));
  const items = focusTask && !open.some((t) => t.id === focusTask!.id) ? [focusTask, ...open] : open;
  for (const t of items) sel.append(h('option', { value: t.id, textContent: t.title, selected: t.id === focusTask?.id }));
  sel.addEventListener('change', () => { const t = items.find((x) => x.id === sel.value); focusTask = t ? { id: t.id, title: t.title } : null; void setFocusTask(focusTask); });
  return h('label', { class: 'field focus-task' }, 'Üzerinde çalışılan', sel);
}
function focusRows(from: string): Node[] {
  return [...focusByTask(defter, from)].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, min]) =>
    h('div', { class: 'row' }, h('span', { class: 'grow' }, tasks.find((t) => t.id === id)?.title ?? 'Kaldırılmış vazife'), h('span', {}, formatFocus(min))));
}

function renderFocus(): void {
  const cfg = focusConfig(settings);
  const read = h('div', { class: 'watch-read' });
  read.setAttribute('role', 'timer');
  read.setAttribute('aria-live', 'off');
  const svg = pocketWatch(read);
  const s = focusState;
  const phaseText = !s ? `Hazır: ${cfg.focusMin} dk. odak` : s.pausedLeft !== null ? 'Duraklatıldı' : s.phase === 'focus' ? `Odak · ${s.cycle + 1}. devir` : 'Mola · soluklanınız';
  const btn = (label: string, ic: IconNode, cmd: FocusCmd, ghost = false): HTMLButtonElement =>
    fk(h('button', { type: 'button', class: `btn${ghost ? ' ghost' : ''}`, onclick: () => focusCmd(cmd) }, icon(ic), label), `focus:${cmd}`);
  const controls = h('div', { class: 'watch-ctrl' },
    ...(!s ? [btn('Başla', Play, 'start')] : [
      s.pausedLeft !== null ? btn('Devam', Play, 'resume') : btn('Duraklat', Pause, 'pause'),
      btn('Bitir', Square, 'stop', true),
    ]));

  const focusDraft = settingDraft('focus');
  const actions = settingsSave('focus');
  const setMin = (k: keyof FocusConfig) => (v: number): void => { focusDraft.value[k] = v; actions.refresh(); };
  const chips = h('div', { class: 'chips', role: 'group' });
  chips.setAttribute('aria-label', 'Hazır odak süreleri');
  for (const m of FOCUS_PRESETS) {
    const c = fk(h('button', { type: 'button', class: 'chip', onclick: () => { numberDrafts.delete('focus:Odak (dk.)'); focusDraft.value.focusMin = m; focusDraft.base.focusMin = m; void commitSettings({ ...settings, focusMin: m }); } }, `${m} dk.`), `chip:${m}`);
    c.setAttribute('aria-pressed', String(cfg.focusMin === m));
    chips.append(c);
  }
  const minField = (label: string, k: keyof FocusConfig): HTMLElement => {
    const [lo, hi] = FOCUS_LIMITS[k];
    return field(label, numInput(focusDraft.value[k], lo, hi, 1, setMin(k)));
  };

  const today = todayStr();
  const st = focusStats(focusLog, today, weekStart(today));
  const max = Math.max(60, ...st.bars);
  const todayIdx = (new Date().getDay() + 6) % 7;
  const dayLabel = (i: number): string => DAY_TABS[i + 1].label;
  const bars = h('div', { class: 'bars', role: 'img' });
  bars.setAttribute('aria-label', `Bu haftanın odak süreleri: ${st.bars.map((m, i) => `${dayLabel(i)} ${formatFocus(m)}`).join(', ')}`);
  st.bars.forEach((m, i) => {
    const fill = h('span', { class: 'fill' });
    fill.style.height = `${Math.round((m / max) * 100)}%`;
    bars.append(h('div', { class: `bar${i === todayIdx ? ' today' : ''}`, title: `${dayLabel(i)}: ${formatFocus(m)}` },
      h('span', { class: 'track' }, fill), h('span', { class: 'lbl' }, dayLabel(i))));
  });

  view.replaceChildren(
    h('div', { class: 'cols' },
      h('div', { class: 'col' },
        h('h2', {}, 'Cep saati'),
        h('div', { class: `card watch-card${s?.phase === 'rest' ? ' rest' : ''}` },
          svg, read, h('div', { class: 'watch-phase' }, phaseText), focusPicker(), controls,
          h('div', { class: 'meta' }, platform.mobile ? 'Telefonda da odaklanabilirsiniz; bilgisayardaki odaklarla birlikte sayılır.' : 'Seyit de sizinle mesaiye durur; sağ tık menüsündeki odak sayacıyla aynıdır.'))),
      h('div', { class: 'col' },
        h('h2', {}, 'Odak defteri'),
        h('div', { class: 'card karne' },
          h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Bugün odaklandığınız'), h('strong', {}, formatFocus(st.today))),
          h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Bu hafta'), h('strong', {}, formatFocus(st.week))),
          h('div', { class: 'row' }, icon(Flame), h('span', { class: 'grow' }, st.streak > 0 ? `${st.streak} gündür aralıksız` : 'Seri henüz başlamadı; bugün bir devir yeter.')),
          bars, ...focusRows(weekStart(today))),
        h('h2', {}, 'Süreler'),
        h('div', { class: 'card pad' }, chips, h('div', { class: 'grid' },
          minField('Odak (dk.)', 'focusMin'), minField('Mola (dk.)', 'breakMin'), minField('Uzun mola (dk., 4 devirde bir)', 'longBreakMin')), actions.el))),
  );
  updateWatch();
  scheduleWatch(); // saat her çizimde (başlat/duraklat/devam) yeniden kurulur; eskiden yalnız görünürlük değişince başlıyordu
}

/* ---------- Alanlar ve bölümler (Ayarlar) ---------- */
const AREA_STATES: Array<{ id: AreaState; label: string }> = [{ id: 'on', label: 'Açık' }, { id: 'paused', label: 'Ara ver' }, { id: 'done', label: 'Bitti' }];
const SECTION_LABELS: Record<Section, string> = { prayers: 'Namaz', defter: 'Defter', focus: 'Odak', water: 'Su', evening: 'Günün muhasebesi', karne: 'Haftanın karnesi ve hedefler' };
const areaDrafts: Record<string, string> = {};
let areaNew = '', areaError: { key: string; text: string } | null = null;

const hidden = (s: Section): boolean => isHidden(areas, s);
const visibleTabs = (): typeof TABS => TABS.filter((t) => !((t.id === 'prayers' || t.id === 'defter' || t.id === 'focus') && hidden(t.id)));

/** Hazır hedefin bütün alanları kapalıysa hedef de gösterilmez. */
function goalClosed(goal: string): boolean {
  const own = listAreas(tasks, areas).filter((a) => standardGoal(a.name) === goal);
  return own.length > 0 && own.every((a) => a.state !== 'on');
}

async function commitAreas(next: Areas): Promise<void> {
  await commitAreaPatch(diffAreas(areas, next));
}
async function commitAreaPatch(patch: AreasPatch): Promise<void> {
  areas = patchAreas(areas, patch);
  render();
  await editAreas(patch);
}

/** Alan değişikliğini kaydeder; "Geri al" yalnız bu değişikliğin dokunduğu kayıtları eski hâline döndürür. */
async function changeAreas(next: { tasks?: Task[]; areas: Areas; goals?: Record<string, number> }, message: string): Promise<void> {
  const patch = diffAreas(areas, next.areas), undoPatch = diffAreas(next.areas, areas);
  const before = new Map(tasks.map((t) => [t.id, t]));
  const changed = new Map((next.tasks ?? []).filter((t) => before.get(t.id) !== t).map((t) => [t.id, t]));
  const oldGoals = goalTargets(settings.weeklyGoals) as Record<string, number>;
  const goalKeys = Object.keys(next.goals ?? {}).filter((k) => next.goals![k] !== oldGoals[k]);
  const commitGoals = async (from: Record<string, number>, goalKeys: string[]): Promise<void> => {
    if (goalKeys.length) await commitSettings({ ...settings, weeklyGoals: { ...goalTargets(settings.weeklyGoals), ...Object.fromEntries(goalKeys.map((k) => [k, from[k]])) } });
  };
  areas = next.areas;
  if (changed.size) await commitTasks(next.tasks!);
  await commitGoals(next.goals ?? {}, goalKeys);
  await commitAreaPatch(patch);
  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
  showUndo(message, () => void (async () => {
    // Bu arada yeniden değiştirilen kayıtlara dokunulmaz
    const back = Object.fromEntries(Object.entries(undoPatch).filter(([k]) => same(areas[k], next.areas[k])));
    const nowGoals = goalTargets(settings.weeklyGoals) as Record<string, number>;
    areas = patchAreas(areas, back);
    if (changed.size) await commitTasks(tasks.map((t) => {
      const was = before.get(t.id), did = changed.get(t.id);
      if (!was || !did) return t;
      const back = { ...t };
      if (!same(was.off, did.off) && same(t.off, did.off)) { if (was.off) back.off = was.off; else delete back.off; }
      if (was.category !== did.category && t.category === did.category) back.category = was.category;
      return back;
    }));
    await commitGoals(oldGoals, goalKeys.filter((k) => nowGoals[k] === next.goals![k]));
    await commitAreaPatch(back);
  })());
}

function areaErr(key: string): HTMLElement | null {
  return areaError?.key === key ? h('span', { class: 'field-err', role: 'alert' }, areaError.text) : null;
}
const areaFail = (key: string, reason: 'empty' | 'exists'): void => {
  areaError = { key, text: reason === 'empty' ? 'Bir ad yazınız.' : 'Bu adda bir alan zaten var.' };
  render();
};

function areaRow(a: AreaRow): HTMLElement {
  const today = todayStr();
  const live = tasks.filter((t) => !t.deleted && areaOf(t) === a.name && !isEnded(t, today)).length;
  const label = AREA_STATES.find((s) => s.id === a.state)!.label;
  const chips = h('div', { class: 'chips', role: 'group' }, ...AREA_STATES.map((s) => {
    const chip = fk(h('button', { type: 'button', class: 'chip', onclick: () => {
      if (s.id === a.state) return;
      const said = { on: 'yeniden açıldı', paused: 'alanına ara verildi', done: 'bitti olarak kapatıldı' }[s.id];
      void changeAreas(setAreaState(tasks, areas, a.name, s.id, todayStr()), `“${a.name}” ${said}.`);
    } }, s.label), `area:${a.name}:${s.id}`);
    chip.setAttribute('aria-pressed', String(a.state === s.id));
    return chip;
  }));
  chips.setAttribute('aria-label', `${a.name} durumu`);

  const errKey = `name:${a.name}`;
  const name = fk(h('input', { type: 'text', value: areaDrafts[a.name] ?? a.name, maxLength: AREA_NAME_MAX }), `area:${a.name}:name`);
  name.setAttribute('aria-label', `${a.name} alanının adı`);
  name.addEventListener('input', () => { areaDrafts[a.name] = name.value; });
  const rename = (): void => {
    const to = name.value.trim();
    const res = renameArea(tasks, areas, goalTargets(settings.weeklyGoals), a.name, to);
    if (typeof res === 'string') return areaFail(errKey, res);
    areaError = null;
    delete areaDrafts[a.name];
    if (to === a.name) return render();
    foldOpen[`area:${to}`] = true;
    if (draft.category === a.name) draft.category = to;
    if (taskBaseline.category === a.name) taskBaseline.category = to;
    void changeAreas(res, `“${a.name}” artık “${to}”.`);
  };
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); rename(); } });

  // Hazır hedefi olan alanlar "Haftalık hedefler" kartından ayarlanır
  const ownGoal = !standardGoal(a.name) || ownGoalOf(areas, a.name) !== undefined;
  const goal = fk(numInput(areaGoal(areas, goalTargets(settings.weeklyGoals), a.name), 0, 10080, 1, () => undefined), `area:${a.name}:goal`);
  goal.addEventListener('change', () => { if (goal.validity.valid) void commitAreas(setAreaGoal(areas, a.name, Math.round(Number(goal.value)))); });

  const key = `area:${a.name}`;
  const el = h('details', { class: 'area', open: !!foldOpen[key] },
    h('summary', {}, h('span', { class: 'grow' }, a.name), h('span', { class: 'meta' }, `${live} vazife${a.state === 'on' ? '' : `, ${label.toLocaleLowerCase('tr')}`}`)),
    chips,
    h('div', {}, h('div', { class: 'step-add' }, name, h('button', { type: 'button', class: 'btn small ghost', onclick: rename }, 'Adını değiştir')), areaErr(errKey)),
    ownGoal ? field('Haftalık hedef (dk.)', goal) : null,
    a.count === 0 ? h('div', {}, h('button', { type: 'button', class: 'btn small ghost', onclick: () => void changeAreas({ areas: removeArea(areas, a.name) }, `“${a.name}” kaldırıldı.`) }, icon(Trash2), 'Alanı kaldır')) : null);
  el.addEventListener('toggle', () => { if (el.isConnected) foldOpen[key] = el.open; });
  return el;
}

function areasCard(): HTMLElement[] {
  const all = listAreas(tasks, areas);
  const live = all.filter((a) => a.state !== 'done'), done = all.filter((a) => a.state === 'done');
  const input = fk(h('input', { type: 'text', value: areaNew, placeholder: 'Yeni alan (ör. Ehliyet)', maxLength: AREA_NAME_MAX }), 'area-new');
  input.setAttribute('aria-label', 'Yeni alan adı');
  input.addEventListener('input', () => { areaNew = input.value; });
  const add = (): void => {
    const res = addArea(tasks, areas, areaNew);
    if (typeof res === 'string') return areaFail('new', res);
    areaError = null;
    areaNew = '';
    void commitAreas(res);
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  return [
    h('h2', {}, 'Alanlar'),
    h('div', { class: 'card pad' },
      h('p', { class: 'meta' }, '“Ara ver” ve “Bitti” alanın vazifelerini, ihtarlarını ve hedefini durdurur. Geçmiş silinmez; istediğiniz zaman yeniden açabilirsiniz.'),
      ...live.map(areaRow),
      done.length ? fold('areas-done', `Bitenler (${done.length})`, ...done.map(areaRow)) : null,
      h('div', { class: 'area-add' }, h('div', { class: 'step-add' }, input, h('button', { type: 'button', class: 'btn small ghost', onclick: add }, icon(Plus), 'Ekle')), areaErr('new'))),
    h('h2', {}, 'Görünen bölümler'),
    h('div', { class: 'card pad' },
      ...SECTIONS.map((s) => checkRow(SECTION_LABELS[s], !hidden(s), (v) => void commitAreas(setHidden(areas, s, !v)))),
      h('p', { class: 'meta' }, 'Kapattığınız bölüm iki cihazda da gizlenir, kayıtları durur. Suyu kapatınca su hatırlatması da susar. Namaz bildirimlerinin kendi ayarı vardır, burada değişmez.')),
  ];
}

/* ---------- Ayarlar ---------- */
/** Varsayılan haftalık programı yeniden yükler: önceki program görevleri değiştirilir, kullanıcının kendi vazifeleri kalır. */
async function reloadProgram(): Promise<void> {
  const items = (await import('../data/program.json')).default as ProgramItem[];
  const today = todayStr();
  const old = tasks.filter((t) => t.source === 'program' && !t.deleted);
  const moved = new Set<string>();
  const fresh = programToTasks(items, today, () => crypto.randomUUID()).map((t) => {
    const was = old.find((o) => o.title === t.title && o.time === t.time && JSON.stringify(o.repeat) === JSON.stringify(t.repeat) && (o.done[today] || o.partial?.[today]));
    if (!was) return t;
    moved.add(was.id);
    return { ...t, done: was.done[today] ? { [today]: was.done[today] } : t.done, ...(was.partial?.[today] ? { partial: { [today]: was.partial[today] } } : {}) };
  });
  // Eski program dün bitmiş sayılır (yapılmayan günler de geçmişte kalır); bugünkü işaret yeni vazifeye geçer
  const kept = tasks.flatMap((t) => (t.source !== 'program' ? [t] : endBefore(t, today, moved.has(t.id)) ?? []));
  await commitTasks([...kept, ...applyAreas(fresh, areas, today)]);
}

function checkRow(label: string, checked: boolean, onChange: (v: boolean) => void): HTMLElement {
  const cb = h('input', { type: 'checkbox', checked });
  cb.addEventListener('change', () => onChange(cb.checked));
  return h('label', { class: 'check' }, cb, label);
}

function numInput(value: number, min: number, max: number, step: number, onChange: (v: number) => void): HTMLInputElement {
  const el = h('input', { type: 'number', value: String(value), min: String(min), max: String(max), step: String(step), required: true });
  el.inputMode = 'numeric';
  el.addEventListener('input', () => {
    const n = Math.round(Number(el.value));
    if (el.value !== '' && Number.isFinite(n) && n >= min && n <= max) onChange(Math.round(n / step) * step);
    el.setCustomValidity(Number.isFinite(n) && el.value !== '' && n >= min && n <= max ? '' : 'Lütfen geçerli bir sayı yazınız.');
  });
  return el;
}

function timeInput(value: string, onChange: (v: string) => void, allowEmpty = false): HTMLInputElement {
  const el = h('input', { type: 'time', value });
  el.addEventListener('input', () => { if (isValidTime(el.value) || (allowEmpty && !el.value)) onChange(el.value); });
  return el;
}

function renderSettings(): void {
  const place = settingDraft('place').value, personal = settingDraft('personal').value, prayer = settingDraft('prayer').value, general = settingDraft('general').value;
  const rows = Object.fromEntries(['place', 'personal', 'prayer', 'general', 'goals'].map(k => [k, settingsSave(k)]));
  const stage = <K extends keyof Settings>(group: string, k: K, v: Settings[K]): void => { settingDraft(group).value[k] = v; rows[group].refresh(); };
  const prov = h('select', {});
  prov.append(h('option', { value: '', textContent: 'Seçiniz…', selected: place.province === null }));
  for (const p of PROVINCES) prov.append(h('option', { value: p.id, textContent: `${p.id} ${p.name}`, selected: place.province === p.id }));
  prov.addEventListener('change', () => stage('place', 'province', prov.value || null));

  const district = h('input', { type: 'text', value: place.district, placeholder: 'İsteğe bağlı', maxLength: 60 });
  district.addEventListener('input', () => stage('place', 'district', district.value.trim()));

  const size = h('select', {});
  for (const [v, l] of [[80, 'Küçük (80)'], [120, 'Orta (120)'], [180, 'Büyük (180)']] as const) {
    size.append(h('option', { value: String(v), textContent: l, selected: general.mascotSize === v }));
  }
  size.addEventListener('change', () => stage('general', 'mascotSize', Number(size.value) as Settings['mascotSize']));

  const userName = h('input', { type: 'text', value: personal.userName, placeholder: 'İsteğe bağlı', maxLength: 30 });
  userName.addEventListener('input', () => stage('personal', 'userName', userName.value.trim()));
  const honorific = h('select', {});
  for (const v of HONORIFICS) honorific.append(h('option', { value: v, textContent: v || 'Yok', selected: personal.honorific === v }));
  honorific.addEventListener('change', () => stage('personal', 'honorific', honorific.value as Settings['honorific']));
  const theme = h('select', {});
  for (const v of ['light', 'dark', 'auto'] as const) theme.append(h('option', { value: v, textContent: THEME_LABELS[v], selected: readTheme() === v }));
  theme.addEventListener('change', () => { localStorage.setItem(THEME_KEY, theme.value); applyTheme(); });
  const ramadan = h('select', {});
  const RAMADAN_LABELS = { auto: 'Otomatik (hicri takvim)', on: 'Açık', off: 'Kapalı' } as const;
  for (const v of RAMADAN_MODES) ramadan.append(h('option', { value: v, textContent: RAMADAN_LABELS[v], selected: prayer.ramadanMode === v }));
  ramadan.addEventListener('change', () => stage('prayer', 'ramadanMode', ramadan.value as Settings['ramadanMode']));

  const set = <K extends keyof Settings>(k: K) => (v: Settings[K]): void => void commitSettings({ ...settings, [k]: v });

  let backupPicker: HTMLElement;
  if (backupList.length === 0) {
    backupPicker = h('div', { class: 'meta' }, 'Henüz yedek yok.');
  } else {
    const sel = fk(h('select', {}), 'backup:select');
    sel.setAttribute('aria-label', 'Yüklenecek yedek');
    for (const id of backupList) {
      sel.append(h('option', { value: id, textContent: backupLabel(id), selected: id === selectedBackup }));
    }
    sel.addEventListener('change', () => { selectedBackup = sel.value; });
    backupPicker = h('div', { class: 'backup-load' },
      sel,
      h('button', { type: 'button', class: 'btn ghost', onclick: () => void importBackup() }, 'Yükle'));
  }

  view.replaceChildren(
    h('div', { class: 'cols settings' },
      h('div', { class: 'col' },
        h('h2', {}, 'Memleket ve gün'),
        h('div', { class: 'card pad' },
          field('Memleket', prov), field('İlçe', district),
          hidden('water') ? null : field('Su hedefi (bardak)', numInput(place.waterGoal, 1, 20, 1, (v) => stage('place', 'waterGoal', v))),
          hidden('water') ? null : field('Bardak hacmi (ml)', numInput(place.waterMl, 100, 500, 50, (v) => stage('place', 'waterMl', v))),
          !platform.mobile ? field('Uyku başlangıcı', timeInput(place.sleepStart, (v) => stage('place', 'sleepStart', v))) : null,
          !platform.mobile ? field('Uyku bitişi', timeInput(place.sleepEnd, (v) => stage('place', 'sleepEnd', v))) : null, rows.place.el),
        h('h2', {}, 'Hitap'),
        h('div', { class: 'card pad' }, field('Adınız', userName), field('Unvan', honorific), rows.personal.el),
        h('h2', {}, 'Görünüm'),
        h('div', { class: 'card pad' }, field('Tema', theme)),
        h('h2', {}, platform.mobile ? 'Ramazan' : 'Namaz bildirimi'),
        h('div', { class: 'card pad' },
          field('Ramazan modu', ramadan),
          !platform.mobile ? checkRow('Vakitten 30 dk. önce', settings.prayerBefore30, set('prayerBefore30')) : null,
          !platform.mobile ? checkRow('Vakit girince', settings.prayerAtTime, set('prayerAtTime')) : null,
          !platform.mobile ? checkRow('Güneş vakti için de bildir', settings.sunriseNotify, set('sunriseNotify')) : null, rows.prayer.el)),
      h('div', { class: 'col' },
        ...(platform.mobile ? pushCard() : []),
        ...areasCard(),
        h('h2', { hidden: platform.mobile }, 'Genel'),
        h('div', { class: 'card pad', hidden: platform.mobile },
          checkRow('Bilgisayar açılınca başlat', settings.autostart, (v) => {
            void (v ? enable() : disable()).catch(() => undefined);
            set('autostart')(v);
          }),
          checkRow('Çay/kahve molaları', settings.teaBreaks, set('teaBreaks')),
          checkRow('Gerinme molası', settings.stretchBreaks, set('stretchBreaks')),
          checkRow('Havaya göre hâl', settings.weatherMood, set('weatherMood')),
          checkRow('Günlük vecize', settings.dailyMotto, set('dailyMotto')),
          checkRow('Maskot ekranda gezinsin', settings.roam, set('roam')),
          field('Maskot boyu', size),
          import.meta.env.MODE === 'mobile' ? null : h('button', { type: 'button', class: 'btn ghost', onclick: () => void reloadProgram() }, 'Programı yeniden yükle'), rows.general.el),
        h('h2', {}, 'Haftalık hedefler'),
        h('div', { class: 'card pad' }, ...Object.entries(goalTargets(settingDraft('goals').value.weeklyGoals)).filter(([area]) => !goalClosed(area)).map(([area, minutes]) => field(`${area} (dk.)`, numInput(minutes, 0, 10080, 1, v => stage('goals', 'weeklyGoals', { ...goalTargets(settingDraft('goals').value.weeklyGoals), [area]: v })))), rows.goals.el),
        h('h2', { hidden: platform.mobile }, 'Yedek'),
        h('div', { class: 'card pad', hidden: platform.mobile },
          h('div', { class: 'acts' },
            h('button', { type: 'button', class: 'btn ghost', onclick: () => void exportBackup() }, 'Yedekle')),
          backupPicker,
          h('div', { class: 'source' }, 'Her gün kendiliğinden yedek alınır; son 14 gün saklanır.'),
          backupMsg ? h('div', { class: 'source', role: 'status' }, backupMsg) : null),
        h('div', { class: 'source' }, `Vakit kaynağı: ${source === 'aladhan' ? 'Diyanet (Aladhan)' : source === 'offline' ? 'Çevrim dışı hesap' : '—'}`))),
  );
  const pairing = pairingCard();
  if (pairing) view.prepend(pairing);
}

/* ---------- son teslim bildirimleri (yalnız telefon) ---------- */
let pushNow: PushState | null = null, pushBusy = false, pushError = '';
const PUSH_TEXT: Record<PushState, string> = {
  on: 'Açık. Seyit kapalıyken de bildirim gelir.',
  off: 'Kapalı.',
  denied: 'İzin reddedildi. Tarayıcı ya da telefon ayarlarından bildirime izin veriniz.',
  nosession: 'Oturum yok: önce “Telefonla eşle” bölümünden bağlanınız.',
  unsupported: 'Bu tarayıcı bildirimi desteklemiyor. iPhone’da önce Seyit’i ana ekrana ekleyip oradan açınız (iOS 16.4 ve üstü gerekir).',
};
let pushPrefs: PushPrefs | null = null;
const PUSH_KINDS: Array<{ id: keyof PushPrefs; label: string }> = [
  { id: 'prayerAtTime', label: 'Namaz vakti girince' }, { id: 'prayerBefore30', label: 'Vakte 30 dk. kala' },
  { id: 'tasks', label: 'Vazife ihtarları' }, { id: 'deadlines', label: 'Son teslimler (7, 3, 1 gün kala ve günü)' },
];
let pushPrefsBusy = false, pushSaves: Promise<unknown> = Promise.resolve();
let timesSentAt = 0, timesSentFor = '';
function resetPush(): void { pushNow = null; pushPrefs = null; pushError = ''; timesSentAt = 0; }
/** Bu ayın ve gelecek ayın vakitleri yüklenir; sunucu dış siteye çıkmadan namaz bildirimi gönderir. */
async function syncPushTimes(): Promise<void> {
  const client = getSync()?.client;
  if (!platform.mobile || !client || !settings.province) return;
  const forWhom = (): string => `${client.session?.user.id}|${settings.province}|${settings.district.trim()}`;
  const target = forWhom();
  if (target === timesSentFor && Date.now() - timesSentAt < 3600_000) return;
  try {
    if (await pushState(client) !== 'on') return;
    const today = todayStr(), now = new Date();
    const until = toDateStr(new Date(now.getFullYear(), now.getMonth() + 2, 0));
    const res = await loadTimes(settings, daysFrom(today, daysLeft(until, today) + 1));
    if (forWhom() !== target) return; // yüklenirken il ya da hesap değişti; yeni çağrı doğrusunu gönderir
    await uploadPushTimes(client, Object.fromEntries([...res].map(([d, r]) => [d, r.times])));
    timesSentAt = Date.now(); timesSentFor = target;
  } catch { /* sonraki açılışta yeniden denenir */ }
}
function pushCard(): Node[] {
  const sync = getSync();
  if (!sync) return [];
  if (pushNow === null) void pushState(sync.client).then(v => { pushNow = v; if (tab === 'settings') render(); }).catch(() => { pushNow = 'unsupported'; });
  const state = pushNow;
  const act = (label: string, fn: () => Promise<PushState>) => h('button', { type: 'button', class: 'btn', disabled: pushBusy, onclick: () => {
    pushBusy = true; pushError = ''; render();
    void fn().then(v => { pushNow = v; }).catch(() => { pushError = 'İşlem tamamlanamadı. Bağlantınızı denetleyip tekrar deneyiniz.'; })
      .finally(() => { pushBusy = false; render(); });
  } }, label);
  const loadPrefs = (): void => {
    pushPrefsBusy = true;
    const user = sync.client.session?.user.id, same = (): boolean => sync.client.session?.user.id === user;
    void getPushPrefs(sync.client).then((p) => { if (same()) pushPrefs = p; }).catch(() => { if (same()) pushError = 'Tercihler okunamadı. Bağlantınızı denetleyiniz.'; })
      .finally(() => { pushPrefsBusy = false; if (tab === 'settings') render(); });
  };
  if (state === 'on' && !pushPrefs && !pushPrefsBusy && !pushError) loadPrefs();
  const toggle = (id: keyof PushPrefs, v: boolean): void => {
    const next = { ...pushPrefs!, [id]: v };
    pushPrefs = next; pushError = '';
    // Sırayla yazılır: hızlı iki dokunuşta sonuncusu geçerli kalır.
    const user = sync.client.session?.user.id;
    pushSaves = pushSaves.then(() => (sync.client.session?.user.id === user ? savePushPrefs(sync.client, next) : undefined)).catch(() => { pushPrefs = null; // sunucudaki hâli yeniden okunur
      pushError = 'Tercih kaydedilemedi. Bağlantınızı denetleyiniz.'; render(); });
  };
  return [h('h2', {}, 'Telefon bildirimleri'),
    h('div', { class: 'card pad' },
      h('p', { role: 'status' }, state ? PUSH_TEXT[state] : 'Denetleniyor…'),
      state === 'off' || state === 'denied' ? act('Bildirimleri aç', async () => { const v = await enablePush(sync.client); timesSentAt = 0; void syncPushTimes(); return v; }) : null,
      ...(state === 'on' && pushPrefs ? PUSH_KINDS.map((k) => checkRow(k.label, pushPrefs![k.id], (v) => toggle(k.id, v))) : []),
      state === 'on' && !pushPrefs ? (pushError ? h('button', { type: 'button', class: 'btn ghost', onclick: () => { pushError = ''; render(); } }, 'Tercihleri yeniden oku') : h('p', { class: 'meta' }, 'Tercihler okunuyor…')) : null,
      state === 'on' && !settings.province ? h('p', { class: 'meta' }, 'Namaz bildirimi için aşağıdan ilinizi seçiniz.') : null,
      state === 'on' ? act('Kapat', () => disablePush(sync.client)) : null,
      pushError ? h('p', { role: 'alert' }, pushError) : null)];
}

/* ---------- yedek ---------- */
let pairEmail = '', pairCode = '', pairMessage = '', pairSent = false, pairBusy = false;
function pairingCard(): HTMLElement | null {
  const sync = getSync();
  if (!sync) return null;
  const card = h('section', { class: 'card pad' }, h('h2', {}, 'Telefonla eşle'));
  const session = sync.client.session;
  const action = (label: string, fn: () => Promise<void>) => h('button', { type: 'button', class: 'btn', disabled: pairBusy, onclick: () => {
    pairBusy = true; render();
    void fn().catch(() => { pairMessage = 'Bağlantı kurulamadı. Daha sonra tekrar deneyebilirsiniz.'; }).finally(() => { pairBusy = false; render(); });
  } }, label);
  if (session) {
    card.append(h('p', {}, `Bağlandı (${session.user.email})`), action('Bağlantıyı kes', async () => {
      // Bu telefon artık eski hesabın bildirimlerini almaz. Bağlantı takılsa da çıkış en çok 5 saniye bekler.
      if (platform.mobile) await Promise.race([disablePush(sync.client).catch(() => undefined), new Promise((r) => window.setTimeout(r, 5000))]);
      await sync.disconnect(); resetPush(); pairMessage = ''; pairCode = ''; pairSent = false; }));
  } else {
    const email = fk(h('input', { type: 'email', value: pairEmail, placeholder: 'E-posta', maxLength: 254, disabled: pairBusy }), 'pair:email');
    email.autocomplete = 'email';
    email.addEventListener('input', () => { if (pairEmail !== email.value) { pairSent = false; pairCode = ''; } pairEmail = email.value; });
    card.append(field('E-posta', email), action('Giriş bağlantısı gönder', async () => {
      pairSent = await sync.client.otp(pairEmail.trim());
      pairMessage = pairSent ? 'E-postanıza bağlantı geldi. Telefondaysanız bağlantıya dokununuz; bilgisayardaysanız bağlantıyı kopyalayıp aşağıya yapıştırınız.' : 'Gönderilemedi. E-postanızı ve internet bağlantınızı kontrol ediniz.';
    }));
    if (pairSent) {
      const code = fk(h('input', { type: 'text', value: pairCode, maxLength: 600, placeholder: 'Bağlantı ya da kod' }), 'pair:code');
      code.autocomplete = 'one-time-code';
      code.addEventListener('input', () => { pairCode = code.value; });
      card.append(field('E-postadaki bağlantı', code), action('Bağlan', async () => {
        const v = pairCode.trim();
        const ok = /^\d{6,8}$/.test(v) ? await sync.client.verify(pairEmail.trim(), v) : await sync.client.verifyLink(v);
        pairMessage = ok ? '' : 'Doğrulanamadı. Bağlantı tek kullanımlık; gerekirse yeniden gönderiniz.';
        if (ok) { pairCode = ''; await emit('sync-auth'); await sync.run(); }
      }));
    }
  }
  if (pairMessage) card.append(h('p', { role: 'status' }, pairMessage));
  return card;
}

let backupMsg = '';
let backupList: string[] = [];
let selectedBackup = '';
let backupLoadedForSettings = false;

async function refreshBackups(): Promise<void> {
  if (platform.mobile) return;
  try {
    backupList = await invoke<string[]>('backup_list');
    if (!backupList.includes(selectedBackup)) selectedBackup = backupList[0] ?? '';
  } catch {
    backupList = [];
    selectedBackup = '';
  }
  if (tab === 'settings') render();
}

async function exportBackup(): Promise<void> {
  const data = await collectBackup();
  const now = new Date();
  try {
    const path = await invoke<string>('backup_export', { stamp: backupStamp(now), json: JSON.stringify(buildBackup(data, now), null, 2) });
    backupMsg = `Yedek yazıldı: ${path}`;
    await refreshBackups();
    return;
  } catch (err) {
    backupMsg = `Yedeklenemedi: ${String(err)}`;
  }
  render();
}

async function importBackup(): Promise<void> {
  const id = selectedBackup;
  if (!id) return;
  const label = backupLabel(id);
  try {
    const raw = await invoke<string>('backup_read', { id });
    const r = validateBackup(JSON.parse(raw));
    if (!r.ok) {
      backupMsg = `Yedek okunamadı (${label}): ${r.error}`;
    } else if (window.confirm(`${label} yedeği yüklenecek; şimdiki vazife ve tercihlerinizin üzerine yazılır. Devam edilsin mi?`)) {
      await restoreBackup(r.data);
      backupMsg = `Yedek yüklendi: ${label}`;
      await reload();
      return;
    } else backupMsg = '';
  } catch (err) {
    backupMsg = `Yüklenemedi: ${String(err)}`;
  }
  render();
}

/** Yeniden çizimde klavye odağını aynı anahtarlı denetime geri verir. */
function keepFocus(fn: () => void): void {
  const key = (document.activeElement as HTMLElement | null)?.dataset?.fk;
  fn();
  if (key) document.querySelector<HTMLElement>(`[data-fk="${CSS.escape(key)}"]`)?.focus();
}

function render(): void {
  if (tab !== 'settings') backupLoadedForSettings = false;
  else if (!backupLoadedForSettings && !platform.mobile) {
    backupLoadedForSettings = true;
    void refreshBackups();
  }
  if (((['prayers', 'defter', 'focus'] as const).some((s) => s === tab && hidden(s)))) tab = 'today';
  keepFocus(() => {
    renderTabs();
    renderOgut();
    if (tab === 'today') renderToday();
    else if (tab === 'tasks') renderTasks(editingId !== null);
    else if (tab === 'prayers') view.replaceChildren(prayerHero(), h('div', { class: 'cols' }, h('div', { class: 'col' }, ...prayerHistory()), h('div', { class: 'col' }, ...missedSection(todayStr()), ...kazaSection())));
    else if (tab === 'focus') renderFocus();
    else if (tab === 'defter') renderDefterTab();
    else if (tab === 'search') view.replaceChildren(...renderSearch(searchText, (q) => { searchText = q; }, (q) => search(q, tasks, hidden('defter') ? {} : defter, (t) => { selectTab('tasks'); startEdit(t); }, (s) => { localStorage.setItem('seyit-defter', s); defterView?.openSection(s); selectTab('defter'); }, todayStr())));
    else renderSettings();
  });
  stampKey = null; // mühür efekti yalnız bir kez
  scheduleWatch();
}

/* ---------- başlangıç ---------- */
function greeting(): string {
  // Eski usul selam: sabah ve akşam şerifleri, gün ve gece hayır duası
  const part = dayPart(new Date(), timesByDate.get(todayStr()));
  if (part === 'sabah') return 'Sabah-ı şerifleriniz hayrolsun!';
  if (part === 'aksam') return 'Akşam-ı şerifleriniz hayrolsun!';
  return part === 'gun' ? 'Hayırlı günler!' : 'Hayırlı geceler!';
}

document.getElementById('find')?.append(icon(Search));
document.getElementById('find')?.addEventListener('click', () => selectTab('search'));
document.getElementById('gear')?.append(icon(SettingsIcon));
document.getElementById('gear')?.addEventListener('click', () => selectTab('settings'));

function initHeader(): void {
  const face = document.getElementById('face') as HTMLImageElement | null;
  if (face) void platform.face().then(url => { face.src = url; });
  const g = document.getElementById('greeting');
  if (g) g.textContent = `Hoş geldiniz, ${settings ? address(settings) : 'efendim'}. ${greeting()}`;
}

void listen(STATE_EVENT, () => { if (document.activeElement?.tagName !== 'INPUT') initHeader();
void reload(); });
void listen(FOCUS_EVENT, async () => {
  [focusState, focusLog, focusTask] = await Promise.all([getFocusSession(), getFocusLogAll(), getFocusTask()]);
  if (tab === 'focus') render();
});
void listen<Tab | 'quick'>('goto-tab', (e) => {
  if (e.payload === 'quick') { // hızlı vazife: ekleme formu boş ve odakta açılır
    editingId = null;
    draft = emptyDraft();
    taskBaseline = structuredClone(draft);
    dayTab = 'all'; // gün sekmesi filtresi hızlı girişte sıfırlanır
    tab = 'tasks';
  } else tab = e.payload;
  render();
});
void platform.onFocus(() => { snoozed.clear(); void reload(); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && tab === 'focus') updateWatch();
  refreshClock(); // telefon arka plandan dönünce eski vakit ekranda kalmasın
  scheduleWatch();
});
/** Saate bağlı ekranları tazeler; gün değiştiyse vakitler yeniden yüklenir. */
function refreshClock(): void {
  if (document.hidden || !settings) return;
  if (shownDay && shownDay !== todayStr()) { void reload(); return; }
  initHeader();
  if (tab === 'today') keepFocus(renderToday);
  else if (tab === 'prayers' && !(document.activeElement instanceof HTMLInputElement)) render(); // kaza sayısı yazılırken dokunma
}
window.setInterval(refreshClock, 30_000);
void reload();
