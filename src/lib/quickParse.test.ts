import { describe, expect, it } from 'vitest';
import { quickParse } from './quickParse';

const T = '2026-12-22'; // Salı
describe('yazarak vazife ekleme', () => {
  it.each([
    ['yarın 14.00 fizik ödevi teslim', { title: 'fizik ödevi', date: '2026-12-23', time: '14:00', deadline: true }],
    ['Her salı 10.00 Veri yapıları', { title: 'Veri yapıları', date: T, time: '10:00', repeat: { kind: 'weekly', days: [2] } }],
    ['her pazartesi ve çarşamba 9:30-11:00 ders', { title: 'ders', date: '2026-12-23', time: '09:30', endTime: '11:00', repeat: { kind: 'weekly', days: [1, 3] } }],
    ['hafta içi 07.15 spor', { title: 'spor', time: '07:15', repeat: { kind: 'weekdays' } }],
    ['Her gün kitap oku', { title: 'kitap oku', repeat: { kind: 'daily' } }],
    ['her ayın 5’inde kira', { title: 'kira', date: '2027-01-05', repeat: { kind: 'monthly' } }],
    ['cumaya kadar rapor', { title: 'rapor', date: '2026-12-25' }],
    ['salı günü berber', { title: 'berber', date: '2026-12-29' }],
    ['haftaya cuma sunum', { title: 'sunum', date: '2027-01-01' }],
    ['3 gün sonra ilaç al', { title: 'ilaç al', date: '2026-12-25' }],
    ['15 Ocak sınav', { title: 'sınav', date: '2027-01-15' }],
    ['12.01.2027 randevu saat 9', { title: 'randevu', date: '2027-01-12', time: '09:00' }],
    ['akşam 8’de annemi ara', { title: 'annemi ara', time: '20:00' }],
    ['akşam 8.30 ders', { title: 'ders', time: '20:30' }],
    ['gece 12 ilaç', { title: 'ilaç', time: '00:00' }],
    ['her ay 14:30 kira', { title: 'kira', time: '14:30', repeat: { kind: 'monthly' } }],
    ['! faturayı öde bugün', { title: 'faturayı öde', date: T, important: true }],
    ['İNGİLİZCE çalış YARIN', { title: 'İNGİLİZCE çalış', date: '2026-12-23' }],
  ])('%s', (text, want) => expect(quickParse(text, T)).toEqual(want));
  it.each(['Ekmek al', '5 elma al', 'Pazarlama ödevini yaz', 'Bölüm 99.99', '31/02 not', 'yarın', 'Cumalı köyü', 'saat 14:75 ders'])('olduğu gibi kalır: %s', (text) => {
    expect(quickParse(text, T)).toEqual({ title: text });
  });
});
