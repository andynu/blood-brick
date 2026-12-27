// Tools for looking at one exact moment. Add ?debug to the address.
//
// Keys, while playing:
//   1 to 9, 0, -, =, [   drop power 1 to 13 (see powers.ts) above the paddle
//   l              the next level
//   b              let the computer play, or stop it
//
// To only watch, add ?autoplay instead. ?autoplay=sepsis,necrosis also drops those
// powers whenever they have work to do, and goes on to the next level when they do not.
//
// In the console:
//   bloodbrick.freeze()            stop the clock
//   bloodbrick.step(120)           run 120 ms and draw
//   bloodbrick.thaw()              start the clock again
//   bloodbrick.engine              everything in engine.ts
//   bloodbrick.frameTimes()        how the last ten seconds ran
import { BALL_CAPACITY, type Engine, PICKUP_CAPACITY, SCENE_FIELDS, STEP_MS } from "./engine.ts"
import { ADRENALINE, NECROSIS, POWERS, SEPSIS } from "./powers.ts"

const KEYS_FOR_POWERS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "=", "["]

export type Clock = {
  frozen: boolean
  /** Moves the paddle to follow the balls and lets go of them. */
  autopilot: boolean
  restart(): void
  /** Runs whole steps at once, then draws. */
  run(stepCount: number): void
  /** Recent frames: milliseconds between them, and spent working on each. */
  frameTimes(): { between: number[]; working: number[] }
}

/** Where a field of the scene starts in the picture's numbers. */
function fieldStart(name: string): number {
  let start = 0
  for (const field of SCENE_FIELDS) {
    if (field.name === name) return start
    start += field.count * (field.type === "point" ? 2 : 1)
  }
  throw Error(`the scene has no ${name}`)
}
const CENTRES = fieldStart("ball_centre")
const RADII = fieldStart("ball_radius")
const PADDLE_X = fieldStart("paddle_x")
const PICKUP_CENTRES = fieldStart("pickup_centre")
const PICKUP_POWERS = fieldStart("pickup_power")

/** With every ball above this, there is time to fetch a pickup that is below it. */
const SAFE_HEIGHT = 12

export const paddleX = (engine: Engine) => engine.draw().numbers[PADDLE_X]

/** Under the lowest ball, a little off its middle so that it does not go straight up forever. Or under a good pickup. */
export function autopilotX(engine: Engine): number {
  const { numbers } = engine.draw()
  let lowest = 0
  let target = numbers[PADDLE_X]
  for (let i = 0; i < BALL_CAPACITY; i++) {
    const y = numbers[CENTRES + 2 * i + 1]
    if (numbers[RADII + i] === 0 || y < lowest) continue
    lowest = y
    target = numbers[CENTRES + 2 * i] + Math.sin(performance.now() / 700) * 1.2
  }
  for (let i = 0; i < PICKUP_CAPACITY && lowest < SAFE_HEIGHT; i++) {
    const power = numbers[PICKUP_POWERS + i]
    if (power > 0 && power < ADRENALINE && numbers[PICKUP_CENTRES + 2 * i + 1] > SAFE_HEIGHT) target = numbers[PICKUP_CENTRES + 2 * i]
  }
  return Math.max(0, target)
}

const CALLUS = 8
const CYST = 9
const SCAR = 12

/** Whether a power would do anything to the bricks there are, as `can_fall` in game/powers.blood. */
function hasWork(engine: Engine, power: number): boolean {
  if (power !== SEPSIS && power !== NECROSIS) return true
  const { brickTexels } = engine.draw()
  for (let i = 0; i < brickTexels.length; i += 4) {
    const kind = brickTexels[i]
    if (power === SEPSIS && kind === CYST) return true
    if (power === NECROSIS && (kind === CALLUS || kind === SCAR || (kind > 0 && brickTexels[i + 3] > 1))) return true
  }
  return false
}

const WATCH_INTERVAL_MS = 500
const BETWEEN_DROPS_MS = 5000
/** Time to see what the powers did before the next level. */
const IDLE_MS = 8000
const RESTART_AFTER_MS = 4000

/** Plays by itself, for watching. `wanted` is a list of powers by name, and may be empty. */
export function startAutoplay(engine: Engine, clock: Clock, wanted: string) {
  const names = wanted.split(",").map(name => name.trim().toLowerCase())
  const powers = Object.keys(POWERS).map(Number).filter(power => names.includes(POWERS[power].name))
  let level = 0
  let sinceDropMs = 0
  let idleMs = 0
  let overMs = 0
  let turn = 0
  clock.autopilot = true
  setInterval(() => {
    const status = engine.status()
    if (clock.frozen || !clock.autopilot || document.hidden) return
    overMs = status.phase === "over" ? overMs + WATCH_INTERVAL_MS : 0
    if (overMs >= RESTART_AFTER_MS) clock.restart()
    if (status.phase !== "playing" || status.bricksLeft === 0 || powers.length === 0) return
    if (status.level !== level) {
      level = status.level
      sinceDropMs = idleMs = 0
    }
    const useful = powers.filter(power => hasWork(engine, power))
    sinceDropMs += WATCH_INTERVAL_MS
    idleMs = useful.length > 0 ? 0 : idleMs + WATCH_INTERVAL_MS
    if (useful.length > 0 && sinceDropMs >= BETWEEN_DROPS_MS) {
      engine.debugDrop(useful[turn++ % useful.length])
      sinceDropMs = 0
    } else if (idleMs >= IDLE_MS) {
      engine.debugStartLevel(level + 1)
    }
  }, WATCH_INTERVAL_MS)
}

function summarize(times: number[]) {
  const sorted = [...times].sort((first, second) => first - second)
  const at = (share: number) => Number((sorted[Math.floor(share * (sorted.length - 1))] ?? 0).toFixed(2))
  return { median: at(0.5), slowestTwentieth: at(0.95), slowest: at(1), frames: sorted.length }
}

export function createDebugTools(engine: Engine, clock: Clock) {
  addEventListener("keydown", event => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
    const power = KEYS_FOR_POWERS.indexOf(event.key) + 1
    if (power > 0) engine.debugDrop(power)
    if (event.key === "l") engine.debugStartLevel(engine.status().level + 1)
    if (event.key === "b") clock.autopilot = !clock.autopilot
  })
  const notice = document.getElementById("debug-notice")!
  notice.textContent = "debug. 1 to 9, 0, -, = and [: drop a power. l: next level. b: autopilot. scores don't count."
  notice.hidden = false

  return {
    engine,
    clock,
    freeze() {
      clock.frozen = true
    },
    thaw() {
      clock.frozen = false
    },
    step(durationMs: number = STEP_MS) {
      clock.run(Math.round(durationMs / STEP_MS))
    },
    frameTimes() {
      const { between, working } = clock.frameTimes()
      return { between: summarize(between), working: summarize(working) }
    },
  }
}
