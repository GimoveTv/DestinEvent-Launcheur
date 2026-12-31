import { app, BrowserWindow, clipboard, dialog, ipcMain, safeStorage, session, shell } from 'electron'
import electronUpdater from 'electron-updater'
import { mkdirSync } from 'node:fs'
import { rm, stat, readdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import type { Commandes, Evenements, NomCommande, Progression } from '../commun/types'
import { chargerConfig } from './config'
import { fenetreMicrosoft } from './fenetreMicrosoft'
import { fenetrePanel, fermerPanel } from './fenetrePanel'
import { Journal } from './journal'
import { ReglagesFichier } from './reglages'
import { Communaute } from './services/amis'
import { Auth, expliquer } from './services/auth'
import { Demo } from './services/demo'
import { assurerJava } from './services/java'
import { lancer, Minecraft, rapportPlantage } from './services/minecraft'
import { MiseAJourLauncher } from './services/miseAJour'
import { ErreurJoueur, urlSure } from './services/reseau'
import { Skins } from './services/skins'
import { lireDirect, lireStatut, recupererActus, recupererFermeture } from './services/statut'
import { recupererManifeste, synchroniser } from './services/synchro'
import { Temps } from './services/temps'
import { Telechargeur } from './services/telechargement'

const dev = !app.isPackaged
if (dev) try { process.loadEnvFile(join(app.getAppPath(), '.env')) } catch { /* facultatif */ }
if (dev && process.env.DESTIN_DONNEES) app.setPath('userData', process.env.DESTIN_DONNEES)
else app.setPath('userData', join(app.getPath('appData'), 'DestinEvent'))
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

const donnees = app.getPath('userData'), racine = join(donnees, 'minecraft'), jeu = join(donnees, 'jeu'), cache = join(racine, 'cache')
const config = chargerConfig(dev ? app.getAppPath() : process.resourcesPath, dev)
const pseudoTest = dev && /^\w{3,16}$/.test(process.env.DESTIN_TEST ?? '') ? process.env.DESTIN_TEST! : null

let fenetre: BrowserWindow | null = null
const emettre = <K extends keyof Evenements>(nom: K, v: Evenements[K]): void => { if (fenetre && !fenetre.isDestroyed()) fenetre.webContents.send(`evt:${nom}`, v) }

function demarrer(): void {
  for (const d of [donnees, cache, jeu]) mkdirSync(d, { recursive: true })
  const journal = new Journal(join(donnees, 'launcher.log'), l => emettre('journal', l))
  const noter = (t: string): void => journal.ecrire(t)
  const reglages = new ReglagesFichier(join(donnees, 'reglages.json'))
  noter(`DestinEvent ${app.getVersion()} · Windows ${process.getSystemVersion()} · ${reglages.machine.ramTotaleGo} Go de RAM`)

  const auth = new Auth(config.microsoftClientId, join(donnees, 'session.bin'),
    { disponible: () => safeStorage.isEncryptionAvailable(), chiffrer: t => safeStorage.encryptString(t), dechiffrer: b => safeStorage.decryptString(b) },
    url => shell.openExternal(url), noter,
    config.microsoftRedirection, (url, retour, signal) => fenetreMicrosoft(fenetre, url, retour, signal))

  const communaute = new Communaute({ site: config.urls.site, mojang: config.mojang, compte: () => auth.compte(), essai: dev && !!process.env.DESTIN_MOJANG })

  const skins = new Skins(config.mojang)
  const temps = new Temps(join(donnees, 'temps.json'))

  let travail: AbortController | null = null, partie = false, connexions = 0
  /** Mode test : tant qu'il est là, il répond à la place du compte, du site et du jeu. */
  let demo: Demo | null = null
  const quitterDemo = (): void => { if (demo) { travail?.abort(); demo.fermer(); demo = null } }
  electronUpdater.autoUpdater.logger = null
  const maj = new MiseAJourLauncher(electronUpdater.autoUpdater, {
    fichier: join(donnees, 'mise-a-jour.json'), version: app.getVersion(),
    occupe: () => !!travail || partie || connexions > 0, emettre: m => emettre('miseAJour', m), noter
  })
  // En développement ou sans dépôt GitHub, le launcher s'ouvre directement.
  const ouverture = !dev && config.miseAJour.githubProprietaire && config.miseAJour.githubDepot ? maj.demarrer() : Promise.resolve()
  const progres = (p: Progression): void => emettre('progression', p)
  const repos = (): void => progres({ etape: 'repos', libelle: '', detail: '', part: null, vitesse: 0 })

  /** Vérifie et installe tout ; un seul travail à la fois. */
  async function preparer(jouer: boolean, toutVerifier: boolean): Promise<void> {
    if (partie) throw new ErreurJoueur('Le jeu est déjà ouvert.')
    if (travail) throw new ErreurJoueur('Une installation est déjà en cours.')
    if (maj.etat.etat === 'installation') throw new ErreurJoueur('Le launcher se met à jour et va redémarrer.')
    const ce = travail = new AbortController()
    try {
      const r = reglages.valeur
      progres({ etape: 'verification', libelle: 'Lecture de la liste des mods', detail: '', part: null, vitesse: 0 })
      const compte = jouer ? await auth.compte() : null
      const t = new Telechargeur(join(cache, 'verifies.json'), ce.signal, progres, noter, toutVerifier)
      const m = await recupererManifeste(config, ce.signal)
      noter(`Pack ${m.version} · Minecraft ${m.minecraft} · NeoForge ${m.neoforge}`)
      const java = await assurerJava(r.java, racine, t)
      const mc = new Minecraft(racine, t, noter)
      const installation = await mc.installer(m.minecraft, m.neoforge, java)
      const adresse = `${config.serveur.hote}:${config.serveur.port}`
      // Le bouton « Entrer dans Val-Cendre » du menu du jeu mène toujours au bon serveur.
      await synchroniser(m, jeu, cache, t, noter, { 'config/destinevent-client.toml': { adresse_serveur: JSON.stringify(adresse) } })
      if (!compte) { noter('Vérification terminée : tout est en ordre'); return }
      progres({ etape: 'lancement', libelle: 'Ouverture de Minecraft', detail: '', part: null, vitesse: 0 })
      const args = await mc.commande(installation, compte, r, jeu, r.rejoindre ? adresse : null, app.getVersion())
      ce.signal.throwIfAborted()
      suivre(java, args, compte.jeton, compte.uuid)
    } catch (e) {
      if (ce.signal.aborted) { noter('Annulé'); return }
      noter(`ERREUR ${e instanceof Error ? e.stack ?? e.message : e}`)
      throw e
    } finally { travail = null; if (!partie) { repos(); maj.libre() } }
  }

  async function jouerPourVoir(d: Demo): Promise<void> {
    if (travail || partie) throw new ErreurJoueur('Une installation est déjà en cours.')
    const ce = travail = new AbortController()
    try { await d.jouer(ce.signal, progres) }
    catch (e) { if (!ce.signal.aborted) throw e }
    finally { travail = null; repos(); maj.libre() }
  }

  function suivre(java: string, args: string[], jeton: string, uuid: string): void {
    const debut = Date.now(), p = lancer(java, args, jeu, t => noter(jeton.length > 8 ? t.replaceAll(jeton, '<jeton masqué>') : t))
    partie = true
    maj.jeuOuvert()
    temps.debut(uuid)
    const compteur = setInterval(() => temps.battre(), 60000)
    let visible = false, clos = false
    const montrer = (): void => {
      if (visible || clos) return
      visible = true
      progres({ etape: 'en-jeu', libelle: 'La partie est en cours', detail: '', part: null, vitesse: 0 })
      if (reglages.valeur.apresLancement === 'masquer') fenetre?.hide()
    }
    // On ne s'efface qu'une fois le jeu bien parti : un plantage au démarrage reste visible.
    const minuteur = setTimeout(montrer, 12000)
    const finir = async (code: number | null, erreur?: Error): Promise<void> => {
      if (clos) return
      clos = true; clearTimeout(minuteur); clearInterval(compteur); temps.fin(); partie = false
      noter(`Le jeu s'est fermé (code ${code ?? '?'})`)
      repos()
      const rapport = await rapportPlantage(jeu, debut).catch(() => null)
      if (rapport) noter(rapport)
      if (fenetre && !fenetre.isDestroyed()) fenetre.show()
      maj.jeuFerme()
      if (erreur || code !== 0 || rapport) emettre('plantage', erreur ? `Minecraft n'a pas pu démarrer : ${erreur.message}` : "Minecraft s'est arrêté à cause d'une erreur. Copie les logs et envoie-les au staff.")
    }
    p.on('error', e => void finir(null, e)).on('exit', c => void finir(c))
    noter(`Minecraft lancé (processus ${p.pid ?? '?'})`)
  }

  const commandes: { [K in NomCommande]: (...a: Parameters<Commandes[K]>) => ReturnType<Commandes[K]> | Promise<ReturnType<Commandes[K]>> } = {
    async demarrage() {
      await ouverture
      quitterDemo()
      let avertissement: string | null = null
      if (!auth.profil) try { await auth.reprendre() } catch (e) { avertissement = expliquer(e) }
      return { version: app.getVersion(), site: config.urls.site, nomServeur: config.serveur.nom, ...config.versionsParDefaut, profil: auth.profil, avertissement, reglages: reglages.valeur, machine: reglages.machine, modeTest: pseudoTest, journal: journal.lignes }
    },
    async connexion(test) {
      connexions++
      try {
        const p = test && pseudoTest ? auth.connecterTest(pseudoTest) : await auth.connecter()
        fenetre?.show(); fenetre?.focus()
        return p
      } finally { connexions--; maj.libre() }
    },
    annulerConnexion: () => auth.annuler(),
    essai(action) {
      if (action === 'quitter') { quitterDemo(); return auth.profil }
      if (action === 'entrer') {
        if (!reglages.valeur.accesStaff) throw new ErreurJoueur("Active d'abord l'accès au panel staff dans les paramètres.")
        if (travail || partie || connexions) throw new ErreurJoueur('Attends la fin du jeu ou du téléchargement.')
        demo ??= new Demo(auth.profil, u => skins.lire(u))
        return demo.profil
      }
      if (!demo) throw new ErreurJoueur('Le mode test est fermé.')
      if (action === 'demande') demo.demande()
      else if (action === 'message') demo.message()
      else if (action === 'maintenance') demo.travaux = !demo.travaux
      else if (action === 'erreur') { noter('Mode test : faux plantage, le jeu va bien'); emettre('plantage', "Minecraft s'est arrêté à cause d'une erreur. Copie les logs et envoie-les au staff.") }
      return demo.profil
    },
    async deconnexion() { if (demo) { quitterDemo(); return } await communaute.quitter(); await auth.deconnecter() },
    statut: () => lireStatut(config),
    fermeture: () => demo?.fermeture() ?? recupererFermeture(config),
    staff: () => demo ? true : communaute.staff(),
    direct: () => lireDirect(config),
    temps: uuid => demo ? demo.temps : temps.lire(String(uuid)),
    personnage: () => demo ? demo.personnage : communaute.personnage(),
    actus: () => recupererActus(config),
    jouer: () => demo ? jouerPourVoir(demo) : preparer(true, false),
    annuler: () => travail?.abort(),
    reparer: () => preparer(false, true),
    async viderCache() {
      if (travail || partie) throw new ErreurJoueur('Attends la fin du jeu ou du téléchargement.')
      let octets = 0
      // Uniquement ce qui se refait tout seul : installateur, vieux logs et rapports de plantage.
      for (const d of [join(jeu, 'logs'), join(jeu, 'crash-reports'), cache]) for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) {
        if (!e.isFile() || (d === cache && !/\.(jar|log|part)$/.test(e.name))) continue
        const f = join(d, e.name)
        octets += (await stat(f)).size
        await unlink(f).catch(() => {})
      }
      await session.defaultSession.clearCache()
      await rm(join(cache, 'verifies.json'), { force: true })
      return octets
    },
    ouvrirDossier: async () => { await shell.openPath(jeu) },
    async choisirJava() {
      const r = await dialog.showOpenDialog(fenetre!, { title: 'Choisir java.exe (Java 21)', properties: ['openFile'], filters: [{ name: 'Java', extensions: ['exe'] }] })
      const f = r.filePaths[0] ?? null
      if (f && !/[\\/]javaw?\.exe$/i.test(f)) throw new ErreurJoueur('Choisis le fichier java.exe ou javaw.exe.')
      return f
    },
    enregistrerReglages(r) {
      if (r?.java && !/[\\/]javaw?\.exe$/i.test(r.java)) throw new ErreurJoueur('Le chemin Java doit finir par java.exe ou javaw.exe.')
      const v = reglages.enregistrer(r)
      if (!v.accesStaff) fermerPanel()
      return v
    },
    copierJournal: () => clipboard.writeText(journal.lignes.join('\n')),
    ouvrirLien: url => shell.openExternal(urlSure(String(url))),
    miseAJour: () => maj.etat,
    chercherMiseAJour: () => maj.chercher(),
    installerMiseAJour() {
      if (travail || partie) throw new ErreurJoueur('Attends la fin du jeu ou du téléchargement.')
      if (maj.etat.etat === 'prete') maj.installer()
    },
    reporterMiseAJour: () => maj.reporter(),
    amis: () => demo ? demo.amis() : communaute.amis(),
    skin: uuid => demo ? demo.skin(String(uuid)) : skins.lire(String(uuid)),
    ajouterAmi: pseudo => demo ? demo.ajouter(String(pseudo).trim()) : communaute.ajouter(String(pseudo).trim()),
    agirAmi: (uuid, geste) => demo ? demo.agir(String(uuid), geste) : communaute.agir(String(uuid), geste),
    messages: uuid => demo ? demo.messages(String(uuid)) : communaute.messages(String(uuid)),
    envoyerMessage: (uuid, texte) => demo ? demo.ecrire(String(uuid), String(texte)) : communaute.ecrire(String(uuid), String(texte)),
    ouvrirPanel() {
      if (!reglages.valeur.accesStaff) throw new ErreurJoueur("Active d'abord l'accès au panel staff dans les paramètres.")
      fenetrePanel(config.urls.site)
    },
    fenetre: action => { if (action === 'fermer') fenetre?.close(); else if (action === 'reduire') fenetre?.minimize(); else if (fenetre?.isMaximized()) fenetre.unmaximize(); else fenetre?.maximize() }
  }
  for (const [nom, f] of Object.entries(commandes)) ipcMain.handle(`cmd:${nom}`, async (e, ...a: unknown[]) => {
    // Seule notre page, dans son cadre principal, peut donner des ordres.
    if (e.sender !== fenetre?.webContents || e.senderFrame !== fenetre.webContents.mainFrame) return { ok: false, erreur: 'Refusé' }
    try { return { ok: true, valeur: await (f as (...x: unknown[]) => unknown)(...a) } }
    catch (x) { const erreur = expliquer(x); if (!['amis', 'messages', 'fermeture', 'staff', 'direct', 'personnage'].includes(nom)) noter(`${nom} : ${erreur}`); return { ok: false, erreur } }
  })

  ouvrirFenetre()
}

function ouvrirFenetre(): void {
  fenetre = new BrowserWindow({
    width: 1180, height: 720, minWidth: 980, minHeight: 620, frame: false, show: false, backgroundColor: '#0c0710', title: 'DestinEvent',
    webPreferences: { preload: join(import.meta.dirname, '../preload/index.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, devTools: dev }
  })
  const w = fenetre.webContents
  fenetre.once('ready-to-show', () => {
    if (dev && process.env.DESTIN_INVISIBLE) { fenetre?.setPosition(-6000, 0); fenetre?.showInactive() } // essais automatiques
    else fenetre?.show()
  })
  fenetre.on('closed', () => { fenetre = null; fermerPanel() })
  w.setWindowOpenHandler(() => ({ action: 'deny' }))
  w.on('will-navigate', e => e.preventDefault())
  if (dev && process.env.ELECTRON_RENDERER_URL) void fenetre.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void fenetre.loadFile(join(import.meta.dirname, '../renderer/index.html'))
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { fenetre?.show(); fenetre?.restore(); fenetre?.focus() })
  app.on('window-all-closed', () => app.quit())
  void app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_w, _p, non) => non(false))
    demarrer()
  })
}