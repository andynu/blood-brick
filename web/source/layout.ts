// Where things sit on the stage, in cells from its top left corner.
// The text in index.html is placed on the same grid by style.css.

export const STAGE_COLUMNS = 34
export const STAGE_ROWS = 25
export const BOARD_LEFT = 7
export const BOARD_TOP = 2
export const BOARD_WIDTH = 20
export const BOARD_HEIGHT = 22

/** Left, top, right and bottom of each block of words. Star dust keeps out of them. */
export const TEXT_AREAS = [
  [0.4, 0.3, 33.6, 1.8],
  [0.4, 2.2, 6.6, 24.6],
  [27.4, 2.2, 33.6, 24.6],
]

/** The distance between ink dots, in CSS pixels. */
export const DOT_PITCH = 1.5
/** A cell must span a whole number of staggered row pairs, so the dots line up with every brick. */
const CELL_SIZE_STEP = DOT_PITCH * 2
const SMALLEST_CELL = 9
const LARGEST_CELL = 48

/** What the canvas shows and where, in CSS pixels. */
export type View = {
  kind: "wide" | "upright"
  cellSize: number
  /** Of the canvas. */
  width: number
  height: number
  /** The board's top left corner on the canvas. */
  boardLeft: number
  boardTop: number
  /** How much larger than on a phone the words around an upright board are. */
  textScale: number
}

const alignDown = (length: number) => Math.floor(length / CELL_SIZE_STEP) * CELL_SIZE_STEP
const alignCell = (cellSize: number) => Math.max(SMALLEST_CELL, Math.min(LARGEST_CELL, alignDown(cellSize)))

/** The whole stage: the board with words on both sides. */
function planWide(windowWidth: number, windowHeight: number): View {
  const cellSize = alignCell(Math.min(windowWidth / STAGE_COLUMNS, windowHeight / STAGE_ROWS))
  return {
    kind: "wide", cellSize, width: STAGE_COLUMNS * cellSize, height: STAGE_ROWS * cellSize,
    boardLeft: BOARD_LEFT * cellSize, boardTop: BOARD_TOP * cellSize, textScale: 1,
  }
}

/** Score above the board, and room below it for a thumb and the powers at work. */
const UPRIGHT_HEADER = 84
const UPRIGHT_FOOTER = 120
const NARROWEST_MARGIN = 7
/** Words stay as they are on a phone up to this width, then grow with the window. */
const WIDEST_PHONE = 560
const LARGEST_TEXT_SCALE = 1.5

function planUpright(windowWidth: number, windowHeight: number): View {
  const textScale = Math.max(1, Math.min(LARGEST_TEXT_SCALE, windowWidth / WIDEST_PHONE))
  const header = alignDown(UPRIGHT_HEADER * textScale)
  const cellSize = alignCell(Math.min(
    (windowWidth - 2 * NARROWEST_MARGIN) / BOARD_WIDTH, (windowHeight - header - UPRIGHT_FOOTER) / BOARD_HEIGHT,
  ))
  return {
    kind: "upright", cellSize,
    width: alignDown(windowWidth + CELL_SIZE_STEP), height: header + (STAGE_ROWS - BOARD_TOP) * cellSize,
    boardLeft: alignDown((windowWidth - BOARD_WIDTH * cellSize) / 2), boardTop: header, textScale,
  }
}

/** A window taller than this for its width has no room for words beside the board. */
const TALLEST_WIDE_WINDOW = 1.15

export function planView(windowWidth: number, windowHeight: number): View {
  const isUpright = windowHeight > windowWidth * TALLEST_WIDE_WINDOW
  return isUpright ? planUpright(windowWidth, windowHeight) : planWide(windowWidth, windowHeight)
}
