// Our code lives in vault/ and patches/; tweb stays an untouched checkout plus what this script lays over it.
//   node scripts/tweb-overlay.mjs apply   copy vault/src, vault/tests into tweb/src and apply patches/*.patch
//   node scripts/tweb-overlay.mjs save    rewrite patches/0001-vault.patch from tweb's tracked-file changes
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tweb = path.join(root, 'tweb');
const patches = path.join(root, 'patches');
const git = (args, opts = {}) => spawnSync('git', ['-C', tweb, ...args], {encoding: 'utf8', ...opts});

function apply() {
  fs.cpSync(path.join(root, 'vault', 'src'), path.join(tweb, 'src'), {recursive: true, force: true});
  fs.cpSync(path.join(root, 'vault', 'tests'), path.join(tweb, 'src', 'tests'), {recursive: true, force: true});
  const list = fs.existsSync(patches) ? fs.readdirSync(patches).filter((f) => f.endsWith('.patch')).sort() : [];
  for(const name of list) {
    const file = path.join(patches, name);
    if(git(['apply', '--check', '--reverse', file]).status === 0) continue;
    const check = git(['apply', '--check', '--whitespace=nowarn', file]);
    if(check.status !== 0) {
      console.error(`patch ${name} does not apply:\n${check.stderr}`);
      process.exit(1);
    }
    execFileSync('git', ['-C', tweb, 'apply', '--whitespace=nowarn', file], {stdio: 'inherit'});
    console.log('applied', name);
  }
  console.log(`overlay ready (${list.length} patches)`);
}

function save() {
  // settingsSearch/generated.ts is rebuilt by tweb's own build, so a copy in the patch only goes stale.
  const diff = git(['diff', '--no-color', '--', '.', ':!src/lib/settingsSearch/generated.ts']).stdout;
  fs.mkdirSync(patches, {recursive: true});
  fs.writeFileSync(path.join(patches, '0001-vault.patch'), diff);
  console.log(`patch saved (${diff.split('\n').length} lines)`);
}

const command = {apply, save}[process.argv[2]];
if(!command) {
  console.error('usage: apply | save');
  process.exit(2);
}
command();
