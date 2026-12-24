import { platform } from '../platform';
import { dueReminders } from '../lib/deadline';
import { eveningReminder, type EveningLog } from '../lib/evening';
import { invoke } from '@tauri-apps/api/core';
import { emit, listen } from '@tauri-apps/api/event';
import { Menu, MenuItem, PredefinedMenuItem } from '@tauri-apps/api/menu';
import { availableMonitors, getCurrentWindow, LogicalSize, PhysicalPosition } from '@tauri-apps/api/window';
import { enable } from '@tauri-apps/plugin-autostart';
import { fetch as httpFetch } from '@tauri-apps/plugin-http';
import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification';
import { addDays, formatRemaining, prayerAt, toDateStr } from '../lib/dates';
import { holyDay, holyMessage } from '../lib/holy';
import { dayPart, greeting, holyHourOk } from '../lib/greeting';
import { findProvince } from '../lib/provinces';
import { parseOpenMeteo, weatherKind, type WeatherKind } from '../lib/weather';
import { currentPrayer, nextPrayer, type NextPrayer } from '../lib/prayer';
import { isDone, nearestTasks, tasksForDate } from '../lib/recurrence';
import { address, hasName } from '../lib/address';
import { ramadanActive, ramadanCandidates, ramadanCountdown } from '../lib/ramadan';
import { ASK_DAYS, KAZA_LABELS, askText, kazaAskTarget, missedPrayers, pruneFlags } from '../lib/kaza';
import { karneDue, reportKey, reportText, weeklyReport } from '../lib/report';
import { dueSpecials, specialKey, specialText } from '../lib/special';
import { buildCandidates, dailyKey, dailySummaryText, dueCandidates, missedTasks, missedText, pruneSent, type Candidate } from '../lib/scheduler';
import { moodFromScore, weekScore, weekStart, type Mood } from '../lib/score';
import { PRAYER_LABELS, type DayTimes, type PrayerName, type SentMap, type Settings, type Task } from '../lib/types';
import { paginate } from '../lib/pages';
import { activityBalloon, activityOf, currentActivity, type Activity, type CurrentActivity } from '../lib/activity';
import { sleepPhase, type SleepPhase } from '../lib/sleep';
import {
  addFocusLog, advanceFocus, focusConfig, focusDoneText, focusedMinutes, focusMenuText, pauseFocus, quietActive, quietMenuText, QUIET_MS, REST_DONE_TEXT,
  resumeFocus, startFocus, type FocusState,
} from '../lib/focus';
import { waterCandidates } from '../lib/water';
import { poseForTask } from '../lib/poseForTask';
import { programToTasks, type ProgramItem } from '../lib/program';
import { dueMotto, MOTTO_REPEAT_DAYS, mottoLine } from '../lib/motto';
import { newPet, petMove, petReset } from '../lib/petting';
import { formatWord, pickWord, pruneHistory, wordKey, wordSlots, type WordKind } from '../lib/words';
import {
  getAreas, logFocusTask, getAutoBackupDay, setAutoBackupDay, getInitialized, getKazaAsked, getKazaLogged, getPrayerDone, getSpecialDays, getWater, setKazaAsked, getMottoHistory, setMottoHistory, getProgramSeeded, setProgramSeeded, getPos, getSent, getSettings, getTasks, getWeekScores, getWordHistory, REACT_EVENT, setTasks, setInitialized, setLastWord,
  setPos, setSent, setSettings, setWeekScores, setWordHistory, STATE_EVENT,
  FOCUS_CMD_EVENT, FOCUS_EVENT, getFocusLog, getFocusSession, setFocusLog, setFocusSession, type FocusCmd,
} from '../state';
import { activeWaterGoal, applyAreas } from '../lib/areas';
import { daysFrom, loadTimes } from '../timetable';
import { createMascotImage, hasPose, poseUrl, preloadPoses, setMascotHeight, type Pose } from './mascot';
import './mascot.css';
import './page.css';

const win = getCurrentWindow();
const DRAG_THRESHOLD = 4;
const BALLOON_AREA = 70;
const TICK_MS = 30_000;
const DOUBLE_CLICK_MS = 400;

const charEl = document.getElementById('char') as HTMLDivElement;
const stage = document.getElementById('stage') as HTMLDivElement;
const balloon = document.getElementById('balloon') as HTMLDivElement;
const swing = document.createElement('div');
swing.id = 'swing';
const img = createMascotImage();
swing.append(img);
charEl.append(swing);

let settings: Settings;
let tasks: Task[] = [];
let timesByDate = new Map<string, DayTimes>();
let mood: Mood = 'normal';
let dragging = false;
let walking = false;
let falling = false;
let yawning = false;
let walkFrame: Pose | null = null;
let tempPose: Pose | null = null;
let lastActive = Date.now();
interface Anim { frames: Pose[]; ms: number }
let activityAnim: Anim | null = null;
let animIdx = 0;
let animTimer: number | undefined;
let activityWalk = false;
let sleeping = false;
let holding = false; // fare basılı: sürükleme eşiği aşılmadan da dangle pozu
let activityWalkRunning = false;
let activeKey = "";

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);
const sleep = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms));
const frame = (): Promise<number> => new Promise((r) => requestAnimationFrame(r));
const rand = (a: number, b: number): number => a + Math.random() * (b - a);

function pulseClass(el: Element, cls: string, ms: number): void {
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
  window.setTimeout(() => el.classList.remove(cls), ms);
}

/* ---------- poz ---------- */
/** Göz kırpma anı (130 ms); yalnız gösterilen poz 'normal' iken uygulanır. */
let blinking = false;

const basePose = (): Pose => (dragging || holding ? 'dangle' : (walkFrame ?? tempPose ?? (activityAnim ? activityAnim.frames[animIdx] : null) ?? (yawning ? 'yawn' : mood)));

function renderPose(): void {
  const base = basePose();
  const pose: Pose = blinking && base === 'normal' ? 'blink' : base;
  img.classList.toggle('pray', pose === 'pray');
  img.classList.toggle('tespih', pose === 'tespih');
  const url = poseUrl(pose);
  if (img.getAttribute('src') !== url) img.src = url;
}

let tempTimer: number | undefined;
function showPose(pose: Pose, ms: number): void {
  tempPose = pose;
  window.clearTimeout(tempTimer);
  tempTimer = window.setTimeout(() => {
    tempPose = null;
    renderPose();
  }, ms);
  renderPose();
}

/* ---------- balon ---------- */
let balloonTimer: number | undefined;

/* Uzun metin (fıkra, nasihat) sayfalara bölünür; sayfalar kendiliğinden sırayla geçer (dokunmak gerekmez). */
let pages: string[] = [];
let pageIdx = 0;
let pageMs = 10_000;
function renderPage(): void {
  balloon.replaceChildren();
  const body = document.createElement('div');
  body.textContent = pages[pageIdx]; // düz metin
  balloon.append(body);
  if (pages.length > 1) {
    const count = document.createElement('div');
    count.className = 'bcount';
    count.textContent = `${pageIdx + 1}/${pages.length}`;
    balloon.append(count);
  }
}
function nextPage(): void {
  if (pageIdx + 1 >= pages.length) { hideBalloon(); return; }
  pageIdx += 1;
  renderPage();
  balloonTimer = window.setTimeout(nextPage, pageMs);
}
/** Hitap: metindeki {a} yer tutucusu ayarlardaki hitapla (ya da "efendi") değişir. */
const withAddress = (text: string): string => text.replaceAll('{a}', settings ? address(settings) : 'efendi');

function say(text: string, ms = 10_000): void {
  pages = paginate(withAddress(text), 110);
  pageIdx = 0;
  pageMs = Math.max(ms, 8000);
  renderPage();
  balloon.hidden = false;
  window.clearTimeout(balloonTimer);
  balloonTimer = window.setTimeout(pages.length > 1 ? nextPage : hideBalloon, pages.length > 1 ? pageMs : ms);
}
function hideBalloon(): void {
  balloon.hidden = true;
}
function announce(text: string, pose: Pose | null, ms: number): void {
  say(text, ms);
  if (pose) showPose(pose, ms);
}

function jump(): void {
  stage.classList.remove('jump');
  void stage.offsetWidth;
  stage.classList.add('jump');
  window.setTimeout(() => stage.classList.remove('jump'), 1500);
}

