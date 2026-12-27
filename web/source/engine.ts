// The TypeScript side of game/exports.blood: loads the WebAssembly module and
// turns its memory into named values.
import { STAGE_COLUMNS, STAGE_ROWS } from "./layout.ts"

export type Phase = "playing" | "paused" | "over"
const PHASES: Phase[] = ["playing", "paused", "over"]

export const BUTTONS = { left: 1, right: 2, action: 4 } as const
export type Button = keyof typeof BUTTONS

export const STEP_MS = 5
export const BRICK_COLUMNS = 10
export const BRICK_ROWS = 12
export const BALL_CAPACITY = 12
export const PICKUP_CAPACITY = 6
export const NEEDLE_CAPACITY = 12
export const RING_CAPACITY = 5
export const POWER_COUNT = 11

export type SceneField = { name: string; type: "number" | "point"; count: number }

/** The fields of `Scene` in game/scene.blood, in order. The shader has a uniform for each. */
export const SCENE_FIELDS: SceneField[] = [
  { name: "goo_seconds", type: "number", count: 1 },
  { name: "board_dip", type: "number", count: 1 },
  { name: "ball_centre", type: "point", count: BALL_CAPACITY },
  { name: "ball_radius", type: "number", count: BALL_CAPACITY },
  { name: "ball_axis", type: "point", count: BALL_CAPACITY },
  { name: "ball_stretch", type: "number", count: BALL_CAPACITY },
  { name: "paddle_x", type: "number", count: 1 },
  { name: "paddle_half_width", type: "number", count: 1 },
  { name: "paddle_lean", type: "number", count: 1 },
  { name: "paddle_dent", type: "number", count: 1 },
  { name: "paddle_dent_x", type: "number", count: 1 },
  { name: "paddle_visible", type: "number", count: 1 },
  { name: "aim_start", type: "point", count: 1 },
  { name: "aim_heading", type: "point", count: 1 },
  { name: "pickup_centre", type: "point", count: PICKUP_CAPACITY },
  { name: "pickup_power", type: "number", count: PICKUP_CAPACITY },
  { name: "needle_tip", type: "point", count: NEEDLE_CAPACITY },
  { name: "power_share", type: "number", count: POWER_COUNT + 1 },
  { name: "ring_centre", type: "point", count: RING_CAPACITY },
  { name: "ring_radius", type: "number", count: RING_CAPACITY },
  { name: "ring_brightness", type: "number", count: RING_CAPACITY },
  { name: "star_centre", type: "point", count: 1 },
  { name: "star_brightness", type: "number", count: 1 },
  { name: "flood_level", type: "number", count: 1 },
]

export type GameEvent =
  | { type: "levelStarted"; level: number }
  | { type: "launched" }
  | { type: "wallHit" }
  | { type: "paddleHit" }
  | { type: "scabHit" }
  | { type: "brickHit"; isCallus: boolean }
  | { type: "ballTurned" }
  | { type: "brickBroken"; kind: number }
  | { type: "burst" }
  | { type: "pickupDropped"; power: number }
  | { type: "powerStarted"; power: number }
  | { type: "needleFired" }
  | { type: "tumorGrew" }
  | { type: "ballLost" }
  | { type: "lifeLost"; lives: number }
  | { type: "levelCleared"; level: number; points: number }
  | { type: "gameEnded" }

export function decodeEvent(numbers: Int32Array): GameEvent | undefined {
  const [code, first, second] = numbers
  switch (code) {
    case 1: return { type: "levelStarted", level: first }
    case 2: return { type: "launched" }
    case 3: return { type: "wallHit" }
    case 4: return { type: "paddleHit" }
    case 5: return { type: "scabHit" }
    case 6: return { type: "brickHit", isCallus: first === 1 }
    case 7: return { type: "ballTurned" }
    case 8: return { type: "brickBroken", kind: first }
    case 9: return { type: "burst" }
    case 10: return { type: "pickupDropped", power: first }
    case 11: return { type: "powerStarted", power: first }
    case 12: return { type: "needleFired" }
    case 13: return { type: "tumorGrew" }
    case 14: return { type: "ballLost" }
    case 15: return { type: "lifeLost", lives: first }
    case 16: return { type: "levelCleared", level: first, points: second }
    case 17: return { type: "gameEnded" }
    default: return undefined
  }
}

export type Status = {
  phase: Phase
  score: number
  level: number
  lives: number
  /** Multiplies every point. 1 when no boost is running. */
  boostFactor: number
  /** How much of the boost's time is left, from 1 to 0. */
  boostShare: number
  bricksLeft: number
  /** Whether a ball is stuck to the paddle, waiting to be let go. */
  isHolding: boolean
  /** Milliseconds left of each power, by its number. */
  powerLeftMs: number[]
}

type Exports = {
  memory: WebAssembly.Memory
  blood_alloc(byteCount: number, alignment: number): number
  bloodbrick_world_size(): number
  bloodbrick_scene_size(): number
  bloodbrick_start(world: number, worldCount: number, seed: number, calm: number): void
  bloodbrick_set_calm(world: number, worldCount: number, calm: number): void
  bloodbrick_advance(
    world: number, worldCount: number, held: number, pressed: number, pointerX: number, stepCount: number,
  ): void
  bloodbrick_toggle_pause(world: number, worldCount: number): void
  bloodbrick_draw(
    world: number, worldCount: number, scene: number, sceneCount: number, brickTexels: number, brickTexelsLength: number,
  ): void
  bloodbrick_draw_spray(world: number, worldCount: number, mass: number, massLength: number): number
  bloodbrick_read_status(world: number, worldCount: number, status: number, statusLength: number): void
  bloodbrick_take_events(world: number, worldCount: number, numbers: number, numbersLength: number): number
  bloodbrick_debug_start_level(world: number, worldCount: number, level: number): void
  bloodbrick_debug_drop(world: number, worldCount: number, power: number): void
}

