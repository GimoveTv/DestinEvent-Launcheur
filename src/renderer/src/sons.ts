import urlCollier from '../assets/collier.ogg?inline'
import urlMusique from '../assets/musique.mp3'

/** Musique de fond (« Cornfield Chase », Rafael Krux, CC0) et bruits des boutons. Tout se coupe d'un seul bouton. */
class Sons {
  private ctx: AudioContext | null = null
  private sortie: GainNode | null = null
  private collier: AudioBuffer | null = null
  private readonly musique = new Audio(urlMusique)
  private fondu = 0
  private actif = false
  private volume = 0.6

  constructor() { this.musique.loop = true; this.musique.volume = 0 }

  /** Volume de 0 à 100. */
  regler(actif: boolean, volume: number): void {
    if (actif === this.actif && volume / 100 === this.volume) return
    this.volume = volume / 100
    this.actif = actif
    if (actif && !this.ctx) this.ouvrir()
    if (!this.ctx || !this.sortie) return
    if (actif) void this.ctx.resume()
    this.sortie.gain.setTargetAtTime(actif ? this.volume * 1.6 : 0, this.ctx.currentTime, 0.4)
    this.fondre(actif ? this.volume * 0.6 : 0)
    if (!actif) setTimeout(() => { if (!this.actif) void this.ctx?.suspend() }, 2000)
  }

  private ouvrir(): void {
    const c = this.ctx = new AudioContext()
    this.sortie = new GainNode(c, { gain: 0 })
    this.sortie.connect(c.destination)
    const charger = async (u: string): Promise<AudioBuffer> => c.decodeAudioData(await (await fetch(u)).arrayBuffer())
    charger(urlCollier).then(b => { this.collier = b }).catch(() => {})
  }

  /** Monte ou baisse la musique en douceur ; à zéro, elle se met en pause et reprendra au même endroit. */
  private fondre(cible: number): void {
    clearInterval(this.fondu)
    const m = this.musique
    if (cible > 0) m.play().catch(() => {})
    this.fondu = window.setInterval(() => {
      const ecart = cible - m.volume
      m.volume = Math.abs(ecart) < 0.02 ? cible : m.volume + Math.sign(ecart) * 0.02
      if (m.volume !== cible) return
      clearInterval(this.fondu)
      if (!cible) m.pause()
    }, 40)
  }

  /** Un souffle grave quand la main approche du bouton. */
  frole(): void {
    const c = this.ctx
    if (!this.actif || !c) return
    const t = c.currentTime, o = new OscillatorNode(c, { type: 'sine', frequency: 74 }), g = new GainNode(c, { gain: 0 })
    g.gain.setTargetAtTime(0.22, t, 0.03); g.gain.setTargetAtTime(0, t + 0.12, 0.12)
    o.frequency.exponentialRampToValueAtTime(42, t + 0.6)
    o.connect(g).connect(this.sortie!)
    o.start(t); o.stop(t + 0.9)
  }

  /** Horloge du compte à rebours. « urgence » : de 0 à 1 pendant la dernière minute. */
  tic(urgence: number): void {
    const c = this.ctx
    if (!this.actif || !c) return
    const t = c.currentTime, haut = this.pair = !this.pair
    const o = new OscillatorNode(c, { type: 'square', frequency: (haut ? 1900 : 1500) + urgence * 500 }), g = new GainNode(c, { gain: 0 }), f = new BiquadFilterNode(c, { type: 'bandpass', frequency: 2100, Q: 5 })
    g.gain.setValueAtTime(0.1 + urgence * 0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045)
    o.connect(f).connect(g).connect(this.sortie!)
    o.start(t); o.stop(t + 0.06)
  }
  private pair = false

  /** Deux coups sourds, à peine audibles. */
  coeur(): void {
    const c = this.ctx
    if (!this.actif || !c) return
    for (const [d, force] of [[0, 0.26], [0.2, 0.17]] as const) {
      const t = c.currentTime + d, o = new OscillatorNode(c, { type: 'sine', frequency: 62 }), g = new GainNode(c, { gain: 0 })
      g.gain.setTargetAtTime(force, t, 0.012); g.gain.setTargetAtTime(0, t + 0.05, 0.05)
      o.frequency.setValueAtTime(62, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.18)
      o.connect(g).connect(this.sortie!)
      o.start(t); o.stop(t + 0.45)
    }
  }

  /** Une radio mal réglée. */
  gresiller(secondes: number): void {
    const c = this.ctx
    if (!this.actif || !c) return
    const b = c.createBuffer(1, Math.ceil(c.sampleRate * secondes), c.sampleRate), d = b.getChannelData(0)
    let force = 0.5
    for (let i = 0; i < d.length; i++) { if (i % 1800 === 0) force = 0.25 + Math.random() * 0.75; d[i] = (Math.random() * 2 - 1) * force }
    const t = c.currentTime, s = new AudioBufferSourceNode(c, { buffer: b }), f = new BiquadFilterNode(c, { type: 'bandpass', frequency: 1700, Q: 0.8 }), g = new GainNode(c, { gain: 0 })
    g.gain.setTargetAtTime(0.09, t, 0.05); g.gain.setTargetAtTime(0, t + Math.max(0.1, secondes - 0.3), 0.08)
    s.connect(f).connect(g).connect(this.sortie!)
    s.start(t)
  }

  /** Le collier qui se referme : bouton « Jouer ». */
  claquer(): void {
    if (!this.actif || !this.ctx || !this.collier) return
    const s = new AudioBufferSourceNode(this.ctx, { buffer: this.collier })
    s.connect(new GainNode(this.ctx, { gain: 0.7 })).connect(this.sortie!)
    s.start()
  }
}
export const sons = new Sons()