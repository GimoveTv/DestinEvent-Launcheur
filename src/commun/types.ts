/** Types partagés entre le processus principal, le preload et l'interface. */
export interface Profil { pseudo: string; uuid: string; skin: string | null; test: boolean }

/** Skin d'un joueur : « fin » pour les bras de trois pixels, « ancien » pour une image de 64 × 32. */
export interface Skin { image: string; fin: boolean; ancien: boolean }

export type EtatServeur = 'en-ligne' | 'hors-ligne' | 'maintenance'
export interface Statut { etat: EtatServeur; joueurs: number; max: number; message: string; boucle: string | null }

/** Maintenance totale décidée par le staff : le launcher ne montre plus que ce message. */
export interface Fermeture { titre: string; texte: string; discord: string | null }

/** Temps passé en jeu sur ce PC, en secondes. « semaine » : les sept derniers jours, aujourd'hui en dernier. */
export interface TempsJeu { total: number; parties: number; longue: number; derniere: number | null; semaine: number[] }
/** Le personnage du joueur, vu par le serveur. viesMax vaut 0 pour le staff, qui ne joue pas ses vies. */
export interface MonPersonnage { nom: string; vies: number; viesMax: number; elimine: boolean; boucle: number }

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
  /** Montre l'entrée du panel staff. Coupé par défaut. */
  accesStaff: boolean
}

export interface Machine { ramTotaleGo: number; ramMinGo: number; ramMaxGo: number; ramConseilleeGo: number }
export interface Demarrage {
  version: string; site: string; nomServeur: string; minecraft: string; neoforge: string; profil: Profil | null; avertissement: string | null
  reglages: Reglages; machine: Machine; modeTest: string | null; journal: string[]
}
export type MiseAJour =
  | { etat: 'inactive' | 'recherche' | 'a-jour' | 'echec' }
  | { etat: 'telechargement'; version: string; part: number }
  /** « dans » : secondes avant le redémarrage, ou null quand il attend. « propose » : la partie vient de finir, on demande au joueur. */
  | { etat: 'prete'; version: string; dans: number | null; propose: boolean }
  | { etat: 'installation'; version: string }

export type Presence = 'en-jeu' | 'en-ligne' | 'hors-ligne'
export interface Ami { uuid: string; pseudo: string; presence: Presence; vu: number | null; nonLus: number }
export interface Amis { amis: Ami[]; recues: Ami[]; envoyees: Ami[]; bloques: Ami[]; recents: { uuid: string; pseudo: string; vu: number; presence?: Presence }[] }
export interface MessageAmi { id: number; moi: boolean; texte: string; date: number; lu: boolean }
export const GESTES = ['accepter', 'retirer', 'bloquer', 'debloquer'] as const
export type Geste = (typeof GESTES)[number]

/** Mode test : entrer, quitter, ou provoquer une situation. */
export type ActionEssai = 'entrer' | 'quitter' | 'demande' | 'message' | 'maintenance' | 'erreur'

export type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string }

/** Ce que l'interface peut demander. Rien d'autre ne traverse la frontière. */
export interface Commandes {
  demarrage(): Demarrage
  connexion(test: boolean): Profil
  annulerConnexion(): void
  /** Rend le profil à afficher : le faux joueur, ou le vrai compte quand on quitte le test. */
  essai(action: ActionEssai): Profil | null
  deconnexion(): void
  statut(): Statut
  fermeture(): Fermeture | null
  staff(): boolean
  /** Change à chaque modification faite dans le panneau staff. */
  direct(): string
  temps(uuid: string): TempsJeu
  personnage(): MonPersonnage | null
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
  amis(): Amis
  skin(uuid: string): Skin | null
  ajouterAmi(pseudo: string): 'ami' | 'demande'
  agirAmi(uuid: string, geste: Geste): void
  messages(uuid: string): MessageAmi[]
  envoyerMessage(uuid: string, texte: string): MessageAmi
  ouvrirPanel(): void
  fenetre(action: 'reduire' | 'agrandir' | 'fermer'): void
}
export type NomCommande = keyof Commandes
export const COMMANDES: NomCommande[] = ['demarrage', 'connexion', 'annulerConnexion', 'essai', 'deconnexion', 'statut', 'fermeture', 'staff', 'direct', 'temps', 'personnage', 'actus', 'jouer', 'annuler', 'reparer', 'viderCache', 'ouvrirDossier', 'choisirJava', 'enregistrerReglages', 'copierJournal', 'ouvrirLien', 'miseAJour', 'chercherMiseAJour', 'installerMiseAJour', 'reporterMiseAJour', 'amis', 'skin', 'ajouterAmi', 'agirAmi', 'messages', 'envoyerMessage', 'ouvrirPanel', 'fenetre']

export interface Evenements { progression: Progression; journal: string[]; plantage: string; miseAJour: MiseAJour }

export type Pont = { [K in NomCommande]: (...a: Parameters<Commandes[K]>) => Promise<Resultat<ReturnType<Commandes[K]>>> } & {
  ecouter<K extends keyof Evenements>(nom: K, f: (v: Evenements[K]) => void): () => void
}