/** The spray's field of mass covers the stage, this many points to a cell. */
const MASS_PER_CELL = 6
export const MASS_COLUMNS = STAGE_COLUMNS * MASS_PER_CELL
export const MASS_ROWS = STAGE_ROWS * MASS_PER_CELL
export const MASS_LENGTH = MASS_COLUMNS * MASS_ROWS

export const STATUS_POWERS = 8
export const STATUS_LENGTH = 20
export const NUMBERS_PER_EVENT = 3
export const EVENT_CAPACITY = 128
const BRICK_TEXELS_LENGTH = BRICK_COLUMNS * BRICK_ROWS * 4
/** What the rules take for "nobody is pointing". */
const NO_POINTER = -1

export type Engine = ReturnType<typeof createEngine>

export async function loadEngine(address: string) {
  const response = await fetch(address)
  if (!response.ok) throw Error(`could not load the game (${response.status})`)
  // instantiateStreaming would refuse the file from a server that does not know the .wasm type.
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer())
  return createEngine(instance.exports as unknown as Exports)
}

function createEngine(game: Exports) {
  function allocate(byteCount: number): number {
    const address = game.blood_alloc(byteCount, 16) >>> 0
    if (!address) throw Error("the game ran out of memory")
    return address
  }

  const world = allocate(game.bloodbrick_world_size())
  const scene = allocate(game.bloodbrick_scene_size())
  const brickTexels = allocate(BRICK_TEXELS_LENGTH)
  const status = allocate(STATUS_LENGTH * 4)
  const eventNumbers = allocate(EVENT_CAPACITY * NUMBERS_PER_EVENT * 4)
  const sprayMass = allocate(MASS_LENGTH * 4)
  new Uint8Array(game.memory.buffer, world, game.bloodbrick_world_size()).fill(0)
  new Uint8Array(game.memory.buffer, scene, game.bloodbrick_scene_size()).fill(0)

  const sceneLength = SCENE_FIELDS.reduce((sum, field) => sum + field.count * (field.type === "point" ? 2 : 1), 0)
  if (sceneLength * 4 !== game.bloodbrick_scene_size()) {
    throw Error(`scene layout differs: ${sceneLength * 4} bytes here, ${game.bloodbrick_scene_size()} in the game`)
  }

  return {
    /** A calm game has no wobble, splashes or flashes. */
    start(seed: number, calm: boolean) {
      game.bloodbrick_start(world, 1, seed, Number(calm))
    },
    setCalm(calm: boolean) {
      game.bloodbrick_set_calm(world, 1, Number(calm))
    },
    /** `pointerX` is where the paddle should go, in cells from the board's left wall. */
    advance(heldButtons: number, pressedButtons: number, pointerX: number | undefined, stepCount: number) {
      game.bloodbrick_advance(world, 1, heldButtons, pressedButtons, pointerX ?? NO_POINTER, stepCount)
    },
    togglePause() {
      game.bloodbrick_toggle_pause(world, 1)
    },
    /** Refreshes and returns the picture. The arrays are only valid until the next call. */
    draw() {
      game.bloodbrick_draw(world, 1, scene, 1, brickTexels, BRICK_TEXELS_LENGTH)
      const dropletCount = game.bloodbrick_draw_spray(world, 1, sprayMass, MASS_LENGTH)
      const memory = game.memory.buffer
      return {
        dropletCount,
        sprayMass: new Float32Array(memory, sprayMass, MASS_LENGTH),
        numbers: new Float32Array(memory, scene, sceneLength),
        brickTexels: new Uint8Array(memory, brickTexels, BRICK_TEXELS_LENGTH),
      }
    },
    status(): Status {
      game.bloodbrick_read_status(world, 1, status, STATUS_LENGTH)
      const numbers = [...new Int32Array(game.memory.buffer, status, STATUS_LENGTH)]
      const [phase, score, level, lives, boostFactor, boostThousandths, bricksLeft, isHolding] = numbers
      return {
        phase: PHASES[phase], score, level, lives, boostFactor, boostShare: boostThousandths / 1000, bricksLeft,
        isHolding: isHolding === 1, powerLeftMs: numbers.slice(STATUS_POWERS),
      }
    },
    takeEvents(): GameEvent[] {
      const eventCount = game.bloodbrick_take_events(world, 1, eventNumbers, EVENT_CAPACITY * NUMBERS_PER_EVENT)
      const events: GameEvent[] = []
      for (let i = 0; i < eventCount; i++) {
        const address = eventNumbers + i * NUMBERS_PER_EVENT * 4
        const event = decodeEvent(new Int32Array(game.memory.buffer, address, NUMBERS_PER_EVENT))
        if (event) events.push(event)
      }
      return events
    },
    debugStartLevel(level: number) {
      game.bloodbrick_debug_start_level(world, 1, level)
    },
    debugDrop(power: number) {
      game.bloodbrick_debug_drop(world, 1, power)
    },
  }
}

export type Picture = ReturnType<Engine["draw"]>
