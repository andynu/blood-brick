// Rubber stamps that slam onto the board for the big moments.
import type { GameEvent } from "./engine.ts"
import { levelName } from "./levels.ts"
import { POWERS } from "./powers.ts"

const wholeNumber = new Intl.NumberFormat("en-US")

const MOST_AT_ONCE = 3
/** Each noise seed gives a different worn edge. index.html has a filter for each. */
const EDGE_COUNT = 4

type Stamp = { words: string; large: boolean }

function stampsFor(event: GameEvent): Stamp[] {
  switch (event.type) {
    case "levelStarted": return [
      { words: `level ${event.level}`, large: false }, { words: levelName(event.level), large: true },
    ]
    case "powerStarted": return [{ words: POWERS[event.power].name, large: !POWERS[event.power].isBad }]
    case "lifeLost": return event.lives === 1 ? [{ words: "last life", large: true }] : []
    case "levelCleared": return [
      { words: "cleared", large: true }, { words: `${wholeNumber.format(event.points)} points`, large: false },
    ]
    default: return []
  }
}

export function createStamps(holder: HTMLElement) {
  let edge = 0

  function land({ words, large }: Stamp) {
    const element = document.createElement("p")
    element.className = large ? "stamp landing large" : "stamp landing"
    element.textContent = words
    element.style.setProperty("--edge", `url(#stamp-ink-${edge % EDGE_COUNT})`)
    // Alternate the tilt, so a pile of them looks hand-made.
    element.style.setProperty("--tilt", `${edge % 2 === 0 ? -2.4 : 1.8}deg`)
    edge += 1
    element.addEventListener("animationend", () => element.remove())
    holder.append(element)
    while (holder.childElementCount > MOST_AT_ONCE) holder.firstElementChild?.remove()
  }

  return {
    show(events: GameEvent[]) {
      for (const event of events) stampsFor(event).forEach(land)
    },
    clear() {
      holder.replaceChildren()
    },
  }
}
