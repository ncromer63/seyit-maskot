import type { Settings } from './types';

type AddressSettings = Pick<Settings, 'userName' | 'honorific'>;

/** Ad girilmişse true. */
export const hasName = (s: AddressSettings): boolean => (s.userName ?? '').trim().length > 0;

/** Unvanın tek başına hitap biçimi: "Paşa" → "paşam", "Bey" → "beyim". */
const VOCATIVE: Record<string, string> = {
  Efendi: 'efendim', Bey: 'beyim', Beyefendi: 'beyefendi', Çelebi: 'çelebim', Ağa: 'ağam', Paşa: 'paşam', Hoca: 'hocam',
  Hafız: 'hafızım', Usta: 'ustam', Reis: 'reisim', Hanım: 'hanımefendi', Hanımefendi: 'hanımefendi', Sultan: 'sultanım',
};

/** Hitap: ad varsa "Ömer Bey"; ad yoksa unvanın hitap biçimi ("paşam"); ikisi de yoksa "efendim". */
export function address(s: AddressSettings): string {
  const name = (s.userName ?? '').trim();
  if (!name) return VOCATIVE[s.honorific] ?? 'efendim';
  return [name, s.honorific].filter(Boolean).join(' ');
}
