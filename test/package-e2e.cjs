const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { dirname, join, resolve } = require('node:path');
const { test } = require('node:test');

const repo = resolve(__dirname, '..');
const npm = process.env.npm_execpath;

function runNode(args, cwd) {
  return execFileSync(process.execPath, args, { cwd, encoding: 'utf8' });
}

test('build artifact works when installed from the npm tarball', (t) => {
  const consumer = mkdtempSync(join(tmpdir(), 'csv-tools-e2e-'));
  t.after(() => rmSync(consumer, { recursive: true, force: true }));

  const [pack] = JSON.parse(runNode([npm, 'pack', '--json', '--pack-destination', consumer], repo));
  const files = pack.files.map(({ path }) => path);
  for (const path of ['dist/index.js', 'dist/index.d.ts', 'LICENSE', 'README.md', 'package.json']) {
    assert.ok(files.includes(path), `Missing from tarball: ${path}`);
  }
  assert.deepEqual(files.filter(path => !path.startsWith('dist/')).sort(), [
    'LICENSE', 'README.md', 'package.json',
  ]);
  writeFileSync(join(consumer, 'package.json'), '{"name":"csv-tools-test-consumer","private":true}\n');
  runNode([
    npm, 'install', '--offline', '--omit=dev', '--no-audit', '--no-fund', '--ignore-scripts',
    join(consumer, pack.filename),
  ], consumer);

  writeFileSync(join(consumer, 'commonjs.cjs'), String.raw`
const assert = require('node:assert/strict');
const { fromJSON, toJSON } = require('csv-tools');

const rows = [{ account: { id: '007' }, note: ' hello,\r\nworld ', count: 42, active: true }];
const csv = fromJSON(rows, ';');
assert.equal(csv, '"account.id";"note";"count";"active"\r\n"007";" hello,\r\nworld ";42;true');
const parsed = toJSON('\uFEFF' + csv, ';', { preserveValueSpaces: true });
assert.deepEqual(JSON.parse(JSON.stringify(parsed)), rows);

for (const separator of ['\n', '\r\n', '\r']) {
  const input = ['a,b', '', '1,2', '', '3,4'].join(separator);
  assert.deepEqual(JSON.parse(JSON.stringify(toJSON(input))), [{ a: 1, b: 2 }, { a: 3, b: 4 }]);
}
assert.equal(toJSON('space\r\n ', { strict: true })[0].space, ' ');
assert.equal(toJSON('space\r\n ', { preserveValueSpaces: true })[0].space, ' ');
assert.throws(() => toJSON('a,a.b\n0,2'), /Conflicting CSV header paths at "a"/);
assert.throws(() => toJSON('a.b,a\n2,1'), /Conflicting CSV header paths at "a"/);
assert.throws(() => fromJSON('texto'), /The array must contain at least one JSON object/);
assert.throws(() => fromJSON([{ account: '007' }, null]), {
  name: 'TypeError',
  message: 'Row at index 1 must be an object',
});
assert.equal(fromJSON([{ constructor: 'ignored', account: { prototype: 'ignored', id: '007' } }]),
  '"account.id"\r\n"007"');
`);
  runNode(['commonjs.cjs'], consumer);

  writeFileSync(join(consumer, 'module.mts'), String.raw`
import { CsvParseError, fromJSON, toJSON, type CsvToJsonOptions } from 'csv-tools';

const options: CsvToJsonOptions = { strict: true };
const csv: string = fromJSON([{ value: 42, missing: null }, { value: 7 }]);
const rows: unknown[] = toJSON(csv, options);
if (JSON.stringify(rows) !== '[{"value":42},{"value":7}]') {
  throw new Error('Unexpected ESM round-trip result');
}
try {
  toJSON('a\nb', options);
  throw new Error('Expected strict parsing to reject LF');
} catch (error) {
  if (!(error instanceof CsvParseError) || error.line !== 1) throw error;
}
`);
  const tsc = join(dirname(require.resolve('typescript/package.json')), 'bin', 'tsc');
  runNode([tsc, '--strict', '--module', 'node16', 'module.mts'], consumer);
  runNode(['module.mjs'], consumer);

  const example = join(repo, 'examples', 'sample3.js');
  assert.deepEqual(JSON.parse(runNode([example], consumer)), [
    { first_name: 'Dennis', last_name: 'Anderson', gender: 'Male' },
    { first_name: 'Peter', last_name: 'Hicks', gender: 'Male' },
  ]);

  const installedExamples = join(consumer, 'node_modules', 'csv-tools', 'examples');
  mkdirSync(installedExamples);
  const exampleWithoutCsv = join(installedExamples, 'sample3.js');
  copyFileSync(example, exampleWithoutCsv);
  const failure = spawnSync(process.execPath, [exampleWithoutCsv], { cwd: consumer, encoding: 'utf8' });
  assert.equal(failure.status, 1);
  assert.equal(failure.stdout, '');
  assert.match(failure.stderr, /ENOENT.*data\.csv/);
});
