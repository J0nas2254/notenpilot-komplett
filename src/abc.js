/**
 * abc.js – reine Noten/ABC-Logik (keine Browser-Abhängigkeiten, in Node testbar)
 * MIDI-Notenliste -> ABC-Notation (Zweiteiliges Klaviersystem) für abcjs / Download.
 */

/* ---------- Tonarten & Schreibweise ---------- */

const MAJOR_COUNT = { // abc-Token -> Anzahl Kreuze (+) / Be (-)
  C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7,
  F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7,
}
const MINOR_COUNT = {
  Am: 0, Em: 1, Bm: 2, 'F#m': 3, 'C#m': 4, 'G#m': 5, 'D#m': 6, 'A#m': 7,
  Dm: -1, Gm: -2, Cm: -3, Fm: -4, Bbm: -5, Ebm: -6, Abm: -7,
}
const SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B']
const FLAT_ORDER = ['B', 'E', 'A', 'D', 'G', 'C', 'F']
const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const NATURAL_LETTER_BY_PC = { 0: 'C', 2: 'D', 4: 'E', 5: 'F', 7: 'G', 9: 'A', 11: 'B' }
const SHARP_PCS = { 1: 'C', 3: 'D', 6: 'F', 8: 'G', 10: 'A' }  // pc -> Letter, Alter +1
const FLAT_PCS = { 1: 'D', 3: 'E', 6: 'G', 8: 'A', 10: 'B' }   // pc -> Letter, Alter -1

/** Baut Schreib-Informationen für eine Tonart (abc-Token, z. B. "G", "Bb", "Am", "F#m"). */
export function makeSpelling(abcKey = 'C') {
  const key = String(abcKey).trim() || 'C'
  let count = MAJOR_COUNT[key]
  if (count === undefined) count = MINOR_COUNT[key]
  if (count === undefined) count = 0

  const alterMap = {} // Letter -> +1 / -1 (aus der Tonart-Signatur)
  if (count > 0) SHARP_ORDER.slice(0, count).forEach((l) => (alterMap[l] = 1))
  if (count < 0) FLAT_ORDER.slice(0, -count).forEach((l) => (alterMap[l] = -1))

  const spelling = new Array(12)
  for (const [pc, letter] of Object.entries(NATURAL_LETTER_BY_PC)) {
    spelling[Number(pc)] = { letter, alter: 0 }
  }
  if (count > 0) {
    for (const letter of SHARP_ORDER.slice(0, count)) {
      const pc = (LETTER_PC[letter] + 1) % 12
      spelling[pc] = { letter, alter: 1 }
    }
  } else if (count < 0) {
    for (const letter of FLAT_ORDER.slice(0, -count)) {
      const pc = (LETTER_PC[letter] + 11) % 12
      spelling[pc] = { letter, alter: -1 }
    }
  }
  // Unbesetzte (chromatische) Stufen: in b-haltigen Tonarten als b, sonst als Kreuz
  const preferFlat = count < 0
  for (const [pcStr, letter] of Object.entries(preferFlat ? FLAT_PCS : SHARP_PCS)) {
    const pc = Number(pcStr)
    if (!spelling[pc]) spelling[pc] = { letter, alter: preferFlat ? -1 : 1 }
  }

  return { key, count, alterMap, spelling }
}

function accidentalPrefix(letter, alter, alterMap) {
  const keyAlt = alterMap[letter] ?? 0
  if (alter === keyAlt) return ''
  if (alter === 0) return '='
  return alter > 0 ? '^'.repeat(alter) : '_'.repeat(-alter)
}

/** MIDI-Note -> ABC-Tonhöhen-Token (inkl. Versetzungszeichen relativ zur Tonart). */
export function midiToAbcPitch(midi, keyInfo) {
  const pc = ((midi % 12) + 12) % 12
  const octave = Math.floor(midi / 12) - 1
  const { letter, alter } = keyInfo.spelling[pc]
  const prefix = accidentalPrefix(letter, alter, keyInfo.alterMap)
  let body
  switch (octave) {
    case 1: body = letter + ',,,'; break
    case 2: body = letter + ',,'; break
    case 3: body = letter + ','; break
    case 4: body = letter; break
    case 5: body = letter.toLowerCase(); break
    case 6: body = letter.toLowerCase() + "'"; break
    case 7: body = letter.toLowerCase() + "''"; break
    case 8: body = letter.toLowerCase() + "'''"; break
    default: body = octave < 1 ? letter + ",,,," : letter.toLowerCase() + "''''"
  }
  return prefix + body
}

