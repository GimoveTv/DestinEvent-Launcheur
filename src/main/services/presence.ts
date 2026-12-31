import { connect, type Socket } from 'node:net'

export interface Activite { details: string; state?: string; depuis?: number; image?: string }
const TUYAUX = Array.from({ length: 10 }, (_, i) => `\\\\?\\pipe\\discord-ipc-${i}`)

/** Activité affichée sur le profil Discord, par le tuyau local de l'application Discord. Sans Discord ouvert, il ne se passe rien. */
export class PresenceDiscord {
  private s: Socket | null = null
  private pret = false
  private voulue: Activite | null = null
  private envoyee = ''
  private minuteur: NodeJS.Timeout | null = null
  private n = 0
  constructor(private application: string, private tuyaux = TUYAUX, private reprise = 30000) {}

  montrer(a: Activite | null): void {
    this.voulue = a
    if (!a || !this.application) { this.couper(); return }
    if (this.pret) this.envoyer()
    else if (!this.s && !this.minuteur) this.chercher(0)
  }
  couper(): void {
    if (this.minuteur) clearTimeout(this.minuteur)
    this.minuteur = null; this.pret = false; this.envoyee = ''
    const s = this.s
    this.s = null
    s?.destroy()
  }

  private plusTard(): void {
    if (this.minuteur || !this.voulue) return
    this.minuteur = setTimeout(() => { this.minuteur = null; if (this.voulue) this.chercher(0) }, this.reprise)
    this.minuteur.unref()
  }
  private chercher(i: number): void {
    const chemin = this.tuyaux[i]
    if (!chemin) { this.plusTard(); return }
    const s = this.s = connect(chemin)
    let ouvert = false, recu: Buffer = Buffer.alloc(0)
    s.on('connect', () => { ouvert = true; this.trame(0, { v: 1, client_id: this.application }) })
    s.on('error', () => { /* « close » suit toujours */ })
    s.on('close', () => {
      if (this.s !== s) return
      this.s = null; this.pret = false; this.envoyee = ''
      if (ouvert) this.plusTard(); else this.chercher(i + 1)
    })
    s.on('data', (b: Buffer) => {
      recu = Buffer.concat([recu, b])
      while (recu.length >= 8) {
        const op = recu.readUInt32LE(0), n = recu.readUInt32LE(4)
        if (n > 2 ** 20) { s.destroy(); return }
        if (recu.length < 8 + n) return
        let o: { evt?: string } = {}
        try { o = JSON.parse(recu.subarray(8, 8 + n).toString('utf8')) } catch { /* trame illisible */ }
        recu = recu.subarray(8 + n)
        if (op === 3) this.trame(4, o)
        else if (op === 2) { s.destroy(); return }
        else if (o.evt === 'READY') { this.pret = true; this.envoyer() }
      }
    })
  }
  private envoyer(): void {
    const a = this.voulue
    if (!a) return
    const activity = { details: a.details, ...(a.state ? { state: a.state } : {}), ...(a.depuis ? { timestamps: { start: a.depuis } } : {}), ...(a.image ? { assets: { large_image: a.image, large_text: 'DestinEvent' } } : {}), instance: false }
    const texte = JSON.stringify(activity)
    if (texte === this.envoyee) return
    this.envoyee = texte
    this.trame(1, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity }, nonce: String(++this.n) })
  }
  private trame(op: number, o: unknown): void {
    const d = Buffer.from(JSON.stringify(o)), t = Buffer.alloc(8)
    t.writeUInt32LE(op, 0); t.writeUInt32LE(d.length, 4)
    this.s?.write(Buffer.concat([t, d]))
  }
}