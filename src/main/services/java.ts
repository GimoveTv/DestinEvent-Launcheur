import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, join, normalize } from 'node:path'
import { ErreurJoueur, estPanneReseau, lireJson } from './reseau'
import type { Telechargeur } from './telechargement'

const CATALOGUE = 'https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json'
interface Entree { type: 'file' | 'directory' | 'link'; downloads?: { raw: { sha1: string; size: number; url: string } } }

export const versionJava = (java: string): Promise<number | null> => new Promise(ok => {
  execFile(java, ['-version'], { windowsHide: true, timeout: 10000 }, (e, _s, err) => {
    const m = /version "(\d+)/.exec(err)
    ok(e || !m ? null : Number(m[1]))
  })
})

/** Le Java choisi par le joueur s'il convient, sinon le Java 21 officiel de Mojang, vérifié fichier par fichier. */
export async function assurerJava(choisi: string, racine: string, t: Telechargeur): Promise<string> {
  if (choisi) {
    t.progres('java', 'Vérification de Java')
    const v = await versionJava(choisi)
    if (v !== 21) throw new ErreurJoueur(v ? `Le Java choisi est la version ${v}. Il faut Java 21 : corrige le chemin ou vide-le dans les paramètres.` : 'Le Java choisi ne démarre pas. Corrige le chemin ou vide-le dans les paramètres.')
    return choisi
  }
  const dossier = join(racine, 'java21'), copie = join(racine, 'java21.json')
  let fichiers: Record<string, Entree>
  try {
    const tout = await lireJson<Record<string, Record<string, { manifest: { url: string } }[]>>>(CATALOGUE, { signal: t.signal })
    const url = tout['windows-x64']?.['java-runtime-delta']?.[0]?.manifest.url
    if (!url) throw new ErreurJoueur('Java 21 est introuvable chez Mojang. Installe Java 21 et indique son chemin dans les paramètres.')
    fichiers = (await lireJson<{ files: Record<string, Entree> }>(url, { signal: t.signal })).files
    await mkdir(dirname(copie), { recursive: true })
    await writeFile(copie, JSON.stringify(fichiers))
  } catch (e) {
    if (!estPanneReseau(e) || !existsSync(copie)) throw e
    fichiers = JSON.parse(await readFile(copie, 'utf8'))
  }
  await t.assurer('Java 21', Object.entries(fichiers).flatMap(([c, f]) => {
    if (!f.downloads) return []
    if (c.split('/').includes('..')) throw new Error(`Chemin Java refusé : ${c}`)
    return [{ url: f.downloads.raw.url, sha1: f.downloads.raw.sha1, taille: f.downloads.raw.size, chemin: join(dossier, normalize(c)) }]
  }))
  return join(dossier, 'bin', 'javaw.exe')
}