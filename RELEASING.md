# Releasing SpotStream

SpotStream ships three artifacts per release, all built from **source** (build
output is gitignored — nothing binary is ever committed):

| Artifact | Where it comes from |
|---|---|
| Windows installer `SpotStream Setup X.Y.Z.exe` | `pnpm release:build` / CI `electron` job |
| Windows portable `SpotStream-win-unpacked-X.Y.Z.zip` | zipped `win-unpacked` |
| Android `app-release.apk` (signed) | `assembleRelease` with the release keystore |

Releases are **tag-driven**: pushing a `vX.Y.Z` tag triggers the GitHub Actions
workflow, which builds everything on clean runners and publishes a GitHub
Release with all three files attached. No LFS, no big files in git.

## Quick start

```bash
# 1. Verify everything builds locally (optional but recommended)
pnpm release:build

# 2. Bump the version, commit, tag, and push — this triggers the release
pnpm release:patch    # 0.1.0 → 0.1.1
pnpm release:minor    # 0.1.0 → 0.2.0
pnpm release:major    # 0.1.0 → 1.0.0
```

Each of `release:patch|minor|major`:
1. Bumps the version in **all** places (root/shared/host/client `package.json`,
   server `system-info.ts`, dashboard + client version badges, and the Android
   `versionCode`/`versionName` in `build.gradle`).
2. Builds every artifact locally (skip with `--no-build`).
3. Commits `chore: release vX.Y.Z`, creates annotated tag `vX.Y.Z`, pushes both.
4. GitHub Actions builds + publishes the Release automatically.

> **Safety flags:** `node scripts/release.mjs patch --dry-run` prints what would
> change without touching anything. Version bumps refuse to run on a dirty tree.

## One-time setup: APK signing (GitHub Secrets)

The Android APK is signed with a keystore stored as GitHub Secrets. If the
secrets are missing, the workflow still succeeds but the APK is **unsigned**.

1. Generate a keystore once (keep it safe!):
   ```bash
   keytool -genkeypair -v -keystore spotstream.jks -alias spotstream \
     -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Add these **repository secrets** (Settings → Secrets and variables → Actions):
   - `SPOTSTREAM_KEYSTORE_BASE64` — `base64 -w0 spotstream.jks` (or PowerShell `[Convert]::ToBase64String([IO.File]::ReadAllBytes("spotstream.jks"))`)
   - `SPOTSTREAM_KEYSTORE_PASSWORD` — keystore password
   - `SPOTSTREAM_KEY_ALIAS` — `spotstream`
   - `SPOTSTREAM_KEY_PASSWORD` — key password

For **local** signed builds, drop a `client/android/app/key.properties`:
```properties
storeFile=signing/spotstream.jks
storePassword=your-keystore-password
keyAlias=spotstream
keyPassword=your-key-password
```
(place `spotstream.jks` in `client/android/app/signing/`). Both files are
gitignored.

## The release workflow

`.github/workflows/release.yml` runs on any `v*` tag push:

- **electron** job (Windows): installs deps → builds shared types → publishes
  the C# hotspot (`dotnet publish … win-x64`) → `electron:build` (NSIS
  installer) → zips `win-unpacked`.
- **android** job (Ubuntu): builds shared + client web assets → `cap sync
  android` → decodes the keystore from secrets → `assembleRelease` (signed APK).
- **release** job: downloads both artifacts, creates the GitHub Release with
  the installer, the portable zip, and the APK attached.

## Troubleshooting

- **Push rejected / huge repo?** Large files were purged from history in the
  initial squash; keep build output out of git via `.gitignore`.
- **Unsigned APK warning in CI?** The signing secrets aren't set — see above.
- **`--no-build` tag push:** you can tag without the slow local build; CI builds
  on its own runners anyway.
