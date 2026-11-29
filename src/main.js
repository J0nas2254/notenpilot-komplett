/**
 * main.js – Notenpilot App-Logik (UI-Glue) · v0.10
 * Pipeline: Audio → Basic Pitch (lokal, KI) → Nachbearbeitung (Filter/Snap)
 *           → Algorithmik (Tempo/Tonart/Quantisierung) → Noten + MIDI
 */
import ABCJS from 'abcjs'
import { decodeToMono22k, formatTime } from './audio.js'
import { transcribeBuffer } from './transcribe.js'
import { estimateBpm } from './tempo.js'
import { detectKey, generateAbc } from './abc.js'
import { postProcess, snapToScale } from './cleanup.js'
import { parseSpotifyUrl, fetchSpotifyOEmbed } from './spotify.js'
import { buildMidiBytes, parseMidiBytes, downloadBytes, downloadText } from './midi.js'
import { drawPianoRoll, timeAtCanvasX } from './pianoroll.js'
import { playNotes, stopPlayback, isPlaying } from './playback.js'

/* ============ State ============ */
const state = {
  file: null,
  isMidi: false,
  audioBuffer: null, // @22050 mono (nur Audio)
  notes: [],
  bpm: 120,
  duration: 0,
  playOffset: 0,
  rollCursor: null,
  busy: false,
  cancelTranscribe: null,
  analysis: null, // letztes Tonart-Ergebnis {abcKey, label} | null
}
const $ = (id) => document.getElementById(id)
const els = {
  dropzone: $('dropzone'), fileInput: $('fileInput'), fileChip: $('fileChip'), fileName: $('fileName'), fileMeta: $('fileMeta'), fileRemove: $('fileRemove'),
  sourceError: $('sourceError'),
  micBtn: $('micBtn'), micLabel: $('micLabel'), micTimer: $('micTimer'),
  spotifyToggle: $('spotifyToggle'), spotifyBox: $('spotifyBox'), spotifyUrl: $('spotifyUrl'), spotifyLoad: $('spotifyLoad'),
  spotifyCard: $('spotifyCard'), spotifyThumb: $('spotifyThumb'), spotifyTitle: $('spotifyTitle'), spotifyArtist: $('spotifyArtist'),
  demoBtn: $('demoBtn'),
  bpmInput: $('bpmInput'), bpmHint: $('bpmHint'), redetectBpm: $('redetectBpm'),
  keySelect: $('keySelect'), keyHint: $('keyHint'), meterSelect: $('meterSelect'), quantizeSelect: $('quantizeSelect'), maxBarsInput: $('maxBarsInput'),
  toggleAdvanced: $('toggleAdvanced'), advChevron: $('advChevron'), advancedBox: $('advancedBox'),
  onsetSlider: $('onsetSlider'), frameSlider: $('frameSlider'), minNoteSlider: $('minNoteSlider'), minAmpSlider: $('minAmpSlider'),
  onsetValue: $('onsetValue'), frameValue: $('frameValue'), minNoteValue: $('minNoteValue'), minAmpValue: $('minAmpValue'), snapScaleToggle: $('snapScaleToggle'),
  transcribeBtn: $('transcribeBtn'), transcribeLabel: $('transcribeLabel'), ctaSub: $('ctaSub'),
  progressPanel: $('progressPanel'), progressText: $('progressText'), progressFill: $('progressFill'), cancelTranscribe: $('cancelTranscribe'),
  resultPanel: $('resultPanel'), trackTitle: $('trackTitle'), playToggle: $('playToggle'), midiDownload: $('midiDownload'), abcDownload: $('abcDownload'),
  printScore: $('printScore'), resetAll: $('resetAll'), statsRow: $('statsRow'), pianoRoll: $('pianoRoll'),
  sheet: $('sheet'), truncationNote: $('truncationNote'), toast: $('toast'),
  installBtn: $('installBtn'),
}

