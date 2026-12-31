import { setTimeout as attendre } from 'node:timers/promises'
import { crc32, deflateSync } from 'node:zlib'
import type { Ami, Amis, Categorie, Dossier, Fermeture, FilTicket, Geste, Joint, MessageAmi, MonPersonnage, Presence, Profil, Progression, Regie, Signal, Skin, TempsJeu, Ticket } from '../../commun/types'
import { ErreurJoueur, ErreurPanne } from './reseau'

type Teintes = [peau: string, cheveux: string, haut: string, bas: string]
const MOI = '00000000-0000-4000-8000-000000000000'
const TEINTES: Teintes[] = [['e0ac88', '3b2430', 'ff1fa0', '2b2f45'], ['f0c9a8', 'b5532a', '3a7d6b', '3a3346'], ['8d5a3c', '1d1518', 'd9a441', '27384f'], ['e8b999', 'd8c27a', '6a4fb3', '40313a'], ['c98d68', '5a3a22', 'a13238', '2a2a33'], ['f2d3bd', '2c4a6e', 'd8d4dc', '513a5c']]
const REPONSES = ['Haha, carrément.', 'Je finis un truc et j\'arrive.', 'Tu as vu la brume près de la mairie ?', 'On se retrouve devant la mairie ?', 'Attends, il y a un bruit bizarre chez moi.']
const STAFF = ['Merci pour ton message. On regarde ça tout de suite.', 'C\'est corrigé de notre côté. Tu peux réessayer ?', 'Peux-tu nous dire à quel moment c\'est arrivé ?']
const SIGNAUX: Record<Signal['genre'], [titre: string, texte: string]> = {
  glitch: ['', ''], radio: ['Fréquence 88.8', '…quelqu\'un m\'entend ? Il y a de la lumière à la gare… ne répondez pas si on vous appelle par votre nom…'],
  avis: ['Alma Delmas', 'Vue pour la dernière fois devant la mairie, un soir de brume. Elle disait être déjà venue.'], code: ['Transmission', 'LE BUS NE PART JAMAIS DEUX FOIS']
}
const VENUS = ['Brume_Test', 'Ortie_Test', 'Cendre_Test', 'Lanterne_Test']

/** Dessine un skin simple de 64 × 64, pour ne prendre celui de personne. */
export function peindre([peau, cheveux, haut, bas]: Teintes): Skin {
  const b = Buffer.alloc(64 * 65 * 4), px = Buffer.alloc(64 * 64 * 4)
  const r = (x: number, y: number, l: number, h: number, c: string): void => { for (let j = y; j < y + h; j++) for (let i = x; i < x + l; i++) px.writeUInt32BE(parseInt(c + 'ff', 16), (j * 64 + i) * 4) }
  r(0, 0, 32, 16, peau); r(8, 0, 8, 8, cheveux); r(0, 8, 32, 2, cheveux); r(24, 8, 8, 7, cheveux); r(0, 10, 3, 3, cheveux); r(21, 10, 3, 3, cheveux)
  r(9, 12, 2, 1, 'ffffff'); r(13, 12, 2, 1, 'ffffff'); r(10, 12, 1, 1, '1a1220'); r(13, 12, 1, 1, '1a1220'); r(11, 14, 2, 1, '8a4a44')
  r(16, 16, 24, 16, haut); r(16, 30, 24, 2, bas)
  for (const [x, y] of [[40, 16], [32, 48]] as const) { r(x, y, 16, 16, haut); r(x, y + 12, 16, 4, peau); r(x + 8, y, 4, 4, peau) }
  for (const [x, y] of [[0, 16], [16, 48]] as const) { r(x, y, 16, 16, bas); r(x, y + 13, 16, 3, '15101a') }
  let n = 0
  for (let y = 0; y < 64; y++) { b[n++] = 0; n += px.copy(b, n, y * 256, (y + 1) * 256) }
  const bloc = (type: string, d: Buffer): Buffer => {
    const o = Buffer.alloc(d.length + 12)
    o.writeUInt32BE(d.length, 0); o.write(type, 4, 'latin1'); d.copy(o, 8)
    o.writeUInt32BE(crc32(o.subarray(4, d.length + 8)), d.length + 8)
    return o
  }
  const tete = Buffer.alloc(13); tete.writeUInt32BE(64, 0); tete.writeUInt32BE(64, 4); tete[8] = 8; tete[9] = 6
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), bloc('IHDR', tete), bloc('IDAT', deflateSync(b.subarray(0, n))), bloc('IEND', Buffer.alloc(0))])
  return { image: `data:image/png;base64,${png.toString('base64')}`, fin: false, ancien: false }
}

