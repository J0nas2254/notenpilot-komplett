/**
 * spotify.js – tolerantes Parsen von Spotify-Links (reine Funktionen, in Node testbar).
 * Akzeptiert u. a.:
 *   https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=…
 *   https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC
 *   open.spotify.com/track/…  (ohne Schema, mit www., mit intl-XX)
 *   spotify:track:4uLU6hMCjMI75M1A2tKUQC
 * Gibt { type, id, canonical } zurück oder wirft einen verständlichen Fehler.
 */

const TYPES = ['track', 'album', 'playlist', 'artist', 'show', 'episode']

export function parseSpotifyUrl(raw) {
  const input = String(raw || '').trim()
  if (!input) throw new Error('Bitte füge einen Spotify-Link ein.')

  // 1) spotify: URIs  (spotify:track:ID  /  spotify:user:…/collection?  ignorieren wir bewusst)
  let m = input.match(/^spotify:(track|album|playlist|artist|show|episode):([A-Za-z0-9]{15,40})/i)
  if (m) return canonical(m[1].toLowerCase(), m[2])

  // 2) URL-Formen: optional Schema, optional www./open., optional /intl-XX(-YY)/
  m = input.match(/(?:^|\/\/)(?:open\.|www\.)?spotify\.com\/(?:intl-[a-z]{2}(?:-[a-z]{2})?\/)?(track|album|playlist|artist|show|episode)\/([A-Za-z0-9]{15,40})(?:[/?#\s]|$)/i)
  if (m) return canonical(m[1].toLowerCase(), m[2])

  if (/spotify\.com/i.test(input)) {
    throw new Error('Der Link wurde als Spotify erkannt, aber Format/Inhalt nicht. Unterstützt: track, album oder playlist – z. B. https://open.spotify.com/track/…')
  }
  if (/open\.spotify/i.test(input)) {
    throw new Error('Der Open-Spotify-Link konnte nicht gelesen werden. Bitte den kompletten Link kopieren (Teilen → Link kopieren).')
  }
  throw new Error('Das sieht nicht nach einem Spotify-Link aus. Erwartet wird z. B. https://open.spotify.com/track/… (Track, Album oder Playlist).')
}

function canonical(type, id) {
  return { type, id, canonical: `https://open.spotify.com/${type}/${id}` }
}

/** oEmbed-Abfrage (Titel/Cover). Wirft bei Netzwerkfehler – Aufrufer entscheidet über Fallback. */
export async function fetchSpotifyOEmbed(canonicalUrl) {
  const res = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(canonicalUrl)}`, { mode: 'cors' })
  if (!res.ok) throw new Error(`Spotify oEmbed antwortete mit HTTP ${res.status}`)
  const data = await res.json()
  return { title: data.title || 'Unbekannter Titel', author: data.author_name || '', thumbnail: data.thumbnail_url || '' }
}
