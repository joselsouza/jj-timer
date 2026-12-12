// Copia o APK de release assinado para o build do site (apps/web/dist/app.apk)
// e grava app.json com versão, tamanho e SHA-256 para a página /#/app.
// O APK não fica em public/ de propósito: senão ele entraria no próprio app
// Android (que embute o build web) e no git.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const apk = join(root, 'android/app/build/outputs/apk/release/app-release.apk');
const meta = join(root, 'android/app/build/outputs/apk/release/output-metadata.json');
const dist = join(root, 'apps/web/dist');

if (!existsSync(apk)) {
  console.error('✘ APK de release não encontrado. Rode antes: npm run android:release');
  process.exit(1);
}
if (!existsSync(dist)) {
  console.error('✘ apps/web/dist não existe. Rode o build do site antes.');
  process.exit(1);
}

const buf = readFileSync(apk);
const out = JSON.parse(readFileSync(meta, 'utf8')).elements?.[0] ?? {};
let commit = '';
try {
  commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root }).toString().trim();
} catch {
  /* sem git */
}
const info = {
  file: 'app.apk',
  versionName: out.versionName ?? '',
  versionCode: out.versionCode ?? 0,
  bytes: statSync(apk).size,
  sha256: createHash('sha256').update(buf).digest('hex'),
  builtAt: statSync(apk).mtime.toISOString(),
  commit,
};
copyFileSync(apk, join(dist, 'app.apk'));
writeFileSync(join(dist, 'app.json'), JSON.stringify(info, null, 2));
console.log(`✔ app.apk ${info.versionName} (${(info.bytes / 1048576).toFixed(1)} MB) sha256 ${info.sha256.slice(0, 16)}…`);
