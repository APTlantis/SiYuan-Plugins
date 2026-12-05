import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { zipSync } from 'fflate';

const directory = new URL('../', import.meta.url);
const output = new URL('dist/', directory);
await mkdir(output, { recursive: true });

const bundle = await build({
  absWorkingDir: fileURLToPath(directory),
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'browser',
  format: 'cjs',
  target: 'es2022',
  external: ['siyuan'],
  footer: { js: 'module.exports = module.exports.default;' },
  legalComments: 'inline',
  write: false,
});

const files = { 'index.js': bundle.outputFiles[0].contents };
for (const name of ['index.css', 'plugin.json', 'README.md']) {
  files[name] = await readFile(new URL(name, directory));
}

for (const [name, bytes] of Object.entries(files)) {
  await writeFile(new URL(name, output), bytes);
}

const mtime = new Date(2000, 0, 1);
await writeFile(new URL('package.zip', output), zipSync(files, { mtime }));