const truncate = (s: string, n: number): string => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);

function currentNext(): NextPrayer | undefined {
  return nextPrayer((d) => timesByDate.get(d), new Date());
}

function prayerText(): string {
  if (!settings.province) return 'Selamünaleyküm! Önce şehrinizi seçiniz.';
  const n = currentNext();
  const now = new Date();
  const cur = currentPrayer(timesByDate.get(toDateStr(now)), now);
  const base = n ? `${cur ? `Şu an ${KAZA_LABELS[cur].toLocaleLowerCase('tr-TR')} vakti.\n` : ''}Sıradaki: ${PRAYER_LABELS[n.name]} ${n.time}, ${formatRemaining(n.minutes)} kaldı` : 'Vakit bilgisi yok';
  const r = ramadanCountdown(now, (d) => timesByDate.get(d), (d) => ramadanActive(settings.ramadanMode, d));
  return r ? `${base}\n${r.text}` : base;
}

function taskText(): string {
  const now = new Date();
  const today = toDateStr(now);
  const cur = currentActivity(tasks, today, now);
  const next = nearestTasks(tasks, today, now, 2).filter((t) => t.id !== cur?.task.id)[0];
  const parts: string[] = [];
  if (cur) parts.push(activityBalloon(cur.task, cur.end));
  if (next) {
    if (!next.time) parts.push(`Sıradaki vazife: ${next.title}`);
    else {
      const [h, m] = next.time.split(':').map(Number);
      const mins = Math.max(0, Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m).getTime() - now.getTime()) / 60000));
      parts.push(`Sıradaki vazife: ${next.title}, ${next.time.replace(':', '.')} (${formatRemaining(mins)} kaldı)`);
    }
  }
  return parts.length ? parts.join(' · ') : 'Bugün bekleyen vazife yok, maşallah!';
}

/* ---------- boyut, çalışma alanı, yerçekimi ---------- */
interface Rect { x: number; y: number; w: number; h: number }

function windowSize(h: number): LogicalSize {
  return new LogicalSize(Math.max(170, Math.round(h * 0.9) + 20), h + BALLOON_AREA);
}

async function applySize(): Promise<void> {
  charEl.style.setProperty('--mascot-h', `${settings.mascotSize}px`);
  setMascotHeight(img, settings.mascotSize); // 240 px kaynak, gösterim boyunda çözülür
  await win.setSize(windowSize(settings.mascotSize));
}

/** (cx, cy) noktasını içeren monitörün çalışma alanı (görev çubuğu hariç); bulunamazsa ilk monitör. */
async function areaFor(cx: number, cy: number): Promise<Rect> {
  const mons = await availableMonitors();
  const hit =
    mons.find((m) => cx >= m.position.x && cx < m.position.x + m.size.width && cy >= m.position.y && cy < m.position.y + m.size.height) ?? mons[0];
  return { x: hit.workArea.position.x, y: hit.workArea.position.y, w: hit.workArea.size.width, h: hit.workArea.size.height };
}

async function savePosition(): Promise<void> {
  const p = await win.outerPosition();
  await setPos({ x: p.x, y: p.y });
}

/**
 * Pencereyi çalışma alanının içine sokar ve tabana oturtur (yatay serbest, kenarlara kısıtlı).
 * `animate`: yerçekimi düşüşü (ivme + 2 küçük sekme). Çalışma alanının altındaysa doğrudan yukarı alınır.
 */
async function settle(animate: boolean): Promise<void> {
  if (falling) return;
  falling = true;
  try {
    const pos = await win.outerPosition();
    const size = await win.outerSize();
    const a = await areaFor(pos.x + size.width / 2, pos.y + size.height / 2);
    const x = clamp(pos.x, a.x, a.x + Math.max(0, a.w - size.width));
    const floor = a.y + a.h - size.height;
    let y = Math.max(pos.y, a.y);
    if (!animate || y >= floor) {
      if (x !== pos.x || floor !== pos.y) await win.setPosition(new PhysicalPosition(x, Math.max(floor, a.y)));
      return;
    }
    const scale = await win.scaleFactor();
    img.classList.add('falling');
    let v = 0;
    let bounces = 0;
    let last = performance.now();
    while (!dragging) {
      const now = await frame();
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      v += 2600 * scale * dt;
      y += v * dt;
      if (y >= floor) {
        y = floor;
        bounces++;
        if (bounces >= 3 || v < 260 * scale) {
          await win.setPosition(new PhysicalPosition(x, floor));
          break;
        }
        v = -v * 0.35;
      }
      await win.setPosition(new PhysicalPosition(x, Math.round(y)));
    }
  } finally {
    if (img.classList.contains('falling')) {
      img.classList.remove('falling');
      pulseClass(img, 'squash', 400); // iniş sıkışması
      pulseClass(charEl, 'landing', 800); // iniş toz bulutu
    }
    falling = false;
  }
}

async function restorePosition(): Promise<void> {
  const saved = await getPos();
  const size = await win.outerSize();
  if (saved) {
    await win.setPosition(new PhysicalPosition(saved.x, saved.y));
  } else {
    const mons = await availableMonitors();
    const m = mons.find((mm) => mm.position.x === 0 && mm.position.y === 0) ?? mons[0];
    const a = { x: m.workArea.position.x, y: m.workArea.position.y, w: m.workArea.size.width, h: m.workArea.size.height };
    await win.setPosition(new PhysicalPosition(a.x + a.w - size.width - 16, a.y + a.h - size.height));
  }
  await settle(false);
}

/* ---------- sarkaç (Karagöz): rAF yalnız sürüklerken / sönümlenirken ---------- */
let angle = 0;
let angVel = 0;
let swingTarget = 0;
let lastMoveT = 0;
let lastMoveX: number | null = null;
let swingRaf = 0;
let swingLast = 0;

function swingStep(t: number): void {
  const dt = Math.min((t - swingLast) / 1000, 0.033);
  swingLast = t;
  if (performance.now() - lastMoveT > 90) swingTarget = 0;
  angVel += (-180 * (angle - swingTarget) - 9 * angVel) * dt; // yay: hafif gecikme ve sekme
  angle = clamp(angle + angVel * dt, -40, 40);
  swing.style.transform = `rotate(${Math.round(angle / 2) * 2}deg)`; // 2° adımlar: kesik, oynak gölge oyunu hissi
  if (!dragging && Math.abs(angle) < 0.5 && Math.abs(angVel) < 2) {
    angle = 0;
    angVel = 0;
    swing.style.transform = '';
    swingRaf = 0;
    return;
  }
  swingRaf = requestAnimationFrame(swingStep);
}

function startSwing(): void {
  if (swingRaf) return;
  swingLast = performance.now();
  swingRaf = requestAnimationFrame(swingStep);
}

/* ---------- sürükleme / tek ve çift tık ---------- */
let pressed: { x: number; y: number } | null = null;
let dragEndTimer: number | undefined;
let clickTimer: number | undefined;

interface MonRect { m: Rect; w: Rect }
let dragMons: MonRect[] = [];
let dragSize = { w: 0, h: 0 };

async function loadDragGeometry(): Promise<void> {
  const mons = await availableMonitors();
  dragMons = mons.map((mm) => ({
    m: { x: mm.position.x, y: mm.position.y, w: mm.size.width, h: mm.size.height },
    w: { x: mm.workArea.position.x, y: mm.workArea.position.y, w: mm.workArea.size.width, h: mm.workArea.size.height },
  }));
  const s = await win.outerSize();
  dragSize = { w: s.width, h: s.height };
}

/** Sürüklerken konumu çalışma alanına kısıtlar; sınır içindeyse null. */
function clampDrag(p: { x: number; y: number }): { x: number; y: number } | null {
  const cx = p.x + dragSize.w / 2;
  const cy = p.y + dragSize.h / 2;
  const hit = dragMons.find((d) => cx >= d.m.x && cx < d.m.x + d.m.w && cy >= d.m.y && cy < d.m.y + d.m.h) ?? dragMons[0];
  if (!hit) return null;
  const a = hit.w;
  const nx = clamp(p.x, a.x, a.x + Math.max(0, a.w - dragSize.w));
  const ny = clamp(p.y, a.y, a.y + Math.max(0, a.h - dragSize.h));
  return nx === p.x && ny === p.y ? null : { x: nx, y: ny };
}