const KEY_OPTIONS = [
  ['C', 'C-Dur'], ['C#', 'Cis-Dur'], ['Db', 'Des-Dur'], ['D', 'D-Dur'], ['Eb', 'Es-Dur'], ['E', 'E-Dur'], ['F', 'F-Dur'],
  ['F#', 'Fis-Dur'], ['G', 'G-Dur'], ['Ab', 'As-Dur'], ['A', 'A-Dur'], ['Bb', 'B-Dur'], ['B', 'H-Dur'],
  ['Am', 'a-Moll'], ['Bbm', 'b-Moll'], ['Bm', 'h-Moll'], ['Cm', 'c-Moll'], ['C#m', 'cis-Moll'], ['Dm', 'd-Moll'], ['Ebm', 'es-Moll'],
  ['Em', 'e-Moll'], ['Fm', 'f-Moll'], ['F#m', 'fis-Moll'], ['Gm', 'g-Moll'], ['G#m', 'gis-Moll'],
]
for (const [v, label] of KEY_OPTIONS) {
  const o = document.createElement('option')
  o.value = v; o.textContent = label
  els.keySelect.appendChild(o)
}
const optAuto = document.createElement('option')
optAuto.value = 'auto'; optAuto.textContent = '✨ Auto (KI erkennt)'
els.keySelect.prepend(optAuto)
els.keySelect.value = 'auto'

/* ============ Toast & Fehler ============ */
let toastTimer = null
function showToast(msg) {
  els.toast.textContent = msg
  els.toast.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 3400)
}
function showSourceError(msg) {
  els.sourceError.textContent = msg
  els.sourceError.hidden = !msg
}

/* ============ Datei-Handling ============ */
const AUDIO_EXT = /\.(mp3|wav|flac|ogg|m4a|aac|opus|webm)$/i
const MIDI_EXT = /\.(mid|midi)$/i

async function handleFile(file) {
  if (!file) return
  showSourceError('')
  stopPlayback(); setPlayLabel(false)
  state.file = file
  state.notes = []
  state.analysis = null
  state.isMidi = MIDI_EXT.test(file.name) || file.type === 'audio/midi' || file.type === 'audio/mid'

  els.fileName.textContent = file.name
  els.fileMeta.textContent = `${(file.size / 1024 / 1024).toFixed(1)} MB`
  els.fileChip.hidden = false
  els.transcribeBtn.disabled = true
  els.ctaSub.textContent = 'Datei wird analysiert …'

  try {
    if (state.isMidi) {
      const bytes = await file.arrayBuffer()
      const parsed = parseMidiBytes(bytes)
      state.notes = parsed.notes
      state.bpm = parsed.bpm
      state.duration = parsed.notes.length
        ? Math.max(...parsed.notes.map((n) => n.startTimeSeconds + n.durationSeconds))
        : 0
      state.audioBuffer = null
      els.bpmInput.value = String(state.bpm)
      els.bpmHint.textContent = 'aus MIDI-Header gelesen'
      els.fileMeta.textContent = `MIDI · ${parsed.notes.length} Noten · ${state.bpm} BPM`
      readyToTranscribe()
      return
    }
    if (!AUDIO_EXT.test(file.name) && file.type && !file.type.startsWith('audio')) {
      throw new Error('Dieses Dateiformat wird nicht erkannt. Bitte MP3, WAV, FLAC, OGG, M4A oder eine MIDI-Datei verwenden.')
    }
    const buffer = await decodeToMono22k(file)
    state.audioBuffer = buffer
    state.duration = buffer.duration
    els.fileMeta.textContent = `${formatTime(buffer.duration)} Min · ${(file.size / 1024 / 1024).toFixed(1)} MB`

    const bpm = estimateBpm(buffer.getChannelData(0), 22050)
    state.bpm = bpm
    els.bpmInput.value = String(bpm)
    els.bpmHint.textContent = `Auto-erkannt: ${bpm} BPM (anpassbar)`
    readyToTranscribe()
  } catch (err) {
    console.error(err)
    state.file = null
    els.fileChip.hidden = true
    showSourceError(`Die Datei konnte nicht gelesen werden: ${err?.message || err}. Tipp: MP3 oder WAV verwenden.`)
    els.ctaSub.textContent = 'Zuerst eine Datei auswählen'
  }
}

function readyToTranscribe() {
  els.transcribeBtn.disabled = false
  els.transcribeLabel.textContent = state.isMidi ? 'Noten aus MIDI erzeugen' : 'Transkribieren'
  els.ctaSub.textContent = state.isMidi
    ? 'MIDI wird in Partitur & Vorschau gewandelt'
    : `${formatTime(state.duration)} Min Audio bereit – lokal, ohne Upload`
}