/* ---------- Tonarterkennung (Krumhansl–Schmuckler) ---------- */

const KS_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const KS_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]
const MAJOR_KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const MINOR_KEYS = ['Am', 'A#m', 'Bm', 'Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m']

/**
 * Schätzt die Tonart aus den Noten -> { abcKey, label, confidence }.
 * Melodieregister (>= MIDI 60) wird doppelt gewichtet – die Bass-Fundamentale
 * allein würde sonst oft die Dominante statt der Tonika wählen.
 */
export function detectKey(notes) {
  const hist = new Array(12).fill(0)
  for (const n of notes) {
    const weight = (n.pitchMidi >= 60 ? 2 : 1) * Math.max(0.05, n.durationSeconds || 0.1)
    hist[((Math.round(n.pitchMidi) % 12) + 12) % 12] += weight
  }
  const sum = hist.reduce((a, b) => a + b, 0)
  if (sum <= 0) return { abcKey: 'C', label: 'C-Dur', confidence: 0 }
  const h = hist.map((v) => v / sum)
  const mean = h.reduce((a, b) => a + b, 0) / 12
  const varH = h.reduce((a, b) => a + (b - mean) ** 2, 0)

  const score = (profile, shift) => {
    const pMean = profile.reduce((a, b) => a + b, 0) / 12
    const pVar = profile.reduce((a, b) => a + (b - pMean) ** 2, 0)
    let cov = 0
    for (let i = 0; i < 12; i++) cov += (h[(i + shift) % 12] - mean) * (profile[i] - pMean)
    return cov / Math.sqrt(varH * pVar + 1e-9)
  }

  let best = { score: -Infinity, abcKey: 'C', label: 'C-Dur' }
  const DE_MAJOR = ['C-Dur', 'Cis-Dur', 'D-Dur', 'Es-Dur', 'E-Dur', 'F-Dur', 'Fis-Dur', 'G-Dur', 'As-Dur', 'A-Dur', 'B-Dur', 'H-Dur']
  const DE_MINOR = ['a-Moll', 'ais-Moll', 'h-Moll', 'c-Moll', 'cis-Moll', 'd-Moll', 'es-Moll', 'e-Moll', 'f-Moll', 'fis-Moll', 'g-Moll', 'gis-Moll']
  for (let s = 0; s < 12; s++) {
    const maj = score(KS_MAJOR, s)
    if (maj > best.score) best = { score: maj, abcKey: MAJOR_KEYS[s], label: DE_MAJOR[s] }
    const min = score(KS_MINOR, s)
    if (min > best.score) best = { score: min, abcKey: MINOR_KEYS[s], label: DE_MINOR[s] }
  }
  return { abcKey: best.abcKey, label: best.label, confidence: Math.max(0, Math.min(1, (best.score + 1) / 2)) }
}

/* ---------- Quantisierung & Aufteilung in zwei Systemzeilen ---------- */

/**
 * Teilt Noten in RH (>= MIDI 60) und LH (< MIDI 60), quantisiert auf das Raster
 * und erzeugt Tokens pro System. Gibt strukturierte Ereignisse zurück.
 */
export function buildStaves(notes, { bpm = 120, meterNum = 4, meterDen = 4, level = 16, maxBars = 32, splitMidi = 60 } = {}) {
  const unitBeats = 4 / meterDen // Einheiten relativ zu einer "Beat"-Viertel? Wir rechnen in 1/16-Einheiten der Viertelnote.
  const division = level // 8 = Achtel, 16 = Sechzehntel (Raster pro Viertelnote)
  const unitSec = (60 / bpm) * (4 / division)
  const unitsPerBar = meterNum * (4 / meterDen) * (division / 4)
  const unitSecPerMeter = unitSec

  const prep = notes
    .map((n) => ({
      m: Math.max(0, Math.min(127, Math.round(n.pitchMidi))),
      start: Math.max(0, Math.round(n.startTimeSeconds / unitSecPerMeter)),
      dur: Math.max(1, Math.round(n.durationSeconds / unitSecPerMeter)),
      amp: Math.min(1, Math.max(0.05, n.amplitude ?? 0.8)),
    }))
    .filter((n) => n.dur > 0)

  const staves = { rh: prep.filter((n) => n.m >= splitMidi), lh: prep.filter((n) => n.m < splitMidi) }

  // pro System: sortieren, Überlappungen kürzen, Akkordgruppen bilden
  const cleaned = {}
  for (const [key, list] of Object.entries(staves)) {
    list.sort((a, b) => a.start - b.start || a.m - b.m)
    const out = []
    for (const n of list) {
      const prev = out[out.length - 1]
      if (prev && prev.start === n.start) { out.push({ ...n }); continue } // gleicher Einsatz -> Akkordkandidat
      if (prev && prev.start + prev.dur > n.start) prev.dur = Math.max(1, n.start - prev.start) // Monophonie erzwingen
      out.push({ ...n })
    }
    cleaned[key] = out
  }

  let lastEnd = 0
  for (const list of Object.values(cleaned)) for (const n of list) lastEnd = Math.max(lastEnd, n.start + n.dur)
  const naturalBars = Math.max(1, Math.ceil(lastEnd / unitsPerBar))
  const totalBars = Math.min(maxBars, naturalBars)
  const totalUnits = totalBars * unitsPerBar

  return { staves: cleaned, unitsPerBar, unitSec: unitSecPerMeter, division, totalBars, totalUnits, truncated: naturalBars > maxBars, naturalBars }
}

