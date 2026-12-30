<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from "vue"
import { sdk, context } from "../host"

const phase = ref<"start" | "busy" | "playing" | "pause" | "won" | "missed" | "retry">("start")
const hits = ref(0)
const angle = ref(0)
const target = ref(90)
const hostPaused = ref(false)

let last = 0
let frame = 0
let audio: AudioContext | undefined

function animate(time: number) {
  if (!hostPaused.value && phase.value === "playing") {
    angle.value = (angle.value + Math.min(60, time - last) * (0.105 + hits.value * 0.016)) % 360
  }
  last = time
  frame = requestAnimationFrame(animate)
}

function playTone(success: boolean) {
  if (context.muted || !audio) return
  const osc = audio.createOscillator()
  const vol = audio.createGain()
  osc.frequency.value = success ? 680 : 130
  vol.gain.setValueAtTime(0.09, audio.currentTime)
  vol.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.14)
  osc.connect(vol).connect(audio.destination)
  osc.start()
  osc.stop(audio.currentTime + 0.15)
}

async function handleAction() {
  if (hostPaused.value || phase.value === "busy") return
  if (phase.value === "pause") {
    phase.value = "playing"
    return
  }
  if (phase.value !== "playing") {
    phase.value = "busy"
    try {
      if (!context.muted && window.AudioContext) {
        audio ??= new AudioContext()
        void audio.resume()
      }
      await sdk.lifecycle.start({ startKey: crypto.randomUUID() })
      await sdk.lifecycle.setExitGuard(true)
      hits.value = 0
      angle.value = 0
      target.value = 90
      phase.value = "playing"
    } catch {
      phase.value = "retry"
    }
    return
  }

  const hit = Math.abs(((angle.value - target.value + 540) % 360) - 180) <= 22
  playTone(hit)
  if (hit && ++hits.value < 8) {
    target.value = (target.value + 100 + Math.random() * 140) % 360
    return
  }

  phase.value = "busy"
  const results =
    context.authenticated && sdk.context.supports("leaderboard")
      ? [{ boardKey: "", value: hits.value }]
      : []
  try {
    await sdk.lifecycle.finish({ eventKey: crypto.randomUUID(), results })
    await sdk.lifecycle.setExitGuard(false)
  } finally {
    phase.value = hit ? "won" : "missed"
  }
}

function onKeyDown(e: KeyboardEvent) {
  if (e.code === "Space" && !e.repeat) {
    e.preventDefault()
    void handleAction()
  }
}

const offPause = sdk.lifecycle.onPause(() => {
  hostPaused.value = true
})
const offResume = sdk.lifecycle.onResume(() => {
  hostPaused.value = false
})
const offAudio = sdk.context.onAudioChange((muted: boolean) => {
  if (muted) void audio?.suspend()
  else void audio?.resume()
})

onMounted(() => {
  frame = requestAnimationFrame(animate)
  window.addEventListener("keydown", onKeyDown)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener("keydown", onKeyDown)
  offPause()
  offResume()
  offAudio()
  void audio?.close()
})
</script>

<template>
  <main @pointerdown="handleAction">
    <section>
      <h1>{{ $t("title") }}</h1>
      <p>{{ $t("hint") }}</p>
      <button v-if="phase === 'playing'" @pointerdown.stop @click="phase = 'pause'">
        {{ $t("pause") }}
      </button>
      <b v-else>{{ phase === "busy" ? "…" : $t(phase === "pause" ? "resume" : phase) }}</b>
    </section>
    <svg viewBox="0 0 240 240">
      <circle cx="120" cy="120" r="95" fill="none" stroke="#274563" stroke-width="12"></circle>
      <circle
        cx="120"
        cy="120"
        r="95"
        fill="none"
        stroke="#fed078"
        stroke-width="12"
        stroke-dasharray="73 600"
        :transform="'rotate(' + (target - 22) + ' 120 120)'"
      ></circle>
      <circle
        cx="215"
        cy="120"
        r="11"
        fill="#76ffeb"
        :transform="'rotate(' + angle + ' 120 120)'"
      ></circle>
      <text x="120" y="147" fill="white" font-size="36" text-anchor="middle">{{ hits }} / 8</text>
    </svg>
  </main>
</template>

<style scoped>
main {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: space-evenly;
  touch-action: none;
  user-select: none;
  background: radial-gradient(circle at 70% 45%, #173e59, #061527 70%);
  cursor: pointer;
}
section {
  width: 36%;
  font-size: clamp(12px, 2.2vw, 24px);
  line-height: 1.55;
}
h1 {
  font-size: 1.8em;
  line-height: 1.1;
}
p {
  color: #bbd2e7;
}
button,
b {
  font: inherit;
  color: #fed078;
  border: 1px solid;
  border-radius: 3em;
  background: none;
  padding: 0.3em 1.3em;
}
svg {
  width: 48%;
  max-height: 98%;
}
</style>
