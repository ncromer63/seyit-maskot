import { adjustKaza, type Kaza, type FlagMap } from '../lib/kaza';
import { prayerDoneKey, type PrayerDone } from '../lib/prayerlog';

/** Three explicit answers; repeating an answer never increments the counter twice. */
export function prayerAnswer(done: PrayerDone, logged: FlagMap, kaza: Kaza, date: string, name: keyof Kaza, answer: 'prayed' | 'missed' | 'unknown') {
  const key = prayerDoneKey(date, name);
  const prayerDone = { ...done }, kazaLogged = { ...logged };
  delete prayerDone[key]; delete kazaLogged[key];
  if (answer === 'prayed') prayerDone[key] = true;
  if (answer === 'missed') kazaLogged[key] = true;
  return { prayerDone, kazaLogged, kaza: adjustKaza(kaza, name, Number(answer === 'missed') - Number(Boolean(logged[key]))) };
}
