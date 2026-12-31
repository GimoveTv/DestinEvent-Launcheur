/** Types partagés entre le processus principal, le preload et l'interface. */
import type { Usage } from './usages'

export interface Profil { pseudo: string; uuid: string; skin: string | null; test: boolean }

/** Skin d'un joueur : « fin » pour les bras de trois pixels, « ancien » pour une image de 64 × 32. */
export interface Skin { image: string; fin: boolean; ancien: boolean }

export type EtatServeur = 'en-ligne' | 'hors-ligne' | 'maintenance'
export interface Statut { etat: EtatServeur; joueurs: number; max: number; message: string; boucle: string | null }

/** Maintenance totale décidée par le staff : le launcher ne montre plus que ce message. */
export interface Fermeture { titre: string; texte: string; discord: string | null }

/** Ce que le staff décide pour tous les launchers. « fin » : sur l'horloge de ce PC, déjà corrigée. */
export interface Diffusion { id: string; texte: string; alerte: boolean }
export interface Decompte { titre: string; texte: string; fin: number }
export interface Regie { fermeture: Fermeture | null; diffusion: Diffusion | null; decompte: Decompte | null }
export const GENRES_SIGNAL = ['glitch', 'radio', 'avis', 'code'] as const
export interface Signal { id: number; genre: (typeof GENRES_SIGNAL)[number]; titre: string; texte: string }

/** Les boucles déjà vécues : numéros, dates et vies. Jamais de salle ni de piège. */
export interface BoucleVecue { boucle: number; debut: number; fin: number; perdues: number; issue: 'vecue' | 'blessee' | 'finale' }
export interface Dossier { matricule: string; arrivee: number | null; boucles: BoucleVecue[] }

export type Page = 'accueil' | 'joueur' | 'amis' | 'support' | 'actus' | 'captures' | 'journal' | 'parametres'
export interface Capture { nom: string; date: number; taille: number }
/** Le pack installé face à celui du site. « octets » : ce qu'il reste à télécharger. */
export interface EtatJeu { version: string; installe: boolean; pret: boolean; octets: number; packActif: boolean }
export interface Integrite { version: string; total: number; abimes: { chemin: string; raison: 'absent' | 'modifié' }[]; enTrop: string[]; /** Fichiers de Minecraft, Java ou NeoForge à reprendre. */ base: number }
export interface Point { nom: string; valeur: string; etat: 'vert' | 'orange' | 'rouge'; conseil: string }
/** Un ticket ouvert avec le staff. Un envoi de logs en est un aussi, de catégorie « logs ». */
export const CATEGORIES = { bug: 'Bug ou crash', jeu: 'Problème en jeu', rp: 'Question RP', autre: 'Autre' } as const
export type Categorie = keyof typeof CATEGORIES
export type StatutTicket = 'ouvert' | 'attente' | 'repondu' | 'ferme'
export interface Ticket { id: number; categorie: Categorie | 'logs'; titre: string; statut: StatutTicket; cree: number; maj: number; nonLus: number }
export interface MessageTicket { id: number; staff: boolean; auteur: string; texte: string; date: number; pieces: { genre: 'logs' | 'image'; nom: string; taille: number }[] }
export interface FilTicket extends Ticket { messages: MessageTicket[] }
/** « piece » : le chemin d'une image ou d'un fichier texte de ce PC, lu et nettoyé avant l'envoi. */
export interface Joint { logs: boolean; piece: string | null }
export interface NouveauTicket extends Joint { categorie: Categorie; titre: string; texte: string }

/** L'explorateur de fichiers du launcher. */
export interface Entree { nom: string; chemin: string; dossier: boolean; taille: number; date: number }
export interface Lieu { nom: string; chemin: string }
export interface Vue { chemin: string; fil: Lieu[]; entrees: Entree[]; coupe: boolean }
export interface Apercu { image: string; largeur: number; hauteur: number }

export interface Signalement { genre: 'bug' | 'comportement'; cible: string; texte: string }

/** Temps passé en jeu sur ce PC, en secondes. « semaine » : les sept derniers jours, aujourd'hui en dernier. */
export interface TempsJeu { total: number; parties: number; longue: number; derniere: number | null; semaine: number[] }
/** Le personnage du joueur, vu par le serveur. viesMax vaut 0 pour le staff, qui ne joue pas ses vies. */
export interface MonPersonnage { nom: string; vies: number; viesMax: number; elimine: boolean; boucle: number }

