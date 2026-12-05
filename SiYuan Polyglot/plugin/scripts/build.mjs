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
  metafile: true,
  write: false,
});

const files = { 'index.js': bundle.outputFiles[0].contents };
for (const name of ['index.css', 'plugin.json', 'README.md']) {
  const content = await readFile(new URL(name, directory), 'utf8');
  files[name] = Buffer.from(content.replace(/\r\n/g, '\n'));
}

const bundled = new Set();
for (const path of Object.keys(bundle.metafile.inputs)) {
  const match = /^node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(path);
  if (match) bundled.add(match[1]);
}
const notices = [];
for (const name of [...bundled].sort()) {
  const root = new URL(`node_modules/${name}/`, directory);
  const metadata = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
  const license = await readFile(new URL('LICENSE', root), 'utf8');
  notices.push(`${name} ${metadata.version}\n\n${license.replace(/\r\n/g, '\n').trim()}`);
}
files['THIRD-PARTY-NOTICES.txt'] = Buffer.from(notices.join('\n\n----------------------------------------\n\n') + '\n');

for (const [name, bytes] of Object.entries(files)) {
  await writeFile(new URL(name, output), bytes);
}

const mtime = new Date(2000, 0, 1);
await writeFile(new URL('package.zip', output), zipSync(files, { mtime }));