els.dropzone.addEventListener('click', () => els.fileInput.click())
els.dropzone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); els.fileInput.click() } })
els.fileInput.addEventListener('change', (e) => { handleFile(e.target.files?.[0]); e.target.value = '' })
;['dragenter', 'dragover'].forEach((ev) => els.dropzone.addEventListener(ev, (e) => { e.preventDefault(); els.dropzone.classList.add('dragover') }))
;['dragleave', 'drop'].forEach((ev) => els.dropzone.addEventListener(ev, (e) => { e.preventDefault(); els.dropzone.classList.remove('dragover') }))
els.dropzone.addEventListener('drop', (e) => handleFile(e.dataTransfer?.files?.[0]))

els.fileRemove.addEventListener('click', resetAll)

/* ============ Mikrofon ============ */
let mediaRecorder = null
let recordedChunks = []
let micStream = null
let micTick = null
let micStartedAt = 0

function pickMime() {
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
  return candidates.find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || ''
}

els.micBtn.addEventListener('click', async () => {
  if (mediaRecorder && mediaRecorder.state === 'recording') { mediaRecorder.stop(); return }
  showSourceError('')
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
  } catch (err) {
    showSourceError('Mikrofon-Zugriff verweigert oder nicht verfügbar. Bitte erlaube das Mikrofon in den Browser-Einstellungen.')
    return
  }
  recordedChunks = []
  const mime = pickMime()
  mediaRecorder = new MediaRecorder(micStream, mime ? { mimeType: mime } : undefined)
  mediaRecorder.ondataavailable = (e) => { if (e.data?.size) recordedChunks.push(e.data) }
  mediaRecorder.onstop = () => {
    micStream?.getTracks().forEach((t) => t.stop())
    clearInterval(micTick)
    els.micTimer.hidden = true
    els.micBtn.classList.remove('recording')
    els.micLabel.textContent = 'Mikrofon aufnehmen'
    const blob = new Blob(recordedChunks, { type: mime || 'audio/webm' })
    const ext = (mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm')
    const f = new File([blob], `aufnahme-${Date.now()}.${ext}`, { type: blob.type })
    handleFile(f)
  }
  mediaRecorder.start(250)
  micStartedAt = Date.now()
  els.micBtn.classList.add('recording')
  els.micLabel.textContent = 'Aufnahme stoppen'
  els.micTimer.hidden = false
  micTick = setInterval(() => { els.micTimer.textContent = formatTime((Date.now() - micStartedAt) / 1000) }, 250)
})

/* ============ Spotify (Link-Erkennung + oEmbed-Metadaten, KEIN Audio) ============ */
els.spotifyToggle.addEventListener('click', () => { els.spotifyBox.hidden = !els.spotifyBox.hidden; if (!els.spotifyBox.hidden) els.spotifyUrl.focus() })
els.spotifyLoad.addEventListener('click', async () => {
  let parsed
  try {
    parsed = parseSpotifyUrl(els.spotifyUrl.value)
  } catch (err) {
    showSourceError(err?.message || String(err))
    els.spotifyCard.hidden = true
    return
  }
  showSourceError('')
  els.spotifyLoad.disabled = true
  els.spotifyLoad.textContent = 'Lade …'
  try {
    const meta = await fetchSpotifyOEmbed(parsed.canonical)
    els.spotifyThumb.src = meta.thumbnail
    els.spotifyThumb.style.visibility = meta.thumbnail ? 'visible' : 'hidden'
    els.spotifyTitle.textContent = meta.title
    els.spotifyArtist.textContent = meta.author
  } catch (netErr) {
    console.warn('oEmbed nicht erreichbar:', netErr)
    // Link ist GÜLTIG – nur das Netzwerk/die Vorschau blockiert. Karte trotzdem zeigen.
    els.spotifyThumb.style.visibility = 'hidden'
    els.spotifyTitle.textContent = `${parsed.type === 'track' ? 'Track' : parsed.type.charAt(0).toUpperCase() + parsed.type.slice(1)} erkannt (ID ${parsed.id.slice(0, 10)}…)`
    els.spotifyArtist.textContent = 'Spotify-Metadaten offline/blockiert – dein Link ist gültig.'
  } finally {
    els.spotifyCard.hidden = false
    els.spotifyLoad.disabled = false
    els.spotifyLoad.textContent = 'Infos laden'
  }
})

