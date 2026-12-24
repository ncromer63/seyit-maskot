import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
import { readFileSync, writeFileSync, readdirSync, copyFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

export function shellVersion(files: string[], read: (file: string) => Uint8Array): string {
  const hash = createHash('sha256');
  for (const file of [...files].sort()) {
    hash.update(file);
    const bytes = read(file);
    hash.update(String(bytes.length) + ':');
    hash.update(bytes);
  }
  return hash.digest('hex');
}

export default defineConfig(({ mode }) => {
  const mobile = mode === 'mobile';
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  if (env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY && !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(env.VITE_SUPABASE_URL)) throw new Error('Invalid Supabase project URL');
  // Kişisel haftalık program (git dışı) varsa yalnız masaüstü paketine girer; testler ve depo örnek programı kullanır.
  const localProgram = resolve('src/data/program.local.json');
  const program = mobile ? resolve('src/data/program.mobile.json') : !process.env.VITEST && existsSync(localProgram) ? localProgram : null;
  return {
    clearScreen: false,
    base: mobile ? './' : '/',
    // Herkese açık telefon paketine program girmez; telefon vazifeleri senkronla alır.
    resolve: program ? { alias: [{ find: /^.*\/data\/program\.json$/, replacement: program }] } : undefined,
    server: { port: 1420, strictPort: true, host: '127.0.0.1' },
    plugins: mobile ? [{
      name: 'seyit-mobile-shell',
      transformIndexHtml: {
        order: 'post' as const,
        handler: () => [
          { tag: 'link', attrs: { rel: 'manifest', href: './manifest.webmanifest' }, injectTo: 'head' as const },
          { tag: 'link', attrs: { rel: 'apple-touch-icon', href: './icon-192.png' }, injectTo: 'head' as const },
        ],
      },
      writeBundle() {
        const out = resolve('dist-mobile');
        copyFileSync(resolve(out, 'mobile.html'), resolve(out, 'index.html'));
        for (const file of ['manifest.webmanifest', 'icon-192.png', 'icon-512.png']) copyFileSync(resolve(file), resolve(out, file));
        const assets = readdirSync(resolve(out, 'assets')).map(file => `assets/${file}`);
        const shell = ['index.html', 'mobile.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', ...assets];
        const hash = shellVersion(shell, file => readFileSync(resolve(out, file)));
        writeFileSync(resolve(out, 'sw.js'), readFileSync('sw.js', 'utf8').replace('__SHELL__', JSON.stringify(shell)).replace('__VERSION__', String(hash)));
      },
    }] : [],
    build: {
      target: 'es2022', outDir: mobile ? 'dist-mobile' : 'dist',
      rollupOptions: { input: (mobile ? { mobile: 'mobile.html' } : { main: 'index.html', panel: 'panel.html' }) as Record<string, string> },
    },
    test: { include: ['src/**/*.test.ts'], environment: 'node' },
  };
});
