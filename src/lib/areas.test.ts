import { describe, expect, it } from 'vitest';
import { groupWeekly } from '../panel/days';
import { editTasks, mergeTasks, rebaseTasks, validValue } from '../sync/merge';
import {
  activeWaterGoal, addArea, applyAreas, areaGoal, customGoals, diffAreas, endBefore, isHidden, patchAreas, listAreas, removeArea, renameArea, retire, setAreaGoal, setAreaState, setHidden, stateOf, validAreas,
  type Areas,
} from './areas';
import { pendingDeadlines } from './deadline';
import { DEFAULT_GOALS, weeklyGoals } from './goals';
import { isStopped, occursOn, overdueTasks, tasksForDate } from './recurrence';
import type { Task } from './types';

const T = '2026-12-23'; // çarşamba
const task = (p: Partial<Task> = {}): Task => ({ id: 'a', title: 'Ders', date: '2026-12-01', repeat: { kind: 'daily' }, remind: [], done: {}, category: 'Üniversite', ...p });

describe('alanı kapatma', () => {
  it('bugünden sonrasını durdurur, geçmişi ve işaretleri korur', () => {
    const { tasks: [t], areas } = setAreaState([task({ done: { '2026-12-20': '2026-12-20' } })], {}, 'Üniversite', 'done', T);
    expect(stateOf(areas, 'Üniversite')).toBe('done');
    expect(occursOn(t, T)).toBe(false);
    expect(occursOn(t, '2027-03-01')).toBe(false);
    expect(occursOn(t, '2026-12-20')).toBe(true);
    expect(occursOn(t, '2026-12-22')).toBe(true);
  });
  it('bugün yapılmış vazife bugün görünür kalır', () => {
    const { tasks: [t] } = setAreaState([task({ done: { [T]: T } })], {}, 'Üniversite', 'paused', T);
    expect(occursOn(t, T)).toBe(true);
    expect(occursOn(t, '2026-12-24')).toBe(false);
  });
  it('yeniden açınca aradaki günler kaçmış sayılmaz', () => {
    const closed = setAreaState([task()], {}, 'Üniversite', 'paused', '2026-12-10');
    const { tasks: [t], areas } = setAreaState(closed.tasks, closed.areas, 'Üniversite', 'on', T);
    expect(occursOn(t, '2026-12-15')).toBe(false);
    expect(occursOn(t, T)).toBe(true);
    expect(areas['a:Üniversite']).toMatchObject({ s: 'on', past: [{ to: expect.any(String) }] });
  });
  it('aynı gün kapatıp açmak iz bırakmaz; Ara ver -> Bitti ilk günü korur', () => {
    const a = setAreaState([task()], {}, 'Üniversite', 'paused', '2026-12-10');
    const b = setAreaState(a.tasks, a.areas, 'Üniversite', 'done', T);
    expect(b.areas['a:Üniversite']).toEqual({ s: 'done', from: '2026-12-10' });
    expect(b.tasks[0].off).toEqual([{ from: '2026-12-10' }]);
    const c = setAreaState([task()], {}, 'Üniversite', 'done', T);
    expect(setAreaState(c.tasks, c.areas, 'Üniversite', 'on', T).tasks[0].off).toBeUndefined();
  });
  it('tek seferlik, geciken ve son tarihli vazifeler de susar, açınca döner', () => {
    const list = [task({ id: 'g', repeat: { kind: 'none' }, date: '2026-12-20' }), task({ id: 's', repeat: { kind: 'none' }, date: '2026-12-30', deadline: true })];
    const c = setAreaState(list, {}, 'Üniversite', 'done', T);
    expect(overdueTasks(c.tasks, T)).toEqual([]);
    expect(pendingDeadlines(c.tasks)).toEqual([]);
    expect(tasksForDate(c.tasks, '2026-12-30')).toEqual([]);
    const o = setAreaState(c.tasks, c.areas, 'Üniversite', 'on', '2026-12-25');
    expect(pendingDeadlines(o.tasks)).toHaveLength(2 - 1);
    expect(tasksForDate(o.tasks, '2026-12-30')).toHaveLength(1);
  });
  it('başka alana ve silinmiş vazifeye dokunmaz; haftalık planda görünmez', () => {
    const list = [task(), task({ id: 'b', category: 'Finans' }), task({ id: 'c', deleted: true })];
    const { tasks } = setAreaState(list, {}, 'Üniversite', 'done', T);
    expect(tasks[1]).toBe(list[1]);
    expect(tasks[2]).toBe(list[2]);
    expect(groupWeekly(tasks.filter((t) => !t.deleted), T).daily.map((t) => t.id)).toEqual(['b']);
  });
});

