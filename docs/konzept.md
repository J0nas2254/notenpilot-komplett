# Notenpilot — Konzept & Architektur

**Von einer Musikdatei zu Klaviernoten und MIDI — mit KI, direkt im Browser.**
Stand: 28. November 2026 · Version 0.9 · Autor: Konzept + Prototyp (Arena Agent Mode)

---

## 1. Executive Summary

Notenpilot soll aus einem Spotify-Song oder einer beliebigen Musikdatei
(MP3, WAV, FLAC, …) eine **Klavierpartitur** und eine **MIDI-Datei** erzeugen.

**Kernaussagen vorab:**

1. **Technisch ist das Projekt lösbar** – mit einer wichtigen Ausnahme:
   Ein Spotify-Link liefert **kein Audio**. Spotify schützt Streams per DRM;
   die Web-API gibt nur Metadaten (Titel, Künstler, Cover) heraus. Der Upload
   einer eigenen/lizenzierten Audiodatei (oder ein YouTube-Link über einen
   optionalen Backend-Dienst) ist der realistische Eingangsweg.
2. **Die Transkription ist immer KI** (Deep Learning), nicht klassische
   Algorithmik. Die Umgebung drumherum (Tempo, Tonart, Quantisierung,
   Notensatz) ist klassisch algorithmisch/regelbasiert.
3. **Ein Prototyp existiert bereits und läuft** (siehe Anhang A):
   eine installierbare PWA, die Audio komplett lokal im Browser transkribiert
   (Spotify Basic Pitch, ~1-MB-Modell), ein Zweisystem-Klaviernotenblatt
   rendert, MIDI herunterlädt und offline funktioniert – ohne Server,
   ohne Upload, ohne laufende Kosten.
4. **Volle Qualität** (volle Band-Mixe → sauberes Zweihand-Klavierarrangement)
   erfordert einen optionalen Backend-Service mit Stem-Separation (Demucs)
   und Piano-Transkription (Transkun). Beides ist erprobt Open Source.

---

## 2. Zielbild & Produktvision

| | |
|---|---|
| **Zielgruppe** | Klavieranfänger:innen & Hobbymusiker:innen, die „ihren" Song als Klaviernoten haben wollen; Lehrer:innen; Arrangeure |
| **Plattform** | Progressive Web App (iOS/Android/Desktop), installierbar, offline-fähig |
| **Kernversprechen** | „Link/Datei rein → spielbare Klaviernoten + MIDI raus, in Minuten" |
| **Abgrenzung** | Kein Notensatz-Editor wie MuseScore; kein DAW; keine Song-Fremdnutzung |
| **Erfolgskriterien** | Solo-Klavieraufnahmen: F1 ≥ 80 % der Notenevents korrekt (Basic-Pitch-Niveau); MIDI-Export fehlerfrei; Notenblatt ohne manuelle Eingriffe lesbar; 100 % clientseitige Verarbeitung als datenschutzfreundlicher Standardfall |

---

## 3. Machbarkeits-Analyse (Baustein für Baustein)

### 3.1 Spotify-Link → Audio: ❌ nicht direkt möglich

- Die Spotify Web API liefert **Metadaten** (Suche, Titel, Artwork, ISRC,
  Popularität) und steuert den Player – aber **kein Audio-Signal** und keinen
  Download. Streams sind DRM-verschlüsselt; Clients dürfen sie nicht
  aufzeichnen oder weiterreichen (Spotify ToS § III, Developer ToS).
- Was seriös geht:
  1. **oEmbed-Endpoint** (`open.spotify.com/oembed?url=…`, ohne API-Key,
     CORS-offen): Titel, Autor, Cover → zeigt die App zur Song-Erkennung an.
     *(Im Prototyp umgesetzt)*
  2. **Upload eigener Dateien**: Nutzer meldet, dass er die Aufnahme legal
     besitzt (eigener Song, CC0/CC-BY, Lizenz, CD-Rip der Privatkopie).
  3. **YouTube-Ingest** über Backend (yt-dlp): technisch üblich, rechtlich
     Grauzone (siehe § 8 Recht).
  4. **Spotify Web Playback SDK**: spielt DRM-Audio nur in Spotify-Clients ab,
     exportierbar ist nichts. Ungeeignet.
- Konsequenz fürs Produkt: Spotify-Link = Erkennungs-/Komfort-Feature,
  nicht der eigentliche Audio-Kanal. Das muss die UI ehrlich kommunizieren.