/* ============ Demo-Song: echte Aufnahme (Bach, BWV 846, CC BY 3.0) + Fallback ============ */
const DEMO_SR = 22050
const DEMO_BPM = 100
const DEMO_MELODY = [
  [64, 1], [64, 1], [65, 1], [67, 1], [67, 1], [65, 1], [64, 1], [62, 1],
  [60, 1], [60, 1], [62, 1], [64, 1], [64, 1.5], [62, 0.5], [62, 2],
  [64, 1], [64, 1], [65, 1], [67, 1], [67, 1], [65, 1], [64, 1], [62, 1],
  [60, 1], [60, 1], [62, 1], [64, 1], [62, 1.5], [60, 0.5], [60, 2],
]
const DEMO_BASS_ROOTS = [48, 43, 48, 43, 48, 43, 48, 43]

function synthInto(buf, startSec, durSec, freq, gain, bright = 1) {
  const start = Math.floor(startSec * DEMO_SR)
  const len = Math.floor(durSec * DEMO_SR)
  for (let i = 0; i < len && start + i < buf.length; i++) {
    const t = i / DEMO_SR
    const attack = Math.min(1, t / 0.012)
    const env = attack * Math.exp(-t * 1.9)
    const s =
      Math.sin(2 * Math.PI * freq * t) * 0.72 +
      Math.sin(2 * Math.PI * freq * 2 * t) * 0.18 * Math.exp(-t * 2.6) * bright +
      Math.sin(2 * Math.PI * freq * 3.001 * t) * 0.05 * Math.exp(-t * 4.2) * bright
    buf[start + i] += s * env * gain
  }
}
const midiToF = (m) => 440 * Math.pow(2, (m - 69) / 12)

function buildDemoWav() {
  const beat = 60 / DEMO_BPM
  const totalBeats = DEMO_MELODY.reduce((a, [, b]) => a + b, 0)
  const totalSec = totalBeats * beat + 1.5
  const buf = new Float32Array(Math.ceil(totalSec * DEMO_SR))

  let t = 0.1
  for (const [m, beats] of DEMO_MELODY) {
    synthInto(buf, t, beats * beat * 0.92, midiToF(m), 0.5, 0.6)
    t += beats * beat
  }
  const totalBars = Math.ceil(totalBeats / 4)
  for (let bar = 0; bar < totalBars; bar++) {
    const root = DEMO_BASS_ROOTS[bar % DEMO_BASS_ROOTS.length]
    for (const [off, iv] of [[0, 0], [2, 7]]) {
      synthInto(buf, 0.1 + (bar * 4 + off) * beat, 1.7 * beat, midiToF(root + iv), 0.32, 0.35)
    }
  }
  let peak = 0
  for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i]))
  const norm = peak > 0 ? 0.92 / peak : 1
  const pcm = new Int16Array(buf.length)
  for (let i = 0; i < buf.length; i++) {
    const v = Math.max(-1, Math.min(1, buf[i] * norm))
    pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff
  }
  const header = new ArrayBuffer(44)
  const dv = new DataView(header)
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)) }
  writeStr(0, 'RIFF'); dv.setUint32(4, 36 + pcm.byteLength, true); writeStr(8, 'WAVE'); writeStr(12, 'fmt ')
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true)
  dv.setUint32(24, DEMO_SR, true); dv.setUint32(28, DEMO_SR * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true)
  writeStr(36, 'data'); dv.setUint32(40, pcm.byteLength, true)
  return new File([header, pcm.buffer], 'demo-ode-an-die-freude.wav', { type: 'audio/wav' })
}

async function loadDemo() {
  showSourceError('')
  try {
    const res = await fetch('demo/bach-bwv846-30s.wav')
    if (!res.ok) throw new Error(`Demo-Datei HTTP ${res.status}`)
    const blob = await res.blob()
    await handleFile(new File([blob], 'bach-bwv846-prelude-30s_kimiko-ishizaka.wav', { type: blob.type || 'audio/wav' }))
    showToast('Demo: Bach, Präludium C-Dur BWV 846 · Kimiko Ishizaka (CC BY 3.0)')
  } catch (err) {
    console.warn('Demo-Asset nicht ladbar, Fallback auf synthetischen Demo-Song:', err)
    handleFile(buildDemoWav())
  }
}

