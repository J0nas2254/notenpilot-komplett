/** End-to-End-Rauchtest: Demo-Melodie synthetisieren → Basic Pitch (KI) → Noten ausgeben */
import { BasicPitch, outputToNotesPoly, noteFramesToTime } from '@spotify/basic-pitch'

const SR = 22050
const BPM = 100
const beat = 60 / BPM
const MELODY = [
  [64, 1], [64, 1], [65, 1], [67, 1], [67, 1], [65, 1], [64, 1], [62, 1],
  [60, 1], [60, 1], [62, 1], [64, 1], [64, 1.5], [62, 0.5], [62, 2],
  [64, 1], [64, 1], [65, 1], [67, 1], [67, 1], [65, 1], [64, 1], [62, 1],
  [60, 1], [60, 1], [62, 1], [64, 1], [62, 1.5], [60, 0.5], [60, 2],
]
const BASS = [48, 43, 48, 43, 48, 43, 48, 43]
const totalSec = MELODY.reduce((a, [, b]) => a + b, 0) * beat + 1.2
const buf = new Float32Array(Math.ceil(totalSec * SR))
const f = (m) => 440 * Math.pow(2, (m - 69) / 12)
function synth(start, dur, freq, gain, bright = 1) {
  const s0 = Math.floor(start * SR), len = Math.floor(dur * SR)
  for (let i = 0; i < len && s0 + i < buf.length; i++) {
    const t = i / SR
    const env = Math.min(1, t / 0.012) * Math.exp(-t * 1.9)
    buf[s0 + i] += (Math.sin(2 * Math.PI * freq * t) * 0.62 +
      Math.sin(2 * Math.PI * freq * 2 * t) * 0.28 * Math.exp(-t * 2.6) * bright) * env * gain
  }
}
let t = 0.1
for (const [m, beats] of MELODY) { synth(t, beats * beat * 0.92, f(m), 0.5, 1); t += beats * beat }
const totalBars = Math.ceil(MELODY.reduce((a, [, b]) => a + b, 0) / 4)
for (let bar = 0; bar < totalBars; bar++) {
  const root = BASS[bar % BASS.length]
  for (const [off, iv] of [[0, 0], [2, 7]]) synth(0.1 + (bar * 4 + off) * beat, 1.7 * beat, f(root + iv), 0.34, 0.6)
}
let peak = 0; for (const v of buf) peak = Math.max(peak, Math.abs(v))
if (peak > 0) for (let i = 0; i < buf.length; i++) buf[i] *= 0.92 / peak
console.log(`Audio synthetisiert: ${totalSec.toFixed(1)}s`)

const MODEL = process.env.MODEL_URL || 'http://127.0.0.1:8123/models/basic-pitch/model.json'
console.log('Lade Modell von', MODEL, '…')
const bp = new BasicPitch(MODEL)
const frames = [], onsets = []
const t0 = Date.now()
await bp.evaluateModel(buf, (fr, on) => { frames.push(...fr); onsets.push(...on) }, () => {})
console.log(`Inference: ${((Date.now() - t0) / 1000).toFixed(1)}s, Frames: ${frames.length}`)
const minNoteFrames = Math.round(0.127 * (22050 / 256))
const noteEvents = outputToNotesPoly(frames, onsets, 0.5, 0.3, minNoteFrames)
const notes = noteFramesToTime(noteEvents)
const midiSet = [...new Set(notes.map((n) => n.pitchMidi))].sort((a, b) => a - b)
console.log(`Erkannte Noten: ${notes.length} | Pitches: ${midiSet.join(' ')}`)
const melodyPitches = new Set(MELODY.map(([m]) => m))
const hit = new Set(midiSet.filter((p) => melodyPitches.has(p)))
console.log(`Melodie-Treffer: ${hit.size}/${melodyPitches.size} (${[...hit].sort((a,b)=>a-b).join(' ')})`)