### 3.2 Audio → Noten (KI): ✅ gelöst

| Modell | Größe | Lizenz | Laufzeit | Qualität | Einsatz |
|---|---|---|---|---|---|
| **Basic Pitch** (Spotify) | ~1 MB | Apache-2.0 | Browser (TF.js/WASM/WebGL) **oder** Python CPU | gut (polyphon, inkl. Pitch Bend); Standard für Prototypen | **MVP / Client-PWA** |
| **Transkun** | ~30 MB | MIT | Python (GPU optional) | sehr gut für **Klavier** (spezialisiert) | Backend v1 |
| **MT3 / YourMT3** | ~100+ MB | Apache-2.0/MIT | Python, GPU erwünscht | sehr gut, Multitrack | Backend v1/v2 |
| **Onsets & Frames** (Google Magenta) | ~50 MB | Apache-2.0 | Python | gut, Referenz-Baseline | Backend optional |

Klassische DSP-Ansätze (Autokorrelation, FFT, Spectral Peaks) scheitern an
polyphonem Klavier mit Pedal und Obertönen – als „Algorithmus-Lösung"
**nicht** sinnvoll. Die KI ist hier der Kern, keine Verzierung.

### 3.3 Mix → Klavier (Stem-Separation): ✅ gelöst, serverseitig