/** Sürükleme bitişi: fare bırakıldığı kanıtlanınca (buttons=0) ya da uzun sessizlikte (yedek). */
async function finishDrag(): Promise<void> {
  window.clearTimeout(dragEndTimer);
  if (!dragging) return;
  dragging = false;
  holding = false;
  img.classList.remove('dragging');
  renderPose();
  await settle(true);
  await savePosition();
}

function endDragSoon(): void {
  window.clearTimeout(dragEndTimer);
  dragEndTimer = window.setTimeout(() => void finishDrag(), 2500);
}

charEl.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  lastActive = Date.now();
  pressed = { x: e.screenX, y: e.screenY };
  holding = true;
  renderPose();
});

document.addEventListener('mousemove', (e) => {
  lastActive = Date.now();
  if (dragging) {
    if (e.buttons === 0) void finishDrag();
    return;
  }
  if (!pressed) return;
  if (Math.hypot(e.screenX - pressed.x, e.screenY - pressed.y) < DRAG_THRESHOLD) return;
  pressed = null;
  dragging = true;
  walking = false;
  hideBalloon();
  tempPose = null;
  lastMoveX = null;
  img.classList.add('dragging');
  renderPose();
  startSwing();
  void loadDragGeometry();
  win.startDragging().catch(() => undefined);
  endDragSoon();
});

document.addEventListener('mouseup', (e) => {
  if (e.button !== 0) return;
  const wasClick = pressed !== null && !dragging;
  pressed = null;
  holding = false;
  renderPose();
  if (wasClick) handleClick();
  else if (dragging) void finishDrag();
});

/** Tek tık: namaz vakti. Çift tık: sıradaki vazife ve kalan süre. Üç tık: bıyık burma. */
let clickCount = 0;
function handleClick(): void {
  window.clearTimeout(clickTimer);
  clickCount++;
  if (clickCount >= 3) {
    clickCount = 0;
    clickTimer = undefined;
    void IDLE_ACTIONS.biyik(); // üç tık: bıyık burma
    return;
  }
  clickTimer = window.setTimeout(() => {
    const count = clickCount;
    clickCount = 0;
    clickTimer = undefined;
    if (count === 2) announce(taskText(), 'read', 6000);
    else announce(prayerText(), null, 6000);
  }, DOUBLE_CLICK_MS);
}

charEl.addEventListener('auxclick', (e) => {
  if (e.button === 1) void tellJoke(); // orta tık
});

void win.onMoved(({ payload }) => {
  if (!dragging) return;
  const clamped = clampDrag(payload);
  if (clamped) void win.setPosition(new PhysicalPosition(clamped.x, clamped.y));
  const now = performance.now();
  if (lastMoveX !== null) {
    const dt = (now - lastMoveT) / 1000;
    if (dt > 0.004) {
      void win.scaleFactor().then((scale) => {
        const vx = (payload.x - (lastMoveX ?? payload.x)) / scale / dt;
        swingTarget = 0.5 * swingTarget + 0.5 * clamp(vx * 0.025, -35, 35);
      });
    }
  }
  lastMoveX = payload.x;
  lastMoveT = now;
  endDragSoon();
});

/* ---------- panel ve menü ---------- */
const openPanel = (tab: 'today' | 'tasks' | 'settings'): Promise<void> => invoke('show_panel', { tab });

let roamItem: MenuItem | null = null;
let focusItem: MenuItem | null = null;
let quietItem: MenuItem | null = null;
let menuPromise: Promise<Menu> | null = null;

const roamText = (): string => `Gezinme: ${settings.roam ? 'açık' : 'kapalı'}`;

async function buildMenu(): Promise<Menu> {
  roamItem = await MenuItem.new({
    id: 'roam',
    text: roamText(),
    action: async () => {
      settings = { ...settings, roam: !settings.roam };
      await setSettings(settings);
    },
  });
  focusItem = await MenuItem.new({ id: 'focus', text: focusMenuText(focus, Date.now(), focusConfig(settings)), action: () => toggleFocus() });
  quietItem = await MenuItem.new({ id: 'quiet', text: quietMenuText(quietUntil, Date.now()), action: () => toggleQuiet() });
  return Menu.new({
    items: [
      await MenuItem.new({ id: 'add', text: 'Vazife ekle', action: () => void openPanel('tasks') }),
      await MenuItem.new({ id: 'today', text: 'Bugün', action: () => void openPanel('today') }),
      await MenuItem.new({ id: 'settings', text: 'Ayarlar', action: () => void openPanel('settings') }),
      await PredefinedMenuItem.new({ item: 'Separator' }),
      focusItem,
      quietItem,
      await MenuItem.new({ id: 'joke', text: 'Bir fıkra anlat', action: () => void tellJoke() }),
      roamItem,
      await MenuItem.new({ id: 'hide', text: 'Gizle', action: () => void win.hide() }),
      await MenuItem.new({ id: 'quit', text: 'Çıkış', action: () => void invoke('quit') }),
    ],
  });
}

document.addEventListener('contextmenu', async (e) => {
  e.preventDefault();
  const menu = await (menuPromise ??= buildMenu().catch((err) => {
    menuPromise = null; // başarısızsa sonraki sağ tık yeniden dener
    throw err;
  }));
  await roamItem?.setText(roamText());
  await focusItem?.setText(focusMenuText(focus, Date.now(), focusConfig(settings)));
  await quietItem?.setText(quietMenuText(quietUntil, Date.now()));
  await menu.popup();
});

/* ---------- gezinme ve esneme (boşta yalnız setTimeout) ---------- */
/** 4 kareli yürüyüş: a (adım) → b (geçiş) → c (adım) → d (geçiş). */
const WALK_SEQ: Pose[] = ['walka', 'walkb', 'walkc', 'walkd'];
const PASSING: ReadonlySet<Pose> = new Set<Pose>(['walkb', 'walkd']);
const WALK_SPEED = 90; // mantıksal px/sn
const STRIDE_PX = 12.6; // kare başına yol: 90 px/sn'de 140 ms/kare (kare hızı hıza bağlı)
const WALK_FRAME_MS = Math.round((STRIDE_PX / WALK_SPEED) * 1000);

function setWalkFrame(i: number): void {
  walkIdx = i;
  walkFrame = WALK_SEQ[i];
  img.classList.toggle('pass', PASSING.has(walkFrame)); // geçiş karelerinde 1-2 px dikey salınım
  renderPose();
}
let walkIdx = 0;

let walkPreloaded = false;

async function walkOnce(force = false): Promise<void> {
  if (sleeping) return;
  if ((!force && !settings.roam) || dragging || walking || falling || (!force && !balloon.hidden)) return;
  const pos = await win.outerPosition();
  const size = await win.outerSize();
  const scale = await win.scaleFactor();
  const a = await areaFor(pos.x + size.width / 2, pos.y + size.height / 2);
  const floor = a.y + a.h - size.height;
  if (Math.abs(pos.y - floor) > 8 * scale) {
    await settle(true);
    return;
  }
  const minX = a.x;
  const maxX = a.x + Math.max(0, a.w - size.width);
  const dist = rand(80, 300) * scale;
  let dir = Math.random() < 0.5 ? -1 : 1;
  if (Math.abs(clamp(pos.x + dir * dist, minX, maxX) - pos.x) < 20 * scale) dir = -dir;
  const targetX = clamp(pos.x + dir * dist, minX, maxX);
  if (Math.abs(targetX - pos.x) < 20 * scale) return;

  if (!walkPreloaded) {
    walkPreloaded = true;
    preloadPoses(WALK_SEQ); // yürüme kareleri ilk yürüyüşten hemen önce çözülür
  }
  walking = true;
  stage.classList.toggle('flip', dir < 0);
  img.classList.add('walk');
  charEl.classList.add('walking');
  const frames = window.setInterval(() => setWalkFrame((walkIdx + 1) % WALK_SEQ.length), WALK_FRAME_MS);
  setWalkFrame(0);
  const speed = WALK_SPEED * scale;
  const start = performance.now();
  const total = Math.abs(targetX - pos.x);
  try {
    while (walking && !dragging && (force || balloon.hidden)) {
      const travelled = Math.min(((performance.now() - start) / 1000) * speed, total);
      await win.setPosition(new PhysicalPosition(Math.round(pos.x + dir * travelled), floor));
      if (travelled >= total) break;
      await sleep(40);
    }
  } finally {
    window.clearInterval(frames);
    walkFrame = null;
    walking = false;
    img.classList.remove('walk', 'pass');
    charEl.classList.remove('walking');
    stage.classList.remove('flip');
    renderPose();
    if (!dragging) await savePosition();
  }
}