describe('hedefler', () => {
  it('kapanan alanın hedefi düşer, geçen haftanınki kalır', () => {
    const { tasks } = setAreaState([task()], {}, 'Üniversite', 'done', T);
    expect(weeklyGoals(tasks, {}, '2026-12-21').rows.some((r) => r.area === 'Üniversite')).toBe(false);
    expect(weeklyGoals(tasks, {}, '2026-12-14').rows.find((r) => r.area === 'Üniversite')?.planned).toBe(DEFAULT_GOALS['Üniversite']);
  });
  it('yeni alan kendi hedefiyle sayılır', () => {
    const areas = setAreaGoal(addArea([], {}, 'Ehliyet') as Areas, 'Ehliyet', 90);
    const rows = weeklyGoals([task({ category: 'Ehliyet', title: 'Kitap oku', note: '30 dk', done: { [T]: T } })], {}, '2026-12-21', {}, customGoals(areas, '2026-12-27')).rows;
    expect(rows.find((r) => r.area === 'Ehliyet')).toEqual({ area: 'Ehliyet', planned: 90, actual: 30 });
    expect(rows.some((r) => r.area === 'Kitap')).toBe(false);
  });
});

describe('ad değiştirme', () => {
  it('vazifeler, durum ve hedef yeni ada geçer; program eski adı tanır', () => {
    const c = setAreaState([task()], {}, 'Üniversite', 'paused', T);
    const r = renameArea(c.tasks, c.areas, { 'Üniversite': 600 }, 'Üniversite', ' Yüksek lisans ');
    if (typeof r === 'string') throw new Error(r);
    expect(r.tasks[0].category).toBe('Yüksek lisans');
    expect(stateOf(r.areas, 'Yüksek lisans')).toBe('paused');
    expect(areaGoal(r.areas, r.goals, 'Yüksek lisans')).toBe(600);
    expect(r.goals['Üniversite']).toBe(0);
    expect(listAreas(r.tasks, r.areas).map((a) => a.name)).toEqual(['Yüksek lisans']);
    const [p] = applyAreas([task({ id: 'p' })], r.areas, T);
    expect(p.category).toBe('Yüksek lisans');
    expect(occursOn(p, T)).toBe(false);
    const back = renameArea(r.tasks, r.areas, r.goals, 'Yüksek lisans', 'Üniversite');
    if (typeof back === 'string') throw new Error(back);
    expect(applyAreas([task()], back.areas, T)[0].category).toBe('Üniversite');
  });
  it('boş ve var olan adı kabul etmez', () => {
    const list = [task(), task({ id: 'b', category: 'Finans' })];
    expect(renameArea(list, {}, {}, 'Finans', ' ')).toBe('empty');
    expect(renameArea(list, {}, {}, 'Finans', 'üniversite')).toBe('exists');
    expect(addArea(list, {}, 'FİNANS')).toBe('exists');
    expect(removeArea(addArea(list, {}, 'Yeni') as Areas, 'Yeni')).toEqual({});
  });
});

describe('bitiş günü ve silme', () => {
  it('until son gündür', () => {
    const t = task({ until: T });
    expect(occursOn(t, T)).toBe(true);
    expect(occursOn(t, '2026-12-24')).toBe(false);
  });
  it('işaretli tekrarlı vazife silinmez, biter', () => {
    expect(retire(task(), T)).toBeNull();
    expect(retire(task({ repeat: { kind: 'none' }, done: { '2026-12-01': '2026-12-01' } }), T)).toBeNull();
    expect(retire(task({ done: { '2026-12-20': '2026-12-20' } }), T)?.until).toBe('2026-12-22');
    expect(retire(task({ done: { [T]: T } }), T)?.until).toBe(T);
    expect(retire(task({ done: { '2026-12-02': '2026-12-02' }, until: '2026-12-05' }), T)?.until).toBe('2026-12-05');
  });
});

