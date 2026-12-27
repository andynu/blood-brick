// Tools for looking at one exact moment. Add ?debug to the address.
//
// Keys, while playing:
//   1 to 9, 0, -, =, [   drop power 1 to 13 (see powers.ts) above the paddle
//   l              the next level
//   b              let the computer play, or stop it
//
// In the console:
//   bloodbrick.freeze()            stop the clock
//   bloodbrick.step(120)           run 120 ms and draw
//   bloodbrick.thaw()              start the clock again
//   bloodbrick.engine              everything in engine.ts
//   bloodbrick.frameTimes()        how the last ten seconds ran
import { BALL_CAPACITY, type Engine, SCENE_FIELDS, STEP_MS } from "./engine.ts"

const KEYS_FOR_POWERS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "=", "["]

export type Clock = {
  frozen: boolean
  /** Moves the paddle to follow the balls and lets go of them. */
  autopilot: boolean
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

export const paddleX = (engine: Engine) => engine.draw().numbers[PADDLE_X]

/** Under the lowest ball, a little off its middle so that it does not go straight up forever. */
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
  return Math.max(0, target)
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
