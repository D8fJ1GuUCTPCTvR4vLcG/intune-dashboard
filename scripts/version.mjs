// Build version: YYYY.MM.DD.Commit. The VERSION file is the single source of truth.
//   node scripts/version.mjs bump   write the version of the commit being created
//   node scripts/version.mjs check  verify that VERSION matches HEAD
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FILE = fileURLToPath(new URL('../VERSION', import.meta.url));
const PATTERN = /^\d{4}\.\d{2}\.\d{2}\.\d+$/;

export function formatVersion(date, commit) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}.${commit}`;
}

const commitCount = () =>
  Number(execFileSync('git', ['rev-list', '--count', 'HEAD'], { encoding: 'utf8' }).trim());

const mode = process.argv[1] === fileURLToPath(import.meta.url) ? process.argv[2] : undefined;

if (mode === 'bump') {
  const version = formatVersion(new Date(), commitCount() + 1);
  writeFileSync(FILE, `${version}\n`);
  console.log(`Build version ${version}`);
} else if (mode === 'check') {
  const version = readFileSync(FILE, 'utf8').trim();
  const count = commitCount();
  if (!PATTERN.test(version) || Number(version.split('.')[3]) !== count) {
    console.error(`VERSION ${version} does not match commit count ${count}.`);
    process.exit(1);
  }
  console.log(`Build version ${version} matches HEAD.`);
}
