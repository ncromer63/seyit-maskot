import { disable, enable } from './platform';
import type { BackupData } from './lib/backup';
import { taskEdits } from './sync/merge';
import {
  getAreas, setAreas, getDefter, setDefter, getEvening, getFocusLog, getFocusLogPhone, getKaza, getKazaAsked, getKazaLogged, getLastWord, getMottoHistory,
  getPrayerDone, getSent, getSettings, getSpecialDays, getTasks, getWater, getWeekScores, getWordHistory,
  setEvening, setFocusLog, setFocusLogPhone, setKaza, setKazaAsked, setKazaLogged, setLastWord, setMottoHistory,
  setPrayerDone, setProgramSeeded, setSent, setSettings, setSpecialDays, setTasks, setWater, setWeekScores, setWordHistory,
  type LastWord,
} from './state';

/** Yedeğe giren tüm yerel veriyi toplar. */
export async function collectBackup(): Promise<BackupData> {
  const [
    tasks, settings, weekScores, prayerDone, water, wordHistory, mottoHistory, sent, lastWord,
    kaza, kazaAsked, kazaLogged, specialDays, focusLog, focusLogPhone, evening, defter, areas,
  ] = await Promise.all([
    getTasks(), getSettings(), getWeekScores(), getPrayerDone(), getWater(), getWordHistory(), getMottoHistory(), getSent(), getLastWord(),
    getKaza(), getKazaAsked(), getKazaLogged(), getSpecialDays(), getFocusLog(), getFocusLogPhone(), getEvening(), getDefter(), getAreas(),
  ]);
  return {
    tasks, settings, weekScores, prayerDone, water, wordHistory, mottoHistory, sent, lastWord,
    kaza, kazaAsked, kazaLogged, specialDays, focusLog, focusLogPhone, evening, defter, areas,
  };
}

/** Doğrulanmış yedek verisini store'a geri yazar; autostart ve program tohumu davranışı korunur. */
export async function restoreBackup(d: BackupData): Promise<void> {
  if (d.tasks) await setTasks(taskEdits(await getTasks(), d.tasks)); // yedekte olmayanlar silinmiş sayılır
  if (d.weekScores) await setWeekScores(d.weekScores);
  if (d.prayerDone) await setPrayerDone(d.prayerDone);
  if (d.water) await setWater(d.water);
  if (d.wordHistory) await setWordHistory(d.wordHistory);
  if (d.mottoHistory) await setMottoHistory(d.mottoHistory);
  if (d.sent) await setSent(d.sent);
  if (d.lastWord !== undefined) await setLastWord(d.lastWord as LastWord | null);
  if (d.kazaAsked) await setKazaAsked(d.kazaAsked);
  if (d.kazaLogged) await setKazaLogged(d.kazaLogged);
  if (d.kaza) await setKaza(d.kaza); // kayıtlardan sonra: sayaç, yazılan kazalarla uzlaşır (iki kez sayılmaz)
  if (d.specialDays) await setSpecialDays(d.specialDays);
  if (d.focusLog) await setFocusLog(d.focusLog);
  if (d.focusLogPhone) await setFocusLogPhone(d.focusLogPhone);
  if (d.evening) await setEvening(d.evening);
  if (d.defter) await setDefter(d.defter);
  if (d.areas) await setAreas(d.areas);
  if (d.tasks) await setProgramSeeded(); // yüklenen vazifelerin üstüne varsayılan program yeniden eklenmesin
  if (d.settings) {
    // Windows başlangıç kaydını da yedekteki tercihe eşitle (ayar kutusundaki gibi)
    if (typeof d.settings.autostart === 'boolean') await (d.settings.autostart ? enable() : disable()).catch(() => undefined);
    await setSettings(d.settings); // en sona: değişimi maskota duyurur
  }
}
