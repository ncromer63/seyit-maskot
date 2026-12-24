import '../panel/main';
import { emit } from '../platform';
import './mobile.css';

const update = (): void => {
  const el = document.getElementById('connection');
  if (el) { el.hidden = navigator.onLine; el.textContent = 'Çevrim dışı · Değişiklikleriniz bu cihazda saklanıyor, bağlanınca eşlenecek.'; }
};
window.addEventListener('online', update);
window.addEventListener('offline', update);
update();
if ('serviceWorker' in navigator) {
  // Bildirime dokununca ilgili sekme açılır.
  navigator.serviceWorker.addEventListener('message', (e: MessageEvent<{ type?: unknown; tab?: unknown }>) => {
    if (e.data?.type === 'goto-tab' && ['today', 'tasks', 'prayers'].includes(String(e.data.tab))) void emit('goto-tab', e.data.tab);
  });
}
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const hadWorker = !!navigator.serviceWorker.controller;
  let stale = false;
  // Yeni sürüm gelince sayfa arka plandayken yenilenir; yarım kalan yazı kaybolmaz.
  const refresh = (): void => { if (stale && document.hidden) location.reload(); };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadWorker) { stale = true; refresh(); } });
  // Bu kod sayfanın load olayından sonra da çalışabilir; o durumda olay beklenmez.
  const register = (): void => {
    void navigator.serviceWorker.register('./sw.js', { scope: './' }).then((reg) => {
      document.addEventListener('visibilitychange', () => { if (document.hidden) refresh(); else void reg.update().catch(() => undefined); });
    }).catch(() => undefined);
  };
  if (document.readyState === 'complete') register(); else window.addEventListener('load', register);
}
