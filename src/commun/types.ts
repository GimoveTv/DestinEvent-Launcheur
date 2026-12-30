/** Types partagés entre le processus principal, le preload et l'interface. */
export interface Profil { pseudo: string; uuid: string; skin: string | null; test: boolean }

export type EtatServeur = 'en-ligne' | 'hors-ligne' | 'maintenance'
export interface Statut { etat: EtatServeur; joueurs: number; max: number; message: string; boucle: string | null }

export interface Actu { titre: string; contenu: string; auteur: string; date: string; etiquette: string; lien: string | null }

export type Etape = 'repos' | 'verification' | 'telechargement' | 'java' | 'neoforge' | 'lancement' | 'en-jeu'
export interface Progression {
  etape: Etape
  libelle: string
  detail: string
  /** Entre 0 et 1, ou null quand la durée est inconnue. */
  part: number | null
  /** Octets par seconde. */
  vitesse: number
}

export interface Reglages {
  ramGo: number
  largeur: number
  hauteur: number
  pleinEcran: boolean
  /** Vide : Java 21 est fourni par le launcher. */
  java: string
  apresLancement: 'masquer' | 'garder'
  rejoindre: boolean
  sons: boolean
  /** De 0 à 100. */
  volume: number
  animations: boolean
}

export interface Machine { ramTotaleGo: number; ramMinGo: number; ramMaxGo: number; ramConseilleeGo: number }
export interface Demarrage {
  version: string; nomServeur: string; minecraft: string; neoforge: string; profil: Profil | null; avertissement: string | null
  reglages: Reglages; machine: Machine; modeTest: string | null; journal: string[]
}
export type MiseAJour =
  | { etat: 'inactive' | 'recherche' | 'a-jour' | 'echec' }
  | { etat: 'telechargement'; version: string; part: number }
  /** « dans » : secondes avant le redémarrage, ou null quand il attend la fermeture ou la fin de la partie. */
  | { etat: 'prete'; version: string; dans: number | null }
  | { etat: 'installation'; version: string }

export type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string }

/** Ce que l'interface peut demander. Rien d'autre ne traverse la frontière. */
export interface Commandes {
  demarrage(): Demarrage
  connexion(test: boolean): Profil
  annulerConnexion(): void
  deconnexion(): void
  statut(): Statut
  actus(): Actu[]
  jouer(): void
  annuler(): void
  reparer(): void
  viderCache(): number
  ouvrirDossier(): void
  choisirJava(): string | null
  enregistrerReglages(r: Reglages): Reglages
  copierJournal(): void
  ouvrirLien(url: string): void
  miseAJour(): MiseAJour
  chercherMiseAJour(): void
  installerMiseAJour(): void
  reporterMiseAJour(): void
  fenetre(action: 'reduire' | 'agrandir' | 'fermer'): void
}
export type NomCommande = keyof Commandes
export const COMMANDES: NomCommande[] = ['demarrage', 'connexion', 'annulerConnexion', 'deconnexion', 'statut', 'actus', 'jouer', 'annuler', 'reparer', 'viderCache', 'ouvrirDossier', 'choisirJava', 'enregistrerReglages', 'copierJournal', 'ouvrirLien', 'miseAJour', 'chercherMiseAJour', 'installerMiseAJour', 'reporterMiseAJour', 'fenetre']

export interface Evenements { progression: Progression; journal: string[]; plantage: string; miseAJour: MiseAJour }

export type Pont = { [K in NomCommande]: (...a: Parameters<Commandes[K]>) => Promise<Resultat<ReturnType<Commandes[K]>>> } & {
  ecouter<K extends keyof Evenements>(nom: K, f: (v: Evenements[K]) => void): () => void
}