/**
 * Mode test : un faux joueur et de faux amis qui répondent, pour voir le launcher en vrai.
 * Tout reste en mémoire. Rien n'est envoyé au site, rien n'est installé, le vrai compte n'est pas touché.
 */
export class Demo {
  readonly profil: Profil
  travaux = false
  /** Le site fait semblant d'être en panne. */
  panne = false
  private fin: number | null = null
  private annonce = 0
  private recus: Signal[] = []
  personnage: MonPersonnage = { nom: 'Alma Delmas', vies: 2, viesMax: 3, elimine: false, boucle: 2 }
  temps: TempsJeu = { total: 45300, parties: 14, longue: 9900, derniere: Date.now() - 86400_000, semaine: [0, 6000, 0, 2400, 0, 9900, 0] }
  private l: Amis
  private fils = new Map<string, MessageAmi[]>()
  private dossiers: FilTicket[] = []
  private reponses = 0
  private skins = new Map<string, Skin>()
  private minuteurs = new Set<NodeJS.Timeout>()
  private n = 0
  private suite = 0
  private venus = 0

  /** « vrai » : le profil Microsoft déjà connecté, dont on reprend seulement le skin. « rythme » raccourcit les attentes dans les essais. */
  constructor(private vrai: Profil | null, private vraiSkin: (uuid: string) => Promise<Skin | null>, private rythme = 1) {
    const mien = peindre(TEINTES[0]!)
    this.skins.set(MOI, mien)
    this.profil = { pseudo: 'TestDestin', uuid: MOI, skin: vrai?.skin ?? mien.image, test: true }
    const a = this.creer('Alix_Test', 'en-jeu'), b = this.creer('Sacha_Test', 'en-ligne'), c = this.creer('SansSkin_Test', 'hors-ligne', false), d = this.creer('Camille_Test', 'en-ligne'), e = this.creer('Voisin_Test', 'hors-ligne')
    this.l = { amis: [a, b, c], recues: [d], envoyees: [], bloques: [], recents: [{ uuid: e.uuid, pseudo: e.pseudo, vu: e.vu! }] }
    this.poster(a, false, 'Tu viens ce soir ?', 900); this.poster(a, true, 'Oui, je prends le bus de 20 h.', 800); this.poster(a, false, 'Je t\'attends devant la mairie.', 60)
    this.fils.get(a.uuid)![1]!.lu = true
    a.nonLus = 1
    const t = this.ouvrirTicket('jeu', 'Coincé près de la gare', 'Exemple : je ne peux plus sortir de la gare depuis ce soir.', { logs: false, piece: null }, false)
    this.dossiers[0]!.cree -= 4000; this.dossiers[0]!.messages[0]!.date -= 4000
    this.repondreStaff(t, 'Bonjour ! On t\'a remis devant la mairie. Dis-nous si tout va bien.')
  }
  fermer(): void { for (const m of this.minuteurs) clearTimeout(m); this.minuteurs.clear() }

  skin(uuid: string): Promise<Skin | null> {
    const dessin = this.skins.get(uuid) ?? null
    return uuid === MOI && this.vrai ? this.vraiSkin(this.vrai.uuid).catch(() => null).then(s => s ?? dessin) : Promise.resolve(dessin)
  }
  fermeture(): Fermeture | null {
    return this.travaux ? { titre: '🔧 Maintenance du serveur 🔧', texte: 'Bonjour à tous ! 👋\n\nLe serveur **DestinEvent** est actuellement en maintenance.\n\n⏳ **Durée :** indéterminée pour le moment.\n\nCeci est un exemple du mode test : les joueurs ne voient rien. Clique encore sur «\u00a0Maintenance\u00a0», en haut, pour rouvrir.', discord: null } : null
  }

