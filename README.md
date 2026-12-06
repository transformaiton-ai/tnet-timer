# TNet Timer

**Pick a task. Focus for 30 minutes. ALO keeps you honest.**

A free focus timer with ALO, a robot coach that stays on top of your other windows. From [Transformaiton.net](https://www.transformaiton.net/tools/tnet-timer).

![TNet Timer with ALO](docs/screenshot.png)

## Install

Paste this into Claude Code, Codex, Cursor, Gemini CLI or another AI coding assistant:

```
Setup github.com/transformaiton-ai/tnet-timer
```

Your assistant follows [AGENTS.md](AGENTS.md): it downloads the app, puts a shortcut on your Desktop and opens it.

Or install it yourself:

- **Windows** (PowerShell):

  ```
  irm https://raw.githubusercontent.com/transformaiton-ai/tnet-timer/main/install.ps1 | iex
  ```

- **macOS / Linux** (Terminal):

  ```
  curl -fsSL https://raw.githubusercontent.com/transformaiton-ai/tnet-timer/main/install.sh | bash
  ```

## How it works

- **+** adds a task. The countdown keeps running while you type.
- Click a task (or **Start**) to begin a 30-minute countdown.
- **+30 Extend** adds another 30 minutes. ALO counts every extension ("Extended 2×").
- **Done ✓** sets off fireworks, then asks what's next. Pick a task and the countdown starts over.
- **Switch** moves you to a different task. The one you leave keeps the time it had left.
- **The last 10 seconds:** a big 10… 9… 8… countdown, with beeps and ALO's voice.
- **When time runs out:** an alarm, then a sad trombone and a booing crowd. Extend, or call it done.
- **⤡** switches to the mini timer: just ALO and the countdown. **⤢** brings back the full view.
- **📌** turns always-on-top on or off. You can resize and drag the window, and it remembers where you put it.
- **Settings** (the sliders button):
  - time per task
  - sounds, voice countdown and volume
  - buttons to test the sounds
  - open when you sign in

Shortcuts:

| Key | Action |
|---|---|
| `Space` | pause / resume |
| `E` | extend |
| `D` | done |
| `S` | switch task |
| `N` | new task |
| `M` | mini / full |

Double-click a task to rename it.

## Updates

Click **UPDATE** beside Help in the full desktop window. The button turns yellow when a newer version is available. Choose **Update and restart** or **Later**. Finish any active work before restarting.

The installed app checks its public GitHub version on startup and once a day while open. No task content, usage history, scan results or account credentials are sent to GitHub. It downloads app files from one commit and checks their Git blob hashes before replacing the installed copy. Local user data stays in place. The previous app files remain under `~/.transformaiton/updates` for recovery.

Already using an older version without the button? Run the setup command above once. Repeat setup if the shared Electron runtime changes. Browser previews and source checkouts cannot replace local desktop files.

## Privacy

- Everything stays on your computer. The desktop app checks GitHub for updates.
- No analytics, no tracking, no accounts.
- The only links to us are the Help and "by Transformaiton" links at the bottom of the window. They open our website in your browser, and only when you click them.
- Open source (MIT).

## Requirements

Windows 10 or 11. macOS 12+ and Linux should work, but haven't been tested yet.

## Uninstall

- Windows:

  ```
  powershell -NoProfile -ExecutionPolicy Bypass -File "%USERPROFILE%\.transformaiton\apps\tnet-timer\install.ps1" -Uninstall
  ```

- macOS / Linux:

  ```
  bash ~/.transformaiton/apps/tnet-timer/install.sh --uninstall
  ```

Or ask your AI assistant to "uninstall TNet Timer".

## For developers

- `app/`: the Electron app. It has no npm dependencies.
  - `main.js` and `preload.js`: the window
  - `web/`: the timer itself, a plain web page
- `app/tnet.js`: shared by every TNet tool. It handles the app's name and identity, the Start Menu entry, start at login, and links to our website.
- `install.ps1` / `install.sh`: the shared TNet installer. It reads `tnet.json`.
- `app/web/` also runs as a Claude artifact: `claude-host.js` saves tasks to the user's Claude account and offers "Install app" inside Claude.

## About

TNet Timer is one of the free AI tools from [Transformaiton](https://www.transformaiton.net). See them all at [transformaiton.net/tools](https://www.transformaiton.net/tools).

Transformaiton also makes [AdvertiseRobot.com](https://advertiserobot.com): an AI marketing team that never sleeps.
