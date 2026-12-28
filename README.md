# blood-brick

A brick breaker where the bricks are jelly, the ball is alive, and everything you break bleeds.

**Play it: https://andynu.com/bloodbrick/**

![A heart of red bricks above a red paddle, with a white ball and drops of blood in the air](docs/screenshot.png)

The rules and the physics are written in [Blood](https://github.com/anomalyco/blood) and compiled to WebAssembly. A thin layer of TypeScript handles input and sound, and WebGL2 prints everything as ink dots. It grew out of [blood-tris](https://github.com/andynu/blood-tris).

## Playing

| Input | Does |
|---|---|
| Mouse, or ← → or a d | Move the paddle |
| Click, or space or ↑ | Let go of the ball. Hold to shoot, if you have the syringe |
| Enter | Start, or play again |
| p or Esc, r, m | Pause, restart, sound |
| Touch | Drag anywhere to move, tap to let go |

**Aiming:** while a ball sits on the paddle, a line of drops swings from side to side. Let go when it points where you want. After that, where the ball lands on the paddle decides where it goes: the middle sends it straight up, the ends send it off to the side.

Breaking bricks in quick succession raises a multiplier, up to ×10. It ends when you go 2.8 seconds without breaking one.

### Bricks

| Brick | |
|---|---|
| Flesh | One hit. Six looks, worth 10 to 30 points |
| Bone | Two hits. The first one cracks it |
| Callus | Never breaks, and does not have to, until necrosis turns it to flesh |
| Scar | Turns to callus when hit, or when a neighbor bursts. Only fever breaks it |
| Cyst | Bursts all its neighbors, and sets off other cysts |
| Tumor | Four hits. Grows new bricks around itself until it is gone |

There are seventeen levels. After the last they start over, faster.

### Powers

They fall out of broken bricks. Catch the pale ones, dodge the dark ones. Sepsis and necrosis only fall when there is something for them to do.

| Power | Does |
|---|---|
| Mitosis | Every ball splits in three, up to twelve |
| Transfusion | One more life |
| Clot | Slows the balls |
| Hemorrhage | Every hit bursts the neighbors too |
| Leech | Balls stick to the paddle, ready to aim |
| Swelling | A wider paddle |
| Scab | A crust under the paddle that nothing gets past |
| Syringe | Shoots needles |
| Fever | Balls burn straight through |
| Sepsis | Breaks every cyst at once |
| Necrosis | Turns callus and scars to flesh, and leaves bone and tumors one hit from breaking |
| Adrenaline | Bad: speeds the balls up |
| Anemia | Bad: a narrower paddle |

The calm button turns off the wobble, splashes and flashes. Until you press it, calm follows your system's reduced motion setting.

## Building

You need:

- **Node 24** or newer. There are no npm dependencies.
- **Blood**, in `~/.blood`, where its installer puts it. Versions 0.0.22 and 0.0.24 both work. Blood changes quickly, so if a newer one does not, ask for this one:

  ```sh
  curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh
  sh install.sh --version 0.0.24
  ```

  Blood's [README](https://github.com/anomalyco/blood#get-started) lists the systems it runs on.
- **`wasm-ld`**, a linker. A Rust toolchain from [rustup](https://rustup.rs) has one, and the build finds it there. Otherwise install LLVM's `lld` (`brew install lld` on a Mac), or set `BLOOD_WASM_LD` to its path.

So far this has only been built on a Mac. The game itself needs a browser with WebGL2.

```sh
npm run build
npm run serve     # http://127.0.0.1:4174
npm run design    # the level designer
npm test          # builds, then runs the Blood tests and checks that both languages agree
npm run check     # type checks (needs deno), Blood check and lint
```

`dist/` is then a folder of static files that any web server can host. Opening `index.html` straight from the disk does not work.

Add `?level=5` to the address to start there, `?seed=5` to repeat a game's luck, or `?debug` for keys that drop each power, skip levels and let the computer play. `?autoplay` just plays by itself, and `?autoplay=sepsis,necrosis` shows off the powers you name. `web/source/debug.ts` has the full list.

## Designing levels

`npm run design` opens a level designer in your browser. It starts with the game's levels and saves to `designs/levels.json`, or to another file with `npm run design -- other.json`. Each level is a name and ten rows of ten symbols, the same ones as in `game/levels.blood`.

The game does not read the JSON. "Copy as Blood" copies one level in the form `game/levels.blood` wants.

## Where things are

| Where | What |
|---|---|
| `game/levels.blood` | The levels, as pictures. Name new ones in `web/source/levels.ts` |
| `designer/`, `tools/design.ts` | The level designer. None of it goes into `dist/` |
| `game/rules.blood`, `powers.blood` | The rules. They know nothing about drawing |
| `game/goo.blood`, `spray.blood` | Wobble, and the blood |
| `game/scene.blood`, `exports.blood` | What the renderer reads, and the functions JavaScript calls |
| `web/source/shaders.ts` | The drawing |
| `web/source/pictures.ts` | The powers' pictures, typed out dot by dot |

The effects can read the game but never change it, and a test holds them to that. Tuning constants are named and at the top of each file.

## Credits

The look follows [blood-lang.org](https://blood-lang.org). The fluid solver, both lighting models, the stamps and the paper grain are adapted from [anomalyco/blood](https://github.com/anomalyco/blood) (MIT, © 2026 Anomaly); see `THIRD-PARTY-LICENSE-blood.txt`. The fonts are OpenMono, under the SIL Open Font License in `web/fonts/OpenMono-OFL.txt`. This is a fan project, not affiliated with either.

## License

MIT, see `LICENSE`. The parts adapted from Blood and the fonts keep their own licenses, listed under Credits.
