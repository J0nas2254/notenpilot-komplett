/** transcribe.js – Spotify Basic Pitch (TensorFlow.js) komplett im Browser. */
import { BasicPitch, outputToNotesPoly, noteFramesToTime } from '@spotify/basic-pitch'

const MODEL_URL = 'models/basic-pitch/model.json'
const FPS = 22050 / 256 // ~86.13 Basic-Pitch-Frames pro Sekunde

/** Gibt { promise, cancel() } zurück. */
export function transcribeBuffer(audioBuffer22k, { onsetThreshold = 0.5, frameThreshold = 0.3, minNoteMs = 127 } = {}, onProgress) {
  let resolveOuter, rejectOuter
  const cancelFlag = { cancelled: false }

  const promise = new Promise((resolve, reject) => {
    resolveOuter = resolve
    rejectOuter = reject
  })

  ;(async () => {
    try {
      const samples = audioBuffer22k.getChannelData(0)
      const frames = []
      const onsets = []
      const basicPitch = new BasicPitch(MODEL_URL)
      await basicPitch.evaluateModel(
        samples,
        (f, o) => { frames.push(...f); onsets.push(...o) },
        (percent) => { if (!cancelFlag.cancelled) onProgress?.(Math.max(0, Math.min(1, percent))) }
      )
      if (cancelFlag.cancelled) return resolveOuter(null)
      const minNoteFrames = Math.max(1, Math.round((minNoteMs / 1000) * FPS))
      const noteEvents = outputToNotesPoly(frames, onsets, onsetThreshold, frameThreshold, minNoteFrames)
      const notes = noteFramesToTime(noteEvents).map((n) => ({
        pitchMidi: Math.round(n.pitchMidi),
        startTimeSeconds: n.startTimeSeconds,
        durationSeconds: n.durationSeconds,
        amplitude: n.amplitude,
      }))
      resolveOuter(notes)
    } catch (err) {
      rejectOuter(err)
    }
  })()

  return {
    promise,
    cancel() {
      cancelFlag.cancelled = true
      resolveOuter?.(null)
    },
  }
}
