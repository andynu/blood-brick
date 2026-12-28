// The level designer's page: a list of levels, a picture to paint, and bricks to paint with.
import {
  BRICKS, COLUMNS, countToBreak, emptyLevel, findWalledIn, GAP, type Level, readLevelFile, ROWS, writeBloodLevel, writeLevelFile,
} from "./format.ts"

const MOST_UNDO_STEPS = 300
const PAINTS = [...BRICKS, { symbol: GAP, name: "gap", hits: "nothing there" }]

const find = <Kind extends HTMLElement = HTMLButtonElement>(id: string) => document.getElementById(id) as Kind
const grid = find<HTMLElement>("grid")
const nameField = find<HTMLInputElement>("name")
const mirror = find<HTMLInputElement>("mirror")
const saveState = find<HTMLElement>("save-state")
const advice = find<HTMLElement>("advice")

let levels: Level[] = []
let chosen = 0
let paint = BRICKS[0].symbol
let savedText = ""
let isSaving = false

// ---- undo: every change keeps the whole list from before it ----

type Moment = { levels: Level[]; chosen: number }
const undone: Moment[] = []
const done: Moment[] = []
const now = (): Moment => ({ levels: structuredClone(levels), chosen })

function remember() {
  done.push(now())
  if (done.length > MOST_UNDO_STEPS) done.shift()
  undone.length = 0
}

function travel(from: Moment[], to: Moment[]) {
  const moment = from.pop()
  if (!moment) return
  to.push(now())
  levels = moment.levels
  chosen = moment.chosen
  show()
}

/** Makes a change that can be undone. */
function change(edit: () => void) {
  remember()
  edit()
  show()
}

// ---- showing ----

const isChanged = () => writeLevelFile({ levels }) !== savedText

function createBrick(symbol: string): HTMLElement {
  const brick = document.createElement("span")
  brick.className = "brick"
  brick.dataset.symbol = symbol
  return brick
}

const cells = Array.from({ length: ROWS * COLUMNS }, () => {
  const cell = document.createElement("div")
  cell.append(createBrick(GAP))
  grid.append(cell)
  return cell
})

function showLevels() {
  const items = levels.map((level, index) => {
    const button = document.createElement("button")
    button.type = "button"
    if (index === chosen) button.setAttribute("aria-current", "true")
    const thumbnail = document.createElement("span")
    thumbnail.className = "thumbnail"
    thumbnail.append(...[...level.rows.join("")].map(createBrick))
    const name = document.createElement("span")
    name.textContent = level.name || "(no name)"
    button.append(String(index + 1), name, thumbnail)
    button.addEventListener("click", () => {
      chosen = index
      show()
    })
    const item = document.createElement("li")
    item.append(button)
    return item
  })
  const list = find<HTMLElement>("levels")
  const scrolled = list.scrollTop
  list.replaceChildren(...items)
  list.scrollTop = scrolled
}

function showPicture() {
  const { rows } = levels[chosen]
  const walledIn = new Set(findWalledIn(rows).map(([row, column]) => row * COLUMNS + column))
  cells.forEach((cell, index) => {
    const brick = cell.firstElementChild as HTMLElement
    brick.dataset.symbol = rows[Math.floor(index / COLUMNS)][index % COLUMNS]
    cell.classList.toggle("walled-in", walledIn.has(index))
  })
  const toBreak = countToBreak(rows)
  advice.classList.toggle("bad", toBreak === 0 || walledIn.size > 0)
  if (toBreak === 0) advice.textContent = "Nothing to break yet, so this level would be over at once."
  else if (walledIn.size > 0) advice.textContent = `${walledIn.size} outlined: callus and hardened scars could wall these in.`
  else advice.textContent = `${toBreak} bricks to break.`
}

function showSaveState() {
  saveState.classList.remove("bad")
  saveState.textContent = isSaving ? "saving" : isChanged() ? "not saved" : "saved"
}

function show() {
  showLevels()
  showPicture()
  if (nameField.value !== levels[chosen].name) nameField.value = levels[chosen].name
  find("undo").disabled = done.length === 0
  find("redo").disabled = undone.length === 0
  find("up").disabled = chosen === 0
  find("down").disabled = chosen === levels.length - 1
  find("remove").disabled = levels.length === 1
  showSaveState()
}

function choosePaint(symbol: string) {
  paint = symbol
  for (const button of document.querySelectorAll<HTMLElement>("#palette button")) {
    button.setAttribute("aria-checked", String(button.dataset.symbol === symbol))
  }
}

// ---- painting ----

type Place = { row: number; column: number }
let stroke: { symbol: string; last: Place } | undefined

function placeAt(event: PointerEvent): Place {
  const box = grid.getBoundingClientRect()
  return {
    row: Math.floor((event.clientY - box.top) / box.height * ROWS),
    column: Math.floor((event.clientX - box.left) / box.width * COLUMNS),
  }
}

function put({ row, column }: Place, symbol: string) {
  if (row < 0 || row >= ROWS || column < 0 || column >= COLUMNS) return
  const line = [...levels[chosen].rows[row]]
  line[column] = symbol
  if (mirror.checked) line[COLUMNS - 1 - column] = symbol
  levels[chosen].rows[row] = line.join("")
}

