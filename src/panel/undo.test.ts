import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { showUndo } from './undo';

class FakeEl {
  className = '';
  textContent = '';
  type = '';
  attrs: Record<string, string> = {};
  children: FakeEl[] = [];
  parent: FakeEl | null = null;
  listeners = new Map<string, Array<(e: unknown) => void>>();

  constructor(public tag: string) {}

  setAttribute(k: string, v: string): void {
    this.attrs[k] = v;
  }

  append(...nodes: FakeEl[]): void {
    for (const n of nodes) {
      n.parent = this;
      this.children.push(n);
    }
  }

  remove(): void {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }

  addEventListener(type: string, fn: (e: unknown) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }

  dispatch(type: string, event: unknown = {}): void {
    for (const fn of this.listeners.get(type) ?? []) fn(event);
  }

  contains(node: unknown): boolean {
    return node === this || this.children.some((c) => c.contains(node));
  }
}

let body: FakeEl;

beforeEach(() => {
  vi.useFakeTimers();
  body = new FakeEl('body');
  vi.stubGlobal('document', {
    body,
    createElement: (tag: string) => new FakeEl(tag),
  });
});

afterEach(() => {
  vi.runAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('showUndo', () => {
  it('ekler, role=status taşır ve süre dolunca kalkar', () => {
    const undo = vi.fn();
    showUndo('“Kitap” kaldırıldı.', undo, 8000);
    expect(body.children).toHaveLength(1);
    const bar = body.children[0];
    expect(bar.attrs.role).toBe('status');
    expect(bar.children[0].textContent).toBe('“Kitap” kaldırıldı.');
    expect(bar.children[1].textContent).toBe('Geri al');

    vi.advanceTimersByTime(7999);
    expect(body.children).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(body.children).toHaveLength(0);
    expect(undo).not.toHaveBeenCalled();
  });

  it('Geri al düğmesine basılınca geri almayı bir kez çağırır ve çubuğu kaldırır', () => {
    const undo = vi.fn();
    showUndo('“Kitap” kaldırıldı.', undo);
    const btn = body.children[0].children[1];
    btn.dispatch('click');
    btn.dispatch('click');
    expect(undo).toHaveBeenCalledTimes(1);
    expect(body.children).toHaveLength(0);
  });

  it('yeni çağrı eskisinin yerine geçer ve eski zamanlayıcıyı iptal eder', () => {
    showUndo('İlk', vi.fn(), 5000);
    vi.advanceTimersByTime(4000);
    showUndo('İkinci', vi.fn(), 8000);
    expect(body.children).toHaveLength(1);
    expect(body.children[0].children[0].textContent).toBe('İkinci');

    vi.advanceTimersByTime(2000);
    expect(body.children).toHaveLength(1);
    vi.advanceTimersByTime(6000);
    expect(body.children).toHaveLength(0);
  });

  it('fare veya odak üzerindeyken süreyi durdurur, ayrılınca kalan süreden devam eder', () => {
    showUndo('Bekle', vi.fn(), 8000);
    const bar = body.children[0];
    const btn = bar.children[1];

    vi.advanceTimersByTime(3000);
    bar.dispatch('mouseenter');
    vi.advanceTimersByTime(20000);
    expect(body.children).toHaveLength(1);

    bar.dispatch('focusin');
    bar.dispatch('mouseleave');
    vi.advanceTimersByTime(20000);
    expect(body.children).toHaveLength(1);

    // Fokus çubuk içindeki başka düğüme giderse süre yine durur
    bar.dispatch('focusout', { relatedTarget: btn });
    vi.advanceTimersByTime(10000);
    expect(body.children).toHaveLength(1);

    // Fokus çubuk dışına çıkınca kalan 5000 ms işler
    bar.dispatch('focusout', { relatedTarget: null });
    vi.advanceTimersByTime(4999);
    expect(body.children).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(body.children).toHaveLength(0);
  });
});