describe('bölümler ve eşitleme', () => {
  it('gizler, geri açar, suyu kapatır', () => {
    const a = setHidden({}, 'water', true);
    expect(isHidden(a, 'water')).toBe(true);
    expect(activeWaterGoal(a, 8)).toBe(0);
    expect(activeWaterGoal(setHidden(a, 'water', false), 8)).toBe(8);
  });
  it('geçerli kayıtları kabul, bozukları reddeder', () => {
    const stamp = (v: unknown) => ({ v, t: 1 });
    expect(validValue('areas', { 'a:Finans': stamp({ s: 'done', from: T }), 'hide:focus': stamp(true), 'hide:water': stamp(null) })).toBe(true);
    for (const bad of [{ 'hide:today': true }, { 'a:': { s: 'on' } }, { 'a:X': { s: 'yok' } }, { 'a:X': true }, { 'g:X': -1 }, { 'g:X': true }, { 'a:X': { s: 'done', from: '2026-13-01' } }]) {
      expect(validAreas(bad)).toBe(false);
    }
    expect(validValue('tasks', [task({ until: T, off: [{ from: T }] })])).toBe(true);
    expect(validValue('tasks', [task({ until: 'x' })])).toBe(false);
    expect(validValue('tasks', [task({ off: [{ from: 'x' }] })])).toBe(false);
  });
  it('kapalı dönem iki cihaz birleşince kaybolmaz', () => {
    const local = task({ updatedAt: 5, off: [{ from: T }] });
    expect(mergeTasks([local], [task({ updatedAt: 1 })])[0].off).toEqual([{ from: T }]);
  });
});

describe('inceleme bulguları', () => {
  it('bitiş gününden sonraki işaret geçmişte görünür kalır ama hatırlatılmaz', () => {
    const t = task({ until: '2026-12-20', done: { [T]: T } });
    expect(occursOn(t, T)).toBe(true);
    expect(occursOn(t, '2026-12-22')).toBe(false);
    expect(isStopped(t, T)).toBe(true);
  });
  it('kısmen yapılan vazife alanı kapanınca susar', () => {
    const t = task({ time: '20:30', remind: [0], partial: { [T]: T } });
    const { tasks } = setAreaState([t], {}, 'Üniversite', 'paused', T);
    expect(occursOn(tasks[0], T)).toBe(true);
    expect(isStopped(t, T)).toBe(false);
    expect(isStopped(tasks[0], T)).toBe(true);
  });
  it('arada günü gelen tek seferlik vazife açılınca geçmişi bozmaz, gecikende görünür', () => {
    const c = setAreaState([task({ repeat: { kind: 'none' }, date: '2026-12-15' })], {}, 'Üniversite', 'paused', '2026-12-10');
    const { tasks } = setAreaState(c.tasks, c.areas, 'Üniversite', 'on', T);
    expect(occursOn(tasks[0], '2026-12-15')).toBe(false);
    expect(overdueTasks(tasks, T)).toHaveLength(1);
  });
  it('bu hafta kapanan alanın geçen haftaki hedefi durur', () => {
    const areas = setAreaState([], { 'a:Ehliyet': { s: 'on' }, 'g:Ehliyet': 60 }, 'Ehliyet', 'done', T).areas;
    expect(customGoals(areas, '2026-12-20')).toEqual({ Ehliyet: 60 });
    expect(customGoals(areas, '2026-12-27')).toEqual({ Ehliyet: 0 });
  });
  it('program yenilenince işaretsiz geçmiş de kalır, bugünkü işaret taşınır', () => {
    const e = endBefore(task({ done: { [T]: T } }), T, true)!;
    expect([e.until, e.done, occursOn(e, '2026-12-22'), occursOn(e, T)]).toEqual(['2026-12-22', {}, true, false]);
    expect(endBefore(task({ date: T }), T, false)).toBeNull();
  });
  it('başka cihazdaki sonraki ad düzeltmesi kapatmayı ezmez; sonraki açma geçerlidir', () => {
    const base = editTasks([], [task()], 1);
    const closed = editTasks(base, [{ ...base[0], off: [{ from: T }], until: '2026-12-30' }], 5);
    const titled = editTasks(base, [{ ...base[0], title: 'Yeni ad' }], 9);
    for (const [m] of [mergeTasks(closed, titled), mergeTasks(titled, closed)]) expect(m).toMatchObject({ title: 'Yeni ad', off: [{ from: T }], until: '2026-12-30' });
    const opened = editTasks(closed, [task()], 12);
    for (const [m] of [mergeTasks(closed, opened), mergeTasks(opened, closed)]) { expect(m.off).toBeUndefined(); expect(m.until).toBeUndefined(); }
  });
  it('kapatırken arada gelen işaret ve ad kaybolmaz', () => {
    const base = [task({ done: { '2026-12-20': '2026-12-20' } })];
    const latest = [{ ...base[0], title: 'Yeni ad', done: { ...base[0].done, [T]: T } }];
    const [t] = rebaseTasks(latest, base, [{ ...base[0], off: [{ from: T }] }]);
    expect(t).toMatchObject({ title: 'Yeni ad', off: [{ from: T }], done: { '2026-12-20': '2026-12-20', [T]: T } });
    expect(rebaseTasks(latest, base, [{ ...base[0], done: {} }])[0].done).toEqual({ [T]: T });
    expect(rebaseTasks([], [], [task()])).toEqual([task()]);
  });
  it('alan kaydı yalnız değişen anahtarı taşır', () => {
    const before: Areas = { 'hide:water': true };
    const patch = diffAreas(before, setHidden(before, 'focus', true));
    expect(patch).toEqual({ 'hide:focus': true });
    expect(patchAreas({ 'hide:defter': true }, patch)).toEqual({ 'hide:defter': true, 'hide:focus': true });
    expect(patchAreas(before, diffAreas(before, {}))).toEqual({});
  });
});

