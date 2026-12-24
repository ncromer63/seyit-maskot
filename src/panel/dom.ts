import { createElement, type IconNode } from 'lucide';

export type Child = Node | string | null | false;

export const icon = (node: IconNode): SVGElement => createElement(node, { 'aria-hidden': 'true' });

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {}, ...kids: Child[]
): HTMLElementTagNameMap[K] {
  const { class: cls, ...rest } = props;
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  Object.assign(el, rest);
  for (const k of kids) if (k) el.append(k); // dizgiler düz metin olarak eklenir
  return el;
}

/** Odak anahtarı: yeniden çizimde klavye odağı aynı denetime geri verilir. */
export function fk<T extends HTMLElement>(el: T, key: string): T {
  el.dataset.fk = key;
  return el;
}
