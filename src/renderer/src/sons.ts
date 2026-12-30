import urlAmbiance from '../assets/ambiance.ogg?inline'
import urlCollier from '../assets/collier.ogg?inline'

/** Bourdonnement du manoir, tic-tac lointain et claquement de métal. Tout se coupe d'un seul bouton. */
class Sons {
  private ctx: AudioContext | null = null
  private sortie: GainNode | null = null
  private collier: AudioBuffer | null = null
  private horloge = 0
  private actif = false
  private volume = 0.6

  /** Volume de 0 à 100. */
  regler(actif: boolean, volume: number): void {
    if (actif === this.actif && volume / 100 === this.volume) return
    this.volume = volume / 100
    this.actif = actif
    if (actif && !this.ctx) this.ouvrir()
    if (!this.ctx || !this.sortie) return
    if (actif) void this.ctx.resume()
    this.sortie.gain.setTargetAtTime(actif ? this.volume * 1.6 : 0, this.ctx.currentTime, 0.4)
    clearInterval(this.horloge)
    if (actif) this.horloge = window.setInterval(() => this.tic(), 1000)
    else setTimeout(() => { if (!this.actif) void this.ctx?.suspend() }, 2000)
  }

  private ouvrir(): void {
    const c = this.ctx = new AudioContext()
    this.sortie = new GainNode(c, { gain: 0 })
    this.sortie.connect(c.destination)
    const charger = async (u: string): Promise<AudioBuffer> => c.decodeAudioData(await (await fetch(u)).arrayBuffer())
    charger(urlAmbiance).then(b => {
      const s = new AudioBufferSourceNode(c, { buffer: b, loop: true })
      s.connect(new BiquadFilterNode(c, { type: 'lowpass', frequency: 900 })).connect(new GainNode(c, { gain: 0.22 })).connect(this.sortie!)
      s.start()
    }).catch(() => {})
    charger(urlCollier).then(b => { this.collier = b }).catch(() => {})
  }

  private pair = false
  private tic(): void {
    const c = this.ctx, t = c?.currentTime ?? 0
    if (!c || document.hidden) return
    this.pair = !this.pair
    const o = new OscillatorNode(c, { type: 'square', frequency: this.pair ? 1900 : 1500 }), g = new GainNode(c, { gain: 0 })
    g.gain.setValueAtTime(0.02, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03)
    o.connect(new BiquadFilterNode(c, { type: 'bandpass', frequency: 1700, Q: 6 })).connect(g).connect(this.sortie!)
    o.start(t); o.stop(t + 0.04)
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

  /** Le collier qui se referme : bouton « Jouer ». */
  claquer(): void {
    if (!this.actif || !this.ctx || !this.collier) return
    const s = new AudioBufferSourceNode(this.ctx, { buffer: this.collier })
    s.connect(new GainNode(this.ctx, { gain: 0.7 })).connect(this.sortie!)
    s.start()
  }
}
export const sons = new Sons()