export interface Actu { id: string; titre: string; contenu: string; auteur: string; date: string; etiquette: string; lien: string | null }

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
  /** Cache à l'écran ce qui ne doit pas passer en direct. */
  streamer: boolean
  notifications: boolean
  /** Montre l'activité sur le profil Discord. */
  discord: boolean
  /** Petit aide-mémoire au moment de jouer. */
  rappel: boolean
  /** Télécharge les mises à jour du jeu avant la session. */
  avance: boolean
  /** Distance de vue imposée au jeu, en chunks. 0 : celle du joueur. */
  distance: number
  logsDetailles: boolean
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
export type ActionEssai = 'entrer' | 'quitter' | 'demande' | 'message' | 'maintenance' | 'erreur' | 'derniere-vie' | 'elimine' | 'rebours' | 'annonce' | 'panne' | 'reponse' | Signal['genre']

export type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string }

/** Ce que l'interface peut demander. Rien d'autre ne traverse la frontière. */
export interface Commandes {
  demarrage(): Demarrage
  connexion(test: boolean): Profil
  annulerConnexion(): void
  /** Rend le profil à afficher : le faux joueur, ou le vrai compte quand on quitte le test. */
  essai(action: ActionEssai): Profil | null
  deconnexion(): void
  /** « frais » : le staff ou le jeu vient de changer quelque chose, on relit aussi le site. */
  statut(frais: boolean): Statut
  regie(): Regie
  signaux(): Signal[]
  staff(): boolean
  /** « n » change à chaque modification du panneau staff, « t » quand un ticket bouge, « s » quand la partie ouvre, change de boucle ou de nombre de joueurs. */
  direct(): { n: string; t: string; s: string }
  temps(uuid: string): TempsJeu
  personnage(): MonPersonnage | null
  dossier(): Dossier | null
  etatJeu(): EtatJeu
  /** Installe tout sans ouvrir le jeu, et ne reprend que ce qui manque ou a changé. */
  precharger(): void
  controler(): Integrite | null
  diagnostic(): Point[]
  captures(): Capture[]
  imageCapture(nom: string, grande: boolean): string
  copierCapture(nom: string): void
  montrerCaptures(nom: string | null): void
  signaler(s: Signalement): void
  /** Rend le numéro du ticket créé. */
  envoyerJournal(plantage: boolean): number
  tickets(): Ticket[]
  /** Lire un ticket le marque comme lu. */
  ticket(id: number): FilTicket
  ouvrirTicket(t: NouveauTicket): number
  relancerTicket(id: number, texte: string, joint: Joint): void
  fermerTicket(id: number): void
  raccourcis(usage: Usage): Lieu[]
  explorer(usage: Usage, chemin: string): Vue
  apercu(chemin: string): Apercu | null
  /** Sélecteur de Windows, quand l'explorateur intégré ne peut pas lire un dossier. */
  choisirAutrement(usage: Usage): string | null
  exporterReglages(dossier: string): string
  importerReglages(fichier: string): Reglages
  changerSkin(fichier: string, fin: boolean): Profil
  actus(): Actu[]
  jouer(): void
  annuler(): void
  reparer(): void
  viderCache(): number
  ouvrirDossier(): void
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
export const COMMANDES: NomCommande[] = ['demarrage', 'connexion', 'annulerConnexion', 'essai', 'deconnexion', 'statut', 'regie', 'signaux', 'staff', 'direct', 'temps', 'personnage', 'dossier', 'etatJeu', 'precharger', 'controler', 'diagnostic', 'captures', 'imageCapture', 'copierCapture', 'montrerCaptures', 'signaler', 'envoyerJournal', 'tickets', 'ticket', 'ouvrirTicket', 'relancerTicket', 'fermerTicket', 'raccourcis', 'explorer', 'apercu', 'choisirAutrement', 'exporterReglages', 'importerReglages', 'changerSkin', 'actus', 'jouer', 'annuler', 'reparer', 'viderCache', 'ouvrirDossier', 'enregistrerReglages', 'copierJournal', 'ouvrirLien', 'miseAJour', 'chercherMiseAJour', 'installerMiseAJour', 'reporterMiseAJour', 'amis', 'skin', 'ajouterAmi', 'agirAmi', 'messages', 'envoyerMessage', 'ouvrirPanel', 'fenetre']

export interface Evenements { progression: Progression; journal: string[]; plantage: string; miseAJour: MiseAJour; avis: string; aller: Page; skin: { uuid: string; skin: Skin } }
/** La liste que le pont laisse passer. Oublier un évènement ici ne compile pas : l'interface planterait en l'écoutant. */
export const EVENEMENTS = Object.keys({ progression: true, journal: true, plantage: true, miseAJour: true, avis: true, aller: true, skin: true } satisfies Record<keyof Evenements, true>)

export type Pont = { [K in NomCommande]: (...a: Parameters<Commandes[K]>) => Promise<Resultat<ReturnType<Commandes[K]>>> } & {
  ecouter<K extends keyof Evenements>(nom: K, f: (v: Evenements[K]) => void): () => void
}