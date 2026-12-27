// Numbers that both Blood and TypeScript write down have to agree. Nothing at
// run time would say so if they did not: a bar would run out at the wrong time,
// or one event would sound like another. These tests read the Blood source.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import * as engine from "../source/engine.ts"
import * as layout from "../source/layout.ts"
import { LEVEL_NAMES } from "../source/levels.ts"
import { PICTURES } from "../source/pictures.ts"
import * as powers from "../source/powers.ts"

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")
const [rules, levels, powerRules, scene, goo, spray, exported] =
  ["rules", "levels", "powers", "scene", "goo", "spray", "exports"].map(name => read(`../../game/${name}.blood`))
const shaders = read("../source/shaders.ts")

function bloodNumber(source: string, name: string): number {
  const found = new RegExp(`^(?:pub )?const ${name}: \\w+ = ([\\d.]+)$`, "m").exec(source)
  assert.ok(found, `no number called ${name} in the Blood source`)
  return Number(found[1])
}

/** The text of a Blood item, from the line that starts it to its closing brace. */
function bloodItem(source: string, firstLine: string): string {
  const start = source.indexOf(firstLine)
  assert.ok(start >= 0, `no "${firstLine}" in the Blood source`)
  return source.slice(start, source.indexOf("\n}", start))
}

test("sizes and timings match", () => {
  const shared: [string, string[], Record<string, unknown>][] = [
    [rules, ["STEP_MS", "BRICK_COLUMNS", "BRICK_ROWS", "BALL_CAPACITY", "EVENT_CAPACITY"], engine],
    [powerRules, ["PICKUP_CAPACITY", "NEEDLE_CAPACITY", "POWER_COUNT"], engine],
    [goo, ["RING_CAPACITY"], engine],
    [spray, ["MASS_COLUMNS", "MASS_ROWS", "MASS_LENGTH"], engine],
    [exported, ["STATUS_LENGTH", "STATUS_POWERS", "NUMBERS_PER_EVENT"], engine],
    [spray, ["STAGE_ROWS", "BOARD_LEFT", "BOARD_TOP"], layout],
    [rules, ["BOARD_WIDTH", "BOARD_HEIGHT"], layout],
  ]
  for (const [source, names, module] of shared) {
    for (const name of names) assert.equal(module[name], bloodNumber(source, name), name)
  }
  assert.equal(bloodNumber(rules, "STEP_SECONDS"), engine.STEP_MS / 1000)
  assert.equal(engine.STATUS_LENGTH, engine.STATUS_POWERS + engine.POWER_COUNT + 1)
})

test("the shader and the rules agree on where things are and what bricks are", () => {
  const shaderNumber = (name: string) => Number(new RegExp(`const (?:int|float) ${name} = ([\\d.]+);`).exec(shaders)?.[1])
  for (const name of ["BRICKS_TOP", "PADDLE_TOP", "PADDLE_HEIGHT", "BONE", "CALLUS", "CYST", "TUMOR", "INFECTED", "SCAR", "BONE_HITS"]) {
    assert.equal(shaderNumber(name), bloodNumber(rules, name), name)
  }
  assert.ok(shaders.includes(`point.y - ${bloodNumber(rules, "SCAB_TOP")};`), "SCAB_TOP")
})

test("buttons have the same bits", () => {
  const inBlood = [...rules.matchAll(/^pub const BUTTON_(\w+): u32 = (\d+)$/gm)]
    .map(([, name, bit]) => [name!.toLowerCase(), Number(bit)])
  assert.deepEqual(Object.fromEntries(inBlood), { ...engine.BUTTONS })
})

test("powers have the same numbers and durations, and a picture each", () => {
  const inBlood = [...powerRules.matchAll(/^pub const ([A-Z]+): u8 = (\d+)$/gm)]
  assert.equal(inBlood.length, engine.POWER_COUNT)
  for (const [, name, number] of inBlood) {
    assert.equal(powers.POWERS[Number(number)]?.name, name!.toLowerCase())
    const inTypeScript = (powers as Record<string, unknown>)[name!]
    if (inTypeScript !== undefined) assert.equal(inTypeScript, Number(number), name)
    const picture = PICTURES[Number(number)]
    assert.ok(picture?.every(row => row.length === picture[0]!.length), `${name} has an uneven picture`)
  }
  const durations = /POWER_DURATIONS_MS: \[u32; \d+\] = \[([^\]]+)\]/.exec(powerRules)
  assert.deepEqual(powers.POWER_DURATIONS_MS, durations![1]!.split(",").map(Number))
})

test("every level has a name", () => {
  assert.equal(LEVEL_NAMES.length, bloodNumber(levels, "LEVEL_COUNT"))
  const inBlood = [...levels.matchAll(/=> \[ \/\/ (.+)$/gm)].map(([, name]) => name)
  assert.deepEqual(LEVEL_NAMES, inBlood)
})

test("the scene has the same fields in the same order", () => {
  const inBlood = [...bloodItem(scene, "pub struct Scene {").matchAll(/^ {4}pub (\w+): (?:\[(\w+); (\d+)\]|(\w+)),/gm)]
    .map(([, name, itemType, count, onlyType]) => ({
      name, type: (itemType ?? onlyType) === "Point" ? "point" : "number", count: Number(count ?? 1),
    }))
  assert.deepEqual(engine.SCENE_FIELDS, inBlood)
})

test("every event is decoded as itself", () => {
  const variants = [...bloodItem(rules, "pub enum Event {").matchAll(/^ {4}([A-Z]\w+)/gm)].map(([, name]) => name!)
  const arms = [...bloodItem(exported, "fn event_numbers").matchAll(/\.(\w+)[^=\n]*=> \[(\d+),/g)]
  assert.deepEqual(arms.map(([, name]) => name), variants)
  for (const [, name, code] of arms) {
    const event = engine.decodeEvent(new Int32Array([Number(code), 1, 1]))
    assert.equal(event?.type, name![0]!.toLowerCase() + name!.slice(1))
  }
})
