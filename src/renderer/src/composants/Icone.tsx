/** Pictogrammes au trait, sur une grille de 24. */
const TRACES = {
  accueil: 'M4 11l8-7 8 7M6 9.500V20h12V9.500M10 20v-6h4v6',
  joueur: 'M8 4h8v8H8zM5 20v-2.500c0-2 1.500-3.500 3.500-3.500h7c2 0 3.500 1.500 3.500 3.500V20',
  actus: 'M4 5h13v14H6c-1.100 0-2-.9-2-2zM17 9h3v8c0 1.100-.9 2-2 2h-1M7 9h7M7 12.500h7M7 16h4',
  captures: 'M4 7.500h4L9.500 5h5L16 7.500h4V19H4zM12 10a3 3 0 1 0 0 6a3 3 0 1 0 0-6',
  journal: 'M4 5h16v14H4zM7.500 9.500l3 2.500-3 2.500M12.500 15h4',
  parametres: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5',
  amis: 'M4 5h16v11h-8l-4.500 4V16H4zM8 9h8M8 12.500h5',
  support: 'M4 7h16v3.500a1.500 1.500 0 0 0 0 3V17H4v-3.500a1.500 1.500 0 0 0 0-3zM14 7v2M14 11v2M14 15v2',
  dossier: 'M4 6h5.500l2 2.500H20V18H4z', fichier: 'M6.500 3.500h7l4 4v13h-11zM13.500 3.500v4h4', trombone: 'M17.500 11.500l-6 6a3.500 3.500 0 0 1-5-5l7-7a2.300 2.300 0 0 1 3.300 3.300l-6.500 6.500a1 1 0 0 1-1.500-1.500l5.500-5.500', retour: 'M14.500 6l-6 6 6 6',
  staff: 'M12 3l7 3v5.500c0 4.500-3 7.700-7 9.500-4-1.800-7-5-7-9.500V6zM9 12l2.200 2.200L15.500 10',
  son: 'M4 9.500h3.500L12 6v12l-4.500-3.500H4zM15.500 9.500c1.300 1.500 1.300 3.500 0 5M18 7c2.700 3 2.700 7 0 10',
  sonBas: 'M4 9.500h3.500L12 6v12l-4.500-3.500H4zM15.500 9.500c1.300 1.500 1.300 3.500 0 5',
  muet: 'M4 9.500h3.500L12 6v12l-4.500-3.500H4zM16 10l4 4M20 10l-4 4',
  texte: 'M6 3.500h8L18.500 8v12.500H6zM14 3.500V8h4.500M9 12h6.500M9 15.500h6.500', cadenas: 'M6 10.500h12V20H6zM8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500M12 14v2.500', sortie: 'M9 5H5v14h14v-4M13 5h6v6M19 5l-8 8',
  reduire: 'M6 12h12', agrandir: 'M6.500 6.500h11v11h-11z', fermer: 'M6.500 6.500l11 11M17.500 6.500l-11 11'
} as const

export type NomIcone = keyof typeof TRACES
export const Icone = ({ nom }: { nom: NomIcone }): React.JSX.Element => <svg className="picto" viewBox="0 0 24 24" aria-hidden="true"><path d={TRACES[nom]} /></svg>
