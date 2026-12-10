#!/usr/bin/env node
// Puts an Android build on the website's download page (/download): copies the APK to public/downloads/ and lists it
// in public/downloads/builds.json, newest first. Commit both and deploy the website to publish it.
//
//   node scripts/add-build.mjs android/app/build/outputs/apk/release/app-release.apk 1.2.1 notes.md
//   node scripts/add-build.mjs app-release.apk 1.2.1 "- Faster start\n- Fixed the share button" --date=2026-12-24T18:00:00Z
//
// The notes (a file or text) are short markdown bullets, shown under the version. Only add APKs signed with the
// release key: debug-key builds can't install over the ones people already have.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')));
const [apk, version, notesArg = ''] = args.filter((a) => !a.startsWith('--'));
if (!apk || !/^\d+\.\d+\.\d+$/.test(version || '')) {
  console.error('Usage: node scripts/add-build.mjs <apk> <major.minor.patch> [notes file or text] [--date=ISO]');
  process.exit(1);
}

const dir = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'downloads');
fs.mkdirSync(dir, { recursive: true });
const file = `Betcha-${version}.apk`;
const bytes = fs.readFileSync(apk);
if (bytes.subarray(0, 2).toString() !== 'PK') throw new Error(`${apk} is not an APK`);
fs.writeFileSync(path.join(dir, file), bytes);

const notes = fs.existsSync(notesArg) ? fs.readFileSync(notesArg, 'utf8').trim() : notesArg.replace(/\\n/g, '\n').trim();
const manifestPath = path.join(dir, 'builds.json');
const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : { builds: [] };
manifest.builds = manifest.builds.filter((b) => b.version !== version);
manifest.builds.push({
  version,
  date: flags.date || new Date().toISOString(),
  file,
  size: bytes.length,
  sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
  notes,
});
const code = (v) => v.split('.').reduce((n, p) => n * 1000 + Number(p), 0);
manifest.builds.sort((a, b) => code(b.version) - code(a.version));
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(`Added ${file} (${(bytes.length / 1024 / 1024).toFixed(1)} MB). ${manifest.builds.length} build(s) listed.`);