els.demoBtn.addEventListener('click', loadDemo)

/* ============ Optionen ============ */
const fmtTriple = (v) => Number(v).toFixed(2)
els.onsetSlider.addEventListener('input', () => { els.onsetValue.textContent = fmtTriple(els.onsetSlider.value) })
els.frameSlider.addEventListener('input', () => { els.frameValue.textContent = fmtTriple(els.frameSlider.value) })
els.minNoteSlider.addEventListener('input', () => { els.minNoteValue.textContent = `${els.minNoteSlider.value} ms` })
els.minAmpSlider.addEventListener('input', () => { els.minAmpValue.textContent = fmtTriple(els.minAmpSlider.value) })
els.toggleAdvanced.addEventListener('click', () => {
  const open = !els.advancedBox.hidden
  els.advancedBox.hidden = open
  els.toggleAdvanced.setAttribute('aria-expanded', String(!open))
  els.advChevron.textContent = open ? '▾' : '▴'
})
els.redetectBpm.addEventListener('click', () => {
  if (!state.audioBuffer) { els.bpmHint.textContent = 'Bitte zuerst eine Audiodatei laden'; return }
  const bpm = estimateBpm(state.audioBuffer.getChannelData(0), 22050)
  state.bpm = bpm
  els.bpmInput.value = String(bpm)
  els.bpmHint.textContent = `Neu erkannt: ${bpm} BPM`
})
els.bpmInput.addEventListener('change', () => {
  const v = Math.min(240, Math.max(40, Number(els.bpmInput.value) || 120))
  state.bpm = v
  els.bpmInput.value = String(v)
})
els.snapScaleToggle.addEventListener('change', () => {
  if (state.notes.length) { renderResult(); showToast(els.snapScaleToggle.checked ? 'Noten aufs Tonartraster gezogen' : 'Tonart-Korrektur deaktiviert') }
})

/* ============ Tonart-Analyse ============ */
function currentKeyChoice() {
  const v = els.keySelect.value
  if (v === 'auto') return state.analysis
  const opt = els.keySelect.selectedOptions?.[0]
  return { abcKey: v, label: opt?.textContent || v }
}
function analyzeKey(notes) {
  const v = els.keySelect.value
  if (v !== 'auto') {
    const opt = els.keySelect.selectedOptions?.[0]
    return { abcKey: v, label: opt?.textContent || v }
  }
  const det = detectKey(notes)
  return { abcKey: det.abcKey, label: `${det.label} (auto, ${Math.round(det.confidence * 100)} %)` }
}

/* ============ Fortschritt & Transkription ============ */
function setProgress(frac, text) {
  els.progressFill.style.width = `${Math.round(frac * 100)}%`
  if (text) els.progressText.textContent = text
}
function setBusy(busy) {
  state.busy = busy
  els.transcribeBtn.disabled = busy || !state.file
  els.progressPanel.hidden = !busy
  if (busy) {
    els.resultPanel.hidden = true
    setProgress(0, state.isMidi ? 'MIDI wird importiert …' : 'KI hört hin … 0 %')
    els.progressPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }
}

els.cancelTranscribe.addEventListener('click', () => {
  state.cancelTranscribe?.()
  state.cancelTranscribe = null
  setBusy(false)
})

els.transcribeBtn.addEventListener('click', async () => {
  if (!state.file || state.busy) return
  stopPlayback(); setPlayLabel(false)
  showSourceError('')
  setBusy(true)
  try {
    let notes = state.notes
    if (!state.isMidi) {
      const opts = {
        onsetThreshold: Number(els.onsetSlider.value),
        frameThreshold: Number(els.frameSlider.value),
        minNoteMs: Number(els.minNoteSlider.value),
      }
      const job = transcribeBuffer(state.audioBuffer, opts, (p) => {
        setProgress(p, `KI hört hin … ${Math.round(p * 100)} %`)
      })
      state.cancelTranscribe = job.cancel
      notes = await job.promise
      state.cancelTranscribe = null
      if (!notes) return // abgebrochen
      // 1) Fehl-Positive wegfiltern (leise/zu kurze KI-Treffer)
      notes = postProcess(notes, { minAmplitude: Number(els.minAmpSlider.value), minDurationMs: 60 })
    } else {
      setProgress(0.6, 'MIDI-Noten werden quantisiert …')
      await new Promise((r) => setTimeout(r, 250))
      setProgress(1, 'Fertig')
    }
    if (!notes || !notes.length) {
      showSourceError('Die KI konnte keine Noten erkennen. Prüfe Lautstärke/Komplexität der Aufnahme, senke die Onset- oder Lautstärke-Schwelle (Erweitert).')
      return
    }
    // 2) Tonart analysieren (auto) und optional ins Tonartraster ziehen
    state.analysis = analyzeKey(notes)
    if (els.snapScaleToggle.checked) notes = snapToScale(notes, state.analysis.abcKey)
    notes = [...notes].sort((a, b) => a.startTimeSeconds - b.startTimeSeconds || a.pitchMidi - b.pitchMidi)
    state.notes = notes
    renderResult()
  } catch (err) {
    console.error(err)
    showSourceError(`Transkription fehlgeschlagen: ${err?.message || err}`)
  } finally {
    setBusy(false)
  }
})

