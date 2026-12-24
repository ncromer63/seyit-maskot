import type { Platform } from './types';

// Vite removes the unused branch in the mobile build, including Tauri and mascot assets.
export const platform: Platform = (await (import.meta.env.MODE === 'mobile'
  ? import('./web') : import('./tauri'))).platform;
export const { invoke, emit, listen } = platform;
export const enable = (): Promise<void> => platform.autostart(true);
export const disable = (): Promise<void> => platform.autostart(false);