describe('ikinci inceleme', () => {
  it('pazartesi yeniden açılan alanın geçen haftaki hedefi geri gelmez', () => {
    let areas = setAreaGoal(setAreaState([], {}, 'Kurs', 'paused', '2026-12-16').areas, 'Kurs', 60);
    areas = setAreaState([], areas, 'Kurs', 'on', '2026-12-21').areas;
    expect(validAreas(areas)).toBe(true);
    expect([customGoals(areas, '2026-12-13'), customGoals(areas, '2026-12-20'), customGoals(areas, '2026-12-27')]).toEqual([{ Kurs: 60 }, { Kurs: 0 }, { Kurs: 60 }]);
  });
  it('biri ara verirken öbürü bitiş günü koyarsa ikisi de kalır', () => {
    const base = editTasks([], [task()], 1);
    const paused = editTasks(base, [{ ...base[0], off: [{ from: T }] }], 5);
    const dated = editTasks(base, [{ ...base[0], until: '2026-12-30' }], 9);
    for (const [m] of [mergeTasks(paused, dated), mergeTasks(dated, paused)]) expect(m).toMatchObject({ off: [{ from: T }], until: '2026-12-30' });
  });
  it('yapıldı ve kısmen aynı gün birlikte kalmaz', () => {
    const base = [task()], latest = [task({ done: { [T]: T } })];
    const [t] = rebaseTasks(latest, base, [task({ partial: { [T]: T } })]);
    expect([t.done, t.partial]).toEqual([{}, { [T]: T }]);
  });
  it('silmeyi geri alınca arada gelen işaret durur', () => {
    const [t] = rebaseTasks([task({ deleted: true, done: { [T]: T } })], [], [task()]);
    expect(t.deleted).toBeUndefined();
    expect(t.done).toEqual({ [T]: T });
  });
  it('hedef, alanın durumundan ayrı tutulur; ad değişince taşınır', () => {
    const areas = setAreaGoal(setAreaState([], {}, 'Kurs', 'paused', T).areas, 'Kurs', 90);
    expect(areas).toEqual({ 'a:Kurs': { s: 'paused', from: T }, 'g:Kurs': 90 });
    const r = renameArea([], areas, {}, 'Kurs', 'Atölye');
    expect(typeof r === 'object' && r.areas).toEqual({ 'a:Atölye': { s: 'paused', from: T }, 'g:Atölye': 90, 'a:Kurs': { s: 'on', to: 'Atölye' } });
  });
  it('program yenilenince karşılığı bulunmayan bugünkü işaret silinmez', () => {
    expect(endBefore(task({ date: T, done: { [T]: T } }), T, false)).toMatchObject({ until: T, done: { [T]: T } });
  });
});
