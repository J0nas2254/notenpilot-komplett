/** pianoroll.js – Canvas-Piano-Roll mit Taktlinien & Abspiel-Cursor. */

const RH_COLOR = '#f5c15d'
const LH_COLOR = '#57d9c0'

export function drawPianoRoll(canvas, notes, { bpm = 120, meterNum = 4, meterDen = 4, cursorTime = null } = {}) {
  const ctx = canvas.getContext('2d')
  const dpr = Math.max(1, window.devicePixelRatio || 1)
  const cssWidth = canvas.clientWidth || canvas.parentElement?.clientWidth || 900
  const cssHeight = canvas.clientHeight || 250
  if (canvas.width !== Math.round(cssWidth * dpr)) {
    canvas.width = Math.round(cssWidth * dpr)
    canvas.height = Math.round(cssHeight * dpr)
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, cssWidth, cssHeight)

  // Hintergrund: Klaviatur-Bänder (schwarze/weiße Tasten alternierend)
  if (!notes.length) {
    ctx.fillStyle = 'rgba(255,255,255,0.35)'
    ctx.font = '14px system-ui, sans-serif'
    ctx.fillText('Noch keine Noten – wähle zuerst eine Datei aus.', 16, cssHeight / 2)
    return
  }

  const minMidi = Math.max(0, Math.min(...notes.map((n) => n.pitchMidi)) - 2)
  const maxMidi = Math.min(127, Math.max(...notes.map((n) => n.pitchMidi)) + 2)
  const t0 = 0
  const tEnd = Math.max(...notes.map((n) => n.startTimeSeconds + n.durationSeconds)) + 0.25
  const range = maxMidi - minMidi + 1
  const xFor = (t) => ((t - t0) / (tEnd - t0)) * (cssWidth - 8) + 4
  const yFor = (m) => cssHeight - ((m - minMidi + 1) / range) * cssHeight
  const rowH = Math.max(2.5, cssHeight / range)

  // Dezente Zeilen abwechselnd
  for (let m = minMidi; m <= maxMidi; m++) {
    const isBlack = [1, 3, 6, 8, 10].includes(m % 12)
    ctx.fillStyle = isBlack ? 'rgba(255,255,255,0.035)' : 'rgba(255,255,255,0.012)'
    ctx.fillRect(0, yFor(m), cssWidth, rowH)
  }
  // Mittellinie (C4) markieren
  if (minMidi <= 60 && maxMidi >= 60) {
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'
    ctx.setLineDash([5, 5])
    ctx.beginPath()
    ctx.moveTo(0, yFor(60) + rowH)
    ctx.lineTo(cssWidth, yFor(60) + rowH)
    ctx.stroke()
    ctx.setLineDash([])
  }

  // Taktstriche
  const secPerBeat = 60 / Math.max(20, bpm)
  const barLen = secPerBeat * meterNum * (4 / meterDen)
  if (barLen > 0.2) {
    ctx.strokeStyle = 'rgba(245,193,93,0.28)'
    ctx.lineWidth = 1
    for (let t = barLen; t < tEnd; t += barLen) {
      const x = xFor(t)
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, cssHeight); ctx.stroke()
    }
  }

  // Noten
  for (const n of notes) {
    const x = xFor(n.startTimeSeconds)
    const w = Math.max(2.5, ((n.durationSeconds) / (tEnd - t0)) * (cssWidth - 8))
    const y = yFor(n.pitchMidi)
    ctx.fillStyle = n.pitchMidi >= 60 ? RH_COLOR : LH_COLOR
    ctx.globalAlpha = 0.55 + 0.45 * Math.min(1, n.amplitude ?? 0.8)
    const r = Math.min(3.5, rowH / 2, w / 2)
    ctx.beginPath()
    ctx.roundRect(x, y + 0.5, w, rowH - 1, r)
    ctx.fill()
    ctx.globalAlpha = 1
  }

  // Abspiel-Cursor
  if (cursorTime != null && cursorTime >= 0 && cursorTime <= tEnd) {
    const x = xFor(cursorTime)
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 2
    ctx.shadowColor = 'rgba(255,255,255,0.7)'
    ctx.shadowBlur = 8
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, cssHeight); ctx.stroke()
    ctx.shadowBlur = 0
  }
}

/** Klick auf den Roll-Bereich -> Zeit in Sekunden (für Playback-Offset). */
export function timeAtCanvasX(canvas, notes, clientX) {
  const rect = canvas.getBoundingClientRect()
  const x = clientX - rect.left
  const cssWidth = rect.width
  const tEnd = notes.length
    ? Math.max(...notes.map((n) => n.startTimeSeconds + n.durationSeconds)) + 0.25
    : 1
  return Math.max(0, Math.min(tEnd, ((x - 4) / (cssWidth - 8)) * tEnd))
}