/** A quick drag skips places, so fill in the line between. */
function paintTo(place: Place) {
  if (!stroke) return
  const { last, symbol } = stroke
  const steps = Math.max(1, Math.abs(place.row - last.row), Math.abs(place.column - last.column))
  for (let step = 0; step <= steps; step++) {
    put({
      row: Math.round(last.row + (place.row - last.row) * step / steps),
      column: Math.round(last.column + (place.column - last.column) * step / steps),
    }, symbol)
  }
  stroke.last = place
  show()
}

grid.addEventListener("pointerdown", event => {
  if (stroke || (event.button !== 0 && event.button !== 2)) return
  grid.setPointerCapture(event.pointerId)
  remember()
  const place = placeAt(event)
  stroke = { symbol: event.button === 2 ? GAP : paint, last: place }
  paintTo(place)
})
grid.addEventListener("pointermove", event => {
  if (!stroke) return
  const place = placeAt(event)
  if (place.row !== stroke.last.row || place.column !== stroke.last.column) paintTo(place)
})
for (const ending of ["pointerup", "pointercancel"]) {
  grid.addEventListener(ending, () => {
    stroke = undefined
  })
}
grid.addEventListener("contextmenu", event => event.preventDefault())

// ---- buttons ----

function insertLevel(level: Level) {
  change(() => levels.splice(++chosen, 0, level))
}

function moveLevel(by: number) {
  change(() => {
    const [level] = levels.splice(chosen, 1)
    chosen += by
    levels.splice(chosen, 0, level)
  })
}

async function save() {
  if (isSaving) return
  const text = writeLevelFile({ levels })
  isSaving = true
  showSaveState()
  let problem = ""
  try {
    const response = await fetch("levels", { method: "PUT", headers: { "content-type": "application/json" }, body: text })
    if (response.ok) savedText = text
    else problem = await response.text()
  } catch {
    problem = "the designer's server has stopped"
  }
  isSaving = false
  showSaveState()
  if (problem) {
    saveState.classList.add("bad")
    saveState.textContent = `could not save: ${problem}`
  }
}

find("undo").addEventListener("click", () => travel(done, undone))
find("redo").addEventListener("click", () => travel(undone, done))
find("save").addEventListener("click", save)
find("add").addEventListener("click", () => {
  insertLevel(emptyLevel("untitled"))
  nameField.select()
})
find("copy").addEventListener("click", () => insertLevel({ ...structuredClone(levels[chosen]), name: `${levels[chosen].name} copy` }))
find("up").addEventListener("click", () => moveLevel(-1))
find("down").addEventListener("click", () => moveLevel(1))
find("remove").addEventListener("click", () => change(() => {
  levels.splice(chosen, 1)
  chosen = Math.min(chosen, levels.length - 1)
}))
find("clear").addEventListener("click", () => change(() => {
  levels[chosen].rows = emptyLevel("").rows
}))
find("blood").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(writeBloodLevel(levels[chosen], chosen))
    advice.textContent = "Copied, ready for game/levels.blood."
  } catch {
    advice.textContent = "The browser did not allow copying."
  }
})

let isNaming = false
nameField.addEventListener("focus", () => {
  isNaming = false
})
nameField.addEventListener("input", () => {
  // A whole visit to the field is one step to undo.
  if (!isNaming) remember()
  isNaming = true
  levels[chosen].name = nameField.value
  show()
})

addEventListener("keydown", event => {
  const key = event.key.toLowerCase()
  if (event.metaKey || event.ctrlKey) {
    if (key === "s") {
      event.preventDefault()
      save()
    }
    if (key === "z") {
      event.preventDefault()
      if (stroke) return
      isNaming = false
      if (event.shiftKey) travel(undone, done)
      else travel(done, undone)
    }
    return
  }
  if (event.altKey || event.target === nameField) return
  if (key === "m") mirror.checked = !mirror.checked
  const wanted = PAINTS.find(({ symbol }) => symbol.toLowerCase() === key)
  if (wanted) choosePaint(wanted.symbol)
})
addEventListener("beforeunload", event => {
  if (isChanged()) event.preventDefault()
})

// ---- starting ----

find<HTMLElement>("palette").append(...PAINTS.map(({ symbol, name, hits }) => {
  const button = document.createElement("button")
  button.type = "button"
  button.setAttribute("role", "radio")
  button.dataset.symbol = symbol
  const key = document.createElement("kbd")
  key.textContent = symbol
  const words = document.createElement("span")
  const effect = document.createElement("small")
  effect.textContent = hits
  words.append(name, effect)
  button.append(key, createBrick(symbol), words)
  button.addEventListener("click", () => choosePaint(symbol))
  return button
}))
choosePaint(paint)

try {
  const response = await fetch("levels")
  if (!response.ok) throw Error(await response.text())
  const { fileName, isNew, file } = await response.json()
  levels = readLevelFile(file).levels
  if (levels.length === 0) levels = [emptyLevel("untitled")]
  // A file that does not exist yet has not been saved, even with nothing changed.
  savedText = isNew ? "" : writeLevelFile({ levels })
  find<HTMLElement>("file-name").textContent = fileName
  show()
} catch (problem) {
  document.querySelector("main")!.hidden = true
  for (const button of document.querySelectorAll("button")) button.disabled = true
  saveState.classList.add("bad")
  saveState.textContent = `could not open the levels: ${problem instanceof Error ? problem.message : problem}`
}
