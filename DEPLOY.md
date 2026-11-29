# Deployment – Notenpilot online stellen

Stand: v0.10 · Status November 2026

Die App ist eine **statische PWA**: `dist/` nach `npm run build` besteht nur aus
HTML/CSS/JS + Modell + Assets. Jede statische Hosting-Plattform kann sie ausliefern.

## Getestet & blockiert (ehrlicher Stand)

- **Arena-Vercel-Connector:** Token ist beschränkt – `create_project` und
  Deployments wurden mit *„Access denied / token may lack required permissions"*
  abgelehnt. Voraussetzung für den Connector-Weg: Token mit **Schreibrechten für
  Projekte & Deployments** im richtigen Scope (persönlich oder Team) verbindest.
- **GitHub-Connector:** auf Arena nicht verfügbar.
- **Sandbox:** kein `vercel`/`gh`-CLI, kein Repo, keine Zugangsdaten.

## Weg 0 – GitHub Pages (automatisch bei jedem Push)

Dieses Repo enthält `.github/workflows/deploy-pages.yml`: jeder Push auf `main`
baut die App (Node 20, `npm ci && npm run build`) und veröffentlicht `dist/` auf
GitHub Pages.

1. `dist/` ist in `.gitignore` – muss **nicht** gepusht werden.
2. Repo-Settings → **Pages → Source: GitHub Actions** wählen (einmalig).
3. Branch-Protection/Secrets nötig: keine – alles statisch.
4. URL: `https://<user>.github.io/<repo>/` (wegen `base: './'` funktioniert der Unterpfad).

## Weg A – Vercel CLI (empfohlen, 2 Minuten, voller Zugriff)

```bash
cd notenpilot
npm run build
npm i -g vercel
vercel deploy --prod        # beim ersten Mal Projektname & Scope wählen
```

Ergibt eine feste URL `https://<projekt>.vercel.app`. Die PWA braucht keine
Backend-Env-Variablen. Service Worker & Modell-Cache funktionieren ab dem
ersten Besuch (HTTPS ist bei Vercel inklusive).

## Weg B – Vercel Connector (Arena)

1. Token mit Schreibrechten (Projects + Deployments) + passendem Team-Scope
   im Connector verbinden (nicht nur Lesen).
2. Deploy-Flow: statisches `dist/` ODER aus Git-Repo via `git_source`
   (`{"type": "github", "ref": "main", "repoId": "<id>"}`).

Hinweis: Binary-Assets (Modell `.bin`, `.wav`, Icons) lassen sich **nicht
zuverlässig inline** durch einen Tool-Call transportieren; immer Git-basiert
oder CLI deployen.

## Weg C – GitHub Pages / Netlify / Cloudflare Pages

`dist/` in ein Repo, Pages aktivieren. Wichtig:

- Build-Output-Verzeichnis = `dist`, kein Build-Schritt nötig (oder direkt
  `npm run build` mit Node-20-Image).
- `base: './'` ist in `vite.config.js` gesetzt → funktioniert auch unter
  Unterpfaden (`user.github.io/repo/`).

## Grenzen der veröffentlichten Version

- Spotify-Audio: nicht freigegeben (oEmbed-Metadaten only) – bleibt so.
- Transkriptions-Qualität: Basic Pitch (lokal). Studio-Pfad (Demucs +
  Transkun) ist Backend-Sache, siehe `docs/konzept.md`.
- YouTube-Ingest: nur mit Backend & Rechteklärung.