/* ============ Ergebnis rendern ============ */
function parseMeter() {
  const [a, b] = (els.meterSelect.value || '4/4').split('/').map(Number)
  return { meterNum: a || 4, meterDen: b || 4 }
}

function renderResult() {
  const { meterNum, meterDen } = parseMeter()
  const bpm = Math.min(240, Math.max(40, Number(els.bpmInput.value) || 120))
  state.bpm = bpm

  const keyChoice = els.keySelect.value === 'auto'
    ? (state.analysis || analyzeKey(state.notes))
    : currentKeyChoice()
  state.analysis = keyChoice
  els.keyHint.textContent = els.keySelect.value === 'auto'
    ? `Erkannt: ${keyChoice.label}`
    : 'manuell gewählt'

  const level = Number(els.quantizeSelect.value) || 16
  const maxBars = Math.min(64, Math.max(4, Number(els.maxBarsInput.value) || 32))
  const title = (els.trackTitle.value || 'Notenpilot-Transkription').replace(/[\r\n:]/g, ' ').trim() || 'Notenpilot-Transkription'

  const gen = generateAbc({ title, notes: state.notes, bpm, meterNum, meterDen, level, abcKey: keyChoice.abcKey, maxBars })
  els.sheet.innerHTML = ''
  try {
    ABCJS.renderAbc(els.sheet, gen.abc, {
      responsive: 'resize',
      staffwidth: 760,
      scale: 0.92,
      add_classes: true,
      wrap: { preferredMeasuresPerLine: 4, minSpacing: 1.15, maxSpacing: 2.1, minSpacingLimit: 0.55 },
    })
  } catch (err) {
    console.error('Noten-Rendering fehlgeschlagen', err)
    els.sheet.textContent = 'Noten konnten nicht gerendert werden – MIDI-Download funktioniert trotzdem.'
  }
  els.truncationNote.hidden = !gen.truncated
  if (gen.truncated) {
    els.truncationNote.textContent = `Notenblatt auf ${gen.totalBars} von ${gen.naturalBars} Takten gekürzt (Lesbarkeit). MIDI und Playback enthalten den vollständigen Song. Limit lässt sich in den Optionen erhöhen (max. 64 Takte).`
  }

  const totalDur = state.notes.length ? Math.max(...state.notes.map((n) => n.startTimeSeconds + n.durationSeconds)) : 0
  els.statsRow.innerHTML = ''
  const chips = [
    [state.notes.length, 'Noten'],
    [`${gen.rhCount} RH / ${gen.lhCount} LH`, 'Hand-Verteilung'],
    [keyChoice.label, 'Tonart'],
    [`${bpm} BPM`, 'Tempo'],
    [formatTime(totalDur) + ' Min', 'Dauer'],
    [`${gen.totalBars} Takte`, 'Notenblatt'],
  ]
  for (const [v, l] of chips) {
    const d = document.createElement('span')
    d.className = 'stat-chip'
    d.innerHTML = `<b>${v}</b> ${l}`
    els.statsRow.appendChild(d)
  }

  state.playOffset = 0
  state.rollCursor = 0
  drawPianoRoll(els.pianoRoll, state.notes, { bpm, meterNum, meterDen, cursorTime: 0 })

  els.resultPanel.hidden = false
  els.resultPanel.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

/* ============ Playback & Piano Roll ============ */
function setPlayLabel(playing) { els.playToggle.innerHTML = playing ? '⏹ Stopp' : '▶ Abspielen' }
els.playToggle.addEventListener('click', () => {
  if (isPlaying()) { stopPlayback(); setPlayLabel(false); redrawRoll(); return }
  if (!state.notes.length) return
  setPlayLabel(true)
  try {
    playNotes(state.notes, {
      offset: state.playOffset || 0,
      onTick: (t) => { state.rollCursor = t; redrawRoll(t) },
      onDone: () => { setPlayLabel(false); state.playOffset = 0; redrawRoll(0) },
    })
  } catch (err) {
    console.error('Wiedergabe fehlgeschlagen:', err)
    showToast(`Wiedergabe fehlgeschlagen: ${err?.message || err}`)
    setPlayLabel(false)
    stopPlayback()
  }
})
function redrawRoll(cursor = state.rollCursor) {
  const { meterNum, meterDen } = parseMeter()
  drawPianoRoll(els.pianoRoll, state.notes, { bpm: state.bpm, meterNum, meterDen, cursorTime: cursor ?? state.playOffset ?? 0 })
}
els.pianoRoll.addEventListener('click', (e) => {
  if (!state.notes.length) return
  state.playOffset = timeAtCanvasX(els.pianoRoll, state.notes, e.clientX)
  state.rollCursor = state.playOffset
  redrawRoll(state.playOffset)
})
window.addEventListener('resize', () => redrawRoll())

/* ============ Downloads & Druck ============ */
function safeTitle() { return (els.trackTitle.value || 'Notenpilot').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'Notenpilot' }

els.midiDownload.addEventListener('click', () => {
  if (!state.notes.length) { showToast('Zuerst transkribieren.'); return }
  const bytes = buildMidiBytes(state.notes, { bpm: state.bpm, title: safeTitle() })
  downloadBytes(bytes, `${safeTitle()}.mid`, 'audio/midi')
  showToast(`MIDI gespeichert: ${bytes.length} Bytes · ${state.notes.length} Noten · ${state.bpm} BPM`)
})
els.abcDownload.addEventListener('click', () => {
  if (!state.notes.length) return
  const { meterNum, meterDen } = parseMeter()
  const level = Number(els.quantizeSelect.value) || 16
  const maxBars = Math.min(64, Math.max(4, Number(els.maxBarsInput.value) || 64))
  const keyChoice = currentKeyChoice() || analyzeKey(state.notes)
  const gen = generateAbc({ title: safeTitle(), notes: state.notes, bpm: state.bpm, meterNum, meterDen, level, abcKey: keyChoice.abcKey, maxBars })
  downloadText(gen.abc, `${safeTitle()}.abc`, 'text/plain;charset=utf-8')
})
els.printScore.addEventListener('click', () => window.print())

/* ============ Reset ============ */
function resetAll() {
  stopPlayback(); setPlayLabel(false)
  state.file = null; state.isMidi = false; state.audioBuffer = null; state.notes = []
  state.duration = 0; state.playOffset = 0; state.rollCursor = null; state.analysis = null
  els.fileChip.hidden = true; els.fileInput.value = ''
  els.resultPanel.hidden = true; els.progressPanel.hidden = true
  els.transcribeBtn.disabled = true; els.transcribeLabel.textContent = 'Transkribieren'
  els.ctaSub.textContent = 'Zuerst eine Datei auswählen'
  els.bpmHint.textContent = 'wird nach dem Laden erkannt'
  els.keyHint.textContent = 'automatisch erkannt (Krumhansl–Schmuckler)'
  els.minAmpSlider.value = '0.3'; els.minAmpValue.textContent = '0.30'
  els.snapScaleToggle.checked = false
  showSourceError('')
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
els.resetAll.addEventListener('click', resetAll)

/* ============ PWA: Service Worker & Install-Prompt ============ */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('service-worker.js').catch((err) => console.warn('SW-Registrierung fehlgeschlagen (App läuft trotzdem online):', err))
  })
}
let deferredInstall = null
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  deferredInstall = e
  els.installBtn.hidden = false
})
els.installBtn.addEventListener('click', async () => {
  if (!deferredInstall) return
  deferredInstall.prompt()
  await deferredInstall.userChoice.catch(() => {})
  deferredInstall = null
  els.installBtn.hidden = true
})
