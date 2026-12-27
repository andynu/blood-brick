// The powers' pictures, typed out dot by dot. The shader prints them on what
// falls from the bricks, and the list of powers shows them as icons.
//
// # is ink, g is a paler ink, and . is whatever lies behind.

/** By the powers' numbers in game/powers.blood. The cross, burst, leech and hourglass are from blood-tris. */
export const PICTURES: Record<number, string[]> = {
  // transfusion
  1: ["..###..", "..###..", "#######", "#######", "#######", "..###..", "..###.."],
  // clot
  2: [
    "ggggggggg",
    "g.......g",
    ".g#....g.",
    "..g###g..",
    "...g.g...",
    "...g#g...",
    "...g.g...",
    "..g..#g..",
    ".g#####g.",
    "g#######g",
    "ggggggggg",
  ],
  // hemorrhage
  3: ["#..#..#", ".#.#.#.", "..###..", "#######", "..###..", ".#.#.#.", "#..#..#"],
  // mitosis
  4: [
    "...###...",
    "..#####..",
    "..#####..",
    "...###...",
    "..g...g..",
    ".##...##.",
    "####.####",
    "####.####",
    ".##...##.",
  ],
  // leech
  5: [
    "........#####.",
    "......####.###",
    ".....####.g.##",
    "....######.###",
    "....#########.",
    "...##########.",
    "...#####.g.g..",
    "..#####.......",
    "######........",
    ".###..........",
  ],
  // swelling
  6: [
    "..#.....#..",
    ".##.....##.",
    "###########",
    ".##.....##.",
    "..#.....#..",
    "...........",
    "ggggggggggg",
    "ggggggggggg",
  ],
  // scab
  7: [
    "....#....",
    "...###...",
    "...###...",
    "....#....",
    ".#.....#.",
    "..#...#..",
    "...###...",
    "ggggggggg",
    "g.gg.gg.g",
  ],
  // syringe
  8: [
    ".......#.",
    "......#.#",
    ".....#.#.",
    "..g.#g#..",
    "...#ggg..",
    "..#ggg#..",
    "..ggg#.g.",
    "..##.....",
    ".#.......",
    "#........",
  ],
  // fever
  9: [
    "....#....",
    "...##....",
    "...###.#.",
    ".#.####..",
    ".######..",
    ".###g###.",
    "###ggg##.",
    "###ggg###",
    ".##ggg##.",
    "..##g##..",
  ],
  // sepsis
  10: [
    ".....#.....",
    ".#...#...#.",
    "..#.###.#..",
    "...#####...",
    "..##g####..",
    "####gg#####",
    "..#####g#..",
    "...#####...",
    "..#.###.#..",
    ".#...#...#.",
    ".....#.....",
  ],
  // necrosis
  11: [
    "#####.#####",
    "####..#####",
    "#####..####",
    "######.####",
    "#####..####",
    "##.##.##.##",
    "...........",
    ".gg..g..gg.",
    "....g..g...",
  ],
  // adrenaline: a kidney, because it is made just above one
  12: [
    "..#####....",
    ".########..",
    "##########.",
    "#########..",
    "#######....",
    "######ggg..",
    "#######.gg.",
    "########.g.",
    "########.g.",
    ".######..g.",
    "..####...g.",
  ],
  // anemia
  13: [
    "ggggggggg",
    "g.......g",
    "g.......g",
    "g.......g",
    "g.......g",
    "g#.#.#..g",
    "g#######g",
    "ggggggggg",
  ],
}

const GOOD_INKS: Record<string, string> = { "#": "#cc0a21", g: "#8a8782" }
const BAD_INKS: Record<string, string> = { "#": "#f4475f", g: "#c9c4bb" }
const SVG = "http://www.w3.org/2000/svg"

/** A power's picture as an icon. Its name is beside it in words, so it is only decoration. */
export function createPowerIcon(power: number, isBad: boolean): SVGSVGElement {
  const picture = PICTURES[power]!
  const icon = document.createElementNS(SVG, "svg")
  icon.setAttribute("viewBox", `0 0 ${picture[0]!.length} ${picture.length}`)
  icon.setAttribute("shape-rendering", "crispEdges")
  icon.setAttribute("aria-hidden", "true")
  for (const [mark, color] of Object.entries(isBad ? BAD_INKS : GOOD_INKS)) {
    const squares = picture.flatMap((line, row) =>
      [...line].flatMap((dot, column) => dot === mark ? [`M${column} ${row}h1v1h-1z`] : []))
    if (squares.length === 0) continue
    const path = document.createElementNS(SVG, "path")
    path.setAttribute("fill", color)
    path.setAttribute("d", squares.join(""))
    icon.append(path)
  }
  return icon
}
