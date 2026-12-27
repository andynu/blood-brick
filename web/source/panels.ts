// The words around the board. Text is never dithered, so it is ordinary HTML.
import type { Status } from "./engine.ts"
import { levelName } from "./levels.ts"

const wholeNumber = new Intl.NumberFormat("en-US")
const FEWEST_DROPS_SHOWN = 3
/** How red the background is with this many lives left. */
const DANGER_BY_LIVES = [1, 1, 0.4]

const DROP = '<svg viewBox="0 0 7 11" shape-rendering="crispEdges" aria-hidden="true"><path fill="#dc1f3a" d="M3 0h1v2h1v2h1v2h1v3h-1v1h-1v1h-3v-1h-1v-1h-1v-3h1v-2h1v-2h1z"/></svg>'

function findElement(name: string): HTMLElement {
  const element = document.getElementById(name)
  if (!element) throw Error(`index.html has no #${name}`)
  return element
}

export type Message = "ready" | "paused" | "over"

export function createPanels({ onSoundButton, onPauseButton }: { onSoundButton: () => void; onPauseButton: () => void }) {
  const soundButton = findElement("sound-button")
  for (const [button, act] of [[soundButton, onSoundButton], [findElement("pause-button"), onPauseButton]] as const) {
    button.addEventListener("click", event => {
      act()
      // After a mouse click, give the space bar back to the game. A key press has no detail.
      if (event.detail > 0) button.blur()
    })
  }
  const stage = findElement("stage")
  const mood = findElement("mood")
  const score = findElement("score")
  const lives = findElement("lives")
  const bricksLeft = findElement("bricks-left")
  const level = findElement("level")
  const name = findElement("level-name")
  const hint = findElement("hint")
  const finalScore = findElement("final-score")
  const news = findElement("news")
  const messages: Record<Message, HTMLElement> = {
    ready: findElement("ready-message"),
    paused: findElement("paused-message"),
    over: findElement("over-message"),
  }
  let shownLives = -1
  let shownMessage: Message | undefined

  /** Writing only changed text keeps the page still for screen readers. */
  function write(element: HTMLElement, text: string) {
    if (element.textContent !== text) element.textContent = text
  }

  function showLives(count: number) {
    if (count === shownLives) return
    shownLives = count
    lives.innerHTML = DROP.repeat(Math.max(count, FEWEST_DROPS_SHOWN))
    ;[...lives.children].forEach((drop, i) => drop.classList.toggle("spent", i >= count))
    lives.setAttribute("aria-label", String(count))
    mood.style.setProperty("--danger", String(DANGER_BY_LIVES[count] ?? 0))
  }

  return {
    showStatus(status: Status) {
      write(score, wholeNumber.format(status.score))
      write(finalScore, wholeNumber.format(status.score))
      write(bricksLeft, String(status.bricksLeft))
      write(level, String(status.level))
      write(name, levelName(status.level))
      hint.hidden = !status.isHolding
      showLives(status.lives)
    },
    showMuted(muted: boolean) {
      write(soundButton, muted ? "sound off" : "sound on")
    },
    /** Told to screen readers. A stamp already says when the last life starts. */
    announceLives(count: number) {
      if (count > 1) news.textContent = `${count} lives left`
    },
    showMessage(shown: Message | undefined) {
      if (shown === shownMessage) return
      shownMessage = shown
      news.textContent = shown === "paused" ? "paused" : shown === "over" ? `bled out. ${finalScore.textContent} points.` : ""
      stage.dataset.message = shown ?? "none"
      for (const [message, element] of Object.entries(messages)) element.hidden = message !== shown
    },
  }
}
