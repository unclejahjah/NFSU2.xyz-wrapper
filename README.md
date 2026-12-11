# NFSU2.xyz Wrapper for Steam Deck

A standalone app that runs [nfsu2.xyz](https://nfsu2.xyz) (Underground 2 Revived) full screen on the Steam Deck,
with no browser around it. It never opens Firefox or any other browser, and you can launch it from your
Steam library in Game Mode like any other game.

> Unofficial. This is a launcher for the nfsu2.xyz website and contains no game files.
> nfsu2.xyz is a fan project and is not affiliated with or endorsed by Electronic Arts.

## Download

Grab `NFSU2-Deck-1.0.0-x86_64.AppImage` from the [latest release](https://github.com/unclejahjah/NFSU2.xyz-wrapper/releases/latest).

## Features

- Boots straight into the game full screen, sized for the Deck's 1280x800 screen.
- Turns on WebGPU and uses the Deck's GPU. It checks this at start-up and switches itself to Vulkan mode if the game would otherwise get software graphics.
- Keeps your saves between launches, in its own storage.
- Hold **View + Menu** for about 1.5 seconds to quit.
- Stops the screen dimming while you play.
- Shows a controller-friendly retry screen if you go offline, and keeps external links from opening a browser.
- Writes a log to `~/.config/NFSU2 Deck/nfsu2-deck.log` for troubleshooting.


## Install on the Steam Deck

1. Switch to **Desktop Mode**.
2. Copy `NFSU2-Deck-1.0.0-x86_64.AppImage` to `~/Applications/` (make the folder if it doesn't exist).
3. Right click the file > **Properties** > **Permissions** > tick **Is executable**.
   (Or in Konsole: `chmod +x ~/Applications/NFSU2-Deck-1.0.0-x86_64.AppImage`)
4. Double-click it once to check it opens. Hold **View + Menu** to close it.
5. Open **Steam** > **Games** > **Add a Non-Steam Game to My Library** > **Browse**,
   pick the AppImage, then **Add Selected Programs**.
6. Optional: in Steam, right click it > **Properties** and rename it (e.g. "NFSU2"), and set artwork.
7. Switch back to **Game Mode** and launch it from your library.

## Controls

- The game reads the Deck's controller itself, so the default **Gamepad** Steam Input layout is right.
- **Quit:** hold **View (⧉) + Menu (☰)** together for about 1.5 seconds. Steam button > Exit Game also works.
- Keyboard: **Ctrl+Q** quit, **F11** toggle full screen, **F5** reload, **F12** developer tools.
- If you lose connection, a retry screen appears: **A** retry, **B** quit. It also retries every 15 seconds.

## Your saves

The app keeps its own storage, separate from Firefox, and it persists between launches.
To bring your Firefox progress across: in Firefox open nfsu2.xyz > **Saves** > **Export**,
then in this app open **Saves** > **Import** and pick that zip.
Exports made from inside this app are saved automatically to `~/Downloads/NFSU2/`.

## Files and logs

Everything lives in `~/.config/NFSU2 Deck/` (press Ctrl+H in Dolphin to see hidden folders):

- `nfsu2-deck.log`: log of the last run (`nfsu2-deck.log.previous` is the run before). Send me this if anything goes wrong.
- `Partitions/nfsu2/`: the game's saves and cache.
- `config.json`: your settings. `config.defaults.json` shows every option.
- `gpu-state.json`: which graphics mode worked. Launch with `--reset` to forget it.

## Graphics modes

The app starts in **standard** mode. If the game only gets software graphics (SwiftShader) or no WebGPU there, it restarts itself once in **vulkan** mode (the Vulkan + ANGLE-on-Vulkan settings the game asks for on Linux).
If vulkan mode doesn't draw or crashes, it goes back to standard and remembers. You can force one in `config.json`
with `"graphicsMode": "standard"` or `"vulkan"`.

## Settings (`config.json`)

- `quitCombo` / `quitHoldMs`: which gamepad buttons quit and how long to hold them
  (standard mapping: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 View, 9 Menu).
- `extraSwitches`: extra Chromium switches, e.g. `{ "ozone-platform": "x11" }`.
- `zoomFactor`: scales the site's menus.

## Troubleshooting

- **Run it from Konsole** to see what it prints: `~/Applications/NFSU2-Deck-1.0.0-x86_64.AppImage`
- **Still blank:** launch with `--safe-mode` (no WebGPU flags) to check the window itself works.
- **"This browser has no WebGPU":** launch with `--diagnostics` to see Chromium's GPU page.
- **Want it in a window:** launch with `--windowed`.
- In Steam these go in the game's **Properties > Launch Options**.

## Recommended Steam Input layout (set up in Game Mode)

The game's own default gamepad controls (Xbox names; the Deck uses the same letters):

| Button | Does |
|---|---|
| Left stick | Steer |
| R2 / RT | Throttle |
| L2 / LT | Brake and reverse |
| L1 / LB | Nitrous |
| R1 / RB | Handbrake |
| A | Shift up |
| X | Shift down |
| Y | Camera |
| B | Look back |
| Right stick | Free look |
| D-pad up / left / right | Start event / Map / Messages |

Steps: in Game Mode select the game > controller icon > keep the **Gamepad** template, then **Edit Layout** > **Back Grip Buttons**:

- **R4 → A** (shift up) and **L4 → X** (shift down): paddle shifting without moving your thumb.
- **R5 → RB** (handbrake) and **L5 → LB** (nitrous): drift and boost without leaving the triggers.

Optional extras:
- **Gyro steering:** Gyros > Behaviour **Joystick Deflection**, output **Left Joystick**, horizontal only, activation **R5 held** or **always on**. Tune sensitivity to taste.
- **Trackpads:** set the right trackpad to **Mouse** for menus.
- Quit the app: hold **View + Menu** about 1.5 s (or Steam > Exit Game).

You can also rebind any of these inside the game in its **Controls** panel.


## Build from source

Needs Node.js 20 or newer on x86_64 Linux.

```sh
npm install
npm start            # run it in development
npm run dist         # build dist/NFSU2-Deck-<version>-x86_64.AppImage
```

Built with Electron 45 (Chromium 156) and electron-builder.

## License

MIT, see [LICENSE](LICENSE).
