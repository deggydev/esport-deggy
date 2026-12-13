import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Versión visible en el juego: la de package.json + el commit desplegado (Vercel da el SHA).
const version = JSON.parse(readFileSync('./package.json', 'utf-8')).version;
let commit = process.env.VERCEL_GIT_COMMIT_SHA ?? '';
if (!commit) try { commit = execSync('git rev-parse HEAD').toString().trim(); } catch { commit = 'local'; }

export default defineConfig({
  define: {
    __VERSION__: JSON.stringify(version),
    __COMMIT__: JSON.stringify(commit.slice(0, 7)),
    __FECHA__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')),
  },
});