/** Ein System (Notenliste) -> ABC-Token-String inkl. Taktstrichen (mit Haltebögen bei Taktübergriff). */
function staffTokens(list, unitsPerBar, totalUnits, keyInfo) {
  // Akkordgruppen nach Startzeit
  const groups = []
  for (const n of list) {
    const last = groups[groups.length - 1]
    if (last && last.start === n.start) { last.notes.push(n); last.dur = Math.min(last.dur, n.dur) }
    else groups.push({ start: n.start, dur: n.dur, notes: [n] })
  }
  const tokens = []
  let cursor = 0
  let barPos = 0

  const pushBarCrosses = () => {
    while (barPos >= unitsPerBar) {
      tokens.push('|')
      barPos -= unitsPerBar
    }
  }
  const emitRest = (w0) => {
    let remaining = w0
    while (remaining > 0) {
      const w = Math.min(remaining, unitsPerBar - barPos)
      tokens.push('z' + (w === 1 ? '' : w))
      barPos += w
      remaining -= w
      pushBarCrosses()
    }
  }
  const emitNote = (pitchToken, dur) => {
    let remaining = dur
    while (remaining > 0) {
      const w = Math.min(remaining, unitsPerBar - barPos)
      const len = w === 1 ? '' : String(w)
      remaining -= w
      tokens.push(pitchToken + len + (remaining > 0 ? '-' : '')) // Haltebogen über den Taktstrich
      barPos += w
      pushBarCrosses()
    }
  }

  for (const g of groups) {
    if (g.start >= totalUnits) break
    if (g.start > cursor) {
      emitRest(Math.min(g.start, totalUnits) - cursor)
      cursor = g.start
    }
    const dur = Math.min(g.dur, totalUnits - cursor)
    if (dur <= 0) continue
    const pitch = g.notes.length === 1
      ? midiToAbcPitch(g.notes[0].m, keyInfo)
      : '[' + g.notes.map((n) => midiToAbcPitch(n.m, keyInfo)).join('') + ']'
    emitNote(pitch, dur)
    cursor += dur
  }
  if (cursor < totalUnits) emitRest(totalUnits - cursor)
  return tokens.join(' ').replace(/\|\s*\|/g, '|').trim()
}

/** Vollständiges ABC für das Klaviersystem erzeugen. */
export function generateAbc({ title = 'Notenpilot-Transkription', notes, bpm = 120, meterNum = 4, meterDen = 4, level = 16, abcKey = 'C', maxBars = 32 } = {}) {
  if (meterDen === 8) level = 8 // 6/8 -> Achtelraster, sonst wird es zu dicht
  const keyInfo = makeSpelling(abcKey)
  const { staves, unitsPerBar, totalBars, totalUnits, truncated, naturalBars, division } =
    buildStaves(notes, { bpm, meterNum, meterDen, level, maxBars })

  const rh = staffTokens(staves.rh, unitsPerBar, totalUnits, keyInfo)
  const lh = staffTokens(staves.lh, unitsPerBar, totalUnits, keyInfo)
  const L = division === 8 ? '1/8' : '1/16'
  const qm = `${meterNum}/${meterDen}`

  const abc = [
    'X:1',
    `T:${title}`,
    `M:${qm}`,
    `L:${L}`,
    `Q:1/4=${Math.round(bpm)}`,
    `K:${abcKey}`,
    '%%score { 1 2 }',
    'V:1 clef=treble name="RH"',
    rh,
    'V:2 clef=bass name="LH"',
    lh,
    '',
  ].join('\n')

  return {
    abc,
    totalBars,
    truncated,
    naturalBars,
    noteCount: notes.length,
    rhCount: staves.rh.length,
    lhCount: staves.lh.length,
  }
}
