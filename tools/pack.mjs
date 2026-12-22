// Makes the download for friends: a folder with everything in it, Node included, so nothing has to be installed.
//   node tools/pack.mjs        (on Windows)
// It lands in build/. Node comes from nodejs.org and is checked against the fingerprints published there.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const NODE = 'v24.24.0';
const NAME = `node-${NODE}-win-x64`, TAR = 'C:/Windows/System32/tar.exe'; // Windows' own tar knows zip
const FOLDER = 'Tab to Discord', root = join(import.meta.dirname, '..'), build = join(root, 'build'), cache = join(build, 'cache');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const run = (program, args, options) => execFileSync(program, args, { stdio: ['ignore', 'ignore', 'inherit'], windowsHide: true, ...options });
const get = async (url) => { const answer = await fetch(url); if (!answer.ok) throw new Error(`${url}: ${answer.status}`); return Buffer.from(await answer.arrayBuffer()); };

async function fetchNode() {
  const archive = `${NAME}.zip`, file = join(cache, archive), site = `https://nodejs.org/dist/${NODE}`;
  if (!existsSync(file)) writeFileSync(file, await get(`${site}/${archive}`));
  const wanted = (await get(`${site}/SHASUMS256.txt`)).toString().split('\n').find((line) => line.endsWith(`  ${archive}`))?.split(' ')[0];
  if (!wanted || createHash('sha256').update(readFileSync(file)).digest('hex') !== wanted) { rmSync(file); throw new Error(`${archive} is not what nodejs.org says it should be`); }
  run(TAR, ['-xf', file, '-C', cache, `${NAME}/node.exe`, `${NAME}/LICENSE`]);
  return join(cache, NAME);
}

const stage = join(build, 'windows'), folder = join(stage, FOLDER);
rmSync(stage, { recursive: true, force: true });
mkdirSync(join(folder, 'runtime'), { recursive: true });
mkdirSync(cache, { recursive: true });
for (const item of ['extension', 'helper', 'package.json', 'package-lock.json', 'start.bat', 'LICENSE', 'THIRD-PARTY-LICENCES.txt']) {
  cpSync(join(root, item), join(folder, item), { recursive: true });
}
run('cmd.exe', ['/c', 'npm', 'ci', '--omit=dev', '--ignore-scripts', '--no-fund', '--no-audit', '--os=win32', '--cpu=x64'], { cwd: folder });
const node = await fetchNode();
cpSync(join(node, 'node.exe'), join(folder, 'runtime', 'node.exe'));
cpSync(join(node, 'LICENSE'), join(folder, 'runtime', 'LICENSE.txt'));
writeFileSync(join(folder, 'READ ME FIRST.txt'), [
  'TAB TO DISCORD (for Windows 10 or 11)', '',
  '1. Did you unzip this folder? (Right-click the zip, "Extract All".) Put it where it can stay, like Documents.',
  '2. Double-click start.bat.',
  '3. A page opens in your browser. It walks you through the rest, once.', '',
  'Every next time: start it, leave the black window open, and click the extension in Chrome.', '',
  'To remove it: remove the extension in Chrome, then delete this folder and the folder .tab-to-discord in your user folder.', '',
].join('\r\n'));

const out = join(build, `tab-to-discord-${version}-windows.zip`);
run(TAR, ['-a', '-cf', out, FOLDER], { cwd: stage });
console.log(`${out}  ${(statSync(out).size / 2 ** 20).toFixed(0)} MB`);
