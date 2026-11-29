/**
 * cleanup.js – Nachbearbeitung der KI-Ausgabe (reine Funktionen, in Node testbar).
 *  1) Sehr kurze & sehr leise Noten entfernen (typische Fehl--Positive)
 *  2) Optional: Noten ins Tonartraster ziehen (chromatic False Positives)
 */
import { makeSpelling } from './abc.js'

export function filterWeakNotes(notes, { minAmplitude = 0.3, minDurationMs = 80 } = {}) {
  return notes.filter((n) => (n.amplitude ?? 1) >= minAmplitude && n.durationSeconds * 1000 >= minDurationMs)
}

const MAJOR_SCALE_PCS = [0, 2, 4, 5, 7, 9, 11]
const MINOR_SCALE_PCS = [0, 2, 3, 5, 7, 8, 10]
const MAJOR_ROOT = { C:0,'C#':1,Db:1,D:2,Eb:3,E:4,F:5,'F#':6,Gb:6,G:7,Ab:8,A:9,Bb:10,B:11 }
const MINOR_ROOT = { Am:9,Bbm:10,Bm:11,Cm:0,'C#m':1,Dm:2,Ebm:3,Em:4,Fm:5,'F#m':6,Gm:7,'G#m':8 }

/** Gibt die 12er-Bitmaske erlaubter Tonhöhenklassen für eine Tonart (abc-Token) zurück. */
export function scaleMaskForKey(abcKey) {
  const key = String(abcKey || 'C')
  const minor = Object.prototype.hasOwnProperty.call(MINOR_ROOT, key)
  const root = minor ? MINOR_ROOT[key] : MAJOR_ROOT[key]
  const shape = minor ? MINOR_SCALE_PCS : MAJOR_SCALE_PCS
  if (root === undefined) return new Array(12).fill(true)
  const mask = new Array(12).fill(false)
  for (const s of shape) mask[(root + s) % 12] = true
  return mask
}

/** Zieht Noten, die nicht in der Tonart liegen, auf die nächstgelegene Skalenstufe. */
export function snapToScale(notes, abcKey) {
  const mask = scaleMaskForKey(abcKey)
  const scalePcs = []
  for (let pc = 0; pc < 12; pc++) if (mask[pc]) scalePcs.push(pc)
  if (!scalePcs.length) return notes
  return notes.map((n) => {
    const pc = ((Math.round(n.pitchMidi) % 12) + 12) % 12
    if (mask[pc]) return n
    // nächstgelegene erlaubte Tonhöhenklasse suchen
    let bestPc = scalePcs[0]
    let bestDist = Infinity
    for (const sp of scalePcs) {
      const d = Math.min(Math.abs(sp - pc), 12 - Math.abs(sp - pc))
      if (d < bestDist) { bestDist = d; bestPc = sp }
    }
    const delta = bestPc - pc
    // Richtung mit kleinstem Halbtonschritt (ggf. Oktavsprung -12/+12)
    let shift = delta
    if (Math.abs(delta) > 6) shift = delta > 0 ? delta - 12 : delta + 12
    return { ...n, pitchMidi: Math.max(0, Math.min(127, Math.round(n.pitchMidi) + shift)) }
  })
}

/** Vollständige Nachbearbeitung für die Notenausgabe (nicht für Roh-MIDI-Import). */
export function postProcess(notes, { abcKey = 'C', minAmplitude = 0.3, minDurationMs = 80, snapScale = false } = {}) {
  let out = filterWeakNotes(notes, { minAmplitude, minDurationMs })
  if (snapScale) out = snapToScale(out, abcKey)
  return out.sort((a, b) => a.startTimeSeconds - b.startTimeSeconds || a.pitchMidi - b.pitchMidi)
}
