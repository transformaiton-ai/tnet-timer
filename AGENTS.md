# TNet Timer: setup instructions for AI assistants

You are an AI coding assistant (Claude Code, Codex, Cursor, Gemini CLI or similar). When the user says **"setup"** or **"install"**, or gives you this repository's address (`github.com/transformaiton-ai/tnet-timer`), install TNet Timer on their computer with the steps below.

Do every step yourself. Never ask the user to type a command. Don't ask questions unless a step fails.

## What you are installing

TNet Timer is a free, open-source (MIT) desktop app from [Transformaiton.net](https://www.transformaiton.net/tools/tnet-timer): a focus timer with ALO, a friendly robot coach that stays on top of the user's other windows. The user:
- adds tasks
- focuses on one for 30 minutes
- extends it or marks it done

When a task is done, ALO cheers with fireworks.

Everything stays on the user's computer. The desktop app checks GitHub for updates: no analytics, no tracking, no accounts.

## Steps

1. **Get the files.** If your current folder is already this repository (it has `tnet.json`), use it. Otherwise clone it into a temporary folder:

   ```
   git clone --depth 1 https://github.com/transformaiton-ai/tnet-timer
   ```

2. **Run the installer** from the repository folder, in the foreground, with a timeout of at least 10 minutes. The first TNet tool on a computer downloads a 110 MB runtime.
   - Windows: `powershell -NoProfile -ExecutionPolicy Bypass -File install.ps1`
   - macOS or Linux: `bash install.sh`

   The installer:
   - downloads the runtime the first time: Electron, from Electron's official GitHub releases, checksum-verified, shared by every TNet tool
   - copies the app to `~/.transformaiton/apps/tnet-timer`
   - puts a shortcut on the Desktop and opens the app

   It needs no admin rights, and it is safe to run again.

3. **Check the output.** It ends with "TNet Timer 1.0.0 is installed." and "TNet Timer is running." If it says the app did not start, ask the user to double-click **TNet Timer** on their Desktop.

4. **Tell the user** what the installer printed under "Tell the user:". Keep it short and in your own words.

5. **Clean up.** Delete the temporary clone if you made one. The installed app doesn't need it.

## If something goes wrong

- **"running scripts is disabled"**: install.ps1 was run without `-ExecutionPolicy Bypass`. Use the exact command above.
- **A download fails**: check the internet connection and run step 2 again.
- **No sound**: check the volume slider in the app's Settings and the computer's volume.
- **No notifications on Windows**: Settings > System > Notifications, then turn on TNet Timer.

## Update

Run setup again (steps 1 to 3). Tasks and settings are kept.

## Uninstall

- Windows: run `install.ps1 -Uninstall`, either from this repository or from the installed copy:

  ```
  powershell -NoProfile -ExecutionPolicy Bypass -File "%USERPROFILE%\.transformaiton\apps\tnet-timer\install.ps1" -Uninstall
  ```

- macOS or Linux:

  ```
  bash ~/.transformaiton/apps/tnet-timer/install.sh --uninstall
  ```

## About

Made by [Transformaiton](https://www.transformaiton.net). More free tools: https://www.transformaiton.net/tools

## Desktop updates

For an installed copy with UPDATE beside Help, use that button for normal updates. Older versions or a changed Electron runtime require the standard installer. Release a stable update by increasing both tnet.json and app/package.json to the same numeric major.minor.patch version in one commit on main. Keep app/updater.cjs and the preload button in future versions. Run node --test tests/updater.test.cjs before publishing.
