import { invoke } from '@tauri-apps/api/core';
import { emit, listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { load } from '@tauri-apps/plugin-store';
import { fetch } from '@tauri-apps/plugin-http';
import { enable, disable } from '@tauri-apps/plugin-autostart';
import type { Platform } from './types';

export const platform: Platform = {
  mobile: false,
  store: () => load('seyit.json', { defaults: {}, autoSave: false }),
  fetch: (input, init) => fetch(input, { ...init, maxRedirections: 0 }),
  emit, listen, invoke,
  autostart: (enabled) => enabled ? enable() : disable(),
  onFocus: (fn) => getCurrentWindow().onFocusChanged((e) => { if (e.payload) fn(); }),
  face: async () => (await import('../mascot/mascot')).poseUrl('normal'),
};
