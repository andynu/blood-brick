// The level designer writes levels down the way the game does.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import {
  BRICKS, countToBreak, emptyLevel, findWalledIn, readBloodLevels, readLevelFile, writeBloodLevel, writeLevelFile,
} from "../../designer/format.ts"
import { LEVEL_NAMES } from "../source/levels.ts"

const blood = readFileSync(new URL("../../game/levels.blood", import.meta.url), "utf8")
const levels = readBloodLevels(blood)

test("the designer has every brick the game has", () => {
  const inBlood = [...blood.matchAll(/^ +'(.)' =>/gm)].map(([, symbol]) => symbol)
  assert.deepEqual(BRICKS.map(brick => brick.symbol).sort(), inBlood.sort())
})

test("the game's levels survive a trip through JSON and back to Blood", () => {
  assert.deepEqual(levels.map(level => level.name), LEVEL_NAMES)
  const read = readLevelFile(JSON.parse(writeLevelFile({ levels }))).levels
  assert.deepEqual(read, levels)
  // The last one is written `_ =>` in the game, so that a match covers everything.
  read.slice(0, -1).forEach((level, index) => assert.ok(blood.includes(writeBloodLevel(level, index)), level.name))
})

test("the designer has nothing against the game's own levels", () => {
  for (const { name, rows } of levels) {
    assert.deepEqual(findWalledIn(rows), [], name)
    assert.ok(countToBreak(rows) > 0, name)
  }
})

test("a brick behind callus or scars is walled in, and the wall is not", () => {
  const { rows } = emptyLevel("box")
  rows[3] = "...#S#...."
  rows[4] = "...#1#...."
  rows[5] = "...#S#...."
  assert.deepEqual(findWalledIn(rows), [[4, 4]])
  rows[5] = "...#2#...."
  assert.deepEqual(findWalledIn(rows), [])
})

test("files that are not levels are turned away", () => {
  assert.throws(() => readLevelFile(null), /levels/)
  assert.throws(() => readLevelFile({ levels: [{ name: "short", rows: ["."] }] }), /10 rows/)
  assert.throws(() => readLevelFile({ levels: [{ name: "odd", rows: Array(10).fill("....x.....") }] }), /unknown brick/)
})
