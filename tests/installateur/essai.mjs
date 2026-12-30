// Essai de l'installateur unique, contre une fausse publication et un faux launcher : node tests/installateur/essai.mjs [dossier des images]
// Rien de la vraie installation n'est lu ni modifié. Les clés « essai-destin-… » sont retirées à la fin.
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const ici = import.meta.dirname, S = process.argv[2] ? resolve(process.argv[2]) : mkdtempSync(join(tmpdir(), 'essai-installateur-'))
mkdirSync(S, { recursive: true })
const exe = join(S, 'Installateur-essai.exe'), faux = join(S, 'faux.exe'), U = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\'
const reg = (...a) => { try { execFileSync('reg', a, { stdio: 'ignore' }) } catch { /* clé absente */ } }
execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(ici, '../../installateur/compiler.ps1'), '-Sortie', exe, '-Reglages', join(ici, 'Reglages.cs')], { stdio: 'inherit' })
execFileSync(join(process.env.windir, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'), ['/nologo', '/utf8output', '/target:winexe', `/out:${faux}`, join(ici, 'Faux.cs')], { stdio: 'inherit' })

const paquet = Buffer.concat([readFileSync(faux), Buffer.alloc(24e6)]), sha = createHash('sha512').update(paquet).digest('base64')
let mode = '', demandes = []
const yml = () => `version: 0.0.7\nfiles:\n  - url: Paquet-0.0.7.exe\n    sha512: ${sha}\n    size: ${paquet.length}\npath: Paquet-0.0.7.exe\nsha512: ${mode === 'abime' ? 'A'.repeat(86) + '==' : sha}\nreleaseDate: '2026-12-30T00:00:00.000Z'\n`
const site = createServer((q, r) => {
  demandes.push(`${q.url} ${q.headers.range ?? ''}`.trim())
  if (mode === 'panne') { r.statusCode = 503; return r.end() }
  if (q.url.startsWith('/latest.yml')) return r.end(yml())
  if (q.url !== '/Paquet-0.0.7.exe') { r.statusCode = 404; return r.end() }
  const d = Number(/bytes=(\d+)-/.exec(q.headers.range ?? '')?.[1] ?? 0), suite = paquet.subarray(d)
  r.writeHead(d ? 206 : 200, { 'Content-Length': suite.length, ...(d ? { 'Content-Range': `bytes ${d}-${paquet.length - 1}/${paquet.length}` } : {}) })
  if (mode === 'coupure' && !d) { r.write(suite.subarray(0, 9e6)); setTimeout(() => r.destroy(), 400) } else r.end(suite)
}).listen(8199, '127.0.0.1')

const poser = (cle, version, dossier, desinst) => {
  mkdirSync(dossier, { recursive: true }); copyFileSync(faux, join(dossier, 'EssaiDestin.exe'))
  for (const [k, n, v] of [[U + cle, 'Publisher', 'GimoveTv'], [U + cle, 'DisplayVersion', version], ['HKCU\\Software\\' + cle, 'InstallLocation', dossier], ...(desinst ? [[U + cle, 'QuietUninstallString', `"${desinst}" /currentuser /S`]] : [])]) reg('add', k, '/v', n, '/d', v, '/f')
}
const vider = () => { for (const c of ['nouveau', 'ancien']) { reg('delete', U + 'essai-destin-' + c, '/f'); reg('delete', 'HKCU\\Software\\essai-destin-' + c, '/f') } rmSync(join(S, 'installe'), { recursive: true, force: true }); rmSync(join(tmpdir(), 'EssaiDestin-installation'), { recursive: true, force: true }) }
let ok = 0, ko = 0
const voir = (c, t) => { c ? ok++ : ko++; console.log(`${c ? 'OK   ' : 'ECHEC'} ${t}`) }
const env = cas => ({ ...process.env, ESSAI_SORTIE: S, ESSAI_CAS: cas })
async function jouer(cas, m, preparer = () => {}) {
  vider(); mode = m; demandes = []; rmSync(join(S, cas + '.txt'), { force: true }); preparer(cas)
  const p = spawn(exe, { env: env(cas) }), fin = new Promise(f => p.on('exit', f))
  const garde = setTimeout(() => p.kill(), 40000); await fin; clearTimeout(garde); await new Promise(f => setTimeout(f, 400))
  return existsSync(join(S, cas + '.txt')) ? readFileSync(join(S, cas + '.txt'), 'utf8') : ''
}
const place = join(S, 'installe'), ancienne = () => poser('essai-destin-nouveau', '0.0.5', place)

let t = await jouer('neuf', '')
voir(/Installer DestinEvent 0\.0\.7/.test(t) && /> Paquet-0\.0\.7 \/S\r/.test(t) && /> EssaiDestin/.test(t), 'première installation : demande, installe, ouvre')
t = await jouer('maj', '', ancienne)
voir(!/Installer Destin/.test(t) && /Mise à jour 0\.0\.5 vers 0\.0\.7/.test(t) && /> Paquet-0\.0\.7 \/S --updated/.test(t) && /> EssaiDestin/.test(t), 'ancienne version : mise à jour sans clic, puis ouverture')
t = await jouer('jour', '', () => poser('essai-destin-nouveau', '0.0.7', place))
voir(/est à jour/.test(t) && !/> Paquet/.test(t) && /> EssaiDestin/.test(t) && demandes.length === 1, 'déjà à jour : rien de téléchargé, ouverture')
t = await jouer('ancien', '', () => { const d = join(S, 'vieux'); poser('essai-destin-ancien', '0.0.4', d, join(d, 'Desinstaller.exe')); copyFileSync(faux, join(d, 'Desinstaller.exe')) })
voir(/Mise à jour 0\.0\.4 vers 0\.0\.7/.test(t) && t.indexOf('> Paquet') < t.indexOf('> Desinstaller /currentuser /S') && /> EssaiDestin/.test(t), 'premier launcher : remplacé, puis désinstallé après seulement')
t = await jouer('coupure', 'coupure', ancienne)
voir(demandes.some(d => /bytes=\d+-/.test(d)) && /> EssaiDestin/.test(t), 'coupure réseau : reprise au même endroit (' + demandes.at(-1) + ')')
t = await jouer('abime', 'abime', ancienne)
voir(/ne correspond pas/.test(t) && !/> Paquet/.test(t) && !existsSync(join(tmpdir(), 'EssaiDestin-installation/Paquet-0.0.7.exe')), 'fichier abîmé : jamais lancé, effacé')
t = await jouer('panne', 'panne', ancienne)
voir(/Ouverture de la version installée/.test(t) && /> EssaiDestin/.test(t), 'GitHub en panne : ouvre la version déjà là')
t = await jouer('panne_neuf', 'panne')
voir(/« 503 »/.test(t) && !/>/.test(t), 'GitHub en panne sans launcher : message clair')
t = await jouer('ouvert', '', cas => { ancienne(); spawn(join(place, 'EssaiDestin.exe'), ['tenir'], { env: env(cas) }) })
voir(t.indexOf('Fermez DestinEvent') > 0 && t.indexOf('> Paquet') > t.indexOf('Fermez DestinEvent'), 'launcher ouvert : attend sa fermeture')

vider(); site.close(); site.closeAllConnections()
for (const f of [exe, faux]) rmSync(f, { force: true }); rmSync(join(S, 'vieux'), { recursive: true, force: true })
if (!process.argv[2]) rmSync(S, { recursive: true, force: true })
console.log(`BILAN installateur : ${ok} OK, ${ko} ECHEC`); process.exit(ko ? 1 : 0)
