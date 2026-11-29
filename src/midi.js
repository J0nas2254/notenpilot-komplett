/** midi.js – MIDI exportieren (@tonejs/midi) & importieren. */
import tonejsMidi from '@tonejs/midi'

const { Midi } = tonejsMidi

const clamp01 = (v, d = 0.8) => Math.min(1, Math.max(0.01, Number.isFinite(v) ? v : d))

export function buildMidiBytes(notes, { bpm = 120, title = 'Notenpilot' } = {}) {
  const midi = new Midi()
  midi.header.setTempo(Math.round(bpm))
  if (title) midi.header.setTempo && null // Titel wird als Track-Name gesetzt

  const rh = midi.addTrack()
  rh.name = 'Piano RH'
  const lh = midi.addTrack()
  lh.name = 'Piano LH'
  for (const n of notes) {
    const target = n.pitchMidi >= 60 ? rh : lh
    target.addNote({
      midi: Math.round(n.pitchMidi),
      time: Math.max(0, n.startTimeSeconds),
      duration: Math.max(0.02, n.durationSeconds),
      velocity: clamp01(n.amplitude, 0.8),
    })
  }
  const out = midi.toArray()
  return out instanceof Uint8Array ? out : new Uint8Array(out)
}

export function parseMidiBytes(arrayBuffer) {
  const midi = new Midi(arrayBuffer)
  const bpm = Math.round(midi.header.tempos?.[0]?.bpm ?? 120)
  const notes = []
  for (const track of midi.tracks) {
    for (const n of track.notes) {
      notes.push({
        pitchMidi: n.midi,
        startTimeSeconds: n.time,
        durationSeconds: n.duration,
        amplitude: n.velocity,
      })
    }
  }
  notes.sort((a, b) => a.startTimeSeconds - b.startTimeSeconds || a.pitchMidi - b.pitchMidi)
  return { notes, bpm }
}

export function downloadBytes(bytes, filename, mime = 'audio/midi') {
  const blob = new Blob([bytes], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export function downloadText(text, filename, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
