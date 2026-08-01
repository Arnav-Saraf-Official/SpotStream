#!/usr/bin/env node
/**
 * SpotStream release manager
 * ---------------------------
 * Usage:
 *   node scripts/release.mjs build                 — build all release artifacts locally (no tag)
 *   node scripts/release.mjs patch                 — bump patch (0.1.0 → 0.1.1), tag, push
 *   node scripts/release.mjs minor                 — bump minor (0.1.0 → 0.2.0), tag, push
 *   node scripts/release.mjs major                 — bump major (0.1.0 → 1.0.0), tag, push
 *   node scripts/release.mjs <exact>               — set an exact version (e.g. node scripts/release.mjs 0.5.0)
 *
 * Flags:
 *   --dry-run   — print what would change without writing files or running git
 *   --no-build  — skip the full local artifact build during version bumps
 *
 * The version bump flow:
 *   1. Reads the current version from ./package.json (single source of truth)
 *   2. Bumps it (patch/minor/major) and writes it to every place a version lives:
 *      - root, shared, host, client package.json
 *      - host/src/lib/server/system-info.ts            (server-reported version)
 *      - host/src/routes/+page.svelte                  (dashboard badge)
 *      - client/src/lib/components/Sidebar.svelte      (client sidebar footer)
 *      - client/src/pages/Settings.svelte              (client settings footer)
 *      - client/android/app/build.gradle               (versionName + versionCode)
 *   3. Optionally builds every artifact locally (installer, win-unpacked zip, APK)
 *   4. Commits, tags `vX.Y.Z`, and pushes the tag (which triggers the release workflow)
 */

import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DRY = process.argv.includes('--dry-run');
const NO_BUILD = process.argv.includes('--no-build');

// ─── Helpers ────────────────────────────────────────────────

function sh(cmd, opts = {}) {
  console.log(`\n$ ${cmd}`);
  if (DRY) return '';
  return execSync(cmd, { cwd: ROOT, stdio: 'inherit', ...opts });
}

function readJson(p) {
  return JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
}

function writeJson(p, obj) {
  if (DRY) {
    console.log(`  (dry-run) would write ${p} → version ${obj.version}`);
    return;
  }
  writeFileSync(join(ROOT, p), JSON.stringify(obj, null, 2) + '\n');
  console.log(`  ✓ ${p}`);
}

function patchFile(rel, regex, replacement, label) {
  const p = join(ROOT, rel);
  if (!existsSync(p)) {
    console.warn(`  ⚠ ${rel} not found — skipping ${label}`);
    return;
  }
  const src = readFileSync(p, 'utf8');
  const next = src.replace(regex, replacement);
  if (src === next) {
    console.warn(`  ⚠ ${rel}: pattern not found (${label}) — nothing changed`);
    return;
  }
  if (DRY) {
    console.log(`  (dry-run) would update ${rel} → ${label}`);
    return;
  }
  writeFileSync(p, next);
  console.log(`  ✓ ${rel} → ${label}`);
}

// ─── Version logic ──────────────────────────────────────────

function parseVersion(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v.trim());
  if (!m) throw new Error(`Invalid version: "${v}" (expected semver X.Y.Z)`);
  return { major: +m[1], minor: +m[2], patch: +m[3] };
}

function bump(current, type) {
  const { major, minor, patch } = parseVersion(current);
  if (type === 'major') return `${major + 1}.0.0`;
  if (type === 'minor') return `${major}.${minor + 1}.0`;
  if (type === 'patch') return `${major}.${minor}.${patch + 1}`;
  // exact
  parseVersion(type); // validate
  return type;
}

function versionCodeFrom(v) {
  const { major, minor, patch } = parseVersion(v);
  return major * 10000 + minor * 100 + patch; // 0.1.0 → 100, 1.2.3 → 10203
}

// Capacitor 7's Android modules compile with Java 21 (source/target 21). The
// system JAVA_HOME may point at an older JDK (e.g. 17) which fails with
// "invalid source release: 21". Prefer a Java 21 runtime:
//   1. explicit ANDROID_JAVA_HOME override
//   2. Android Studio's bundled JBR (always 21 on current versions)
//   3. current JAVA_HOME as a last resort
function findJavaHome() {
  const javaBin = process.platform === 'win32' ? 'java.exe' : 'java';
  const ah = process.env.ANDROID_JAVA_HOME;
  if (ah && existsSync(join(ah, 'bin', javaBin))) return ah;
  if (process.platform === 'win32') {
    const studioJbr = 'C:\\Program Files\\Android\\Android Studio\\jbr';
    if (existsSync(join(studioJbr, 'bin', 'java.exe'))) return studioJbr;
  }
  return process.env.JAVA_HOME;
}

// ─── Version file updates ───────────────────────────────────