/* ---------- göz kırpma: 3-7 sn'de bir, 130 ms; altıda bir çift ---------- */
function blinkOnce(): void {
  blinking = true;
  renderPose();
  window.setTimeout(() => {
    blinking = false;
    renderPose();
  }, 130);
}

function scheduleBlink(): void {
  window.setTimeout(() => {
    if (hasPose('blink') && !document.hidden && !sleeping && !dragging && !holding && !walking && basePose() === 'normal') {
      blinkOnce();
      if (Math.random() < 1 / 6) window.setTimeout(() => { if (basePose() === 'normal') blinkOnce(); }, 280);
    }
    scheduleBlink();
  }, rand(3000, 7000));
}

function scheduleRoam(): void {
  window.setTimeout(async () => {
    try {
      if (!isBusy()) await walkOnce(); // etkinlik sürerken gezinme yok
    } catch {
      walking = false;
    }
    scheduleRoam();
  }, rand(180, 420) * 1000); // arada bir gezinir (3-7 dk.)
}

const isIdle = (): boolean => !sleeping && !focusing() && !activityAnim && !activityWalk && !dragging && !walking && !falling && !tempPose && !yawning && balloon.hidden === true;

/** Bir etkinlik (saat aralığı, odak) sürüyor: yalnız namaz ve vazife hatırlatması balon gösterebilir. */
const isBusy = (): boolean => activityAnim !== null || activityWalk;

function doYawn(ms = 2000): Promise<void> {
  yawning = true;
  renderPose();
  return sleep(ms).then(() => {
    yawning = false;
    renderPose();
  });
}

/** Boşta rastgele hareketler: yalnız CSS sınıfı/poz değişimi, zamanlayıcıyla (döngü yok). */
const IDLE_ACTIONS: Record<string, () => void | Promise<void>> = {
  wave() {
    showPose('happy', 1500);
    pulseClass(img, 'wave', 1500); // selam: el sallama sallantısı
  },
  look() {
    pulseClass(charEl, 'look', 1800); // etrafa bakınma: çevirip geri
  },
  cheer() {
    showPose('happy', 1600);
    jump();
  },
  yawn: () => doYawn(),
  async sleep() {
    await doYawn();
    img.classList.add('doze'); // uyuklama: yavaş nefes, hafif öne düşen baş
    showPose('sleep', 8000); // oturur uyuklama pozu (dosya yoksa normal)
    chatter('Zzz…', 8000);
    await sleep(8000);
    img.classList.remove('doze');
  },
  tespih() {
    showPose('tespih', 8000); // hafif sallanma CSS'te
  },
  book() {
    showPose('book', 9000);
  },
  walk: () => walkOnce(),
  async biyik() {
    // bıyık burma: iki kare, ikinci karede göz kırpar
    showPose('biyik1', 900);
    await sleep(900);
    showPose('biyik2', 1600);
    chatter(pickOne(BIYIK_LINES), 3000);
  },
  selam() {
    showPose('selam', 3000);
    chatter(greeting(new Date(), hasName(settings) ? address(settings) : undefined, timesByDate.get(toDateStr(new Date()))), 3500);
  },
  ikram() {
    // haftalık puana göre ikram/teşvik; en çok 3 saatte bir
    if (Date.now() - lastIkram < 3 * 3600_000) return;
    const today = toDateStr(new Date());
    const score = weekScore(tasks, weekStart(today), today);
    if (score === null) return;
    if (score >= 80) {
      showPose('ikram', 5000);
      chatter('Bu hafta pek gayretlisiniz, buyurun bir kahve!', 5000);
    } else if (score < 50) {
      showPose('normal', 5000);
      chatter('Haydi gayret, {a}; daha hafta bitmedi!', 5000);
    } else return;
    lastIkram = Date.now();
  },
};
let lastIkram = 0;

/* ---------- hava durumu (Open-Meteo; 3 saatte bir, setTimeout zinciri) ---------- */
let weather: WeatherKind = 'normal';
const WEATHER_LINES: Record<Exclude<WeatherKind, 'normal'>, [Pose, string]> = {
  yagmur: ['yagmur', 'Yağmur yağıyor; şemsiyesiz çıkmayın, {a}.'],
  kar: ['soguk', 'Kar yağıyor; sıkı giyinin, {a}.'],
  soguk: ['soguk', 'Hava ayaz, bir çay iyi gider.'],
  sicak: ['sicak', 'Maşallah, hava pek sıcak; bol su için.'],
};

function weatherReact(): void {
  if (weather === 'normal') return;
  const [pose, text] = WEATHER_LINES[weather];
  showPose(pose, 5000);
  chatter(text, 5000);
}

