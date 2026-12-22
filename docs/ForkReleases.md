# Fork releases

This repository publishes Warcraft Recorder fork releases directly from `cashkiss-wowstuff/warcraft-recorder`. Installed fork builds check those releases for updates. Upstream releases are never published to friends automatically.

## Before the first release

The repository must be public so installed apps can read release assets without a GitHub token. Do not embed a token in the app.

The installed app keeps the same Electron identity as official Warcraft Recorder: `appId` `org.WarcraftRecorder` and product name `WarcraftRecorder`. That identity is what lets a fork installer replace an existing installation in place and keep the same Electron user-data directory. Do not change either value, and do not ask friends to uninstall the old app before installing the fork; uninstalling can remove app data because NSIS has `deleteAppDataOnUninstall` enabled.

## Choose a version

Fork versions use this format:

```text
<major>.<minor>.<patch>-fork.<positive integer>
```

The core version must be at least the version committed in `release/app/package.json`. That file belongs to upstream and is updated by the upstream merge, so never commit a fork version there. A fork version is passed only to the packaging command.

Choose the next version so it is newer than every fork release already published and its tag has not been used. Tags use a leading `v`:

```text
v7.16.3-fork.1
v7.16.3-fork.2
v7.17.0-fork.1
```

The first release is `7.16.3-fork.1` while `release/app/package.json` says `7.16.2`. The patch bump makes it newer than the official `7.16.2` build that friends may have installed. If upstream advances before the first release, pick a core above both the committed base and any stable upstream version friends may already have, for example `7.17.1-fork.1` for base `7.17.0`.

After upstream merges version `7.17.0`, the next fork release can use `7.17.0-fork.1`. That version is newer than an earlier `7.16.3-fork.2` fork release. Do not reuse a published version or move its tag.

## Build and check the installer

Build from a clean commit on `main`. Do not package uncommitted work.

```bash
git status --short
npm run package:fork -- 7.16.3-fork.1
```

The command validates the version before cleaning or building anything, runs the normal clean, build, and electron-builder steps, stamps the fork version as build metadata, and keeps `--publish never`. It does not edit `release/app/package.json`.

The default command uses the configured `Warcraft Recorder LTD` signing certificate. If that certificate is not installed on the build machine, electron-builder stops instead of producing an unsigned installer. Add `--unsigned` to omit the signing option for that build:

```bash
npm run package:fork -- 7.16.3-fork.1 --unsigned
```

The outputs are in `release/build`:

```text
WarcraftRecorder-Setup-7.16.3-fork.1.exe
WarcraftRecorder-Setup-7.16.3-fork.1.exe.blockmap
latest.yml
```

Before publishing, check all of these:

- `release/build/latest.yml` has `version: 7.16.3-fork.1` and names `WarcraftRecorder-Setup-7.16.3-fork.1.exe`.
- `release/build/win-unpacked/resources/app-update.yml` contains `provider: github`, `owner: cashkiss-wowstuff`, and `repo: warcraft-recorder`, with no upstream owner or repository.
- `git diff -- release/app/package.json` is empty, so the committed upstream base version is unchanged.
- The installer, blockmap, and `latest.yml` all come from the same packaging run.
- Install the installer on a clean Windows profile with official `7.16.2` installed. Confirm that it replaces the app in place, opens as `7.16.3-fork.1`, shows the Fork badge, and keeps a changed setting. Record whether the installer is signed, for example with `Get-AuthenticodeSignature`; signing availability does not block a release.

Generated files under `release/build` are ignored and must not be committed.

## Publish the release

Create a GitHub Release on `cashkiss-wowstuff/warcraft-recorder` with tag `v7.16.3-fork.1`, targeting the tested commit on `main`. Attach exactly these three files:

- the installer `.exe`
- the installer `.exe.blockmap`
- `latest.yml`

Write short release notes describing the fork changes. Publish it as a normal release. Do not leave it as a draft, and do not mark it as a GitHub pre-release; `electron-updater` reads published release metadata, and drafts are invisible to the app.

To use the GitHub CLI instead of the web page:

```bash
gh release create v7.16.3-fork.1 \
  release/build/WarcraftRecorder-Setup-7.16.3-fork.1.exe \
  release/build/WarcraftRecorder-Setup-7.16.3-fork.1.exe.blockmap \
  release/build/latest.yml \
  --title "Warcraft Recorder fork v7.16.3-fork.1" \
  --notes "Initial one-click fork release."
```

Check the published release without logging in: the release page must be visible, all three assets must download, and the tag must read `v7.16.3-fork.1`. A private repository or a missing `latest.yml` makes the feed unusable.

## First install and later updates

Send friends the release page. They should fully exit Warcraft Recorder, including the tray icon, and run the installer directly without uninstalling the old app. The one-click installer overwrites the installed app while keeping its app identity and preferences. The new build embeds the fork update feed.

Builds installed before this change still point at the upstream feed, so this first fork release has to be installed manually once. After that, the app checks the fork feed immediately at startup and every 24 hours. When a newer fork release is available, it downloads in the background and shows the update badge. Clicking the badge quits the app, installs the downloaded update in place, and relaunches it. There is no fork-overwrite warning. Closing the app without clicking the badge does not install the update.

For the next release, repeat the build, checks, and publication with a higher version such as `7.16.3-fork.2` or `7.17.0-fork.1`. Upstream sync and publishing stay separate: the upstream merge workflow updates source and `release/app/package.json`, and a fork release is published only after the owner packages and publishes it.

## Recover from a bad release

Never replace the installer, move the tag, or republish the same version after it has been published. Updater caches and downloaded copies can already reference it.

Publish a fixed, higher fork version instead, such as `7.16.3-fork.2`. If the broken release is unsafe to offer, mark it as a draft or delete the release and tag immediately so the feed no longer offers it, then publish the higher fixed version. Friends already running the broken build may need the fixed installer downloaded manually from its release page.

An incomplete draft that was never published can be fixed or deleted before publishing. Once a version has been published, treat its tag and assets as immutable.
