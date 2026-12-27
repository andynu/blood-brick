// Short, dry, quiet sounds, all synthesized. The recipes follow the drum
// voices in site/BeatSound.blood in https://github.com/anomalyco/blood: a sine that drops in pitch, and bursts of
// filtered noise. The bass notes are D minor.
import type { GameEvent } from "./engine.ts"
import { POWERS } from "./powers.ts"

const MUTE_KEY = "blood-brick.muted"
const MASTER_VOLUME = 0.55
/** Notes in Hz: D, F, G, A, then D again an octave up. */
const BASS_NOTES = [73.42, 87.31, 98, 110, 146.83]
/** The same notes two octaves up, for bricks. */
const SCALE = [293.66, 349.23, 392, 440, 523.25]
const HIGHEST_RUN_NOTE = 14
/** Bricks further apart than this start again from the lowest note. */
const RUN_GAP_MS = 900
const NOISE_SECONDS = 1

// Storage can be missing or blocked. The game then forgets the setting.
function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "yes"
  } catch {
    return false
  }
}

function rememberMuted(muted: boolean) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? "yes" : "no")
  } catch { /* nothing to do */ }
}

type Tone = { from: number; to: number; seconds: number; volume: number; delay?: number; shape?: OscillatorType }
type Noise = { from: number; to: number; seconds: number; volume: number; delay?: number; sharpness?: number }

export type Sound = ReturnType<typeof createSound>

