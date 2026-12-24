let active: { el: HTMLElement; dismiss: () => void } | null = null;

/** Ekranın altında tek bir "Geri al" çubuğu gösterir; yeni çağrı eskisinin yerine geçer. */
export function showUndo(message: string, undo: () => void, ms = 8000): void {
  active?.dismiss();

  const bar = document.createElement('div');
  bar.className = 'undo-bar';
  bar.setAttribute('role', 'status');
  bar.setAttribute('aria-live', 'polite');

  const msg = document.createElement('span');
  msg.className = 'undo-msg';
  msg.textContent = message;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn undo-btn';
  btn.textContent = 'Geri al';

  bar.append(msg, btn);

  let remaining = Math.max(0, ms);
  let startedAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let hovered = false;
  let focused = false;
  let closed = false;

  const dismiss = (): void => {
    if (closed) return;
    closed = true;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    bar.remove();
    if (active?.el === bar) active = null;
  };

  const pause = (): void => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    remaining = Math.max(0, remaining - (Date.now() - startedAt));
  };

  const start = (): void => {
    if (closed || hovered || focused || timer !== undefined) return;
    startedAt = Date.now();
    timer = setTimeout(dismiss, remaining);
  };

  bar.addEventListener('mouseenter', () => {
    hovered = true;
    pause();
  });
  bar.addEventListener('mouseleave', () => {
    hovered = false;
    start();
  });
  bar.addEventListener('focusin', () => {
    focused = true;
    pause();
  });
  bar.addEventListener('focusout', (e) => {
    if (!bar.contains(e.relatedTarget as Node | null)) {
      focused = false;
      start();
    }
  });
  btn.addEventListener('click', () => {
    if (closed) return;
    dismiss();
    undo();
  });

  document.body.append(bar);
  active = { el: bar, dismiss };
  start();
}
