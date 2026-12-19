import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const outWgt = path.join(rootDir, 'eduSzpontTizen.wgt');

if (!fs.existsSync(distDir)) {
  console.error('Brak katalogu dist/. Najpierw uruchom npm run build.');
  process.exit(1);
}

const configXml = path.join(distDir, 'config.xml');
if (!fs.existsSync(configXml)) {
  console.error('Brak dist/config.xml!');
  process.exit(1);
}

const pyScript = `
import os, zipfile
dist = ${JSON.stringify(distDir)}
out = ${JSON.stringify(outWgt)}
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as zf:
    for root, _, files in os.walk(dist):
        for fn in sorted(files):
            full = os.path.join(root, fn)
            rel = os.path.relpath(full, dist)
            zf.write(full, rel)
print('Spakowano:', out, 'rozmiar:', os.path.getsize(out), 'bajtów')
`;

execFileSync('python3', ['-c', pyScript], { stdio: 'inherit' });
