// Clones the upstream web client at the exact commit this overlay is built against (or checks it out when it differs).
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tweb = path.join(root, 'tweb');
const repo = 'https://github.com/morethanwords/tweb.git';
const commit = 'e37907d1a27e39f07743571e68fbf13aa803f7c7';

function git(args, cwd = root) {
  const result = spawnSync('git', args, {cwd, stdio: 'inherit'});
  if(result.status !== 0) process.exit(result.status ?? 1);
  return result;
}

if(!fs.existsSync(path.join(tweb, '.git'))) {
  console.log(`cloning ${repo} into tweb/`);
  git(['clone', repo, 'tweb']);
}

const head = spawnSync('git', ['-C', tweb, 'rev-parse', 'HEAD'], {encoding: 'utf8'}).stdout.trim();
if(head !== commit) {
  console.log(`checking out pinned tweb commit ${commit}`);
  git(['-C', tweb, 'checkout', commit]);
}
console.log(`tweb ready at ${commit}`);
