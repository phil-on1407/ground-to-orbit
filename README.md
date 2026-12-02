# Ground to Orbit

[![make.fun Best Arcade Game](https://make.fun/badge/best-arcade-game-20261201-2000.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000)
[![Rank](https://make.fun/badge/best-arcade-game-20261201-2000/phil-on1407/ground-to-orbit/rank.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000)
[![Reward](https://make.fun/badge/best-arcade-game-20261201-2000/phil-on1407/ground-to-orbit/reward.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000)

An offline-first 2.5D arcade tower-stacking game built for the [make.fun Best Arcade Game bounty](https://make.fun/bounty/best-arcade-game-20261201-2000).

## How to Play
- **Move Hover Catcher**: `A` / `D`, `Left` / `Right` Arrow keys, or direct **Mouse** movement
- **Drop Module**: `Space`, `Down` Arrow, `S`, or **Click**
- **Pause / Restart / Mute**: `P` / `Esc`, `R`, `M`

Catch falling architectural and orbital modules, align them dead-center over your tower for up to a **10x Perfect Combo**, use **Mortar Repair Pallets** and **Stabilizer I-Beams** to manage structural stability through escalating crosswinds, and stack your way from City Site past the Karman Line (100 km) to **ISS Orbit (400 km)**.

## Run Locally
Requires Node.js 22.18+ and a desktop browser:

```bash
node serve.ts
```

Open `http://127.0.0.1:8080` in Chrome.

## Build Dossier Output
```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
