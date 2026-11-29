# Notenpilot 🎹

**Aus einem Song werden spielbare Klaviernoten & MIDI — mit KI, direkt im Browser.**

Notenpilot ist eine installierbare Progressive Web App (PWA): Audio-Datei oder
Mikrofon-Aufnahme rein → KI transkribiert polyphon → Zweisystem-Klaviernoten,
Piano-Roll und MIDI-Datei raus. Die Transkription (Spotify **Basic Pitch**)
läuft per TensorFlow.js **komplett lokal auf dem Gerät** – kein Upload,
kein Server, offline-fähig.

## Live-Preview im Workspace

Der Preview-Server läuft auf **Port 4173** (siehe Vorschau-Panel).

## Schnellstart

```bash
npm install       # Abhängigkeiten (Basic Pitch, abcjs, @tonejs/midi, Vite)
npm run dev       # Entwicklungsserver
npm run build     # Produktions-Build nach dist/
npm run preview   # Preview auf 0.0.0.0:4173
```

## Was die App kann (v0.9)

- **Eingang:** Drag & Drop / Datei-Auswahl (MP3, WAV, FLAC, OGG, M4A, AAC, WebM),
  Mikrofon-Aufnahme, **MIDI-Upload** (direkt ins Notenblatt), Demo-Song
  (Bach, Präludium C-Dur BWV 846 – Kimiko Ishizaka, CC BY 3.0, 30-s-Ausschnitt)
- **KI:** Basic Pitch im Browser (~1-MB-Modell, im Repo unter
  `public/models/basic-pitch/`), einstellbare Schwellwerte
- **Algorithmik:** Tempo-Autokorrelation, Tonarterkennung
  (Krumhansl–Schmuckler, melodiegewichtet), Quantisierung 1/8–1/16,
  Handsplit bei c′, Haltebögen über Taktstriche
- **Ausgabe:** ABC-Notenblatt (abcjs, Zweisystem RH/LH), Piano-Roll
  (Canvas, klickbare Abspielposition), Web-Audio-Synthesizer-Playback,
  **MIDI-Download**, ABC-Export, Drucken/PDF via Print-CSS
- **Spotify:** Link → oEmbed-Metadaten (Titel/Cover). Audio ist von Spotify
  nicht freigegeben – Upload der legalen Datei ist der Weg (siehe Konzept).
- **PWA:** Manifest, Service Worker (offline), Install-Button

## Tests

```bash
node scripts/smoke-basicpitch.mjs   # KI-Inferenz in Node (~45 s CPU)
node scripts/e2e.mjs                # Playwright End-to-End (Demo → Partitur → MIDI-Validierung)
node scripts/e2e-audio.mjs          # Audio-Probe: MIDI→Partitur, Klick auf „Abspielen“, Web-Audio-Graph-Check
```

E2E-Ergebnis v0.10 (Bach BWV 846, 30-s-Demo): 150 Noten erkannt, C-Dur (auto, 94 %), 76 BPM, Partitur auf 4 Systeme umgebrochen, MIDI-Download SMF-valide (150 Noten, 2 Tracks), Spotify intl-de-Links OK, keine Konsolenfehler.

## Projektstruktur

```
notenpilot/
├─ index.html                 # App-Shell (3 Schritte: Quelle → Feintuning → Ergebnis)
├─ public/
│  ├─ manifest.webmanifest    # PWA-Manifest
│  ├─ service-worker.js       # Offline-Cache (App-Shell + KI-Modell)
│  ├─ icons/                  # 192 / 512 / 1024 (maskable)
│  └─ models/basic-pitch/     # KI-Modell (~1 MB, Apache-2.0)
├─ src/
│  ├─ main.js                 # UI-Glue, Pipeline, Downloads, PWA
│  ├─ transcribe.js           # Basic-Pitch-Wrapper (TensorFlow.js)
│  ├─ abc.js                  # Quantisierung, Tonarterkennung, ABC-Generierung (pure)
│  ├─ tempo.js                # BPM-Autokorrelation (pure)
│  ├─ midi.js                 # MIDI export/import (@tonejs/midi)
│  ├─ audio.js                # Decode + Resample auf 22,05 kHz Mono
│  ├─ pianoroll.js            # Canvas-Piano-Roll
│  ├─ playback.js             # Web-Audio-Klaviersynth
│  └─ style.css               # Dark/Gold-Design, Print-CSS
├─ scripts/                   # smoke-basicpitch.mjs, e2e.mjs
├─ e2e/                       # Playwright-Screenshots
└─ docs/konzept.md            # Konzept, Architektur, Roadmap, Recht & Kosten
```

## Hosting / Live schalten

Siehe **[DEPLOY.md](DEPLOY.md)** – CLI-Weg (empfohlen), Arena-Vercel-Connector
(Token braucht Schreibrechte), GitHub Pages/Netlify. Aktueller Workspace-Preview:
Port 4173 (öffentlich über die e2b-Vorschau-URL, solange sandbox läuft).

## Wichtige Grenzen (ehrlich)

- **Spotify-Audio gibt es nicht frei** – nur oEmbed-Metadaten. Nutze eigene
  oder lizenzierte Aufnahmen. Sheet-Export fremder Werke nur zum Eigengebrauch.
- Basic Pitch transkribiert; beim **vollen Band-Mix** hilft nur Stem-Separation
  (Demucs) – das ist Stufe v1.0 mit Backend (siehe `docs/konzept.md`).
- Automatische Notation ist **ein Entwurf**, kein Verlagsfinale: Controller
  wie BPM, Tonart, Quantisierung, Max-Takte sind bewusst steuerbar.

## Lizenzen

Basic Pitch (Apache-2.0), TensorFlow.js (Apache-2.0), abcjs (MIT),
@tonejs/midi (MIT), Vite (MIT). Eigene App-Assets: frei für Lern-/
Prototyp-Zwecke; Demo-Audio: Kimiko Ishizaka – Bach, Präludium C-Dur BWV 846 (CC BY 3.0, welltemperedclavier.org, 30-s-Ausschnitt).
KI-Hinweis: Das Fallback-Demo (wenn das Audio-Asset offline nicht ladbar ist) ist eine synthetisierte Melodie.

**`docs/konzept.md`** enthält die vollständige Machbarkeits-Analyse,
Tech-Stack-Entscheidung (Algorithmus vs. KI, lokal vs. API), Architektur,
Roadmap, Recht & Kosten sowie die Wettbewerbsanalyse.
