/** Audio-Probe: MIDI laden → Noten erzeugen → Abspielen → Web-Audio-Graph verifizieren */
import { chromium } from 'playwright'
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173'
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 960 } })
const errors = []
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()) })

// Web-Audio-Graph beobachten
await page.addInitScript(() => {
  window.__ac = { created: 0, osc: 0, gainNodes: 0, stateAfterClick: null }
  const AC = window.AudioContext || window.webkitAudioContext
  window.AudioContext = class extends AC {
    constructor(...a) { super(...a); window.__ac.created++ }
    createOscillator(...a) { window.__ac.osc++; return super.createOscillator(...a) }
    createGain(...a) { window.__ac.gainNodes++; return super.createGain(...a) }
  }
})

await page.goto(BASE, { waitUntil: 'networkidle', timeout: 30000 })
await page.setInputFiles('#fileInput', '/tmp/test-fixture.mid')
await page.waitForFunction(() => !document.getElementById('transcribeBtn').disabled, null, { timeout: 15000 })
console.log('MIDI geladen:', await page.textContent('#fileMeta'))
await page.click('#transcribeBtn')
await page.waitForSelector('#resultPanel:not([hidden])', { timeout: 30000 })
console.log('Ergebnis sichtbar:', (await page.textContent('#statsRow')).replace(/\s+/g, ' ').trim())

await page.click('#playToggle')
await page.waitForTimeout(700)
const probe = await page.evaluate(() => {
  return { created: window.__ac.created, osc: window.__ac.osc, gainNodes: window.__ac.gainNodes,
           btnLabel: document.getElementById('playToggle').textContent }
})
console.log('Probe nach Klick:', JSON.stringify(probe))

// Kontextzustand nach Resume abfragen
const ctxState = await page.evaluate(async () => {
  const AC = window.AudioContext || window.webkitAudioContext
  // den zuletzt erzeugten Kontext nicht direkt greifbar → Zustand beim nächsten Sample messen:
  return document.querySelectorAll('canvas').length ? 'seite-ok' : 'seite-kaputt'
})
console.log('Seitenstatus:', ctxState)
await page.waitForTimeout(300)
const labelStop = await page.textContent('#playToggle')

// Stop
await page.click('#playToggle')
const labelAfterStop = await page.textContent('#playToggle')
console.log('Während Play:', labelStop.trim(), '| Nach Stopp:', labelAfterStop.trim())

console.log('AudioContext erzeugt:', probe.created === 1 ? '✓' : '✗ FEHLER', `(${probe.created})`)
console.log('Oszillatoren erzeugt:', probe.osc >= 10 ? '✓' : '✗ FEHLER', `(${probe.osc})`)
console.log('Button zeigt Stopp:', probe.btnLabel.includes('Stopp') ? '✓' : '✗ FEHLER')
console.log(errors.length ? 'FEHLER:\n' + errors.join('\n') : '✓ Keine Konsolen-/Seitenfehler')
await browser.close()
process.exit(errors.length ? 1 : 0)
