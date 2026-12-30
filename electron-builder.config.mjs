import { readFileSync } from 'node:fs'

const { miseAJour } = JSON.parse(readFileSync(new URL('./config/launcher.config.json', import.meta.url), 'utf8'))
const github = miseAJour.githubProprietaire && miseAJour.githubDepot

export default {
  appId: 'fr.gimove.destinevent.launcher',
  productName: 'DestinEvent',
  directories: { output: 'dist', buildResources: 'build' },
  files: ['out/**', 'package.json'],
  extraResources: [{ from: 'config', to: 'config' }],
  win: { target: [{ target: 'nsis', arch: ['x64'] }], icon: 'build/icon.png' },
  nsis: {
    oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true, installerLanguages: ['fr_FR'], language: '1036',
    artifactName: 'DestinEvent-Installateur-${version}.${ext}', shortcutName: 'DestinEvent', deleteAppDataOnUninstall: false
  },
  // Sans dépôt GitHub renseigné, le launcher se compile quand même : seule sa mise à jour automatique est coupée.
  publish: github ? { provider: 'github', owner: miseAJour.githubProprietaire, repo: miseAJour.githubDepot } : null
}