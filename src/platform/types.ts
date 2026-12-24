export interface StorageAdapter {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  save(): Promise<void>;
}
export interface Platform {
  mobile: boolean;
  store(): Promise<StorageAdapter>;
  fetch: typeof globalThis.fetch;
  emit(event: string, payload?: unknown): Promise<void>;
  listen<T>(event: string, handler: (event: { payload: T }) => void): Promise<() => void>;
  invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
  autostart(enabled: boolean): Promise<void>;
  onFocus(handler: () => void): Promise<() => void>;
  face(): Promise<string>;
}