function updateVersions(current, version) {
  console.log(`\nUpdating version ${current} → ${version} …`);

  for (const pkg of ['package.json', 'shared/package.json', 'host/package.json', 'client/package.json']) {
    const obj = readJson(pkg);
    obj.version = version;
    writeJson(pkg, obj); // prints its own ✓ / (dry-run) status
  }

  // The files still contain the CURRENT version — search for it, replace with the new one.
  // The `(?!\d)` guard prevents corrupting strings where the current version is a
  // prefix of a larger number (e.g. bumping 0.1.1 must not touch "v0.1.10").
  const esc = current.replace(/\./g, '\\.');
  patchFile('host/src/lib/server/system-info.ts', new RegExp(`version: '${esc}'`), `version: '${version}'`, 'server version');
  patchFile('host/src/routes/+page.svelte', new RegExp(`v${esc}(?!\\d)`, 'g'), `v${version}`, 'dashboard badge');
  patchFile('client/src/lib/components/Sidebar.svelte', new RegExp(`v${esc}(?!\\d)`, 'g'), `v${version}`, 'sidebar footer');
  patchFile('client/src/pages/Settings.svelte', new RegExp(`v${esc}(?!\\d)`, 'g'), `v${version}`, 'settings footer');

  const vc = versionCodeFrom(version);
  patchFile(
    'client/android/app/build.gradle',
    /versionCode \d+/,
    `versionCode ${vc}`,
    `android versionCode ${vc}`,
  );
  patchFile(
    'client/android/app/build.gradle',
    /versionName "[^"]*"/,
    `versionName "${version}"`,
    `android versionName ${version}`,
  );
}

// ─── Local artifact build (release:build) ───────────────────

function buildArtifacts(version = 'local') {
  console.log('\n═══ Building release artifacts ═══');

  // 1. Shared types
  sh('pnpm --filter @spotstream/shared run build');

  // 2. C# hotspot (framework-dependent, win-x64 — must match electron-builder extraResources)
  sh('dotnet publish native/SpotStream.Hotspot/SpotStream.Hotspot.csproj -c Release -r win-x64 --self-contained false');

  // 3. Electron installer
  sh('pnpm --filter @spotstream/host electron:build');

  // 4. Zip win-unpacked (installer-adjacent portable build)
  const zipName = `SpotStream-win-unpacked-${version}.zip`;
  const zipCmd =
    process.platform === 'win32'
      ? `powershell -NoProfile -Command "Compress-Archive -Path 'host/electron-dist/win-unpacked/*' -DestinationPath 'host/electron-dist/${zipName}' -Force"`
      : `(cd host/electron-dist && zip -r ${zipName} win-unpacked)`;
  sh(zipCmd);
  console.log(`  ✓ ${zipName}`);

  // 5. Android APK (signed if key.properties present, unsigned otherwise)
  sh('pnpm --filter @spotstream/client run build');
  sh('npx cap sync android', { cwd: join(ROOT, 'client') });
  const gradlew = process.platform === 'win32' ? '.\\gradlew.bat' : './gradlew';
  sh(`${gradlew} assembleRelease`, {
    cwd: join(ROOT, 'client/android'),
    env: { ...process.env, JAVA_HOME: findJavaHome() },
  });

  console.log('\n═══ Artifacts ready ═══');
  console.log(`  • host/electron-dist/SpotStream Setup ${version}.exe`);
  console.log(`  • host/electron-dist/${zipName}`);
  console.log('  • client/android/app/build/outputs/apk/release/app-release.apk');
}

// ─── Git tag + push ─────────────────────────────────────────

function commitAndTag(version) {
  console.log('\nCommitting and tagging …');
  sh('git add -A');
  sh(`git commit -m "chore: release v${version}"`);
  sh(`git tag -a v${version} -m "SpotStream v${version}"`);
  sh('git push origin HEAD');
  sh(`git push origin v${version}`);
  console.log(`\n✅ Pushed tag v${version} — the release workflow on GitHub will build & publish.`);
}

// ─── Main ───────────────────────────────────────────────────

// Flags may appear before or after the command: pick the first non-flag arg.
const mode = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!mode) {
  console.error('Usage: node scripts/release.mjs <build|patch|minor|major|X.Y.Z> [--dry-run] [--no-build]');
  process.exit(1);
}

if (mode === 'build') {
  const cur = readJson('package.json').version;
  buildArtifacts(cur);
  console.log('\nDone. Upload the artifacts from the list above to a GitHub Release manually,');
  console.log('or run `pnpm release:patch|:minor|:major` to tag + auto-publish via the workflow.');
  process.exit(0);
}

const current = readJson('package.json').version;
let version;
try {
  version = bump(current, mode);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
console.log(`Release: ${current} → ${version}`);

if (!DRY) {
  // Refuse to tag over uncommitted changes (protects the pushed tree)
  const dirty = execSync('git status --porcelain', { cwd: ROOT, encoding: 'utf8' }).trim();
  if (dirty) {
    console.error('Working tree is not clean. Commit or stash changes first:\n' + dirty);
    process.exit(1);
  }
}

updateVersions(current, version);
if (!NO_BUILD) buildArtifacts(version);
if (!DRY) commitAndTag(version);
else console.log('\n(--dry-run) Skipped build, commit, tag, and push.');