- **Demucs** (Meta, MIT): trennt Vocals/Drums/Bass/Other;
  `htdemucs_ft` als Qualitätsstandard. Danach Basic Pitch/Transkun nur auf
  den Piano-relevanten Stems (bzw. Summe ohne Drums für „Song → Klavier").
- Läuft auf CPU (~5–20× realtime); GPU-Hosting optional ab v1.

### 3.4 Noten → sichtbare Partitur: ✅ gelöst

- **abcjs** (MIT): ABC-Notation → SVG im Browser, offline, leichtgewichtig.
  *(Im Prototyp umgesetzt, inkl. Zweisystem-Darstellung RH/LH)*
- **Verovio** (LGPL): MusicXML/MEI → professioneller Druck (MusicXML-Pfad
  für v1 geplant).
- **LilyPond** (GPL): schönster Engraver, serverseitig; PDF für v1.
- ABC/MusicXML-**Generierung** aus MIDI ist regelbasiert: Quantisierung,
  Balkenlogik, Handzuordnung (Split bei c′ ≈ MIDI 60), Taktaufteilung,
  Haltebögen über Taktstriche – alles deterministische Algorithmik
  *(im Prototyp implementiert, siehe Anhang A)*.

### 3.5 MIDI-Erzeugung & -Verarbeitung: ✅ gelöst

- Export: SMF Type 1, Tempo-Map, RH/LH-Kanäle ← im Prototyp via
  `@tonejs/midi` *(umgesetzt)*.
- Import: bestehende MIDI-Dateien direkt in Partitur wandeln *(umgesetzt)*.
- Quantisierung frei wählbar (1/8, 1/16); Triolen/Dotted-Rhythms ab v1.

### 3.6 PWA-Verteilung: ✅ gelöst

- Manifest + Service Worker (offline app shell + Modell-Cache) *(umgesetzt)*.
- Installierbar via `beforeinstallprompt` *(umgesetzt)*.
- Hosting: statische Files → Cloudflare Pages / Netlify / GitHub Pages,
  0 €/Monat. Domain optional (~10–15 €/Jahr).

---

## 4. Algorithmus oder KI? — Die ehrliche Einordnung

| Pipeline-Stufe | Technik | Kategorie |
|---|---|---|
| Decode/Resample (22,05 kHz Mono) | Web Audio / OfflineAudioContext | Algorithmus |
| Stem-Separation (Klavier isolieren) | Demucs (Hybrid-Transformer) | **KI** |
| Audio → Noten | Basic Pitch (CNN) / Transkun (Transformer) | **KI** |
| Tempo-Schätzung | Energie-Onset + Autokorrelation (Interner Code) | Algorithmus |
| Tonart-Schätzung | Krumhansl–Schmuckler, 24 Korrelationen | Algorithmus |
| Quantisierung & Raster | Rundung auf 1/8- oder 1/16-Grid | Algorithmus |
| Handverteilung (RH/LH) | Pitch-Split bei c′ (Heuristik) | Algorithmus (v2: gelernt) |
| Notensatz / Balken / Haltebögen | Regelbasiert (ABC/MusicXML) | Algorithmus |
| Rendering | abcjs / Verovio / LilyPond | Bibliothek |

**Design-Prinzip:** KI nur dort, wo sie unersetzlich ist
(Perzeption: „welche Note klingt wann?"), Algorithmik überall sonst
(Determinismus, Debuggbarkeit, kein API-Zwang). Jede KI-Stufe ist
substituierbar (Basic Pitch ↔ Transkun), jede Algorithmus-Stufe unit-testbar.

---

## 5. Lokal vs. API — Entscheidungsoptionen

### Option A: 100 % clientseitig (PWA, Stand jetzt)

| Pro | Kontra |
|---|---|
| Kein Server, 0 € Betrieb, ∞ Skalierung | Kein Demucs im Browser (zu schwer) |
| Offline, maximale Privatsphäre | Qualität bei vollen Band-Mixen begrenzt |
| Song verlässt nie das Gerät (DSGVO-easy) | Kein YouTube-Ingest, kein PDF-Engraver |
| Sofort live; Basic Pitch bewährt | Inferenz dauert je nach Gerät 5–60 s |

### Option B: Client + optionales Backend (Python, Docker) — **empfohlen für v1**

| Pro | Kontra |
|---|---|
| Demucs + Transkun → Studio-Qualität | Hosting-Kosten (VPS 8–25 €/Mon. oder
serverless-GPU), Betrieb, Monitoring |
| Two-Hand-Arrangement & MusicXML/LilyPond-PDF | Uploads → DSGVO-Pflichten, Löschkonzept |
| YouTube/Direct-Link-Ingest (yt-dlp,
rechtlich abklären) | Latenz, Queue, Rate-Limiting nötig |
| PWA bleibt als Offline-Fallback | Mehraufwand: Auth?, Jobs, Storage |

### Option C: Externe Transkriptions-APIs

- **Klangio** (auch iOS/Android/API), **Songscription**, **Piano2Notes**,
  **AnthemScore** (Software statt API), **MuScriptor** (Desktop/Web,
  Open-Source-Desktop), **Muse** (Open Source, Desktop).
- Pro: schnellster Weg zum „fertigen" Feature; gute Qualität; minimaler Code.
- Kontra: laufende Kosten pro Transkription (meist Credit-Modell),
  Audio beim Anbieter (Datenschutz), Abhängigkeit, schwerer zu
  differenzieren, Konditionen jederzeit änderbar.
- Fazit: als **Fallback-Backend für Beta** denkbar, nicht als Kern.

**Entscheidung:** A als kostenloser Standard (schon live), B als
Qualitäts-Booster (v1), C nur als Überbrückung in der Beta. Hybrid:
Nutzer wählt „Schnell (lokal)" vs. „Studio (Server)".

---

## 6. Zielarchitektur (v1, Hybrid)

```
┌────────────────────────── PWA (Browser) ──────────────────────────┐
│  Upload/Drop · Mikrofon · MIDI-Import · Spotify-oEmbed (Titel)     │
│        │                                                           │
│   Decode → OfflineAudioContext (22,05 kHz mono)                     │
│        │                                                           │
│   ┌────┴───────────────┐   lokal: Basic Pitch (TF.js, ~1 MB)       │
│   │ Modus wählen        │   server: sendet Audio an Backend          │
│   └────┬───────────────┘                                          │
│        │ notes[] {midi, start, dur, amp}                           │
│   Tempo (Autocorr) · Tonart (K-S) · Quantisierung (Grid)           │
│        │                                                           │
│   Handsplit (≥c′ → RH) · ABC/MusicXML-Generator · abcjs/Verovio    │
│        │                                                           │
│   Piano-Roll (Canvas) · Web-Audio-Playback · MIDI-SMF-Download     │
│   Notenblatt (SVG) · Drucken/PDF (Browser) · Service Worker/PWA    │
└────────┬───────────────────────────────────────────────────────────┘
         │ HTTPS (optional, nur bei „Studio"-Modus)
┌────────▼──────────────── Backend (Docker, Python 3.12) ────────────┐
│  FastAPI · Job-Queue (Redis/RQ oder SQS) · PostgreSQL (Metadaten)  │
│  Ingest:  Datei | YouTube (yt-dlp) | Spotify-Metadaten             │
│  Stage 1: Demucs (htdemucs_ft) → Klavier-/Begleit-Stems           │
│  Stage 2: Transkun (oder Basic Pitch Fallback CPU) → Noten-Events │
│  Stage 3: Beat-Tracking (librosa) · Key-Detect · Tempo-Map         │
│  Stage 4: Two-Hand-Arrangement (Heuristik à la oh-sheet /          │
│           RL-Engraver optional) · Quantisierung · Fingering (v2)    │
│  Stage 5: MusicXML (music21) → LilyPond → PDF-Engraving            │
│  Storage: S3/MinIO, TTL 24 h · DSGVO: Auftragsverarb., Löschjobs    │
└─────────────────────────────────────────────────────────────────────┘
```

**Datenfluss lokal (MVP):** alles im Browser, kein einziger Netzwerk-Call
ausgenommen Modell-Cache beim ersten Load und (optional) oEmbed.
**Datenfluss Studio:** Audio fließt verschlüsselt zum Backend, Ergebnis
(Noten/PDF) zurück zum Browser; Server speichert nichts dauerhaft.

---

## 7. Funktionsumfang & Roadmap

| Stufe | Inhalt | Aufwand (netto) | Status |
|---|---|---|---|
| **v0.9 MVP** | PWA: Upload, Mikrofon, MIDI-Import, Basic Pitch lokal, Piano-Roll, Zweisystem-Notenblatt (abcjs), MIDI-Download, ABC-Export, Druck/PDF, Spotify-oEmbed, Demo-Song, Offline | **~8–10 Tage** (im Prototyp umgesetzt) | ✅ Prototyp |
| **v1.0** | Backend: FastAPI + Demucs + Transkun; YouTube-Ingest (nach Rechtsprüfung); MusicXML + Verovio; LilyPond-PDF; Akkord-Symbolanalyse; Auto-Quantisierung mit Beat-Tracking | ~15–20 Tage | geplant |
| **v1.5** | Two-Hand-Arrangement mit Fingering-Schätzung; vereinfachte Fassung für Anfänger (Reduktion auf 3–4 Stimmen); Transposition; Griff-Optimierung; MIDI-Fidelity-Report | ~10–15 Tage | geplant |
| **v2.0** | Fine-tuned Transkriptionsmodell auf proprietären Daten; Lied-Bekanntheitsgrad („Dieses Arrangement ist in C-Dur, 8-taktig"); Benutzerkonten, Bibliothek, Teilen; iOS/Android-Stores (Capacitor) | ~30+ Tage | Vision |

Aufwandsschätzung = Netto-Entwicklungszeit erfahrene:r Entwickler:in,
zzgl. Review, Tests, Rechtsprüfung, Store-Assets.

---

## 8. Recht & Datenschutz (Deutschland/EU)

**Urheberrecht**
- Transkription eines Songs = Vervielfältigung des Werks (§ 16 UrhG).
  Zulässig: private Nutzung (§ 53 UrhG, Privatkopie) mit Einschränkungen;
  **nicht** zulässig: Veröffentlichung/Weitergabe der generierten Noten
  geschützter Werke; bei CC0/PD (Bach, Beethoven, Mozart, …) kein Problem.
- Produktempfehlung: Quellen-/Lizenzwahl im Upload-Flow erzwingen
  (Checkbox „Ich habe die Rechte an dieser Aufnahme"), Hinweis prominenter
  platzieren, ggf. bekannte direkte Spotify-Downloads kategorisch nicht
  unterstützen.

**yt-dlp / YouTube-Ingest**
- yt-dlp selbst ist legal; das Herunterladen urheberrechtlich geschützter
  Videos ohne Erlaubnis verletzt i. d. R. YouTubes ToS und ggf. Urheberrecht.
  Grauzone für rein private Nutzung; für ein veröffentlichtes Produkt:
  **nur mit Rechtsanwalt klären** oder Feature geo-/accounts-gebunden
  deaktivierbar machen. Alternative: nur lizenzfreie Kataloge (Free Music
  Archive, Jamendo, eigene Uploads).

**Spotify**
- oEmbed-Metadaten: ok. Audio-Extraktion: nein. Web API ToS verbietet
  Caching/Bezug von Audio zu anderen Zwecken. Keine Umgehung implementieren.

**DSGVO**
- Lokalmodus: kein Upload, kein Personenbezug, kein Auftragsverarbeiter-
  Verhältnis nötig. Service Worker cached nur eigene Assets.
- Studiomodus: Audio = Daten des Nutzers → Datenschutzerklärung, AVV mit
  Hosting-Provider, Löschfristen (z. B. TTL 24 h), E2E-TLS, Logs ohne
  Inhaltsdaten, EU-Region für Server.

**Lizenzen der Bausteine**
- Basic Pitch Apache-2.0 ✅ kommerziell ok (NOTICE beibehalten).
- abcjs MIT ✅ · @tonejs/midi MIT ✅ · TensorFlow.js Apache-2.0 ✅.
- Demucs MIT ✅ · Transkun MIT ✅ · music21 BSD ✅ · Verovio LGPL
  (dynamisch linken) · LilyPond GPL (nur Server, nicht weitergeben → ok
  bei SaaS; sonst MusicXML-Pfad wählen).

---

## 9. Qualität & Grenzen — ehrliche Erwartungen

| Szenario | Erwartung |
|---|---|
| Solo-Klavier sauber eingespielt | Sehr gut: ≥ 80–90 % Notenereignisse korrekt (Basic Pitch) |
| Klavier + Pedal, dicke Akkorde | Gut; Bass/Mittelstimmen fehleranfällig; Nachbearbeitung empfohlen |
| Voller Band-Mix ohne Separation | Schlecht–mittel; Demucs-Stem zuerst → mittel–gut |
| Gesang + Piano | Melodie ok, Piano ok nach Separation; Gesang→Text ist anderes Feld |
| Tempo rubato / kein Schlagzeug | Beat-Tracking unsicher → BPM manuell setzen (UI vorhanden) |
| Mikrofon-Aufnahme, Hall, Smartphone | Brauchbar bis gut; 22,05 kHz Mono + Noise-Gate hilft |
| Noten eines 4-Minuten-Popsongs automatisch | **Lesbarkeit braucht Geschicklichkeitsstufe: „Vereinfacht" aktivieren** (Stimmenreduktion), sonst Wand aus 16tel-Gruppen |

**Grenzen des Basic-Pitch-Modells:** 88-Key-Piano, keine Instrumenten-
Identifikation, gelegentliche Oktav-Fehler (Obertöne), keine Artikulation/
Pedalmarkierung. Transkun schlägt Basic Pitch auf Klavier konsistent;
deshalb Backend-Pfad für Piano-Spezialfälle.

**UX-Prinzipien:** immer „Ergebnis vor Magie" — sofort Piano-Roll zeigen,
BPM/Tonart/Quantisierung live nachjustierbar, Undo/Reset, MIDI immer
vollständig, Notenblatt ggf. auf 64 Takte begrenzt mit klarer Meldung.

---

## 10. Wettbewerb & Referenz-Projekte

| Projekt/Dienst | Typ | Relevanz |
|---|---|---|
| **oh-sheet** (GitHub, MIT, 2026) | Open Source: YouTube → Klavier-PDF; Basic Pitch + Demucs + Two-Hand-Arrangement + RL-Engraver; FastAPI + Flutter | Direkter Proof-of-Concept für genau diese Pipeline; Referenzarchitektur! |
| **audiotomidi.github.io** / partfit3d-Artikel (2026) | Client-seitige Basic-Pitch-Demo im Browser | Beweis, dass der Browser-Pfad funktioniert |
| **Klangio / Songscription / Piano2Notes / AnthemScore** | Kommerzielle Web-/App-/Desktop-Dienste (teilw. API) | Marktvalidierung, Feature-Benchmark, Preisanker |
| **Muse** (Open Source Desktop), **MuScriptor** (FOSS) | Desktop-Transkription | Wettbewerber mit gleichem Versprechen, offline |
| **MuScriptor / YourMT3** | Forschung/Modelle | Modell-Upgrade-Pfad |

Quelle u. a.: github.com/topics/music-transcription (Stand 2026-11),
thegeeksclub.com (2026-10), DEV Community (2026-09/10).

**Ableitung:** Das Konzept ist keine Luftschloss-Produktidee — alle harten
Stufen sind OSS-gelöst. Die Differenzierung liegt in **UX, Legalität
(lokal-first), Pricing (0 €) und unterirdischer Latenz** – nicht im Modell.

---

## 11. Kosten- & Betriebsrechnung

| Posten | MVP (jetzt) | v1 Studio-Modus |
|---|---|---|
| Hosting PWA | 0 € (Cloudflare Pages/GitHub Pages) | 0 € (gleiche PWA) |
| Domain | 10–15 €/Jahr (optional) | 10–15 €/Jahr |
| Backend | — | VPS 4 vCPU/8 GB: 8–16 €/Mon. (Hetzner) **oder** Cloud-Run/Functions mit Scale-to-Zero + GPU-Optional (~0,02–0,05 €/Transkript) |
| Storage | — | S3/MinIO, TTL 24 h → ~1 €/Mon. |
| GPU (optional) | — | nur für Transkun-Speed; 0,3–0,6 €/h Spot |
| E-Mail/Monitoring | 0 € | ~5 €/Mon. (UptimeRobot + Logtail-Free) |
| **Gesamt** | **≈ 0–15 €/Jahr** | **≈ 15–30 €/Mon. + variable GPU** |

Kostenlos skaliert der lokale Modus unendlich; der Servermodus kostet pro
Aktive Nutzer wenige Cent – als Freemium (z. B. 5 Studio-Transkripte/Monat
gratis, danach 4,99 €/Mon. oder Credits) auskömmlich, ohne Paywall fürs
MVP-Versprechen.

---

## 12. Risiken & Gegenmaßnahmen

| Risiko | Wahrscheinlichkeit | Impact | Gegenmaßnahme |
|---|---|---|---|
| Ergebnis enttäuscht bei „beliebigem Song" | hoch | hoch | Feature-Erwartung UI-seitig managen; Stufen-Presets (Solo/Mix); Studio-Modus; Beispiel-Songs zeigen |
| Urheberrechts-Abmahnung durch Nutzer | mittel | hoch | Rechteklausel im Upload, kein aktiver Download-Button für Streaming-Dienste, Impressum/AGB, Rechtsberatung |
| Spotify ändert oEmbed/ToS | niedrig–mittel | niedrig | Feature optional, Graceful-Degradation ohne oEmbed (nur URL-Parsing/Hinweistext) |
| Basic-Pitch-Modell in Browser inkompatibel (Safari alt) | mittel | mittel | Fallback: WASM-Backend; Hinweis „empfohlen: Chrome/Edge/Firefox, aktuelles Safari" |
| Inferenz zu langsam auf Low-End-Geräten | mittel | mittel | Fortschrittsanzeige + Abbrechen; kürzerer Demo-Clip; Studio-Modus als Ausweg |
| Demucs/Transkun-Qualitätsdrift bei exotischen Genres | hoch | mittel | Modell-Updates entkoppelt deploybar; Nutzerfeedback-Loop („Note falsch?" → Klick meldet Korrektur, v2) |
| Notenblatt unlesbar bei langen Stücken | mittel | mittel | Takt-Limit + „Vereinfacht"-Modus; Hinweis statt Schweigen (implementiert) |

---

## 13. Validierungsplan (vor großem Investment)

1. **Landing Page mit Warteliste + eingebetteter MVP-PWA** (dieses Repo).
2. 50–100 Testsessions (Freunde, Klavierlehrer, Reddit r/piano,
   r/synthesizers, Discord-Communities); Tracking nur mit Consent
   (Plausible/Umami, selbst gehostet).
3. Metriken: Aktivierungsrate (Datei gewählt → Ergebnis gesehen),
   NPS, Qualitätsscore pro Upload (1–5), Crash-Rate.
4. Entscheidung nach 4–6 Wochen: weiter Richtung v1-Backend oder
   Fokus reine PWA + Premium-Features.

---

## 14. Offene Fragen / Entscheidungen für den Inhaber

1. **Monetarisierung**: komplett frei vs. Freemium Studio-Modus?
2. **YouTube-Ingest**: überhaupt anbieten? (Rechtsprüfung nötig)
3. **Zielplattform Store**: PWA reicht oder Capacitor-iOS/Android?
4. **Audience**: Anfänger (vereinfachte Noten) vs. Fortgeschrittene
   (originale Dichte)?
5. **Name/Branding**: „Notenpilot" ok? (Domain-Check ausstehend)

---

## Anhang A — Was bereits existiert (v0.9 Prototyp)

**Repo:** `/home/user/notenpilot` · **Live-Preview:** Port 4173 (Workspace-Preview)

- ✅ Reine Client-PWA, offline nach Erstladen (Service Worker +
  Modell-Cache ~1 MB)
- ✅ Eingang: Datei-Dropzone (MP3/WAV/FLAC/OGG/M4A/AAC/WebM), Mikrofon,
  MIDI-Upload (direkt → Notenblatt), **Demo-Song** (Bach, Präludium C-Dur
  BWV 846 – Kimiko Ishizaka, CC BY 3.0, 30-s-Ausschnitt einer echten Klavieraufnahme)
- ✅ KI: Spotify **Basic Pitch** via TensorFlow.js **im Browser**,
  Onset-/Frame-Thresholds & Min-Notenlänge einstellbar; Progress + Abbrechen
- ✅ Algorithmik: Tempo-Autokorrelation (erkannt: 99 BPM auf 100-BPM-Demo ✓),
  Krumhansl–Schmuckler-Tonarterkennung mit Melodie-Gewichtung
  (erkannt: C-Dur ✓), Quantisierung 1/8 oder 1/16, Handsplit bei c′,
  Haltebögen über Taktstriche (Taktgrenzen-sicher)
- ✅ Ausgabe: ABC-Notenblatt (Zweisystem RH/LH, abcjs), Piano-Roll (Canvas),
  Web-Audio-Playback (Klaviertimbre, Click-to-Seek), **MIDI (.mid) Download**,
  ABC-Datei, **Drucken/PDF** (Browser-Druckdialog, Print-CSS: nur Notenblatt)
- ✅ Spotify-Link → oEmbed-Metadaten (Titel/Cover/Artist), mit ehrlicher
  Kommunikation der Audio-Einschränkung
- ✅ PWA: Manifest, Icons (192/512/1024 maskable), Install-Prompt
- ✅ Nachbearbeitung v0.10: Filter leiser/kurzer KI-Fehltreffer,
  optionale Tonart-Korrektur (Noten ins Skalenraster), Melodie-gewichtete
  Tonarterkennung (C-Dur ✓), Partitur-Umbruch in Systeme (abcjs wrap)
- ✅ Demo-Song: echte Aufnahme (Bach, Präludium C-Dur BWV 846 – Kimiko
  Ishizaka, CC BY 3.0, 30-s-Ausschnitt, `public/demo/bach-bwv846-30s.wav`)
- ✅ E2E-Test (Playwright): Demo → Transkription → Partitur in **72 s**
  (Headless CPU; WebGL deutlich schneller), **150 Noten erkannt**,
  144 RH / 6 LH, C-Dur 94 %, 76 BPM, **MIDI-Download SMF-valide**
  (Header „MThd“, 150 Noten, 2 Tracks), Notenblatt in **4 Systeme**
  umgebrochen, Spotify-`intl-de`-Links geparst, **keine Konsolenfehler**,
  Screenshots in `e2e/`
- ✅ Build: `npm run build` → statische Dateien, `vite preview` 0.0.0.0:4173

**Noch nicht im Prototyp (bewusst):** Stem-Separation, Transkun,
YouTube/Spotify-Audio, MusicXML/LilyPond-PDF, Akkordanalyse,
Zweihand-Fingering, Konten/Sync, Store-Builds, Metrics.

**Kommandos**

```bash
npm install          # Abhängigkeiten
npm run dev          # Entwicklung (Vite, HMR)
npm run build        # Produktions-Build → dist/
npm run preview      # Preview auf 0.0.0.0:4173
node scripts/smoke-basicpitch.mjs   # KI-Inferenz-Test in Node
node scripts/e2e.mjs                # Playwright End-to-End
```

---

## Quellen (Auswahl, Stand 2026-11-28)

- Spotify Basic Pitch: github.com/spotify/basic-pitch (Apache-2.0)
- running-basic-pitch-in-the-browser (DEV), audiotomidi.github.io (GitHub)
- oh-sheet: github.com/Oh-Sheet-Team/oh-sheet (MIT, YouTube→Klavier-PDF)
- GitHub Topics music-transcription; thegeeksclub.com „Best AI
  Audio-to-MIDI 2026" (Klangio, Songscription, MuScriptor, Piano2Notes, …)
- abcjs: abcjs.net (MIT) · Verovio: verovio.org (LGPL) · LilyPond: lilypond.org
- Demucs: github.com/facebookresearch/demucs (MIT) · Transkun:
  github.com/Yumatori/transkun (MIT) · music21: web.mit.edu/music21 (BSD)

*Dieses Dokument ist ein lebender Entwurf — Zahlen (Benchmarks, Preise,
API-Limits) vor kommerziellen Entscheidungen verifizieren.*
