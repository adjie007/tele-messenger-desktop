// Fetches the upstream web client at the exact commit this overlay is built against.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tweb = path.join(root, 'tweb');
const repo = 'https://github.com/morethanwords/tweb.git';
const commit = 'e37907d1a27e39f07743571e68fbf13aa803f7c7';

function run(args, cwd = tweb) {
  const result = spawnSync('git', args, {cwd, stdio: 'inherit'});
  if(result.status !== 0) process.exit(result.status ?? 1);
}

function head() {
  const result = spawnSync('git', ['-C', tweb, 'rev-parse', '--verify', 'HEAD'], {encoding: 'utf8'});
  return result.status === 0 ? result.stdout.trim() : undefined;
}

if(head() !== commit) {
  if(!head()) {
    fs.rmSync(tweb, {recursive: true, force: true});
    fs.mkdirSync(tweb, {recursive: true});
    run(['init']);
    run(['remote', 'add', 'origin', repo]);
  } else if(!fs.existsSync(path.join(tweb, '.git'))) {
    run(['init']);
    run(['remote', 'add', 'origin', repo]);
  }

  console.log(`fetching pinned tweb commit ${commit}`);
  run(['fetch', '--depth', '1', 'origin', commit]);
  run(['checkout', '--detach', 'FETCH_HEAD']);
}
console.log(`tweb ready at ${commit}`);
