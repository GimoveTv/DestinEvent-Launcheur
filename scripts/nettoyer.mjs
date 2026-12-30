// Après une compilation réussie, ne garde dans dist que la version qui vient d'être faite.
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

const racine = resolve(import.meta.dirname, '..'), dist = resolve(process.argv[2] ?? join(racine, 'dist'))
const { version } = JSON.parse(readFileSync(join(racine, 'package.json'), 'utf8'))
const installateur = `DestinEvent-Installateur-${version}.exe`
if (!existsSync(join(dist, installateur))) { console.error(`${installateur} est absent de dist : rien n'est effacé.`); process.exit(1) }
// Uniquement ce que la compilation fabrique : un autre fichier posé là reste en place.
const vieux = readdirSync(dist).filter(n => /^DestinEvent-Installateur-.+\.exe(\.blockmap)?$/.test(n) ? n !== installateur && n !== `${installateur}.blockmap` : /^(win-unpacked|builder-debug\.yml|builder-effective-config\.yaml)$/.test(n))
for (const n of vieux) rmSync(join(dist, n), { recursive: true, force: true })
console.log(vieux.length ? `dist : ${vieux.join(', ')} effacés. Reste la version ${version}.` : `dist : déjà propre, version ${version}.`)
