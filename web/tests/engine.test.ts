// Plays the built game through engine.ts, to check that what the rules write is
// what the page reads. `npm test` builds it first.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { decodeEvent, type GameEvent, loadEngine } from "../source/engine.ts"

const TRANSFUSION = 1
const game = readFileSync(new URL("../../dist/bloodbrick.wasm", import.meta.url))
const loadGame = () => loadEngine(`data:application/wasm;base64,${game.toString("base64")}`)

test("a new game is read as it is", async () => {
  const engine = await loadGame()
  engine.start(5, true)
  assert.deepEqual({ ...engine.status(), powerLeftMs: [] }, {
    phase: "playing", score: 0, level: 1, lives: 3, boostFactor: 1, boostShare: 0, bricksLeft: 50, isHolding: true, powerLeftMs: [],
  })
  assert.deepEqual(engine.takeEvents(), [{ type: "levelStarted", level: 1 }])
  engine.togglePause()
  assert.equal(engine.status().phase, "paused")
})

test("level, lives and powers are not mixed up", async () => {
  const engine = await loadGame()
  engine.start(5, true)
  engine.debugStartLevel(6)
  engine.takeEvents()
  engine.debugDrop(TRANSFUSION)
  engine.advance(0, 0, undefined, 400)
  const { level, lives } = engine.status()
  assert.deepEqual({ level, lives }, { level: 6, lives: 4 })
  assert.deepEqual(engine.takeEvents(), [
    { type: "pickupDropped", power: TRANSFUSION }, { type: "powerStarted", power: TRANSFUSION },
  ] satisfies GameEvent[])
})

test("a finished level's number and points are not mixed up", () => {
  assert.deepEqual(decodeEvent(new Int32Array([16, 3, 750])), { type: "levelCleared", level: 3, points: 750 })
})
