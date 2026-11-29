/** playback.js – warmer Klavier-Synth (Web Audio): Filter, ADSR, Hall, sanftes Anschlagen. */

let audioCtx = null
let masterGain = null
let dryGain = null
let wetGain = null
let endTimer = null
let tickTimer = null

const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12)
const velCurve = (v) => Math.pow(Math.min(1, Math.max(0.05, v ?? 0.75)), 1.6) // weiche Lautstärkekurve

function makeImpulse(ctx, seconds = 1.5, decay = 2.8) {
  const rate = ctx.sampleRate
  const len = Math.floor(rate * seconds)
  const impulse = ctx.createBuffer(2, len, rate)
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch)
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay)
    }
  }
  return impulse
}

export function isPlaying() {
  return !!audioCtx
}

export function playNotes(notes, { offset = 0, onTick, onDone } = {}) {
  stopPlayback()
  if (!notes.length) { onDone?.(); return }

  audioCtx = new (window.AudioContext || window.webkitAudioContext)()
  // WICHTIG: In manchen Browsern startet der Kontext "suspended" – ohne resume() bleibt es still.
  audioCtx.resume?.().catch((e) => console.warn('AudioContext resume() fehlgeschlagen:', e))
  const ctx = audioCtx

  masterGain = ctx.createGain()
  masterGain.gain.value = 1.0
  masterGain.connect(ctx.destination)

  dryGain = ctx.createGain(); dryGain.gain.value = 0.85
  wetGain = ctx.createGain(); wetGain.gain.value = 0.2
  const convolver = ctx.createConvolver()
  convolver.buffer = makeImpulse(ctx, 1.4, 2.6)
  dryGain.connect(masterGain)
  wetGain.connect(convolver)
  convolver.connect(masterGain)

  const now = ctx.currentTime + 0.09
  const relevant = notes.filter((n) => n.startTimeSeconds + n.durationSeconds > offset)
  let endTime = now - offset

  for (const n of relevant) {
    const t = now + (n.startTimeSeconds - offset)
    const dur = Math.max(0.06, n.durationSeconds)
    const freq = midiToFreq(n.pitchMidi)
    const vel = velCurve(n.amplitude)

    const osc1 = ctx.createOscillator(); osc1.type = 'triangle'; osc1.frequency.value = freq
    const osc2 = ctx.createOscillator(); osc2.type = 'sine'; osc2.frequency.value = freq * 2.0005 // sanft verstimmt
    const osc3 = ctx.createOscillator(); osc3.type = 'sine'; osc3.frequency.value = freq * 0.5 // Fundament-Fülle

    const g1 = ctx.createGain(), g2 = ctx.createGain(), g3 = ctx.createGain()
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.Q.value = 0.9
    filter.frequency.setValueAtTime(900 + 2600 * vel, t)      // helle Töne laut, warme leise
    filter.frequency.exponentialRampToValueAtTime(650 + 700 * vel, t + Math.min(dur, 1.4))

    const peak = 0.34 * vel
    // kurze, sanfte Attacke + lange Auskling-Hüllkurve
    g1.gain.setValueAtTime(0, t)
    g1.gain.linearRampToValueAtTime(peak, t + 0.008)
    g1.gain.exponentialRampToValueAtTime(peak * 0.32, t + Math.min(Math.max(dur, 0.18), 0.9))
    g1.gain.setValueAtTime(peak * 0.32, t + dur)
    g1.gain.exponentialRampToValueAtTime(0.0006, t + dur + 1.6)

    g2.gain.setValueAtTime(0, t)
    g2.gain.linearRampToValueAtTime(peak * 0.22, t + 0.008)
    g2.gain.exponentialRampToValueAtTime(0.0006, t + dur + 0.9)

    g3.gain.setValueAtTime(0, t)
    g3.gain.linearRampToValueAtTime(peak * 0.38, t + 0.01)
    g3.gain.exponentialRampToValueAtTime(0.0006, t + dur + 1.1)

    // dezenter Stereo-Spread: tiefe Noten links, hohe rechts
    let panner = null
    if (ctx.createStereoPanner) {
      panner = ctx.createStereoPanner()
      panner.pan.value = Math.max(-0.35, Math.min(0.35, (n.pitchMidi - 64) / 55))
    }

    osc1.connect(g1); osc2.connect(g2); osc3.connect(g3)
    g1.connect(filter); g2.connect(filter); g3.connect(filter)
    if (panner) {
      filter.connect(panner)
      panner.connect(dryGain)
      panner.connect(wetGain)
    } else {
      filter.connect(dryGain)
      filter.connect(wetGain)
    }
    for (const o of [osc1, osc2, osc3]) { o.start(t); o.stop(t + dur + 2.0) }
    endTime = Math.max(endTime, t + dur + 1.2)
  }

  const startedAt = ctx.currentTime
  const total = endTime - startedAt
  tickTimer = setInterval(() => {
    if (!audioCtx) return
    onTick?.(offset + (audioCtx.currentTime - startedAt))
  }, 60)
  endTimer = setTimeout(() => {
    const cb = onDone
    stopPlayback()
    cb?.()
  }, total * 1000 + 300)
}

export function stopPlayback() {
  if (tickTimer) { clearInterval(tickTimer); tickTimer = null }
  if (endTimer) { clearTimeout(endTimer); endTimer = null }
  if (audioCtx) {
    try { audioCtx.close() } catch (e) { /* bereits geschlossen */ }
    audioCtx = null
    masterGain = dryGain = wetGain = null
  }
}
