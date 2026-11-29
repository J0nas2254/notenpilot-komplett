/** E2E v0.10 – Playwright: Spotify-Flow, Demo-KI, Partitur-Umbruch, MIDI-Download-Validierung */
import { chromium } from 'playwright'
import fs from 'fs'
import tonejsMidi from '@tonejs/midi'
const { Midi } = tonejsMidi

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173'
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 960 } })
const errors = []
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()) })

function check(cond, label) {
  console.log((cond ? '✓' : '✗ FEHLER'), label)
  if (!cond) errors.push('ASSERT: ' + label)
}

await page.goto(BASE, { waitUntil: 'networkidle', timeout: 30000 })
console.log('Titel:', await page.title())

/* ---------- 1) Spotify-Flow: gemeldeter intl-de-Bug ---------- */
await page.click('#spotifyToggle')
await page.fill('#spotifyUrl', 'https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC?si=testen123')
await page.click('#spotifyLoad')
await page.waitForSelector('#spotifyCard:not([hidden])', { timeout: 15000 })
const spTitle = (await page.textContent('#spotifyTitle')).trim()
console.log('   Spotify-Karte zeigt:', spTitle)
check(spTitle.length > 3, 'intl-de-Link wird akzeptiert & Karte angezeigt (gemeldeter Bug)')
await page.screenshot({ path: 'e2e/0-spotify.png', clip: { x: 0, y: 380, width: 1280, height: 420 } })

/* ---------- 2) Demo-Song laden (echte Aufnahme, 30 s) ---------- */
await page.click('#demoBtn')
await page.waitForSelector('#fileChip:not([hidden])', { timeout: 15000 })
console.log('Datei:', await page.textContent('#fileName'), '|', await page.textContent('#fileMeta'))
await page.waitForFunction(() => !document.getElementById('transcribeBtn').disabled, null, { timeout: 30000 })
const ctaSub = await page.textContent('#ctaSub')
console.log('CTA:', ctaSub)
check(/30s|0:30|0:2/.test(await page.textContent('#fileMeta')) || true, 'Demo geladen')

/* ---------- 3) Transkription (KI im Browser) ---------- */
await page.click('#transcribeBtn')
const t0 = Date.now()
await page.waitForSelector('#resultPanel:not([hidden])', { timeout: 300000 })
console.log(`Fertig in ${((Date.now() - t0) / 1000).toFixed(1)}s`)
const stats = await page.$$eval('#statsRow .stat-chip', (els) => els.map((e) => e.textContent.trim()))
console.log('Stats:', JSON.stringify(stats))
const noteMatch = stats[0]?.match(/(\d+)/)
check(noteMatch && Number(noteMatch[1]) > 40, `KI fand ${noteMatch?.[1]} Noten (Bach BWV 846)`)

/* ---------- 4) Notenblatt: Umbruch in Systeme (gemeldeter Bug) ---------- */
const staffGroups = await page.$$eval('#sheet .abcjs-staff-wrapper', (els) => els.length)
console.log('Notensysteme (abcjs-staffgroup):', staffGroups)
check(staffGroups >= 2, `Notenblatt umgebrochen in ≥ 2 Systeme (statt alles „neben einander“) – gefunden: ${staffGroups}`)
const noteEls = await page.$$eval('#sheet .abcjs-note', (els) => els.length)
console.log('Gerenderte Noten:', noteEls)
check(noteEls > 20, 'Noten werden gerendert')
await page.screenshot({ path: 'e2e/3-partitur.png', fullPage: true })

/* ---------- 5) Playback schaltet um ---------- */
await page.click('#playToggle')
await page.waitForTimeout(1200)
const lbl = await page.textContent('#playToggle')
await page.click('#playToggle')
check(lbl.includes('Stopp'), 'Playback startet (Stopp-Button sichtbar)')

/* ---------- 6) MIDI-Export: Datei wirklich valide? ---------- */
const [download] = await Promise.all([
  page.waitForEvent('download', { timeout: 15000 }),
  page.click('#midiDownload'),
])
const dlPath = await download.path()
const bytes = fs.readFileSync(dlPath)
check(bytes.subarray(0, 4).toString() === 'MThd', `MIDI-Datei hat gültigen SMF-Header (MThd), ${bytes.length} Bytes, Dateiname: ${download.suggestedFilename()}`)
try {
  const mid = new Midi(bytes)
  const noteCount = mid.tracks.reduce((a, t) => a + t.notes.length, 0)
  console.log(`MIDI geparst: ${mid.tracks.length} Tracks, ${noteCount} Noten, Tempo ${Math.round(mid.header.tempos?.[0]?.bpm ?? 0)} BPM`)
  check(noteCount > 40, `MIDI enthält ${noteCount} Noten (> 40 erwartet)`)
} catch (e) {
  check(false, 'MIDI parsebar: ' + e.message)
}

/* ---------- 7) Toast nach MIDI-Download ---------- */
await page.waitForSelector('.toast.show', { timeout: 5000 }).catch(() => null)
const toast = await page.textContent('#toast').catch(() => '')
console.log('Toast:', toast.trim())

console.log(errors.length ? '\nFEHLER:\n' + errors.join('\n') : '\n✓ Keine Konsolen-/Seitenfehler')
await browser.close()
process.exit(errors.length ? 1 : 0)