export function createSound() {
  let muted = readMuted()
  let context: AudioContext | undefined
  let output: GainNode | undefined
  let noise: AudioBuffer | undefined

  function openContext(): AudioContext {
    const opened = new AudioContext({ latencyHint: "interactive" })
    output = opened.createGain()
    output.gain.value = muted ? 0 : MASTER_VOLUME
    output.connect(opened.destination)
    noise = opened.createBuffer(1, opened.sampleRate * NOISE_SECONDS, opened.sampleRate)
    const samples = noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    return opened
  }

  function fadingGain(audio: AudioContext, startAt: number, seconds: number, volume: number): GainNode {
    const gain = audio.createGain()
    gain.gain.setValueAtTime(0, startAt)
    gain.gain.linearRampToValueAtTime(volume, startAt + 0.002)
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + seconds)
    gain.connect(output!)
    return gain
  }

  function playTone({ from, to, seconds, volume, delay = 0, shape = "sine" }: Tone) {
    if (!context) return
    const startAt = context.currentTime + delay
    const oscillator = context.createOscillator()
    oscillator.type = shape
    oscillator.frequency.setValueAtTime(from, startAt)
    oscillator.frequency.exponentialRampToValueAtTime(to, startAt + seconds * 0.7)
    oscillator.connect(fadingGain(context, startAt, seconds, volume))
    oscillator.start(startAt)
    oscillator.stop(startAt + seconds)
  }

  function playNoise({ from, to, seconds, volume, delay = 0, sharpness = 1.2 }: Noise) {
    if (!context || !noise) return
    const startAt = context.currentTime + delay
    const source = context.createBufferSource()
    source.buffer = noise
    const filter = context.createBiquadFilter()
    filter.type = "bandpass"
    filter.Q.value = sharpness
    filter.frequency.setValueAtTime(from, startAt)
    filter.frequency.exponentialRampToValueAtTime(to, startAt + seconds)
    source.connect(filter).connect(fadingGain(context, startAt, seconds, volume))
    source.start(startAt, Math.random() * (NOISE_SECONDS - seconds), seconds)
  }

  const playTick = (pitch: number, volume = 1) => {
    playNoise({ from: pitch, to: pitch * 0.8, seconds: 0.026, volume: 0.05 * volume })
    playTone({ from: pitch * 0.2, to: pitch * 0.16, seconds: 0.03, volume: 0.04 * volume, shape: "triangle" })
  }

  /** A small wet smack: low noise closing up around a falling tone. */
  const playSquelch = (volume: number) => {
    playNoise({ from: 900, to: 190, seconds: 0.13, volume: volume * 0.8, sharpness: 2.4 })
    playTone({ from: 210, to: 74, seconds: 0.11, volume: volume * 0.7 })
    playNoise({ from: 520, to: 1300, seconds: 0.05, volume: volume * 0.25, delay: 0.075, sharpness: 5 })
  }

  /** Each brick in a quick run sounds a note higher than the one before. */
  let runLength = 0
  let lastBrickAt = 0
  const playBrick = () => {
    const now = performance.now()
    runLength = now - lastBrickAt < RUN_GAP_MS ? runLength + 1 : 0
    lastBrickAt = now
    const step = Math.min(runLength, HIGHEST_RUN_NOTE)
    const note = SCALE[step % SCALE.length] * 2 ** Math.floor(step / SCALE.length)
    playSquelch(0.22)
    playTone({ from: note, to: note * 0.995, seconds: 0.2, volume: 0.1, shape: "triangle" })
  }

  const playBurst = () => {
    playTone({ from: 138, to: 44, seconds: 0.2, volume: 0.4 })
    playNoise({ from: 2200, to: 200, seconds: 0.5, volume: 0.2, sharpness: 0.7 })
  }

  /** Quick notes climbing over a swell of noise. */
  const playPower = () => {
    BASS_NOTES.forEach((note, position) => {
      playTone({ from: note * 4, to: note * 4, seconds: 0.3, volume: 0.09, delay: position * 0.07, shape: "triangle" })
    })
    playNoise({ from: 300, to: 2600, seconds: 0.45, volume: 0.07 })
  }

  /** Two sour notes going down. */
  const playBadPower = () => {
    playTone({ from: 330, to: 208, seconds: 0.5, volume: 0.1, shape: "triangle" })
    playTone({ from: 311, to: 196, seconds: 0.5, volume: 0.08, delay: 0.12, shape: "triangle" })
  }

  const playEnding = () => {
    [...BASS_NOTES].reverse().forEach((note, position) => {
      playTone({ from: note, to: note * 0.94, seconds: 0.4, volume: 0.24, delay: position * 0.15, shape: "triangle" })
    })
    playNoise({ from: 700, to: 90, seconds: 0.95, volume: 0.14, delay: 0.1 })
  }

  const playLevelCleared = () => {
    playBurst()
    BASS_NOTES.forEach((note, position) => {
      playTone({ from: note * 2, to: note * 1.99, seconds: 0.5, volume: 0.14, delay: 0.1 + position * 0.09, shape: "triangle" })
    })
  }

  function playEvent(event: GameEvent) {
    switch (event.type) {
      case "launched": return playNoise({ from: 500, to: 2400, seconds: 0.12, volume: 0.1 })
      case "wallHit": return playTick(1900, 0.8)
      case "paddleHit":
        playTone({ from: 190, to: 88, seconds: 0.12, volume: 0.26 })
        return playNoise({ from: 700, to: 260, seconds: 0.07, volume: 0.1, sharpness: 2.4 })
      case "scabHit": return playTick(1100, 2)
      case "brickHit":
        if (event.isCallus) return playTone({ from: 1174, to: 1160, seconds: 0.14, volume: 0.05, shape: "triangle" })
        return playTick(1300, 2.4)
      case "brickBroken": return playBrick()
      case "burst": return playBurst()
      case "powerStarted": return POWERS[event.power].isBad ? playBadPower() : playPower()
      case "needleFired": return playNoise({ from: 5200, to: 2600, seconds: 0.05, volume: 0.07 })
      case "tumorGrew": return playTone({ from: 155, to: 110, seconds: 0.2, volume: 0.07, shape: "sawtooth" })
      case "ballLost": return playNoise({ from: 420, to: 120, seconds: 0.3, volume: 0.16, sharpness: 2 })
      case "lifeLost":
        playBurst()
        return playTone({ from: 220, to: 62, seconds: 0.6, volume: 0.2, delay: 0.05 })
      case "levelCleared": return playLevelCleared()
      case "gameEnded": return playEnding()
    }
  }

  return {
    isMuted: () => muted,
    setMuted(chosen: boolean) {
      muted = chosen
      rememberMuted(muted)
      if (output && context) output.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, context.currentTime, 0.01)
    },
    /** Browsers allow sound only after a key press or click, so call this from one. */
    wake() {
      try {
        context ??= openContext()
        // Safari also has "interrupted", after a call or a switch to another app.
        if (context.state !== "running") context.resume().catch(() => {})
      } catch { /* A browser without sound can still play the game. */ }
    },
    /** Plays one frame's events. Repeats of the same event in a frame sound once. */
    play(events: GameEvent[]) {
      if (muted || !context) return
      const played = new Set<string>()
      for (const event of events) {
        if (played.has(event.type)) continue
        played.add(event.type)
        playEvent(event)
      }
    },
  }
}