async function fetchWeather(): Promise<void> {
  const p = findProvince(settings.province);
  if (!p) return;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10_000);
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&current=temperature_2m,weather_code`;
    const work = (async () => {
      const res = await httpFetch(url, { method: 'GET', connectTimeout: 8000, signal: ctl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return parseOpenMeteo(await res.json());
    })();
    const limit = new Promise<never>((_, rej) => ctl.signal.addEventListener('abort', () => rej(new Error('zaman aşımı'))));
    const cur = await Promise.race([work, limit]);
    if (cur) weather = weatherKind(cur.code, cur.temp);
  } catch {
    /* sessiz: son değer korunur */
  } finally {
    clearTimeout(timer);
  }
}

function scheduleWeather(delayMs: number): void {
  window.setTimeout(async () => {
    let next = 3 * 3600_000;
    if (settings.weatherMood && settings.province && !sleeping) await fetchWeather();
    else if (settings.weatherMood) next = 30 * 60_000; // uykuda/şehir yok: yarım saat sonra yeniden dene
    scheduleWeather(next);
  }, delayMs);
}

/* ---------- gerinme molası (50 dk'da bir) ---------- */
function scheduleStretch(): void {
  window.setTimeout(() => {
    if (settings.stretchBreaks && isIdle() && sleepPhase(new Date(), settings.sleepStart, settings.sleepEnd) === null) {
      showPose('gerin', 4000);
      chatter(pickOne(['Kalk {a}, biraz gezin.', 'Az gerinelim, kemikler tutulmasın.', 'Gözler dinlensin, biraz uzaklara bakın.']), 5000);
    }
    scheduleStretch();
  }, 50 * 60_000);
}

/* ---------- dini gün selamı (günde bir) ---------- */
let holySaidOn = '';

const BIYIK_LINES = ['Bıyık dediğin böyle olur!', 'Maşallah, bugün de yerinde.', 'Hele bir burayım…'];

function scheduleIdle(): void {
  const idleLong = Date.now() - lastActive > 5 * 60_000;
  window.setTimeout(() => {
    if (isIdle()) {
      const hour = new Date().getHours();
      const night = hour >= 23 || hour < 6;
      const drowsy = sleepPhase(new Date(), settings.sleepStart, settings.sleepEnd) === 'drowsy';
      const holy = holyDay(new Date());
      const extraTespih = holy && holy.kind !== 'bayram' ? ['tespih', 'tespih'] : [];
      if (!drowsy && !night && settings.weatherMood && weather !== 'normal' && Math.random() < 0.25) {
        weatherReact();
        scheduleIdle();
        return;
      }
      const names = drowsy
        ? ['yawn', 'sleep', 'yawn']
        : night
        ? ['sleep', 'sleep', 'sleep', 'yawn', 'tespih']
        : idleLong
          ? ['tespih', 'book', 'biyik']
          : ['wave', 'cheer', 'tespih', 'book', 'biyik', 'biyik', 'selam', 'ikram', ...extraTespih, ...(settings.roam ? ['walk'] : [])];
      void IDLE_ACTIONS[names[Math.floor(Math.random() * names.length)]]();
    }
    scheduleIdle();
  }, rand(60, 150) * 1000); // sakin: gereksiz kıpırtı yok, iş anında konuşur
}

/* ---------- saat aralığı etkinlikleri (kare animasyonu) ---------- */
const ANIMS: Record<Activity, Anim | null> = {
  book: { frames: ['book'], ms: 1000 },
  stir: { frames: ['stir1', 'stir2'], ms: 300 },
  walk: null, // gerçek yürüme (walkOnce döngüsü)
  dumbbell: { frames: ['dumb1', 'dumb2'], ms: 600 },
  laptop: { frames: ['laptop1', 'laptop2'], ms: 300 },
  rest: { frames: ['tespih', 'sleep'], ms: 60_000 },
  sleep: { frames: ['sleep'], ms: 1000 },
  water: { frames: ['water', 'normal'], ms: 3000 },
  chores: { frames: ['happy'], ms: 1000 },
  pray: { frames: ['pray', 'tespih'], ms: 4000 },
  busy: { frames: ['normal'], ms: 1000 }, // tanınmayan vazife: sakin bekler
};

/** Kareler arası geçiş: yalnız setTimeout zinciri; sekme gizliyken durur, görününce sürer. */
function animLoop(): void {
  window.clearTimeout(animTimer);
  const a = activityAnim;
  if (!a || a.frames.length < 2 || document.hidden) return;
  animTimer = window.setTimeout(() => {
    animIdx = (animIdx + 1) % a.frames.length;
    renderPose();
    animLoop();
  }, a.ms);
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) animLoop();
});

async function activityWalkLoop(): Promise<void> {
  if (activityWalkRunning) return;
  activityWalkRunning = true;
  try {
    while (activityWalk) {
      if (!dragging && !falling) await walkOnce(true); // gezinme ayarından bağımsız
      await sleep(1500);
    }
  } finally {
    activityWalkRunning = false;
  }
}

function stopActivity(): void {
  window.clearTimeout(animTimer);
  activityAnim = null;
  activityWalk = false;
  img.classList.remove('chores', 'doze');
  renderPose();
}

/** Şimdiki etkinlik değiştiyse yeni etkinliğe geç; boşta animasyonları bastırır. */
function applyActivity(cur: CurrentActivity | null, today: string): void {
  const key = cur ? `${cur.task.id}:${today}:${cur.activity}` : '';
  if (key === activeKey) return;
  activeKey = key;
  stopActivity();
  if (!cur) return;
  chatter(activityBalloon(cur.task, cur.end), 6000);
  const anim = ANIMS[cur.activity];
  if (anim) {
    preloadPoses(anim.frames);
    activityAnim = anim;
    animIdx = 0;
    renderPose();
    animLoop();
  } else {
    activityWalk = true;
    void activityWalkLoop();
  }
  if (cur.activity === 'chores') img.classList.add('chores');
  if (cur.activity === 'sleep') {
    img.classList.add('doze');
    window.setTimeout(() => say('Zzz…', 6000), 6500);
  }
}

/** Uyku penceresi: derin uykuda sürekli sleep + Zzz; gezinme ve boşta hareket yok (bildirimler hariç). */
function applySleepWindow(phase: SleepPhase): void {
  if (phase === "deep" && !sleeping) {
    sleeping = true;
    walking = false;
    stopActivity();
    activeKey = "sleepwin";
    activityAnim = ANIMS.sleep;
    animIdx = 0;
    img.classList.add("doze");
    renderPose();
    say("Zzz…", 6000);
  } else if (phase !== "deep" && sleeping) {
    sleeping = false;
    activeKey = "";
    stopActivity();
  }
}

/** Gömülü JSON Rust'tan alınıp ayrıştırılır; modül önbelleği yoktur, çağıran yalnız ihtiyacını tutar. */
async function loadData<T>(name: 'ayetler' | 'hadisler' | 'program' | 'vecizeler' | 'fikralar'): Promise<T> {
  return JSON.parse(await invoke<string>('data_json', { name })) as T;
}

async function seedProgram(): Promise<void> {
  if (await getProgramSeeded()) return;
  if ((await getTasks()).length === 0) {
    const items = await loadData<ProgramItem[]>('program');
    const today = toDateStr(new Date());
    await setTasks(applyAreas(programToTasks(items, today, () => crypto.randomUUID()), await getAreas(), today));
  }
  await setProgramSeeded();
}

/* ---------- çay / kahve molası (mevcut water pozu + küçük CSS/SVG nesne; yalnız balon) ---------- */
const TEA_SVG =
  '<svg viewBox="0 0 20 28" aria-hidden="true"><ellipse cx="10" cy="25" rx="9" ry="2.4" fill="#fff" stroke="#bdb39c" stroke-width=".8"/><path d="M5 4 H15 L13.6 12 Q10 15 6.4 12 Z M6.4 12 Q10 15 13.6 12 L12 22 H8 Z" fill="#b3261e" fill-opacity=".85" stroke="#6e1410" stroke-width=".8"/><path d="M5.6 7 H14.4" stroke="#fff" stroke-opacity=".6" stroke-width=".8"/></svg>';
const COFFEE_SVG =
  '<svg viewBox="0 0 20 28" aria-hidden="true"><g class="steam" fill="none" stroke="#fff" stroke-width="1.1" stroke-linecap="round"><path d="M6 11 C4 8 8 6 6 3"/><path d="M10 11 C8 8 12 6 10 2"/><path d="M14 11 C12 8 16 6 14 3"/></g><ellipse cx="10" cy="25" rx="9" ry="2.4" fill="#fff" stroke="#bdb39c" stroke-width=".8"/><path d="M4 14 H16 L14.8 21 Q10 24 5.2 21 Z" fill="#fff" stroke="#8a7a60" stroke-width=".9"/><ellipse cx="10" cy="14" rx="6" ry="1.4" fill="#4a2a18"/><path d="M16 15 q3 .5 2 3 q-.6 1.4 -2.4 1.6" fill="none" stroke="#8a7a60" stroke-width=".9"/></svg>';
const TEA_LINES = ['Bir çay demleyelim mi, {a}?', 'Tavşan kanı bir çay iyi gider.', 'Çay olmadan mesai olmaz.'];
const COFFEE_LINES = ['Bir fincan kahvenin kırk yıl hatırı vardır.', 'Köpüklü bir dibek kahvesi içelim.', 'Kahve molası, efendim; biraz soluklanın.'];
const prop = document.createElement('div');
prop.id = 'prop';
prop.hidden = true;
charEl.append(prop);
const pickOne = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

function startBreak(): void {
  const hour = new Date().getHours();
  const coffee = Math.random() < (hour >= 7 && hour < 17 ? 0.6 : 0.2);
  const pose: Pose = coffee ? 'kahve' : 'cay';
  if (!hasPose(pose)) {
    prop.innerHTML = coffee ? COFFEE_SVG : TEA_SVG; // kare yoksa: su pozu + küçük çizim
    prop.hidden = false;
  }
  showPose(pose, 25_000);
  chatter(pickOne(coffee ? COFFEE_LINES : TEA_LINES), 6000);
  window.setTimeout(() => {
    prop.hidden = true;
    prop.innerHTML = '';
  }, 25_000);
}

function scheduleBreak(): void {
  window.setTimeout(() => {
    const hour = new Date().getHours();
    if (settings.teaBreaks && isIdle() && hour >= 7 && hour < 22 && sleepPhase(new Date(), settings.sleepStart, settings.sleepEnd) === null) startBreak();
    scheduleBreak();
  }, rand(90, 120) * 60_000);
}

/* ---------- odak sayacı (25/5, setTimeout zinciri) ve sessiz mod (yalnız bellekte) ---------- */
let focus: FocusState | null = null;
let focusTimer: number | undefined;
let quietUntil = 0;

const isQuiet = (): boolean => quietActive(quietUntil, Date.now());

/** Boşta gevezelik balonu: sessiz modda gösterilmez. */
function chatter(text: string, ms = 10_000): void {
  if (!isQuiet()) say(text, ms);
}

function enterFocusPose(): void {
  stopActivity();
  activeKey = 'focus'; // zamanlı etkinlikler odak bitene dek devreye girmez
  activityAnim = ANIMS.laptop;
  animIdx = 0;
  renderPose();
  animLoop();
}

function leaveFocusPose(): void {
  activeKey = ''; // sıradaki turda şimdiki etkinlik yeniden uygulanır
  stopActivity();
}

/** Odak evresi sürüyor mu (duraklatılmış değil). */
function focusing(): boolean {
  return focus?.phase === 'focus' && focus.pausedLeft === null;
}

/** Tek doğruluk kaynağı maskottur: durumu (ve varsa odak dakikasını) yazar, panele duyurur. */
async function saveFocus(minutes = 0): Promise<void> {
  if (minutes >= 1) await setFocusLog(addFocusLog(await getFocusLog(), toDateStr(new Date()), minutes));
  await setFocusSession(focus);
  await logFocusTask(minutes, toDateStr(new Date()), focus === null);
  await emit(FOCUS_EVENT);
}

function scheduleFocus(): void {
  window.clearTimeout(focusTimer);
  if (!focus || focus.pausedLeft !== null) return;
  focusTimer = window.setTimeout(onFocusTimer, Math.max(1000, focus.endsAt - Date.now()));
}

function onFocusTimer(): void {
  if (!focus) return;
  const r = advanceFocus(focus, Date.now(), focusConfig(settings));
  focus = r.state;
  if (r.event === 'focusDone') {
    leaveFocusPose();
    const text = focusDoneText(Math.round(r.state.durMs / 60_000));
    void notify(text);
    announce(text, 'gerin', 8000);
  } else if (r.event === 'restDone') {
    void notify(REST_DONE_TEXT);
    say(REST_DONE_TEXT, 6000);
    enterFocusPose();
  }
  if (r.event) void saveFocus(r.minutes);
  scheduleFocus();
}

function stopFocus(): void {
  if (!focus) return;
  window.clearTimeout(focusTimer);
  const minutes = focusedMinutes(focus, Date.now()); // erken bitirmede de (>= 1 dk) deftere yazılır
  const wasFocusing = focusing();
  focus = null;
  if (wasFocusing) leaveFocusPose();
  say('Odak sona erdi, elinize sağlık.', 4000);
  void saveFocus(minutes);
}

function beginFocus(): void {
  if (focus) return;
  if (sleeping) {
    say('Uyku vaktinde mesai olmaz, efendim.', 4000);
    void emit(FOCUS_EVENT);
    return;
  }
  const cfg = focusConfig(settings);
  focus = startFocus(Date.now(), cfg);
  enterFocusPose();
  say(`Mesaiye durduk, ${cfg.focusMin} dakika.`, 4000);
  scheduleFocus();
  void saveFocus();
}

function pauseOrResume(cmd: 'pause' | 'resume'): void {
  if (!focus) return;
  const wasFocusing = focusing();
  focus = cmd === 'pause' ? pauseFocus(focus, Date.now()) : resumeFocus(focus, Date.now());
  if (wasFocusing && !focusing()) leaveFocusPose();
  else if (!wasFocusing && focusing()) enterFocusPose();
  scheduleFocus();
  void saveFocus();
}

function focusCommand(cmd: FocusCmd): void {
  if (cmd === 'start') beginFocus();
  else if (cmd === 'stop') stopFocus();
  else pauseOrResume(cmd);
}

function toggleFocus(): void {
  if (focus) stopFocus();
  else beginFocus();
}

/** Açılışta kayıtlı oturumu sürdürür; kapalıyken süresi geçmişse (1 dk tolerans) deftere yazmadan atar. */
async function restoreFocus(): Promise<void> {
  const saved = await getFocusSession();
  if (!saved) return;
  if (saved.pausedLeft === null && saved.endsAt < Date.now() - 60_000) {
    await setFocusSession(null);
    return;
  }
  focus = saved;
  if (focusing()) enterFocusPose();
  scheduleFocus();
}

function toggleQuiet(): void {
  if (isQuiet()) {
    quietUntil = 0;
    say('Sessizlik bitti, buyurun efendim.', 4000);
  } else {
    quietUntil = Date.now() + QUIET_MS;
    say('Peki efendim, bir saat sesimi çıkarmam.', 3000);
  }
}

/* ---------- göz molası: 20 dakikada bir küçük balon ---------- */
function scheduleEyeBreak(): void {
  window.setTimeout(() => {
    if (settings.stretchBreaks && !sleeping && !isBusy() && !dragging && !isQuiet() && balloon.hidden) {
      say('Yirmi saniye uzağa bakın, gözler dinlensin.', 4000);
    }
    scheduleEyeBreak();
  }, 20 * 60_000);
}

/* ---------- bildirim ---------- */
async function notify(body: string, title = 'Seyit'): Promise<void> {
  try {
    let granted = await isPermissionGranted();
    if (!granted) granted = (await requestPermission()) === 'granted';
    if (granted) sendNotification({ title, body }); // sessiz: ses verilmez
  } catch {
    /* bildirim yoksa balon yine görünür */
  }
}

interface WordItem {
  id: string;
  text: string;
  source: string;
  ref?: string;
  attribution?: string;
  grade?: string;
}

/** Ayet/hadis: JSON yalnız gerektiğinde yüklenir, seçilenden başkası bellekte tutulmaz. */
async function deliverWord(kind: WordKind, slot: number, today: string): Promise<void> {
  const items = await loadData<WordItem[]>(kind === 'ayet' ? 'ayetler' : 'hadisler');
  const history = await getWordHistory();
  const w = pickWord(items, history, today, `${today}:${kind}:${slot}`);
  if (!w) return;
  history[w.id] = today;
  await setWordHistory(pruneHistory(history, today));
  const { title, source } = formatWord(kind, w);
  await setLastWord({ kind, title, text: w.text, source, date: today });
  await notify(`${w.text}\n${source}`, title);
  jump();
  announce(`${title}\n${truncate(w.text, 85)}`, 'read', 10_000);
}

/** Günlük vecize: halk atasözleri; 14 gün içinde tekrar etmez. Sessiz bildirim + balon. */
async function deliverMotto(slot: number, today: string): Promise<void> {
  const items = await loadData<Array<{ id: string; text: string }>>('vecizeler');
  const history = await getMottoHistory();
  const m = pickWord(items, history, today, `${today}:motto:${slot}`, MOTTO_REPEAT_DAYS);
  if (!m) return;
  history[m.id] = today;
  await setMottoHistory(pruneHistory(history, today, MOTTO_REPEAT_DAYS));
  const text = mottoLine(slot, m.text);
  await notify(text, 'Günün vecizesi');
  announce(text, slot === 1 ? 'happy' : 'selam', 9000);
}

/* ---------- fıkra (orta tık / menü) ---------- */
async function tellJoke(): Promise<void> {
  if (sleeping || dragging) return;
  if (isBusy()) {
    say('Mesai sürerken fıkra olmaz, efendim; sonra anlatırım.', 4000);
    return;
  }
  try {
    const items = await loadData<Array<{ id: string; text: string }>>('fikralar');
    const j = items[Math.floor(Math.random() * items.length)];
    if (j) announce(j.text, 'happy', Math.min(16_000, 5000 + j.text.length * 55));
  } catch {
    /* veri okunamazsa sessiz */
  }
}

/* ---------- zamanlayıcı ---------- */
function applyMood(next: Mood): void {
  mood = next;
  renderPose();
}

function poseFor(c: Candidate): Pose {
  if (c.key.startsWith('ramadan:iftar:')) return 'ikram';
  if (c.key.startsWith('water:')) return 'water';
  if (c.key.startsWith('prayer:')) return c.key.endsWith(':0') ? 'pray' : c.key.endsWith(':10') ? 'abdest' : 'surprised';
  return 'read';
}
const POSE_PRIORITY: Pose[] = ['ikram', 'pray', 'abdest', 'surprised', 'read', 'water'];

/**
 * Özel günler (sabah), kaza sorusu (yatsı + 60 dk sonra ya da ertesi sabah), Pazar karnesi (19:00'dan sonra):
 * uyanık ve boştayken, her biri bir kez; tur başına en çok biri. Kaza kendiliğinden yazılmaz, yalnız sorulur.
 */
async function gentleAsks(now: Date, today: string, sent: SentMap): Promise<void> {
  if (sleeping || sleepPhase(now, settings.sleepStart, settings.sleepEnd) !== null || !isIdle()) return;
  const remember = async (key: string): Promise<void> => {
    sent[key] = now.getTime();
    await setSent(pruneSent(sent, now));
  };

  const evening = await (await platform.store()).get<EveningLog>('evening') ?? {};
  const eKey = eveningReminder(now, timesByDate.get(today)?.isha ? prayerAt(today, timesByDate.get(today)!.isha) : undefined, evening, sent);
  if (eKey) {
    await remember(eKey);
    const text = 'Gününüzü kısaca değerlendirmek isterseniz Gün Sonu kartını doldurabilirsiniz.';
    void notify(text); announce(text, 'read', 12_000); return;
  }
  const spKey = specialKey(today);
  if (!(spKey in sent)) {
    const due = dueSpecials(await getSpecialDays(), today);
    await remember(spKey);
    const lines = [...due.today.map((d) => specialText(d, 'today')), ...due.tomorrow.map((d) => specialText(d, 'tomorrow'))];
    if (lines.length > 0) {
      const text = lines.join('\n');
      void notify(text);
      announce(text, 'happy', 12_000);
      return;
    }
  }

  if (settings.province) {
    const asked = await getKazaAsked();
    const target = kazaAskTarget(today, now, (d) => timesByDate.get(d), asked);
    if (target) {
      await setKazaAsked(pruneFlags({ ...asked, [target]: true }, today));
      const names = missedPrayers(today, now, (d) => timesByDate.get(d), await getPrayerDone(), await getKazaLogged(), ASK_DAYS)
        .filter((m) => m.date === target).map((m) => m.name);
      if (names.length > 0) {
        announce(askText(target === today ? 'Bugün' : 'Dün', names), 'read', 14_000);
        return;
      }
    }
  }

  const kKey = reportKey(today);
  if (karneDue(now) && !(kKey in sent)) {
    await remember(kKey);
    const text = reportText(weeklyReport(tasks, await getPrayerDone(), await getWater(), activeWaterGoal(await getAreas(), settings.waterGoal), today), address(settings));
    void notify(text);
    announce(text, 'happy', 16_000);
  }
}

let ticking = false;
let sadSaidOn = '';
let backupRetryAt = 0;
let autoBackupDay = '';

/** Gün başına bir kez otomatik yedek alır (yalnız vazife varsa); hata olursa en erken 30 dk sonra dener. */
async function maybeAutoBackup(today: string, now: Date): Promise<void> {
  if (tasks.length === 0 || autoBackupDay === today || now.getTime() < backupRetryAt) return;
  try {
    autoBackupDay = await getAutoBackupDay();
    if (autoBackupDay === today) return;
    const [{ collectBackup }, { backupStamp, buildBackup }] = await Promise.all([
      import('../backupFile'),
      import('../lib/backup'),
    ]);
    const data = await collectBackup();
    await invoke('backup_auto', { stamp: backupStamp(now), json: JSON.stringify(buildBackup(data, now)) });
    await setAutoBackupDay(today);
    autoBackupDay = today;
  } catch {
    backupRetryAt = now.getTime() + 30 * 60_000;
  }
}

async function tick(): Promise<void> {
  if (ticking) return;
  ticking = true;
  try {
    const now = new Date();
    const today = toDateStr(now);
    settings = await getSettings();
    tasks = await getTasks();

    const yesterday = addDays(today, -1);
    const tomorrow = addDays(today, 1);
    const res = await loadTimes(settings, daysFrom(yesterday, 3));
    timesByDate = new Map([...res].map(([d, r]) => [d, r.times]));

    const ws = weekStart(today);
    applyMood(moodFromScore(weekScore(tasks, ws, today)));
    const prevWs = addDays(ws, -7);
    const scores = await getWeekScores();
    const prev = weekScore(tasks, prevWs, today); // geçen hafta her turda yeniden hesaplanır (geç tamamlama/geri alma)
    if (prev !== null && scores[prevWs] !== prev) await setWeekScores({ ...scores, [prevWs]: prev });

    let sent = await getSent();
    const messages: string[] = [];
    const balloonMsgs: string[] = [];
    const poses: Pose[] = [];
    let taskPose: Pose | 'walk' | null = null;
    const quiet = isQuiet(); // sessiz modda yalnız namaz bildirimleri gelir
    const busy = isBusy(); // etkinlik sürerken yalnız namaz ve vazife hatırlatması gelir
    const asleep = sleepPhase(now, settings.sleepStart, settings.sleepEnd) === 'deep';

    if (settings.province && now.getHours() >= 4 && !(dailyKey(today) in sent) && !busy) {
      const pending = tasksForDate(tasks, today).filter((t) => !isDone(t, today));
      const n = currentNext();
      sent[dailyKey(today)] = now.getTime();
      const summary = dailySummaryText(pending, n ? `${PRAYER_LABELS[n.name]} ${n.time}` : undefined, dayPart(now, timesByDate.get(today)), hasName(settings) ? address(settings) : undefined);
      if (!quiet) {
        messages.push(summary);
        balloonMsgs.push(summary);
        poses.push('read');
      }
    }

    if (!quiet && !asleep) for (const reminder of dueReminders(tasks, now, sent)) {
      sent[reminder.key] = now.getTime();
      messages.push(reminder.body); balloonMsgs.push(reminder.body); poses.push('read');
    }

    if (!quiet && !asleep) {
      const missed = missedTasks(tasks, today, now, sent);
      if (missed.length > 0) {
        const text = missedText(missed.map((m) => m.task));
        for (const m of missed) for (const k of m.keys) sent[k] = now.getTime();
        messages.push(text);
        balloonMsgs.push(text);
        poses.push('read');
      }
    }

    // Gün sınırı: dün/bugün/yarın adayları (gece yarısı geçişinde kayıp olmasın); süzgeç gerçek zaman üzerinden.
    const cands = [yesterday, today, tomorrow]
      .flatMap((date) => buildCandidates({ date, times: timesByDate.get(date), tasks, settings }))
      .filter((c) => !(asleep && c.key.startsWith('prayer:') && c.key.endsWith(':10'))); // abdest uyarısı yalnız uyanıkken
    cands.push(...waterCandidates(today, activeWaterGoal(await getAreas(), settings.waterGoal)));
    if (ramadanActive(settings.ramadanMode, now)) cands.push(...ramadanCandidates(today, timesByDate.get(today), address(settings)));
    for (const c of dueCandidates(cands, now, sent)) {
      const keep = c.key.startsWith('prayer:') || c.key.startsWith('ramadan:'); // namaz ve Ramazan (sahur/iftar) her halde gelir
      if (busy && !keep && !c.key.startsWith('task:')) continue; // su vb.: etkinlik bitince (5 dk içinde) gelir
      if (quiet && c.key.startsWith('task:')) continue; // işaretlenmez: sessiz mod bitince kaçan hatırlatma olarak gelir
      sent[c.key] = now.getTime();
      if (quiet && !keep) continue;
      messages.push(c.body);
      const atPrayer = c.key.startsWith('prayer:') && c.key.endsWith(':0') && !c.key.includes(':sunrise:');
      balloonMsgs.push(atPrayer ? `${PRAYER_LABELS[c.key.split(':')[2] as PrayerName]} ezanı vakti, haydi namaza!` : c.body);
      poses.push(poseFor(c));
      if (c.key.startsWith('task:') && c.key.endsWith(':0')) {
        const t = tasks.find((x) => x.id === c.key.split(':')[1]);
        // Saatli etkinliği olan vazifede poz, etkinlik animasyonundan gelir (Task.act ve kelime tablosu); üstüne yazılmaz.
        if (t && activityOf(t) === 'busy') taskPose = poseForTask(t.title);
      }
    }

    const wordCands: Candidate[] = wordSlots(today).map((s) => ({ key: wordKey(today, s.slot), at: s.at, title: s.kind, body: '' }));
    // Söz uyku, sessiz mod ya da etkinlik sırasında verilmez; kaçırılan, uyanıkken (aynı gün) bir tur 30 sn'de bir söz olarak gelir.
    const wordsBlocked = busy || quiet || sleepPhase(now, settings.sleepStart, settings.sleepEnd) !== null;
    const dueWords = wordsBlocked ? [] : dueCandidates(wordCands, now, sent, 10 * 3600_000).slice(0, 1);
    for (const c of dueWords) sent[c.key] = now.getTime();

    if (messages.length > 0 || dueWords.length > 0) {
      await setSent(pruneSent(sent, now));
    }
    if (messages.length > 0) {
      for (const m of messages) await notify(m);
      if (poses.includes('surprised')) jump();
      const pose = POSE_PRIORITY.find((p) => poses.includes(p)) ?? null;
      const onlyWater = poses.length > 0 && poses.every((p) => p === 'water');
      announce(balloonMsgs.join('\n'), pose, onlyWater ? 5000 : 10_000);
      if (pose === 'pray') {
        jump();
        showPose('pray', busy ? 10_000 : 15 * 60_000); // vakit girince 15 dk dua pozu; etkinlik sürüyorsa yalnız mesaj süresi
      }
      // Saatli görev vakti: göreve uygun poz 60 sn (yürüme ise yürür)
      if (taskPose && pose !== 'pray') {
        if (taskPose === 'walk') void walkOnce(true);
        else showPose(taskPose, busy ? 10_000 : 60_000);
      }
    }
    for (const c of dueWords) await deliverWord(c.title as WordKind, Number(c.key.split(':')[2]), today);
    if (settings.dailyMotto && !wordsBlocked && messages.length === 0 && dueWords.length === 0) {
      const m = dueMotto(today, now, sent); // uyku/sessiz/etkinlik sırasında verilmez, pencere içinde boşta ilk anda gelir
      if (m) {
        sent[m.key] = now.getTime();
        await setSent(pruneSent(sent, now));
        await deliverMotto(m.slot, today);
      }
    }

    if (messages.length === 0 && dueWords.length === 0 && !quiet && !busy) await gentleAsks(now, today, sent);
    await maybeAutoBackup(today, now);

    if (messages.length === 0 && dueWords.length === 0 && mood === 'sad' && sadSaidOn !== today && balloon.hidden && !quiet && !busy) {
      sadSaidOn = today;
      say('Geciken işleriniz birikti!');
    }
    applySleepWindow(sleepPhase(now, settings.sleepStart, settings.sleepEnd));
    const holy = holyDay(now);
    if (holy && settings.province && !sleeping && !quiet && !busy && holyHourOk(holy, now, timesByDate.get(today)) && holySaidOn !== today) {
      holySaidOn = today;
      const msg = holyMessage(holy);
      showPose('selam', 6000);
      say(msg, 6000);
      void notify(msg);
    }
    if (!sleeping && !focusing()) applyActivity(currentActivity(tasks, today, now), today);
    if (!dragging && !walking) await settle(false); // görev çubuğu değiştiyse tabana oturt
  } catch (err) {
    console.error('tick', err);
  } finally {
    ticking = false;
  }
}

/* ---------- tıklama geçirgenliği: yalnız maskotun görünen pikselleri ve balon tepki verir ---------- */
const HIT_ALPHA = 40;
const HIT_TOL = 4; // px
const alphaMasks = new Map<string, { w: number; h: number; a: Uint8Array }>();
let ignoring = false;
const pet = newPet();
const GIGGLES = ['Gıdıklanıyorum, {a}!', 'Hah hah, yapmayın!', 'Hürmet, efendim, hürmet!'];

/** Poz görselinin alfa maskesi (doğal boyut, bir kez çizilip önbelleğe alınır); hazır değilse null. */
function alphaMask(): { w: number; h: number; a: Uint8Array } | null {
  const url = img.getAttribute('src') ?? '';
  const hit = alphaMasks.get(url);
  if (hit) return hit;
  if (img.complete && img.naturalWidth > 0) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.drawImage(img, 0, 0);
      const px = ctx.getImageData(0, 0, c.width, c.height).data;
      const a = new Uint8Array(c.width * c.height);
      for (let i = 0; i < a.length; i++) a[i] = px[i * 4 + 3];
      const m = { w: c.width, h: c.height, a };
      alphaMasks.set(url, m);
      return m;
    }
  }
  return null;
}

function inBox(r: DOMRect, x: number, y: number): boolean {
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

/** (x, y) pencere-göreli mantıksal nokta maskotta (±tolerans) ya da görünür balonda mı. */
function hitAt(x: number, y: number): boolean {
  if (dragging || holding || pressed) return true;
  if (!balloon.hidden && inBox(balloon.getBoundingClientRect(), x, y)) return true;
  const r = img.getBoundingClientRect();
  if (!inBox(r, x - HIT_TOL, y - HIT_TOL) && !inBox(r, x + HIT_TOL, y + HIT_TOL)) return false;
  const m = alphaMask();
  if (!m) return true; // maske hazır değil: güvenli taraf
  const s = Math.min(r.width / m.w, r.height / m.h); // object-fit: contain
  const ox = r.left + (r.width - m.w * s) / 2;
  const oy = r.top + (r.height - m.h * s) / 2;
  const flip = stage.classList.contains('flip');
  for (const [dx, dy] of [[0, 0], [-HIT_TOL, 0], [HIT_TOL, 0], [0, -HIT_TOL], [0, HIT_TOL], [-HIT_TOL, -HIT_TOL], [HIT_TOL, -HIT_TOL], [-HIT_TOL, HIT_TOL], [HIT_TOL, HIT_TOL]]) {
    const px = flip ? r.left + r.right - (x + dx) : x + dx; // yatay aynalı gösterimde x ters çevrilir
    const ix = Math.floor((px - ox) / s);
    const iy = Math.floor((y + dy - oy) / s);
    if (ix >= 0 && iy >= 0 && ix < m.w && iy < m.h && m.a[iy * m.w + ix] > HIT_ALPHA) return true;
  }
  return false;
}

function setIgnore(ignore: boolean): void {
  if (ignore === ignoring) return;
  ignoring = ignore;
  void win.setIgnoreCursorEvents(ignore).catch(() => {
    ignoring = !ignore;
  });
}

/* ---------- açılış ---------- */
async function boot(): Promise<void> {
  settings = await getSettings();
  renderPose();
  try {
    await applySize();
    await restorePosition();
  } finally {
    await win.show();
  }

  if (!(await getInitialized())) {
    await setInitialized();
  }
  // Kayıt her açılışta tazelenir (--autostart argümanlı); kullanıcı kapattıysa dokunulmaz.
  if (settings.autostart) await enable().catch(() => undefined);

  await listen(STATE_EVENT, async () => {
    const prev = settings.mascotSize;
    settings = await getSettings();
    if (prev !== settings.mascotSize) {
      await applySize();
      await settle(false);
    }
    void tick();
  });
  await listen<string>(REACT_EVENT, (e) => {
    announce(e.payload === 'prayer' ? 'Allah kabul etsin!' : 'Elinize sağlık!', 'happy', 6000);
  });

  await listen<FocusCmd>(FOCUS_CMD_EVENT, (e) => focusCommand(e.payload));
  await restoreFocus();

  await listen<[number, number]>('cursor-pos', (e) => {
    const hit = hitAt(e.payload[0], e.payload[1]);
    setIgnore(!hit);
    if (!hit || dragging || holding || pressed) petReset(pet);
    else if (petMove(pet, e.payload[0], performance.now()) && !sleeping) {
      showPose('happy', 2000); // sevilince gülümser
      pulseClass(img, 'wave', 1500);
      chatter(pickOne(GIGGLES), 3000);
    }
  });
  await listen('cursor-leave', () => {
    setIgnore(false);
    petReset(pet);
  });
  await seedProgram();
  scheduleRoam();
  scheduleIdle();
  scheduleStretch();
  scheduleEyeBreak();
  scheduleWeather(5000);
  scheduleBreak(); // tek zincir (eskiden her boşta turunda yeni zincir açılıyordu)
  if (hasPose('blink')) preloadPoses(['blink']);
  scheduleBlink(); // tek zincir, açılışta bir kez
  if (settings.province && sleepPhase(new Date(), settings.sleepStart, settings.sleepEnd) === null) {
    showPose('selam', 3500);
    say(greeting(new Date(), hasName(settings) ? address(settings) : undefined, timesByDate.get(toDateStr(new Date()))), 4000);
  }

  if (!settings.province) {
    say('Selamünaleyküm! Önce şehrinizi seçiniz.');
    await openPanel('settings');
  }
  await tick();
  window.setInterval(() => void tick(), TICK_MS);
}

void boot();
