// Runs the game: input in, fixed steps, picture out.
import { boostHeat, createBoost } from "./boost.ts"
import { createCalmMode } from "./calm.ts"
import { autopilotX, createDebugTools, paddleX, startAutoplay } from "./debug.ts"
import { BUTTONS, type Engine, loadEngine, STEP_MS } from "./engine.ts"
import { createFullscreenButton } from "./fullscreen.ts"
import { type Command, listenToInput } from "./input.ts"
import { planView } from "./layout.ts"
import { createPanels, type Message } from "./panels.ts"
import { createPowerList } from "./powers.ts"
import { createPrinter } from "./printer.ts"
import { createScoreboard } from "./scoreboard.ts"
import { createSound } from "./sound.ts"
import { createStamps } from "./stamps.ts"

/** After a stall, carry on from where the game was instead of racing to catch up. */
const LONGEST_FRAME_MS = 100
const FRAME_TIMES_KEPT = 600
/** Clicks meant for the ball that was just lost must not start a new game. */
const RESTART_DELAY_MS = 1500

// ?seed=5 repeats a game's luck, ?level=3 starts there, and ?debug and ?autoplay are in debug.ts.
const options = new URLSearchParams(location.search)
const autoplay = options.get("autoplay")
const isDebugging = options.has("debug") || autoplay !== null
const firstLevel = Number(options.get("level"))
/** Games that did not start at the start do not count. */
const isPractice = isDebugging || firstLevel > 1

function newSeed(): number {
  const chosen = Number(options.get("seed"))
  return chosen > 0 ? chosen >>> 0 : crypto.getRandomValues(new Uint32Array(1))[0]
}

