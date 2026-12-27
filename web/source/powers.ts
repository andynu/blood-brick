// Names for the powers, and the list that says which are at work.
import type { Status } from "./engine.ts"
import { createPowerIcon } from "./pictures.ts"

type Power = { name: string; description: string; isBad?: boolean }

/** By their numbers in game/powers.blood. */
export const POWERS: Record<number, Power> = {
  1: { name: "transfusion", description: "one more life" },
  2: { name: "clot", description: "balls slow down" },
  3: { name: "hemorrhage", description: "hits burst neighbors" },
  4: { name: "mitosis", description: "every ball splits in three" },
  5: { name: "leech", description: "balls stick to the paddle" },
  6: { name: "swelling", description: "a wider paddle" },
  7: { name: "scab", description: "nothing gets past" },
  8: { name: "syringe", description: "hold to shoot" },
  9: { name: "fever", description: "burns straight through" },
  10: { name: "sepsis", description: "every cyst bursts" },
  11: { name: "necrosis", description: "bone and callus soften" },
  12: { name: "adrenaline", description: "balls speed up", isBad: true },
  13: { name: "anemia", description: "a narrower paddle", isBad: true },
}
export const LEECH = 5
export const SCAB = 7
export const SYRINGE = 8
export const HEMORRHAGE = 3
export const FEVER = 9
export const SEPSIS = 10
export const NECROSIS = 11
export const ADRENALINE = 12
export const ANEMIA = 13

/** As in game/powers.blood. web/tests/shared_numbers.test.ts checks that they agree. */
export const POWER_DURATIONS_MS = [0, 0, 10000, 8000, 0, 14000, 18000, 12000, 9000, 6000, 0, 0, 9000, 12000]

export function createPowerList() {
  const list = document.getElementById("powers")!
  const lines = Object.entries(POWERS).flatMap(([number, { name, description, isBad = false }]) => {
    const power = Number(number)
    if (POWER_DURATIONS_MS[power] === 0) return []
    const element = document.createElement("li")
    const icon = document.createElement("div")
    const title = document.createElement("strong")
    const words = document.createElement("span")
    const bar = document.createElement("div")
    icon.className = isBad ? "power-icon bad" : "power-icon"
    icon.append(createPowerIcon(power, isBad))
    title.textContent = name
    words.textContent = description
    bar.className = "time-left"
    element.hidden = true
    element.append(icon, title, words, bar)
    list.append(element)
    return [{ power, element }]
  })

  return {
    show(status: Status) {
      for (const { power, element } of lines) {
        const share = status.powerLeftMs[power] / POWER_DURATIONS_MS[power]
        element.hidden = share <= 0
        if (share > 0) element.style.setProperty("--share", share.toFixed(3))
      }
    },
  }
}
