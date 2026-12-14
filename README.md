# Lantern Grid — Tidebound Tactics

[![make.fun contest](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/icandoitone/makefun-best-turn-based-tactics-game-20261213-1600-01/rank.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/icandoitone/makefun-best-turn-based-tactics-game-20261213-1600-01/reward.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)

A turn-based tactics game on a flooding harbour, built for the
[make.fun "best turn-based tactics game" contest](https://make.fun/c/best-turn-based-tactics-game-20261213-1600).
Three lantern-keepers hold an isometric 8×8 pier against raiders — and every
third round the tide rises and floods the low tiles, so where you end your
turn matters as much as who you hit.

![Lantern Grid cover](screenshots/1-cover.jpg)

## How to play

- **Goal:** defeat every raider in each of the 3 missions. If all three
  heroes fall, the lanterns go dark.
- Each hero has **2 AP** per round. Moving, attacking and using an ability
  each cost 1 AP, in any order.
- Click a hero: **teal tiles** are movement, **red targets** are attacks.
  Hovering an enemy shows the exact damage range before you commit.
- **🌊 The tide** floods low blue tiles on rounds 3, 6, 9… Anyone standing
  there takes 4 damage and heroes lose 1 AP. The HUD forecasts the tide and
  💧 markers flag next round's flood tiles, so you can plan your footing.
- Ending a move on a **🏮 lantern tile** heals 6 HP. Stone and pier tiles
  never flood; reef rocks and fish crates block movement.

## The heroes

- **✦ Sela, Lantern Keeper** — tank (36 HP). *Lantern Bloom* heals every
  ally within 2 tiles for 10 HP.
- **➶ Rin, Tide Marksman** — range 2–4, fragile up close. *Piercing Surge*
  deals 6 damage to a target and its neighbours.
- **⚡ Kito, Reef Runner** — move 5, +4 damage when flanking from the side
  or behind. *Shadow Dash* repositions up to 3 tiles, ignoring blockers.

## The raiders

Dock Raiders charge your weakest hero, Gull Archers pick at you from range 3,
and the Breakwater Brute (42 HP) is best kited onto the tidal flats so the
sea softens it up. Raiders avoid flood-warning tiles when they can — trap
them where they can't.

## Controls

| Input | Action |
| --- | --- |
| Mouse click | Select hero / move / attack / confirm ability |
| WASD or arrow keys | Move the tile cursor |
| Enter | Confirm cursor tile |
| Tab | Next hero |
| 1 / 2 / 3 | Select hero directly |
| Q | Ability |
| Space or E | End turn |
| Esc | Cancel ability targeting |
| H | Help overlay |
| M | Mute |
| R | Restart mission |

## Features

- Isometric harbour board with pier planks, reef rocks, crates, lantern
  tiles and animated tidal flats
- Turn-order bar, movement/attack highlights, damage preview with flank and
  lethal callouts, floating damage numbers, particles and screen shake
- Readable enemy AI: weakest-target focus, range-band positioning, flood
  avoidance
- 3-mission campaign with briefings, victory/defeat screens and a score
  breakdown (missions, heroes standing, HP left, rounds taken)
- Fully synthesized WebAudio sound — clicks, steps, shots, the tide itself
- No assets, no network: static files under `game/`, playable offline in
  desktop Chrome with keyboard and mouse

## Running it

Serve the `game/` folder with any static HTTP server and open `index.html`,
or run the hand-in program (`node main.ts`) which copies `game/` and
`screenshots/` to the output directory and writes `dossier.json`.

Deterministic screenshot scenes are built in: `index.html?shot=cover`,
`?shot=title`, `?shot=tide` and `?shot=victory` (with an optional `seed`).
