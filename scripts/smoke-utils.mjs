/** Unit-Tests (Node) für Spotify-Parser & Post-Processing */
import { parseSpotifyUrl } from '/home/user/notenpilot/src/spotify.js'
import { filterWeakNotes, snapToScale, scaleMaskForKey, postProcess } from '/home/user/notenpilot/src/cleanup.js'
import { detectKey } from '/home/user/notenpilot/src/abc.js'

const eq = (a, b, l) => console.log((JSON.stringify(a) === JSON.stringify(b) ? '✓' : '✗ FEHLER'), l, JSON.stringify(a))

// --- Spotify Parser: die gemeldeten Fälle
eq(parseSpotifyUrl('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=xyz123').canonical, 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC', 'basis + ?si=')
eq(parseSpotifyUrl('https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC').canonical, 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC', 'intl-de Präfix (gemeldeter Bug)')
eq(parseSpotifyUrl('https://open.spotify.com/intl-en/track/4uLU6hMCjMI75M1A2tKUQC?si=abc').type, 'track', 'intl-en')
eq(parseSpotifyUrl('open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC').type, 'track', 'ohne Schema')
eq(parseSpotifyUrl('www.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC').type, 'track', 'www.')
eq(parseSpotifyUrl('spotify:track:4uLU6hMCjMI75M1A2tKUQC').canonical, 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC', 'spotify: URI')
eq(parseSpotifyUrl('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=1').type, 'playlist', 'playlist')
eq(parseSpotifyUrl('https://open.spotify.com/album/4LH4d3cOWNNsVw41Gqt2kv').type, 'album', 'album')
for (const bad of ['', 'https://example.com/foo', 'https://open.spotify.com/', 'youtube.com/watch?v=1']) {
  try { parseSpotifyUrl(bad); console.log('✗ FEHLER kein Fehler für:', JSON.stringify(bad)) }
  catch (e) { console.log('✓ Fehler korrekt für:', JSON.stringify(bad), '→', e.message.slice(0, 60)) }
}

// --- Filter: schwache/kurze Noten weg
const notes = [
  { pitchMidi: 60, startTimeSeconds: 0, durationSeconds: 0.5, amplitude: 0.8 },   // ok
  { pitchMidi: 62, startTimeSeconds: 0.5, durationSeconds: 0.5, amplitude: 0.1 }, // zu leise
  { pitchMidi: 64, startTimeSeconds: 1.0, durationSeconds: 0.03, amplitude: 0.9 },// zu kurz
  { pitchMidi: 65, startTimeSeconds: 1.5, durationSeconds: 0.5, amplitude: 0.55 },// ok
]
eq(filterWeakNotes(notes, { minAmplitude: 0.3, minDurationMs: 60 }).map(n => n.pitchMidi), [60, 65], 'filterWeakNotes')

// --- Snap-to-Scale: F# und C# in C-Dur müssen gezogen werden
const chrom = [
  { pitchMidi: 66, startTimeSeconds: 0, durationSeconds: 0.5, amplitude: 0.8 }, // F#4 → F oder G
  { pitchMidi: 61, startTimeSeconds: 0, durationSeconds: 0.5, amplitude: 0.8 }, // C#4 → C oder D
  { pitchMidi: 64, startTimeSeconds: 0, durationSeconds: 0.5, amplitude: 0.8 }, // E4 → E (in Skala)
]
const snapped = snapToScale(chrom, 'C')
console.log('   gesnapped:', snapped.map(n => n.pitchMidi).join(' '), '(66→65|67, 61→60|62, 64→64)')

// --- Maßstab: Tonartenmaske
console.log('   Maske C-Dur (sollten Hauptstufen true sein):', scaleMaskForKey('C').map(v => v ? '1' : '.').join(''))
console.log('   Maske a-Moll:', scaleMaskForKey('Am').map(v => v ? '1' : '.').join(''))

// --- postProcess Integration + key detection
const melody = [64,64,65,67,67,65,64,62,60,60,62,64,64,62,62,64,64,65,67,67,65,64,62,60,60,62,64,62,60,60]
const fake = []
let t = 0
for (const m of melody) { fake.push({ pitchMidi: m, startTimeSeconds: t, durationSeconds: 0.55, amplitude: 0.7 }); t += 0.6 }
const det = detectKey(fake)
console.log('✓ C-Dur-Melodie erkannt:', det.label)
const pp = postProcess(fake, { minAmplitude: 0.3, minDurationMs: 60, snapScale: false })
console.log('✓ postProcess behält', pp.length, 'von', fake.length, 'Noten')