  regie(): Regie {
    if (this.panne) throw new ErreurPanne('Panne simulée du site.')
    return {
      fermeture: this.fermeture(),
      diffusion: this.annonce ? { id: `essai-${this.annonce}`, texte: 'Exemple : ouverture du serveur dans 10 min.', alerte: this.annonce % 2 === 0 } : null,
      decompte: this.fin ? { titre: 'Ouverture des portes', texte: 'Exemple du mode test.', fin: this.fin } : null
    }
  }
  changerSkin(s: Skin): Profil { this.skins.set(MOI, s); this.vrai = null; return { ...this.profil, skin: s.image } }
  signaux(): Signal[] { return structuredClone(this.recus) }
  signal(genre: Signal['genre']): void { const [titre, texte] = SIGNAUX[genre]; this.recus = [...this.recus.slice(-5), { id: -++this.n, genre, titre, texte }] }
  annoncer(): void { this.annonce++ }
  /** Quatre-vingts secondes, pour voir la dernière minute s'accélérer. Un second appel arrête. */
  rebours(): void { this.fin = this.fin ? null : Date.now() + 80000 }
  /** Un second appel rend l'état de départ. */
  vie(etat: 'derniere-vie' | 'elimine'): void {
    const p = this.personnage, deja = etat === 'elimine' ? p.elimine : p.vies === 1
    this.personnage = { ...p, elimine: !deja && etat === 'elimine', vies: deja ? 2 : etat === 'elimine' ? 0 : 1 }
  }
  dossier(): Dossier {
    const t = Math.floor(Date.now() / 1000), p = this.personnage
    return { matricule: '7F3A0C', arrivee: t - 9 * 86400, boucles: [
      { boucle: 1, debut: t - 9 * 86400, fin: t - 9 * 86400 + 7500, perdues: 0, issue: 'vecue' },
      { boucle: 2, debut: t - 2 * 86400, fin: t - 2 * 86400 + 5400, perdues: p.elimine ? 3 : 3 - p.vies, issue: p.elimine ? 'finale' : 'blessee' }] }
  }

