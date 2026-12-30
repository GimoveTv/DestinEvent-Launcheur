// Recopie dans le site ce qu'il partage avec le launcher : logo, décor, polices, textes légaux et installateur unique.
import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'

const POLICES = ['chakra-petch-latin-600-normal', 'chakra-petch-latin-700-italic', 'work-sans-latin-400-normal', 'work-sans-latin-600-normal', 'jetbrains-mono-latin-400-normal']

/** @param {string} app dossier du launcher  @param {string} web dossier du site */
export function recopierCommun(app, web) {
  const paires = [
    ['src/renderer/assets/logo.png', 'commun/logo.png'], ['src/renderer/assets/fond.png', 'commun/fond.png'], ['build/icon.png', 'commun/icone.png'],
    ['src/renderer/src/composants/scene.glsl', 'commun/scene.glsl'], ['src/commun/legal.json', 'commun/legal.json'],
    ['installateur/DestinEvent-Installateur.exe', 'telecharger/DestinEvent-Installateur.exe'],
    ...POLICES.map(p => [`node_modules/@fontsource/${p.split('-latin')[0]}/files/${p}.woff2`, `commun/polices/${p}.woff2`])
  ]
  for (const [de, vers] of paires) { mkdirSync(dirname(join(web, vers)), { recursive: true }); copyFileSync(join(app, de), join(web, vers)) }
  return paires.length
}
