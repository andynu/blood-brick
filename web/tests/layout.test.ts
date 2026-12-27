// The upright layout has to leave the board as large on a tablet as it can be.
import assert from "node:assert/strict"
import { test } from "node:test"
import { planView } from "../source/layout.ts"

test("words around an upright board grow on a tablet, not on a phone", () => {
  assert.equal(planView(390, 760).textScale, 1)
  assert.equal(planView(390, 760).boardTop, 84)
  assert.ok(planView(744, 1063).textScale > 1.3)
  assert.equal(planView(1032, 1306).textScale, 1.5)
})

test("larger words take no room from the board on a full-screen iPad", () => {
  for (const [width, height] of [[744, 1063], [820, 1110], [1032, 1306]]) {
    // With height to spare, only the width of the window limits the board.
    assert.equal(planView(width, height).cellSize, planView(width, height * 2).cellSize, `${width} by ${height}`)
  }
})
