// What a file of levels looks like, and what makes a level good. Used by the
// page, by the little server that saves the file, and by the tests.
//
// A level is a name and ten rows of ten symbols, the same as in game/levels.blood.

export const COLUMNS = 10
export const ROWS = 10
export const GAP = "."

export type Level = { name: string; rows: string[] }
export type LevelFile = { levels: Level[] }

export const BRICKS = [
  { symbol: "1", name: "flesh, paper", hits: "one hit, 10 points" },
  { symbol: "2", name: "flesh, gray", hits: "one hit, 10 points" },
  { symbol: "3", name: "flesh, pitted", hits: "one hit, 20 points" },
  { symbol: "4", name: "flesh, pale stripes", hits: "one hit, 20 points" },
  { symbol: "5", name: "flesh, red stripes", hits: "one hit, 30 points" },
  { symbol: "6", name: "flesh, dark", hits: "one hit, 30 points" },
  { symbol: "B", name: "bone", hits: "two hits" },
  { symbol: "#", name: "callus", hits: "never breaks" },
  { symbol: "S", name: "scar", hits: "turns to callus" },
  { symbol: "o", name: "cyst", hits: "bursts its neighbors" },
  { symbol: "T", name: "tumor", hits: "four hits, grows" },
]
const SYMBOLS = GAP + BRICKS.map(brick => brick.symbol).join("")

export const emptyLevel = (name: string): Level => ({ name, rows: Array(ROWS).fill(GAP.repeat(COLUMNS)) })

/** Checks what came out of a file or a request. Throws an error that says what is wrong. */
export function readLevelFile(value: unknown): LevelFile {
  const levels = (value as LevelFile | null)?.levels
  if (!Array.isArray(levels)) throw Error('there is no list called "levels"')
  return {
    levels: levels.map((level, index) => {
      const place = `level ${index + 1}`
      if (typeof level?.name !== "string") throw Error(`${place} has no name`)
      const { name, rows } = level
      if (!Array.isArray(rows) || rows.length !== ROWS) throw Error(`${place} does not have ${ROWS} rows`)
      for (const row of rows) {
        if (typeof row !== "string" || row.length !== COLUMNS) throw Error(`${place} has a row that is not ${COLUMNS} long`)
        for (const symbol of row) if (!SYMBOLS.includes(symbol)) throw Error(`${place} has an unknown brick, "${symbol}"`)
      }
      return { name, rows: [...rows] }
    }),
  }
}

export const writeLevelFile = (file: LevelFile) => JSON.stringify(file, null, 2) + "\n"

/** The levels the game has now, out of the text of game/levels.blood. */
export function readBloodLevels(source: string): Level[] {
  return [...source.matchAll(/=> \[ \/\/ (.+)\n((?:\s+".{10}",\n)+)/g)]
    .map(([, name, picture]) => ({ name, rows: [...picture.matchAll(/"(.+)"/g)].map(([, row]) => row) }))
}

/** A level as it is written in game/levels.blood. */
export function writeBloodLevel({ name, rows }: Level, index: number): string {
  return [`        ${index}u32 => [ // ${name}`, ...rows.map(row => `            "${row}",`), "        ]"].join("\n")
}

/**
 * Bricks no ball can get to, even in the worst case where every scar has hardened.
 * The same rule as "no brick is walled in by callus" in game/rules_tests.blood.
 */
export function findWalledIn(rows: string[]): [row: number, column: number][] {
  const isWall = (row: number, column: number) => "#S".includes(rows[row][column])
  const reached = new Set<number>()
  // Balls come from the open space under the picture.
  const next: [number, number][] = Array.from({ length: COLUMNS }, (_, column) => [ROWS - 1, column])
  while (next.length > 0) {
    const [row, column] = next.pop()!
    if (row < 0 || row >= ROWS || column < 0 || column >= COLUMNS || reached.has(row * COLUMNS + column)) continue
    reached.add(row * COLUMNS + column)
    if (!isWall(row, column)) next.push([row + 1, column], [row - 1, column], [row, column + 1], [row, column - 1])
  }
  const walledIn: [number, number][] = []
  rows.forEach((line, row) => [...line].forEach((symbol, column) => {
    if (symbol !== GAP && symbol !== "#" && !reached.has(row * COLUMNS + column)) walledIn.push([row, column])
  }))
  return walledIn
}

export const countToBreak = (rows: string[]) => [...rows.join("")].filter(symbol => symbol !== GAP && symbol !== "#").length