  amis(): Amis { return structuredClone(this.l) }
  ajouter(pseudo: string): 'ami' | 'demande' {
    if (!/^\w{3,16}$/.test(pseudo)) throw new ErreurJoueur('Un pseudo Minecraft fait 3 à 16 lettres, chiffres ou tirets bas.')
    const est = (a: { pseudo: string }): boolean => a.pseudo.toLowerCase() === pseudo.toLowerCase(), l = this.l
    if (est(this.profil)) throw new ErreurJoueur('Tu ne peux pas t\'ajouter toi-même.')
    if (l.amis.some(est)) throw new ErreurJoueur('Vous êtes déjà amis.')
    if (l.envoyees.some(est)) throw new ErreurJoueur('Demande déjà envoyée.')
    if (l.bloques.some(est)) throw new ErreurJoueur('Débloque d\'abord ce joueur.')
    const recue = l.recues.find(est)
    if (recue) { this.agir(recue.uuid, 'accepter'); return 'ami' }
    const connu = l.recents.find(est), a: Ami = connu ? { uuid: connu.uuid, pseudo: connu.pseudo, vu: connu.vu, presence: 'hors-ligne', nonLus: 0 } : this.creer(pseudo, 'hors-ligne')
    l.recents = l.recents.filter(x => x !== connu)
    l.envoyees.push(a)
    this.plusTard(5, () => {
      if (!l.envoyees.includes(a)) return // demande annulée entre-temps
      l.envoyees = l.envoyees.filter(x => x !== a)
      a.presence = 'en-ligne'; l.amis.push(a)
      this.recevoir(a, 'Merci pour l\'ajout ! On joue quand ?')
    })
    return 'demande'
  }
  agir(uuid: string, geste: Geste): void {
    const l = this.l, a = [...l.amis, ...l.recues, ...l.envoyees, ...l.bloques].find(x => x.uuid === uuid)
    if (!a) return
    if (geste === 'accepter' && !l.recues.includes(a)) return
    for (const k of ['amis', 'recues', 'envoyees'] as const) l[k] = l[k].filter(x => x !== a)
    if (geste !== 'retirer') l.bloques = l.bloques.filter(x => x !== a)
    if (geste === 'accepter') l.amis.push(a)
    if (geste === 'bloquer') { a.nonLus = 0; l.bloques.push(a) }
  }
  messages(uuid: string): MessageAmi[] {
    const a = this.l.amis.find(x => x.uuid === uuid)
    if (!a) throw new ErreurJoueur('Vous n\'êtes plus amis.')
    a.nonLus = 0
    return structuredClone(this.fils.get(uuid) ?? [])
  }
  ecrire(uuid: string, texte: string): MessageAmi {
    const a = this.l.amis.find(x => x.uuid === uuid), t = texte.trim()
    if (!a) throw new ErreurJoueur('Vous n\'êtes plus amis.')
    if (!t) throw new ErreurJoueur('Le message est vide.')
    if ([...t].length > 500) throw new ErreurJoueur('500 caractères au plus.')
    const m = this.poster(a, true, t)
    // Quelqu'un hors ligne ne lit pas et ne répond pas, comme en vrai.
    if (a.presence !== 'hors-ligne') this.plusTard(3, () => { m.lu = true; if (this.l.amis.includes(a)) this.recevoir(a, REPONSES[this.suite++ % REPONSES.length]!) })
    return { ...m }
  }

  /** Quelqu'un demande à devenir ami. */
  demande(): void {
    const pseudo = VENUS[this.venus % VENUS.length]! + (this.venus >= VENUS.length ? Math.floor(this.venus / VENUS.length) + 1 : '')
    this.venus++
    this.l.recues.push(this.creer(pseudo, 'en-ligne'))
  }
  /** Un ami écrit. */
  message(): void {
    const presents = this.l.amis.filter(x => x.presence !== 'hors-ligne'), a = presents[this.suite % presents.length]
    if (!a) throw new ErreurJoueur('Aucun ami en ligne : accepte d\'abord une demande.')
    this.recevoir(a, REPONSES[this.suite++ % REPONSES.length]!)
  }

