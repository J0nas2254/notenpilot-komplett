import tonejsMidi from '@tonejs/midi'
const { Midi } = tonejsMidi
import fs from 'fs'
const midi = new Midi()
midi.header.setTempo(100)
const t = midi.addTrack(); t.name = 'Test RH'
const scale = [60, 62, 64, 65, 67, 69, 71, 72]
scale.forEach((m, i) => t.addNote({ midi: m, time: i * 0.5, duration: 0.45, velocity: 0.8 }))
;[48, 52, 55].forEach((m, i) => t.addNote({ midi: m, time: 0, duration: 3.5, velocity: 0.6 }))
fs.writeFileSync('/tmp/test-fixture.mid', Buffer.from(midi.toArray()))
console.log('fixture geschrieben')
