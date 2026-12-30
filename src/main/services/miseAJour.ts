import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import type { MiseAJour } from '../../commun/types'

/** Ce dont on a besoin dans electron-updater. */
export interface Moteur {
  on(nom: 'update-available' | 'update-downloaded', f: (i: { version: string }) => void): unknown
  on(nom: 'update-not-available', f: () => void): unknown
  on(nom: 'download-progress', f: (p: { percent: number }) => void): unknown
  on(nom: 'error', f: (e: Error) => void): unknown
  checkForUpdates(): Promise<unknown>
  quitAndInstall(silencieux: boolean, relancer: boolean): void
}

interface Options {
  /** Garde le numéro de la dernière installation tentée. */
  fichier: string
  version: string
  /** Vrai pendant une partie, une installation du jeu ou une connexion : on ne redémarre jamais à ce moment-là. */
  occupe(): boolean
  emettre(m: MiseAJour): void
  noter(t: string): void
  delais?: { recherche: number; silence: number; rebours: number; intervalle: number }
}

/**
 * Mise à jour du launcher, sans aucun clic.
 * À l'ouverture : on cherche, on télécharge, on installe et on redémarre avant d'afficher l'accueil.
 * Ensuite : on cherche toutes les heures, puis on installe après un compte à rebours si le joueur ne fait rien.
 * Une version arrivée pendant une partie ne la coupe jamais : à la fermeture du jeu, le joueur choisit « Maintenant » ou « Plus tard ».
 */
export class MiseAJourLauncher {
  etat: MiseAJour = { etat: 'inactive' }
  private ouverte = false
  private ouvrir: () => void = () => {}
  private attente: ReturnType<typeof setTimeout> | undefined
  private rebours: ReturnType<typeof setInterval> | undefined
  private horloge: ReturnType<typeof setInterval> | undefined
  private cible = ''
  private reportee = false
  private apresJeu = false
  private readonly delais

  constructor(private moteur: Moteur, private o: Options) {
    this.delais = o.delais ?? { recherche: 8000, silence: 30000, rebours: 15, intervalle: 3600000 }
    if (this.tentee() === o.version) rmSync(o.fichier, { force: true })
    moteur.on('update-available', i => {
      this.cible = i.version
      o.noter(`Mise à jour du launcher : version ${i.version} trouvée`)
      this.changer({ etat: 'telechargement', version: i.version, part: 0 })
      if (this.tentee() === i.version) this.continuer()
      else this.patienter(this.delais.silence)
    })
    moteur.on('update-not-available', () => { this.changer({ etat: 'a-jour' }); this.continuer() })
    moteur.on('download-progress', p => {
      this.changer({ etat: 'telechargement', version: this.cible, part: Math.min(1, p.percent / 100) })
      this.patienter(this.delais.silence)
    })
    moteur.on('update-downloaded', i => { this.cible = i.version; this.prete() })
    moteur.on('error', e => { o.noter(`Mise à jour du launcher : ${e.message.split('\n')[0]}`); this.changer({ etat: 'echec' }); this.continuer() })
  }

  /** Se termine quand l'accueil peut s'afficher. Une version trouvée ici redémarre le launcher avant. */
  demarrer(): Promise<void> {
    this.changer({ etat: 'recherche' })
    const fini = new Promise<void>(ok => { this.ouvrir = ok })
    this.patienter(this.delais.recherche)
    this.interroger()
    this.horloge = setInterval(() => this.chercher(), this.delais.intervalle)
    return fini
  }

  chercher(): void {
    if (['recherche', 'telechargement', 'prete', 'installation'].includes(this.etat.etat)) return
    this.changer({ etat: 'recherche' })
    this.interroger()
  }

  /** Le joueur préfère attendre : l'installation se fera à la fermeture du launcher. */
  reporter(): void {
    this.reportee = true
    clearInterval(this.rebours); this.rebours = undefined
    if (this.etat.etat === 'prete') this.changer({ ...this.etat, dans: null, propose: false })
    this.continuer()
  }

  /** Une partie ou une installation vient de finir : on reprend là où on en était. */
  libre(): void {
    if (this.etat.etat !== 'prete' || this.reportee || this.o.occupe()) return
    if (this.apresJeu) this.changer({ ...this.etat, dans: null, propose: true })
    else this.compter()
  }

  /** Une partie commence : ce qui attend, ou arrive d'ici sa fin, sera proposé et non imposé. */
  jeuOuvert(): void {
    this.apresJeu = true
    clearInterval(this.rebours); this.rebours = undefined
    if (this.etat.etat === 'prete') this.changer({ ...this.etat, dans: null, propose: false })
  }

  /** La partie est finie. Sans rien à installer, on revient au fonctionnement habituel. */
  jeuFerme(): void { this.libre(); if (this.etat.etat !== 'prete') this.apresJeu = false }

  installer(): void {
    if (this.o.occupe()) return
    clearInterval(this.rebours); this.rebours = undefined
    writeFileSync(this.o.fichier, JSON.stringify({ version: this.cible }))
    this.o.noter(`Installation du launcher ${this.cible}`)
    this.changer({ etat: 'installation', version: this.cible })
    this.moteur.quitAndInstall(true, true)
  }

  arreter(): void { clearTimeout(this.attente); clearInterval(this.rebours); clearInterval(this.horloge) }

  private interroger(): void { this.moteur.checkForUpdates().catch(() => { /* déjà signalé par « error » */ }) }

  private prete(): void {
    clearTimeout(this.attente)
    // Une version déjà tentée et toujours pas en place ne doit jamais faire redémarrer le launcher en boucle.
    const echouee = this.tentee() === this.cible
    if (echouee) { this.reportee = true; this.o.noter(`Le launcher ${this.cible} n'a pas pu s'installer seul. Nouvel essai à la fermeture.`) }
    this.changer({ etat: 'prete', version: this.cible, dans: null, propose: false })
    if (!this.ouverte && !this.reportee) this.installer()
    else { this.continuer(); this.libre() }
  }

  private compter(): void {
    if (this.rebours || this.o.occupe()) return
    let reste = this.delais.rebours
    const battre = (): void => {
      if (this.o.occupe()) { clearInterval(this.rebours); this.rebours = undefined; this.changer({ etat: 'prete', version: this.cible, dans: null, propose: false }); return }
      if (reste <= 0) { this.installer(); return }
      this.changer({ etat: 'prete', version: this.cible, dans: reste--, propose: false })
    }
    this.rebours = setInterval(battre, 1000)
    battre()
  }

  private patienter(ms: number): void {
    clearTimeout(this.attente)
    if (!this.ouverte) this.attente = setTimeout(() => this.continuer(), ms)
  }
  private continuer(): void { clearTimeout(this.attente); this.ouverte = true; this.ouvrir() }
  private changer(m: MiseAJour): void { this.etat = m; this.o.emettre(m) }
  private tentee(): string | null { try { return JSON.parse(readFileSync(this.o.fichier, 'utf8')).version ?? null } catch { return null } }
}
