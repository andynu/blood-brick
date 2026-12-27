// Turns keys, mouse and touch into the buttons and the pointer the rules expect.
//
// A mouse puts the paddle where it points. A finger drags it, so the finger
// never has to be on top of it. Pressing an arrow key takes over from either.
import { type Button, BUTTONS } from "./engine.ts"
import { BOARD_WIDTH, type View } from "./layout.ts"

const BUTTON_FOR_KEY: Record<string, Button> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  a: "left",
  d: "right",
  Space: "action",
  ArrowUp: "action",
}

export type Command = "start" | "pause" | "restart" | "mute"
const COMMAND_FOR_KEY: Record<string, Command> = {
  Enter: "start",
  Escape: "pause",
  p: "pause",
  r: "restart",
  m: "mute",
}

/** The paddle goes this much further than the finger, so it reaches both walls. */
const DRAG_GAIN = 1.35
/** A touch shorter and stiller than this is a tap. */
const LONGEST_TAP_MS = 260
const LARGEST_TAP_MOVE = 10

/** The letter a key types, or its position if it types something else. */
function nameKey(event: KeyboardEvent): string {
  if (/^[a-z]$/i.test(event.key)) return event.key.toLowerCase()
  // Keyboards for other alphabets have no "p" to type, so use the key in its place.
  const position = /^Key([A-Z])$/.exec(event.code)
  if (position && !/^[\x00-\x7f]$/.test(event.key)) return position[1].toLowerCase()
  return event.code
}

const isControl = (target: EventTarget | null) => target instanceof Element && target.closest("button, a, input, form") !== null
const clampToBoard = (x: number) => Math.max(0, Math.min(BOARD_WIDTH, x))

type Listener = {
  onCommand(command: Command): void
  /** A click or a tap anywhere but on a button. Returns whether it was used up. */
  onTap(): boolean
  onTouch(): void
  paddleX(): number
}

export function listenToInput(canvas: HTMLCanvasElement, { onCommand, onTap, onTouch, paddleX }: Listener) {
  /** Buttons being held, by the key or pointer holding each. */
  const held = new Map<string, Button>()
  let pressedButtons = 0
  let pointerX: number | undefined
  let view: View | undefined
  let drag: { id: number; fromX: number; paddleFrom: number; startedAt: number; furthest: number } | undefined

  function press(holder: string, button: Button) {
    held.set(holder, button)
    pressedButtons |= BUTTONS[button]
    if (button !== "action") pointerX = undefined
  }

  addEventListener("keydown", event => {
    // Someone is typing a name.
    if (event.target instanceof HTMLInputElement) return
    // While Command is down, macOS never says that other keys were let go.
    if (event.metaKey) held.clear()
    if (event.metaKey || event.ctrlKey || event.altKey) return
    // A focused control, such as the sound button, keeps Enter and Space for itself.
    if (isControl(event.target) && (event.code === "Enter" || event.code === "Space")) return
    const name = nameKey(event)
    const button = BUTTON_FOR_KEY[name]
    const command = COMMAND_FOR_KEY[name]
    if (!button && !command) return
    event.preventDefault()
    if (event.repeat) return
    if (command) onCommand(command)
    if (button === "action" && onTap()) return
    if (button) press(event.code, button)
  })
  addEventListener("keyup", event => held.delete(event.code))

  addEventListener("pointermove", event => {
    if (!view) return
    if (event.pointerType === "mouse") {
      const boardLeft = canvas.getBoundingClientRect().left + view.boardLeft
      pointerX = clampToBoard((event.clientX - boardLeft) / view.cellSize)
    } else if (drag?.id === event.pointerId) {
      const moved = event.clientX - drag.fromX
      drag.furthest = Math.max(drag.furthest, Math.abs(moved))
      const wanted = drag.paddleFrom + moved / view.cellSize * DRAG_GAIN
      pointerX = clampToBoard(wanted)
      // Past a wall, start again from here, so that turning back works at once.
      if (wanted !== pointerX) Object.assign(drag, { fromX: event.clientX, paddleFrom: pointerX })
    }
  })
  addEventListener("pointerdown", event => {
    if (isControl(event.target) || event.button !== 0) return
    if (event.pointerType === "mouse") {
      if (!onTap()) press("pointer", "action")
      return
    }
    onTouch()
    drag ??= { id: event.pointerId, fromX: event.clientX, paddleFrom: paddleX(), startedAt: event.timeStamp, furthest: 0 }
    // Shoots if there is a syringe. A held ball is only let go by a tap.
    held.set("pointer", "action")
  })
  function liftPointer(event: PointerEvent, wasCancelled: boolean) {
    if (event.pointerType !== "mouse" && drag?.id !== event.pointerId) return
    held.delete("pointer")
    if (event.pointerType === "mouse" || !drag) return
    const isTap = event.timeStamp - drag.startedAt < LONGEST_TAP_MS && drag.furthest < LARGEST_TAP_MOVE
    drag = undefined
    if (isTap && !wasCancelled && !onTap()) pressedButtons |= BUTTONS.action
  }
  addEventListener("pointerup", event => liftPointer(event, false))
  addEventListener("pointercancel", event => liftPointer(event, true))

  return {
    setView(shown: View) {
      view = shown
    },
    pointerX: () => pointerX,
    heldButtons(): number {
      let mask = 0
      for (const button of held.values()) mask |= BUTTONS[button]
      return mask
    },
    /** Buttons that went down since the last call, even if they are up again. */
    takePressedButtons(): number {
      const mask = pressedButtons
      pressedButtons = 0
      return mask
    },
    releaseAll() {
      held.clear()
      pressedButtons = 0
    },
  }
}
