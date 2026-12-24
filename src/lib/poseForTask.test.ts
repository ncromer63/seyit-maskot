import { describe, expect, it } from 'vitest';
import { poseForTask } from './poseForTask';

describe('poseForTask', () => {
  it.each([
    ['Kitap oku', 'book'], ['Ders çalış', 'book'], ['Çalışma planı', 'book'], ['ÇALIŞ', 'book'],
    ['Kuran oku', 'tespih'], ['Sabah zikir', 'tespih'], ['Tesbihat', 'tespih'], ['Dua et', 'tespih'], ['Tespih çek', 'tespih'],
    ['Biraz dinlen', 'sleep'], ['Şekerleme', 'sleep'], ['Uyu', 'sleep'],
    ['Yürüyüş yap', 'walk'], ['Spor', 'walk'], ['Koşuya çık', 'walk'],
    ['Alışveriş listesi', 'read'], ['Haftalık plan', 'read'], ['Faturayı öde', 'read'], ['', 'read'],
  ])('%s -> %s', (title, pose) => {
    expect(poseForTask(title)).toBe(pose);
  });
  it('sözcük başlangıcı eşleşir, ortası değil', () => {
    expect(poseForTask('Duvar boya')).toBe('read'); // "duvar" 'dua' ile başlamaz
    expect(poseForTask('Dualar')).toBe('tespih');
  });
});
