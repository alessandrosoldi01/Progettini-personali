/* Esegue un comando con gli emulatori Firebase (Auth + Firestore, progetto fittizio demo-…).
   Se gli emulatori sono già avviati (npm run emulators) li usa, altrimenti li avvia con
   "firebase emulators:exec" e li spegne alla fine. Uso: node scripts/with-emulators.mjs "<comando>" */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cmd = process.argv.slice(2).join(' ');
if (!cmd) { console.error('Uso: node scripts/with-emulators.mjs "<comando>"'); process.exit(2); }

async function reachable() {
  try {
    const [a, b] = await Promise.all([fetch('http://127.0.0.1:8080/'), fetch('http://127.0.0.1:9099/')]);
    return a.ok && b.ok;
  } catch (e) { return false; }
}

function run(file, args) {
  return new Promise(resolve => {
    const p = spawn(file, args, { stdio: 'inherit', cwd: root });
    p.on('exit', code => resolve(code === null ? 1 : code));
  });
}

let code;
if (await reachable()) {
  code = await run('sh', ['-c', cmd]);
} else {
  const require = createRequire(import.meta.url);
  const pkgPath = require.resolve('firebase-tools/package.json');
  const bin = path.join(path.dirname(pkgPath), require(pkgPath).bin.firebase);
  code = await run(process.execPath, [bin, 'emulators:exec', '--only', 'auth,firestore', '--project', 'demo-budget-di-casa', cmd]);
}
process.exit(code);
