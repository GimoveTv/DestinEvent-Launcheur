// Fabrique le dossier à mettre en ligne : manifest.json, le mod DestinEvent, le pack de ressources et la config.
// Les autres mods restent téléchargés chez Modrinth, à la source.  Usage : npm run manifeste [-- dossier-de-sortie [adresse-publique]]
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { recopierCommun } from './commun.mjs'
import { packHorreur } from './pack.mjs'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
// Dossier du serveur : à côté du launcher, sinon DESTIN_PROJET, sinon DestinEventMC sur le Bureau.
const projet = [join(app, '../..'), process.env.DESTIN_PROJET, join(homedir(), 'Desktop/DestinEventMC')].find(p => p && existsSync(join(p, 'joueurs/mods')))
if (!projet) throw new Error('Dossier DestinEventMC introuvable : indique son chemin dans DESTIN_PROJET.')
const config = JSON.parse(readFileSync(join(app, 'config/launcher.config.json'), 'utf8'))
const sortie = resolve(process.argv[2] ?? join(projet, 'launcher/web/launcher/manifeste'))
const base = process.argv[3] ?? new URL('.', config.urls.manifestes[0]).href
const sha1 = d => createHash('sha1').update(d).digest('hex')

const jars = readdirSync(join(projet, 'joueurs/mods')).filter(f => /^destinevent-.*\.jar$/.test(f))
if (jars.length !== 1) throw new Error(`Il faut un seul destinevent-*.jar dans joueurs/mods (trouvés : ${jars.length})`)
const version = /-([\d.]+)\.jar$/.exec(jars[0])[1]

const fichiers = JSON.parse(readFileSync(join(projet, 'outils/mods_tiers/index.json'), 'utf8'))
  .filter(m => m.client !== 'unsupported').map(m => ({ chemin: `mods/${m.fichier}`, url: m.url, sha1: m.sha1, taille: m.taille }))
const maison = [
  [`mods/${jars[0]}`, readFileSync(join(projet, 'joueurs/mods', jars[0]))],
  ['resourcepacks/DestinEvent-Horreur.zip', packHorreur()],
  ...readdirSync(join(projet, 'joueurs/config'), { recursive: true, withFileTypes: true }).filter(f => f.isFile())
    .map(f => join(f.parentPath, f.name)).sort().map(f => [relative(join(projet, 'joueurs'), f).replaceAll('\\', '/'), readFileSync(f)])
]
// Seul le sous-dossier « fichiers », entièrement refait ici, est vidé.
if (existsSync(join(sortie, 'manifest.json'))) rmSync(join(sortie, 'fichiers'), { recursive: true, force: true })
for (const [chemin, d] of maison) {
  const f = join(sortie, 'fichiers', chemin)
  mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, d)
  fichiers.push({ chemin, url: new URL(`fichiers/${chemin}`, base).href, sha1: sha1(d), taille: d.length })
}
const manifeste = { format: 1, version, ...config.versionsParDefaut, packsActifs: ['DestinEvent-Horreur.zip'], fichiers }
writeFileSync(join(sortie, 'manifest.json'), JSON.stringify(manifeste, null, 2) + '\n')
// Le site du projet reçoit aussi ce qu'il partage avec le launcher.
const web = join(projet, 'launcher/web')
if (sortie === join(web, 'launcher/manifeste')) console.log(`Site : ${recopierCommun(app, web)} fichiers partagés recopiés`)
console.log(`Manifeste ${version} : ${fichiers.length} fichiers\nÀ mettre en ligne : ${sortie}\nAdresse attendue : ${base}`)