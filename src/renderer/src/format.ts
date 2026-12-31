import type { MiseAJour } from '../../commun/types'

export const jour = (iso: string): string => iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : ''
/** « 3 h 05 », « 12 min ». */
export const duree = (s: number): string => { const m = Math.ceil(s / 60), h = Math.floor(m / 60); return h ? `${h} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}` : `${m} min` }
export const vitesse = (o: number): string => o > 1e6 ? `${(o / 1e6).toFixed(1).replace('.', ',')} Mo/s` : `${Math.round(o / 1e3)} Ko/s`

/** État de la mise à jour du launcher, en une phrase. */
export function etatLauncher(m: MiseAJour): string {
  switch (m.etat) {
    case 'inactive': return 'Mise à jour coupée en développement'
    case 'recherche': return "Recherche d'une mise à jour"
    case 'a-jour': return 'À jour'
    case 'echec': return 'Vérification impossible, nouvel essai plus tard'
    case 'telechargement': return `Version ${m.version} : ${Math.floor(m.part * 100)} %`
    case 'prete': return m.propose ? `Version ${m.version} prête` : m.dans === null ? `Version ${m.version} prête, installée au prochain redémarrage` : `Version ${m.version}, redémarrage dans ${m.dans} s`
    case 'installation': return `Installation de la version ${m.version}`
  }
}
/** « 48 Ko », « 1,2 Mo ». */
export const poids = (o: number): string => o >= 1e6 ? `${(o / 1e6).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(o / 1e3))} Ko`
