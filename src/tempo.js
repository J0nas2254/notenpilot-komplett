/**
 * tempo.js – klassische (reine Algorithmik) Tempo-Schätzung via
 * Energie-Einhüllende + Onset-Stärke + Autokorrelation.
 */

export function estimateBpm(float32, sampleRate = 22050) {
  const hop = 256
  const frame = 1024
  if (!float32 || float32.length < sampleRate * 2) return 120
  const n = Math.floor((float32.length - frame) / hop)
  if (n < 60) return 120

  const env = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let s = 0
    const off = i * hop
    for (let j = 0; j < frame; j += 4) {
      const v = float32[off + j]
      s += v * v
    }
    env[i] = Math.sqrt(s)
  }

  const onset = new Float32Array(n)
  for (let i = 1; i < n; i++) {
    const d = env[i] - env[i - 1]
    onset[i] = d > 0 ? d : 0
  }
  // Mittelwert abziehen (DC-Anteil)
  let mean = 0
  for (let i = 0; i < n; i++) mean += onset[i]
  mean /= n
  for (let i = 0; i < n; i++) onset[i] -= mean

  const fps = sampleRate / hop
  const minLag = Math.max(2, Math.floor((fps * 60) / 190)) // ~190 bpm
  const maxLag = Math.floor((fps * 60) / 55)                // ~55 bpm
  const corr = new Float32Array(maxLag + 1)
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0
    for (let i = lag; i < n; i++) s += onset[i] * onset[i - lag]
    corr[lag] = s / (n - lag)
  }

  let bestLag = -1
  let best = -Infinity
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (corr[lag] > best) { best = corr[lag]; bestLag = lag }
  }
  if (bestLag <= 0 || best <= 0) return 120

  // Oktavkorrektur: bevorzuge Verdopplung des Lags (halbes Tempo),
  // wenn dort mindestens 72 % der Spitzenkorrelation erreicht werden.
  let chosen = bestLag
  for (const mult of [2, 3]) {
    const l2 = chosen * mult
    if (l2 <= maxLag && corr[l2] >= 0.72 * best) chosen = l2
  }
  const bpm = (60 * fps) / chosen
  return Math.min(190, Math.max(55, Math.round(bpm)))
}