function runGame(engine: Engine, canvas: HTMLCanvasElement) {
  const sound = createSound()
  const panels = createPanels({ onSoundButton: toggleMuted, onPauseButton: () => obey("pause") })
  const stamps = createStamps(document.getElementById("stamps")!)
  const calmMode = createCalmMode(isCalm => engine.setCalm(isCalm))
  const boost = createBoost(calmMode.isCalm)
  const powerList = createPowerList()
  createFullscreenButton()
  const scoreboard = createScoreboard()
  let printer = createPrinter(canvas)
  const input = listenToInput(canvas, {
    onCommand: obey,
    onTap() {
      // The system can silence a game that is still going, so every tap asks for sound again.
      sound.wake()
      if (!waitingToStart && engine.status().phase === "playing") return false
      obey("start")
      return true
    },
    onTouch: () => document.documentElement.toggleAttribute("data-touch", true),
    paddleX: () => paddleX(engine),
  })
  document.documentElement.toggleAttribute("data-touch", matchMedia("(hover: none) and (pointer: coarse)").matches)

  let waitingToStart = true
  let endedAt = 0
  let lastFrameAt = 0
  let unspentMs = 0
  const timesBetweenFrames: number[] = []
  const timesWorking: number[] = []

  const clock = {
    frozen: false,
    autopilot: false,
    restart,
    run(stepCount: number) {
      advance(stepCount)
      draw()
    },
    frameTimes: () => ({ between: timesBetweenFrames, working: timesWorking }),
  }

  function advance(stepCount: number) {
    if (clock.autopilot) engine.advance(BUTTONS.action, BUTTONS.action, autopilotX(engine), stepCount)
    else engine.advance(input.heldButtons(), input.takePressedButtons(), input.pointerX(), stepCount)
  }

  function toggleMuted() {
    sound.wake()
    sound.setMuted(!sound.isMuted())
    panels.showMuted(sound.isMuted())
  }

  function obey(command: Command) {
    if (command === "mute") return toggleMuted()
    sound.wake()
    // Keys pressed as the game ends must not throw away a score that has no name yet.
    if (scoreboard.isNaming()) return scoreboard.returnToField()
    if (command === "start") {
      const { phase } = engine.status()
      if (waitingToStart) begin()
      else if (phase === "over" && performance.now() - endedAt > RESTART_DELAY_MS) restart()
      else if (phase === "paused") engine.togglePause()
      input.releaseAll()
      return
    }
    if (waitingToStart) return
    if (command === "pause") engine.togglePause()
    if (command === "restart") restart()
  }

  function begin() {
    waitingToStart = false
    input.releaseAll()
  }

  function restart() {
    engine.start(newSeed(), calmMode.isCalm())
    if (firstLevel > 1) {
      engine.takeEvents()
      engine.debugStartLevel(firstLevel)
    }
    input.releaseAll()
    stamps.clear()
    scoreboard.beginGame()
    unspentMs = 0
  }

  function currentMessage(phase: string): Message | undefined {
    if (waitingToStart) return "ready"
    if (phase === "paused") return "paused"
    if (phase === "over") return "over"
    return undefined
  }

  function draw() {
    const status = engine.status()
    // Until the game starts the news waits, so that the first level is announced too.
    const events = waitingToStart ? [] : engine.takeEvents()
    sound.play(events)
    stamps.show(events)
    for (const event of events) {
      if (event.type === "lifeLost") panels.announceLives(event.lives)
    }
    if (events.some(event => event.type === "gameEnded")) {
      endedAt = performance.now()
      if (!isPractice) scoreboard.enter(status.score, status.level)
    }
    const heat = boostHeat(status.boostFactor)
    printer.print(engine.draw(), heat, calmMode.isCalm() ? 0 : heat)
    panels.showStatus(status)
    boost.show(status)
    powerList.show(status)
    panels.showMessage(currentMessage(status.phase))
  }

  function keepFrameTime(times: number[], duration: number) {
    times.push(duration)
    if (times.length > FRAME_TIMES_KEPT) times.shift()
  }

  function runFrame(now: number) {
    requestAnimationFrame(runFrame)
    const elapsedMs = lastFrameAt ? now - lastFrameAt : 0
    lastFrameAt = now
    if (clock.frozen) return
    const startedAt = performance.now()

    unspentMs += Math.min(elapsedMs, LONGEST_FRAME_MS)
    const stepCount = Math.floor(unspentMs / STEP_MS)
    unspentMs -= stepCount * STEP_MS
    if (waitingToStart) input.releaseAll()
    else if (stepCount > 0) advance(stepCount)
    draw()

    keepFrameTime(timesBetweenFrames, elapsedMs)
    keepFrameTime(timesWorking, performance.now() - startedAt)
  }

  function resize() {
    // A phone's own keyboard makes the window short while a name is typed.
    if (document.activeElement instanceof HTMLInputElement) return
    const view = planView(innerWidth, innerHeight)
    const page = document.documentElement
    page.dataset.view = view.kind
    page.style.setProperty("--cell", `${view.cellSize}px`)
    page.style.setProperty("--board-left", `${view.boardLeft}px`)
    page.style.setProperty("--board-top", `${view.boardTop}px`)
    page.style.setProperty("--text-scale", String(view.textScale))
    canvas.style.width = `${view.width}px`
    canvas.style.height = `${view.height}px`
    input.setView(view)
    printer.resize(view)
    draw()
  }

  function pauseWhenAway() {
    input.releaseAll()
    if (!waitingToStart && !clock.frozen && engine.status().phase === "playing") engine.togglePause()
  }

  restart()
  panels.showMuted(sound.isMuted())
  // The browser can take the graphics context away. Allowing it back needs preventDefault.
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault()
    pauseWhenAway()
  })
  canvas.addEventListener("webglcontextrestored", () => {
    printer = createPrinter(canvas)
    resize()
  })
  addEventListener("resize", resize)
  // Later, because the field still has the focus while this event is sent.
  addEventListener("focusout", () => setTimeout(resize))
  // Nobody has to be at the keys to watch.
  addEventListener("blur", () => clock.autopilot || pauseWhenAway())
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pauseWhenAway()
  })
  resize()
  requestAnimationFrame(runFrame)

  if (isDebugging) {
    Object.assign(window, { bloodbrick: createDebugTools(engine, clock) })
    begin()
    if (autoplay !== null) startAutoplay(engine, clock, autoplay)
  }
}

const canvas = document.getElementById("board") as HTMLCanvasElement
try {
  runGame(await loadEngine("bloodbrick.wasm"), canvas)
} catch (problem) {
  const notice = document.getElementById("problem")!
  notice.textContent = problem instanceof Error ? problem.message : String(problem)
  notice.hidden = false
  throw problem
}
