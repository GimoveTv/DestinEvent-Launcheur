import type { Actu, Amis, Page, Regie, Statut, Ticket } from '../../commun/types'

interface Options {
  /** Vrai si le joueur ne regarde pas le launcher et accepte les notifications. */
  utile(): boolean
  /** Mode streamer : aucun pseudo dans la notification. */
  discret(): boolean
  montrer(titre: string, texte: string, page: Page): void
}

/** Compare chaque réponse à la précédente et prévient de ce qui est nouveau. La première ne sert que de repère. */
export class Veilleur {
  private amisVus: { recues: Set<string>; nonLus: Map<string, number> } | null = null
  private reponses: Map<number, number> | null = null
  private ouvert: boolean | null = null
  private nouvelles: Set<string> | null = null
  private annonce: string | null | undefined
  constructor(private o: Options) {}

  /** Autre compte, ou plus de compte. */
  oublier(): void { this.amisVus = null; this.reponses = null }
  tickets(l: Ticket[]): void {
    const avant = this.reponses
    this.reponses = new Map(l.map(t => [t.id, t.nonLus]))
    if (!avant || !this.o.utile()) return
    for (const t of l.filter(x => x.nonLus > (avant.get(x.id) ?? 0)).slice(0, 3)) this.o.montrer('Réponse du staff', this.o.discret() ? 'Le staff a répondu à un de tes tickets.' : `Ticket n° ${t.id} : ${t.titre}`, 'support')
  }
  amis(l: Amis): void {
    const avant = this.amisVus
    this.amisVus = { recues: new Set(l.recues.map(a => a.uuid)), nonLus: new Map(l.amis.map(a => [a.uuid, a.nonLus])) }
    if (!avant || !this.o.utile()) return
    const discret = this.o.discret()
    for (const a of l.recues.filter(x => !avant.recues.has(x.uuid)).slice(0, 3)) this.o.montrer('Demande d\'ami', discret ? 'Quelqu\'un veut devenir ton ami.' : `${a.pseudo} veut devenir ton ami.`, 'amis')
    for (const a of l.amis.filter(x => x.nonLus > (avant.nonLus.get(x.uuid) ?? 0)).slice(0, 3)) this.o.montrer('Nouveau message', discret ? 'Un ami t\'a écrit.' : `${a.pseudo} t'a écrit.`, 'amis')
  }
  statut(s: Statut): void {
    const ouvert = s.etat === 'en-ligne', avant = this.ouvert
    this.ouvert = ouvert
    if (ouvert && avant === false && this.o.utile()) this.o.montrer('Le serveur est ouvert', 'Val-Cendre t\'attend.', 'accueil')
  }
  actus(l: Actu[]): void {
    const avant = this.nouvelles
    this.nouvelles = new Set([...avant ?? [], ...l.map(a => a.id)])
    if (!avant || !this.o.utile()) return
    for (const a of l.filter(x => !avant.has(x.id)).slice(0, 2)) this.o.montrer('Nouvelle actualité', a.titre || a.contenu.slice(0, 80), 'actus')
  }
  regie(r: Regie): void {
    const id = r.diffusion?.id ?? null, avant = this.annonce
    this.annonce = id
    if (id && avant !== undefined && id !== avant && this.o.utile()) this.o.montrer(r.diffusion!.alerte ? 'Message urgent du staff' : 'Message du staff', r.diffusion!.texte, 'accueil')
  }
}