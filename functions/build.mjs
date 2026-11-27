// Bundle chaque function (son code + functions/lib + shared/ + node-appwrite) dans <function>/dist/main.js.
// Le déploiement n'a donc besoin ni de `npm install` ni d'accès à shared/ côté serveur.
import { build } from 'esbuild';
import { readdirSync, existsSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const only = process.argv.slice(2);
const fns = readdirSync(root, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(root, d.name, 'src', 'main.ts')))
  .map((d) => d.name)
  .filter((n) => only.length === 0 || only.includes(n));

for (const name of fns) {
  const dir = join(root, name);
  rmSync(join(dir, 'dist'), { recursive: true, force: true });
  await build({
    entryPoints: [join(dir, 'src', 'main.ts')],
    outfile: join(dir, 'dist', 'main.js'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node21',
    tsconfig: join(root, 'tsconfig.json'),
    sourcemap: false,
    minify: true,
    legalComments: 'none',
    // Certaines dépendances CommonJS appellent require() : on le fournit dans le bundle ESM.
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
    logLevel: 'warning',
  });
  // Le runtime Node charge dist/main.js comme module ESM grâce à ce package.json minimal.
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({ name, private: true, type: 'module', main: 'dist/main.js' }, null, 2) + '\n',
  );
  console.log(`✓ ${name}`);
}
