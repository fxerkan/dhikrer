# Zikirci for Xiaomi Vela watches (Xiaomi Watch S series, Redmi Watch, Smart Band)

Xiaomi's own watches run Xiaomi Vela (HyperOS), not Wear OS, and take "quick apps" (`.rpk`).
Xiaomi Watch 2 / 2 Pro run Wear OS and use the Wear OS app instead (`android/wear/`).

The pages, watch rules and themes are **not written here**: `tools/gen_vela.mjs` builds
`src/pages/index/index.ux` and `src/common/*.js` from the Huawei lite-wearable app
(`huawei/watch/.../MainAbility`), which is the same kind of JS/HML/CSS app. Edit the Huawei
files, then regenerate. Only `src/manifest.json`, `src/common/logo.png` and this folder's
`package.json` are hand-written.

## Build and run

```
cd xiaomi/watch
npm install              # aiot-toolkit 2.0.5 (pins stdout-update 4.0.1: 4.1.1 is published broken)
npm run build            # gen_vela.mjs + aiot build -> ../.temp_watch/dist/com.fxerkan.dhikrer.watch.debug.<ver>.rpk
npm start                # gen + build + start the Vela emulator and install the app
```

Emulator (once): `npx aiot initEmulatorEnv` downloads the Vela SDK and images to `~/.vela`.
The virtual watch `Vela_Xiaomi_Watch` (image vela-miwear-watch-5.0, skin `xiaomi_watch`,
466×466 round) was made with the toolkit's `VvdManager.createVvd` because `aiot createVVD`'s
prompt crashes on a fresh machine. Xiaomi's AIoT-IDE (VS Code based) does the same with a UI.

Tested on `Vela_Xiaomi_Watch` (boots as "Xiaomi Watch S4", 466×466): counting, dhikr list,
settings, themes, prayer-bead ring and the long-press "start again?" dialog. The emulator has
no adb; it takes screenshots and mouse input over its gRPC port (127.0.0.1:8554,
`emulator_controller.proto` in `~/.vela/sdk/emulator/.../lib`). Touch events are ignored, mouse
events work.

## What works, what doesn't

* Counter, dhikr list, statistics, settings and the phone's 10 themes, offline, same as Huawei.
* No phone sync yet: Vela's phone link (`@system.interconnect`) talks to Xiaomi's Mi Fitness
  app and needs a Xiaomi developer registration; `common/link.js` is a no-op stub for now.
* Publishing needs a Xiaomi Vela developer account (not set up).