  tickets(): Ticket[] { return [...this.dossiers].sort((a, b) => Number(a.statut === 'ferme') - Number(b.statut === 'ferme') || b.maj - a.maj).map(({ messages: _, ...t }) => ({ ...t })) }
  ticket(id: number): FilTicket { const t = this.trouver(id); t.nonLus = 0; return structuredClone(t) }
  ouvrirTicket(categorie: Categorie | 'logs', titre: string, texte: string, joint: Joint, reponse = true): number {
    if (titre.trim().length < 3) throw new ErreurJoueur('Donne un titre à ton ticket.')
    if (categorie !== 'logs' && texte.trim().length < 5) throw new ErreurJoueur('Décris ton problème, en quelques mots.')
    const s = Math.floor(Date.now() / 1000), t: FilTicket = { id: this.dossiers.length + 101, categorie, titre: titre.trim(), statut: 'ouvert', cree: s, maj: s, nonLus: 0, messages: [] }
    this.dossiers.push(t)
    this.ecrireTicket(t, false, texte.trim() || 'Logs envoyés depuis le launcher.', joint)
    if (reponse) this.plusTard(6, () => { if (t.statut !== 'ferme') this.repondreStaff(t.id) })
    return t.id
  }
  relancerTicket(id: number, texte: string, joint: Joint): void {
    const t = this.trouver(id)
    if (t.statut === 'ferme') throw new ErreurJoueur('Ce ticket est fermé. Ouvre un nouveau ticket pour écrire au staff.')
    if (!texte.trim() && !joint.logs && !joint.piece) throw new ErreurJoueur('Le message est vide.')
    this.ecrireTicket(t, false, texte.trim() || 'Pièce jointe.', joint)
    if (t.statut !== 'ouvert') t.statut = 'attente'
    this.plusTard(6, () => { if (t.statut !== 'ferme') this.repondreStaff(id) })
  }
  fermerTicket(id: number): void { this.trouver(id).statut = 'ferme' }
  /** Le staff répond à un ticket, le plus récent par défaut. */
  repondreStaff(id = this.tickets()[0]?.id, texte = STAFF[this.reponses++ % STAFF.length]!): void {
    if (id === undefined) throw new ErreurJoueur('Ouvre d\'abord un ticket.')
    const t = this.trouver(id)
    this.ecrireTicket(t, true, texte, { logs: false, piece: null })
    t.statut = 'repondu'; t.nonLus++
  }
  private trouver(id: number): FilTicket { const t = this.dossiers.find(x => x.id === id); if (!t) throw new ErreurJoueur('Ticket introuvable.'); return t }
  private ecrireTicket(t: FilTicket, staff: boolean, texte: string, { logs, piece }: Joint): void {
    const s = Math.floor(Date.now() / 1000), nom = piece?.split(/[\\/]/).pop()
    t.maj = s
    t.messages.push({ id: ++this.n, staff, auteur: staff ? 'Staff' : 'TestDestin', texte, date: s, pieces: [...(logs ? [{ genre: 'logs' as const, nom: 'launcher.log', taille: 48200 }] : []), ...(nom ? [{ genre: /\.(png|jpe?g)$/i.test(nom) ? 'image' as const : 'logs' as const, nom, taille: 182000 }] : [])] })
  }

  /** Faux lancement : les mêmes étapes que le vrai, sans rien télécharger ni ouvrir. */
  async jouer(signal: AbortSignal, progres: (p: Progression) => void): Promise<void> {
    const etape = (e: Progression['etape'], libelle: string, detail = '', part: number | null = null, vitesse = 0): void => progres({ etape: e, libelle, detail, part, vitesse })
    const pause = (s: number): Promise<void> => attendre(s * 1000 * this.rythme, undefined, { signal })
    etape('verification', 'Lecture de la liste des mods'); await pause(1.2)
    for (let i = 0; i <= 20; i++) { etape('telechargement', 'Téléchargement du jeu', `${i * 3} fichiers sur 60`, i / 20, 18_000_000); await pause(0.2) }
    etape('lancement', 'Ouverture de Minecraft'); await pause(2.5)
    etape('en-jeu', 'La partie est en cours'); await pause(6)
    const t = this.temps
    this.temps = { ...t, total: t.total + 600, parties: t.parties + 1, derniere: Date.now(), semaine: t.semaine.map((s, i) => i === 6 ? s + 600 : s) }
  }

  private creer(pseudo: string, presence: Presence, dessine = true): Ami {
    const uuid = `00000000-0000-4000-8000-${String(++this.n).padStart(12, '0')}`
    if (dessine) this.skins.set(uuid, peindre(TEINTES[this.n % TEINTES.length]!))
    return { uuid, pseudo, presence, vu: Math.floor(Date.now() / 1000) - 7200, nonLus: 0 }
  }
  private poster(a: Ami, moi: boolean, texte: string, ilYa = 0): MessageAmi {
    const m = { id: ++this.n, moi, texte, date: Math.floor(Date.now() / 1000) - ilYa, lu: !moi }
    this.fils.set(a.uuid, [...this.fils.get(a.uuid) ?? [], m])
    return m
  }
  private recevoir(a: Ami, texte: string): void { this.poster(a, false, texte); a.nonLus++ }
  private plusTard(s: number, f: () => void): void {
    const m = setTimeout(() => { this.minuteurs.delete(m); f() }, s * 1000 * this.rythme)
    this.minuteurs.add(m)
  }
}
