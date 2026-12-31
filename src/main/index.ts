import { app, BrowserWindow, clipboard, ClipboardItem, dialog, ipcMain, nativeImage, Notification, safeStorage, session, shell } from 'electron'
import electronUpdater from 'electron-updater'
import { mkdirSync } from 'node:fs'
import { readdir, readFile, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { pourLeStaff } from '../commun/masque'
import { presetActif } from '../commun/presets'
import type { Actu, Amis, Commandes, EtatJeu, Evenements, Integrite, Joint, MonPersonnage, NomCommande, Progression, Regie, Reglages, Statut, Ticket } from '../commun/types'
import { USAGES } from '../commun/usages'
import { chargerConfig } from './config'
import { fenetreMicrosoft } from './fenetreMicrosoft'
import { cacherPanel, fenetrePanel, fermerPanel } from './fenetrePanel'
import { Journal } from './journal'
import { ReglagesFichier } from './reglages'
import { Communaute, type Envoi } from './services/amis'
import { Auth, expliquer, type Coffre } from './services/auth'
import { cheminCapture, listerCaptures } from './services/captures'
import { Copies } from './services/copies'
import { Demo } from './services/demo'
import { diagnostiquer } from './services/diagnostic'
import { cheminLocal, explorer, lireTexte, raccourcis, verifier } from './services/explorateur'
import { assurerJava } from './services/java'
import { lancer, Minecraft, rapportPlantage } from './services/minecraft'
import { MiseAJourLauncher } from './services/miseAJour'
import { nettoyer, retirerAnciens } from './services/nettoyage'
import { PresenceDiscord } from './services/presence'
import { ErreurJoueur, ErreurPanne, urlSure } from './services/reseau'
import { SessionPanel } from './services/sessionPanel'
import { lireImage, Skins } from './services/skins'
import { lireDirect, lireStatut, memoireVide, ping, recupererActus, recupererRegie } from './services/statut'
import { appliquerDistance, comparer, controler, recupererManifeste, synchroniser } from './services/synchro'
import { Temps } from './services/temps'
import { Telechargeur } from './services/telechargement'
import { Veilleur } from './services/veilleur'

const dev = !app.isPackaged
if (dev) try { process.loadEnvFile(join(app.getAppPath(), '.env')) } catch { /* facultatif */ }
if (dev && process.env.DESTIN_DONNEES) app.setPath('userData', process.env.DESTIN_DONNEES)
else app.setPath('userData', join(app.getPath('appData'), 'DestinEvent'))
// Sans cet identifiant, celui du raccourci installé, Windows n'affiche pas nos notifications.
app.setAppUserModelId('fr.gimove.destinevent.launcher')
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

const donnees = app.getPath('userData'), racine = join(donnees, 'minecraft'), jeu = join(donnees, 'jeu'), cache = join(racine, 'cache')
const config = chargerConfig(dev ? app.getAppPath() : process.resourcesPath, dev)
/** Essais automatiques : fenêtre hors de l'écran, ni notification ni activité Discord sur le vrai PC. */
const invisible = dev && !!process.env.DESTIN_INVISIBLE
const pseudoTest = dev && /^\w{3,16}$/.test(process.env.DESTIN_TEST ?? '') ? process.env.DESTIN_TEST! : null

let fenetre: BrowserWindow | null = null
const emettre = <K extends keyof Evenements>(nom: K, v: Evenements[K]): void => { if (fenetre && !fenetre.isDestroyed()) fenetre.webContents.send(`evt:${nom}`, v) }

function demarrer(): void {
  for (const d of [donnees, cache, jeu]) mkdirSync(d, { recursive: true })
  const journal = new Journal(join(donnees, 'launcher.log'), l => emettre('journal', l))
  const noter = (t: string): void => journal.ecrire(t)
  const reglages = new ReglagesFichier(join(donnees, 'reglages.json'))
  noter(`DestinEvent ${app.getVersion()} · Windows ${process.getSystemVersion()} · ${reglages.machine.ramTotaleGo} Go de RAM`)

  const coffre: Coffre = { disponible: () => safeStorage.isEncryptionAvailable(), chiffrer: t => safeStorage.encryptString(t), dechiffrer: b => safeStorage.decryptString(b) }
  const auth = new Auth(config.microsoftClientId, join(donnees, 'session.bin'), coffre,
    url => shell.openExternal(url), noter,
    config.microsoftRedirection, (url, retour, signal) => fenetreMicrosoft(fenetre, url, retour, signal, reglages.valeur.streamer))

  const communaute = new Communaute({ site: config.urls.site, mojang: config.mojang, compte: () => auth.compte(), essai: dev && !!process.env.DESTIN_MOJANG })

  const sessionPanel = new SessionPanel(join(donnees, 'panel.bin'), config.urls.site, coffre)
  const copies = new Copies(join(donnees, 'copies'))
  const skins = new Skins(config.mojang, fetch, Date.now, join(donnees, 'skins'), (uuid, skin) => emettre('skin', { uuid, skin }))
  auth.chercherSkin = async (uuid, url, fin) => (await skins.texture(uuid, url, fin))?.image ?? null
  const temps = new Temps(join(donnees, 'temps.json'))

  let travail: AbortController | null = null, partie = false, connexions = 0
  /** Mode test : tant qu'il est là, il répond à la place du compte, du site et du jeu. */
  let demo: Demo | null = null

  // Notifications : seulement quand le launcher est réduit, caché ou derrière une autre fenêtre, et jamais en pleine partie.
  const absent = (): boolean => !!fenetre && !fenetre.isDestroyed() && (!fenetre.isVisible() || fenetre.isMinimized() || !fenetre.isFocused())
  const veilleur = new Veilleur({
    utile: () => reglages.valeur.notifications && !partie && !demo && (invisible || absent()), discret: () => reglages.valeur.streamer,
    montrer(titre, texte, page) {
      if (invisible) { noter(`Notification : ${titre} · ${texte}`); return }
      const n = new Notification({ title: titre, body: texte })
      n.on('click', () => { fenetre?.show(); fenetre?.restore(); fenetre?.focus(); emettre('aller', page) })
      n.show()
    }
  })
  let vus = 0
  const lireAmis = async (): Promise<Amis> => {
    const uuid = auth.profil?.uuid ?? ''
    const { valeur, date } = await copies.lire(`perso-${uuid}-amis`, () => communaute.amis())
    vus = Date.now()
    // Les visages sont prêts avant qu'on ouvre la page : le disque d'abord, Mojang derrière.
    for (const a of [...valeur.recues, ...valeur.amis, ...valeur.envoyees, ...valeur.recents, ...valeur.bloques]) void skins.lire(a.uuid)
    if (!date) { if (auth.profil?.uuid === uuid) veilleur.amis(valeur); return valeur }
    // Une vieille copie ne sait pas qui est là.
    const absents = <T extends { presence?: unknown }>(l: T[]): T[] => l.map(a => ({ ...a, presence: 'hors-ligne' }))
    return { amis: absents(valeur.amis), recues: absents(valeur.recues), envoyees: absents(valeur.envoyees), bloques: absents(valeur.bloques), recents: valeur.recents }
  }
  const lireTickets = async (): Promise<Ticket[]> => {
    const uuid = auth.profil?.uuid ?? '', { valeur, date } = await copies.lire(`perso-${uuid}-tickets`, () => communaute.tickets())
    if (!date && auth.profil?.uuid === uuid) veilleur.tickets(valeur)
    return valeur
  }
  /** Prépare ce qui part avec un ticket. Une image est refaite en JPEG, sans ses informations cachées ; un texte est nettoyé comme les logs. */
  const joindre = async (j: Joint | undefined): Promise<Envoi> => {
    const envoi: Envoi = {}, textes: [nom: string, lignes: string[]][] = j?.logs ? [['launcher.log', journal.lignes]] : []
    if (j?.piece) {
      const c = await verifier('piece', j.piece), nom = basename(c)
      if (/\.(png|jpe?g)$/i.test(nom)) {
        const i = nativeImage.createFromPath(c), { width, height } = i.getSize()
        if (i.isEmpty()) throw new ErreurJoueur('Cette image est illisible.')
        const e = width >= height ? { width: 1280 } : { height: 1280 }, r = Math.max(width, height) > 1280 ? i.resize({ ...e, quality: 'good' }) : i, b = r.toJPEG(82)
        envoi.image = { nom: nom.replace(/\.\w+$/, '.jpg').slice(-80), contenu: (b.length > 1.1e6 ? r.toJPEG(50) : b).toString('base64') }
      } else textes.push([nom, (await lireTexte(c)).split(/\r?\n/)])
    }
    if (textes.length) {
      const part = Math.floor(190_000 / textes.length)
      envoi.logs = textes.map(([n, l]) => (textes.length > 1 ? `=== ${n} ===\n` : '') + pourLeStaff(l, part - 200)).join('\n\n')
      envoi.logs_nom = textes.map(([n]) => n).join(' et ').slice(-80)
    }
    return envoi
  }
  const dejaLu = memoireVide()
  const lireLeStatut = async (frais = true): Promise<Statut> => { const s = await lireStatut(config, dejaLu, frais); veilleur.statut(s); return s }
  const lireNouvelles = async (): Promise<Actu[]> => { const { valeur, date } = await copies.lire('actus', () => recupererActus(config)); if (!date) veilleur.actus(valeur); return valeur }
  let signalLu = ''
  const guetterNouvelles = async (): Promise<void> => { const { n } = await lireDirect(config); if (n && n === signalLu) return; await lireNouvelles(); signalLu = n }
  const lireRegie = async (): Promise<Regie> => { const r = await recupererRegie(config); veilleur.regie(r); return r }
  // Une fenêtre réduite ralentit ses minuteurs : le processus principal prend le relais.
  setInterval(() => {
    if (partie || demo || !auth.profil || !reglages.valeur.notifications || !absent() || Date.now() - vus < 25000) return
    void lireAmis().catch(() => {}); void lireTickets().catch(() => {}); void lireLeStatut().catch(() => {}); void lireRegie().catch(() => {}); void guetterNouvelles().catch(() => {})
  }, 30000)

  // Profil Discord : le numéro de la boucle, jamais la salle ni la phase.
  const presence = new PresenceDiscord(config.discordApplication ?? '')
  let boucle = 0, spectateur = false, depuis = Date.now()
  const montrerPresence = (): void => {
    if (invisible) return
    presence.montrer(!reglages.valeur.discord ? null : { details: partie ? `Sur DestinEvent${boucle ? ` — Boucle ${boucle}` : ''}` : 'Dans le launcher', ...(partie && spectateur ? { state: 'Spectateur' } : {}), depuis, image: `${config.urls.site}/commun/icone.png` })
  }
  const lirePersonnage = async (): Promise<MonPersonnage | null> => {
    const { valeur } = await copies.lire(`perso-${auth.profil?.uuid ?? ''}-personnage`, () => communaute.personnage())
    if (valeur) { boucle = valeur.boucle; spectateur = valeur.elimine }
    montrerPresence()
    return valeur
  }
  setInterval(() => { if (partie && reglages.valeur.discord && !invisible) void lirePersonnage().catch(() => {}) }, 180000)
  app.on('before-quit', () => presence.couper())

  // Les vieux logs et les restes de téléchargement s'en vont sans rien demander.
  setTimeout(() => { if (!travail && !partie) void nettoyer(jeu, cache).then(o => { if (o > 1e6) noter(`Vieux fichiers effacés : ${Math.round(o / 1e6)} Mo`) }).catch(() => {}) }, 8000)

  const jamais = new AbortController().signal
  const manifeste = (): ReturnType<typeof recupererManifeste> => recupererManifeste(config, jamais, copies)
  const lireEtatJeu = async (): Promise<EtatJeu> => comparer(await manifeste(), jeu, cache)
  const integrite = async (): Promise<Integrite | null> => {
    if (travail || partie) throw new ErreurJoueur('Attends la fin du jeu ou du téléchargement.')
    const i = await controler(await manifeste(), jeu, cache)
    for (const a of i?.abimes ?? []) noter(`Attention : fichier ${a.raison} : ${a.chemin}`)
    for (const e of i?.enTrop ?? []) noter(`Attention : mod non autorisé dans mods : ${e}`)
    return i
  }
  // Une nouvelle version du pack arrive en avance, à un moment tiré au sort : tout le monde ne tire pas sur le site à la même minute.
  let bientot = false
  const prendreDAvance = async (): Promise<void> => {
    const libre = (): boolean => reglages.valeur.avance && !travail && !partie && !demo && !!auth.profil
    if (bientot || !libre()) return
    const e = await lireEtatJeu().catch(() => null)
    if (!e?.installe || e.pret) return
    bientot = true
    setTimeout(() => { bientot = false; if (libre()) { noter(`Pack ${e.version} : téléchargement en avance`); void preparer(false, false).catch(() => {}) } }, Math.random() * 240000)
  }
  if (!dev) { setTimeout(() => void prendreDAvance(), 60000); setInterval(() => void prendreDAvance(), 600000) }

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
      const m = await recupererManifeste(config, ce.signal, copies, noter)
      noter(`Pack ${m.version} · Minecraft ${m.minecraft} · NeoForge ${m.neoforge}`)
      const java = await assurerJava(r.java, racine, t)
      const mc = new Minecraft(racine, t, noter)
      const installation = await mc.installer(m.minecraft, m.neoforge, java)
      const adresse = `${config.serveur.hote}:${config.serveur.port}`
      // Le bouton « Entrer dans Val-Cendre » du menu du jeu mène toujours au bon serveur.
      const ecartes = await synchroniser(m, jeu, cache, t, noter, { 'config/destinevent-client.toml': { adresse_serveur: JSON.stringify(adresse) } })
      if (ecartes.length) emettre('avis', `Mod non autorisé mis de côté : ${ecartes.slice(0, 3).join(', ')}${ecartes.length > 3 ? ` et ${ecartes.length - 3} autres` : ''}. Tu le retrouveras dans le dossier mods-ecartes.`)
      for (const v of await retirerAnciens(racine, m.neoforge)) noter(`Ancienne version effacée : ${v}`)
      if (!compte) { noter('Vérification terminée : tout est en ordre'); return }
      progres({ etape: 'lancement', libelle: 'Ouverture de Minecraft', detail: '', part: null, vitesse: 0 })
      await appliquerDistance(jeu, cache, r.distance)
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
    const debut = Date.now(), p = lancer(java, args, jeu, t => noter(jeton.length > 8 ? t.replaceAll(jeton, '<jeton masqué>') : t), presetActif(reglages.valeur, reglages.machine) === 'live')
    partie = true; depuis = Date.now(); montrerPresence()
    void lirePersonnage().catch(() => {})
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
      clos = true; clearTimeout(minuteur); clearInterval(compteur); temps.fin(); partie = false; depuis = Date.now(); montrerPresence()
      noter(`Le jeu s'est fermé (code ${code ?? '?'})`)
      repos()
      const rapport = await rapportPlantage(jeu, debut).catch(() => null)
      if (rapport) noter(rapport)
      if (fenetre && !fenetre.isDestroyed()) fenetre.show()
      maj.jeuFerme()
      if (erreur || code !== 0 || rapport) emettre('plantage', erreur ? `Minecraft n'a pas pu démarrer : ${erreur.message}` : "Minecraft s'est arrêté à cause d'une erreur. Envoie tes logs au staff pour qu'il regarde.")
    }
    p.on('error', e => void finir(null, e)).on('exit', c => void finir(c))
    noter(`Minecraft lancé (processus ${p.pid ?? '?'})`)
  }

  const appliquerReglages = (r: Partial<Reglages>): Reglages => {
    const v = reglages.enregistrer(r)
    if (!v.accesStaff) fermerPanel()
    cacherPanel(v.streamer)
    montrerPresence()
    return v
  }

  const commandes: { [K in NomCommande]: (...a: Parameters<Commandes[K]>) => ReturnType<Commandes[K]> | Promise<ReturnType<Commandes[K]>> } = {
    async demarrage() {
      await ouverture
      quitterDemo()
      montrerPresence()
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
      else if (action === 'derniere-vie' || action === 'elimine') demo.vie(action)
      else if (action === 'rebours') demo.rebours()
      else if (action === 'annonce') demo.annoncer()
      else if (action === 'panne') demo.panne = !demo.panne
      else if (action === 'glitch' || action === 'radio' || action === 'avis' || action === 'code') demo.signal(action)
      else if (action === 'erreur') { noter('Mode test : faux plantage, le jeu va bien'); emettre('plantage', "Minecraft s'est arrêté à cause d'une erreur. Envoie tes logs au staff pour qu'il regarde.") }
      else if (action === 'reponse') demo.repondreStaff()
      return demo.profil
    },
    async deconnexion() { if (demo) { quitterDemo(); return } await communaute.quitter(); await auth.deconnecter(); veilleur.oublier(); boucle = 0; spectateur = false; montrerPresence(); await copies.oublier('perso-'); await skins.oublier() },
    statut: frais => lireLeStatut(frais === true),
    // En mode test, une vraie maintenance passe quand même devant.
    regie: async () => { if (!demo) return lireRegie(); const r = demo.regie(); return r.fermeture ? r : { ...r, fermeture: await recupererRegie(config).then(v => v.fermeture, () => null) } },
    signaux: () => demo ? demo.signaux() : communaute.signaux(),
    staff: () => demo ? true : communaute.staff(),
    direct: () => { if (demo?.panne) throw new ErreurPanne('Panne simulée du site.'); return lireDirect(config) },
    temps: uuid => demo ? demo.temps : temps.lire(String(uuid)),
    personnage: () => demo ? demo.personnage : lirePersonnage(),
    dossier: async () => demo ? demo.dossier() : (await copies.lire(`perso-${auth.profil?.uuid ?? ''}-dossier`, () => communaute.dossier())).valeur,
    etatJeu: lireEtatJeu,
    precharger: () => demo ? jouerPourVoir(demo) : preparer(false, false),
    controler: integrite,
    diagnostic: () => diagnostiquer({
      reglages: reglages.valeur, racine, donnees, integrite,
      async siteFichier() {
        const m = await manifeste(), hote = new URL(config.urls.site).host
        return m.fichiers.filter(f => new URL(f.url).host === hote).sort((a, b) => b.taille - a.taille)[0]?.url ?? `${config.urls.site}/commun/fond.png`
      },
      async serveur() { const t = performance.now(); await ping(config.serveur.hote, config.serveur.port, 4000); return performance.now() - t }
    }),
    captures: () => listerCaptures(jeu),
    imageCapture(nom, grande) {
      const i = nativeImage.createFromPath(cheminCapture(jeu, nom)), { width } = i.getSize()
      if (i.isEmpty()) throw new ErreurJoueur('Cette capture est illisible.')
      const l = grande ? 1600 : 420
      return `data:image/jpeg;base64,${(width > l ? i.resize({ width: l, quality: 'good' }) : i).toJPEG(grande ? 88 : 78).toString('base64')}`
    },
    async copierCapture(nom) {
      const i = nativeImage.createFromPath(cheminCapture(jeu, nom))
      if (i.isEmpty()) throw new ErreurJoueur('Cette capture est illisible.')
      await clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(i.toPNG())], { type: 'image/png' }) })])
    },
    async montrerCaptures(nom) {
      if (nom) { shell.showItemInFolder(cheminCapture(jeu, nom)); return }
      mkdirSync(join(jeu, 'screenshots'), { recursive: true })
      await shell.openPath(join(jeu, 'screenshots'))
    },
    signaler: async s => { if (!demo) await communaute.signaler(s, app.getVersion()) },
    async envoyerJournal(plantage) {
      const titre = plantage === true ? 'Plantage du jeu' : 'Logs du launcher', joint = { logs: true, piece: null }
      if (demo) return demo.ouvrirTicket('logs', titre, '', joint)
      const id = await communaute.ouvrirTicket('logs', titre, '', await joindre(joint), app.getVersion())
      noter(`Logs envoyés au staff (ticket n° ${id})`)
      return id
    },
    tickets: () => demo ? demo.tickets() : lireTickets(),
    ticket: id => demo ? demo.ticket(id) : communaute.ticket(id),
    async ouvrirTicket(t) {
      const titre = String(t?.titre ?? ''), texte = String(t?.texte ?? ''), joint = await joindre(t)
      return demo ? demo.ouvrirTicket(t.categorie, titre, texte, t) : communaute.ouvrirTicket(String(t?.categorie), titre, texte, joint, app.getVersion())
    },
    async relancerTicket(id, texte, j) { const joint = await joindre(j); return demo ? demo.relancerTicket(id, String(texte), j) : communaute.relancerTicket(id, String(texte), joint) },
    fermerTicket: id => demo ? demo.fermerTicket(id) : communaute.fermerTicket(id),
    raccourcis: usage => {
      for (const n of ['saves', 'screenshots', 'logs']) mkdirSync(join(jeu, n), { recursive: true })
      return raccourcis(jeu, [{ nom: 'Documents', chemin: app.getPath('documents') }, { nom: 'Téléchargements', chemin: app.getPath('downloads') }, { nom: 'Bureau', chemin: app.getPath('desktop') }], usage)
    },
    explorer,
    async apercu(chemin) {
      const c = cheminLocal(chemin)
      if (!/\.(png|jpe?g)$/i.test(c)) return null
      const i = nativeImage.createFromPath(await verifier('piece', c)), { width, height } = i.getSize()
      if (i.isEmpty()) return null
      // Un skin garde ses pixels ; une grande image est réduite.
      const image = Math.max(width, height) <= 128 ? i.toDataURL() : `data:image/jpeg;base64,${i.resize({ ...(width >= height ? { width: 360 } : { height: 360 }), quality: 'good' }).toJPEG(80).toString('base64')}`
      return { image, largeur: width, hauteur: height }
    },
    async choisirAutrement(usage) {
      if (!fenetre || !Object.hasOwn(USAGES, usage)) return null
      const { titre, extensions } = USAGES[usage], r = await dialog.showOpenDialog(fenetre, { title: titre, properties: [usage === 'dossier' ? 'openDirectory' : 'openFile'], ...(extensions.length ? { filters: [{ name: titre, extensions: [...extensions] }] } : {}) })
      return r.filePaths[0] ? verifier(usage, r.filePaths[0]) : null
    },
    async exporterReglages(dossier) {
      const d = await verifier('dossier', dossier)
      // Le chemin de Java contient le nom Windows, et l'accès staff ne se partage pas.
      const { java: _j, accesStaff: _a, ...reste } = reglages.valeur
      for (let i = 1; i < 100; i++) {
        const nom = `DestinEvent-reglages${i > 1 ? `-${i}` : ''}.json`
        try { await writeFile(join(d, nom), JSON.stringify(reste, null, 2), { flag: 'wx' }); return nom }
        catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw new ErreurJoueur('Impossible d\'écrire dans ce dossier.') }
      }
      throw new ErreurJoueur('Ce dossier contient déjà trop de copies.')
    },
    async importerReglages(fichier) {
      const lu = await readFile(await verifier('reglages', fichier, 100_000), 'utf8').then(t => JSON.parse(t) as unknown, () => null).catch(() => null)
      if (!lu || typeof lu !== 'object' || !('ramGo' in lu)) throw new ErreurJoueur('Ce fichier ne contient pas de réglages du launcher.')
      return appliquerReglages({ ...(lu as Partial<Reglages>), java: reglages.valeur.java, accesStaff: reglages.valeur.accesStaff })
    },
    async changerSkin(fichier, fin) {
      const png = await readFile(await verifier('skin', fichier, 100_000)), s = lireImage(png, fin === true)
      if (!s) throw new ErreurJoueur('Un skin est une image PNG de 64 × 64 pixels.')
      if (demo) return demo.changerSkin(s)
      const p = await auth.changerSkin(png, fin === true)
      skins.poser(p.uuid, s)
      noter('Skin changé chez Mojang')
      return p
    },
    actus: lireNouvelles,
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
    async enregistrerReglages(r) {
      if (r?.java && r.java !== reglages.valeur.java) await verifier('java', r.java, Infinity)
      return appliquerReglages(r)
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
    amis: () => demo ? demo.amis() : lireAmis(),
    skin: uuid => demo ? demo.skin(String(uuid)) : skins.lire(String(uuid)),
    ajouterAmi: pseudo => demo ? demo.ajouter(String(pseudo).trim()) : communaute.ajouter(String(pseudo).trim()),
    agirAmi: (uuid, geste) => demo ? demo.agir(String(uuid), geste) : communaute.agir(String(uuid), geste),
    messages: uuid => demo ? demo.messages(String(uuid)) : communaute.messages(String(uuid)),
    envoyerMessage: (uuid, texte) => demo ? demo.ecrire(String(uuid), String(texte)) : communaute.ecrire(String(uuid), String(texte)),
    ouvrirPanel() {
      if (!reglages.valeur.accesStaff) throw new ErreurJoueur("Active d'abord l'accès au panel staff dans les paramètres.")
      fenetrePanel(config.urls.site, reglages.valeur.streamer, sessionPanel)
    },
    fenetre: action => { if (action === 'fermer') fenetre?.close(); else if (action === 'reduire') fenetre?.minimize(); else if (fenetre?.isMaximized()) fenetre.unmaximize(); else fenetre?.maximize() }
  }
  for (const [nom, f] of Object.entries(commandes)) ipcMain.handle(`cmd:${nom}`, async (e, ...a: unknown[]) => {
    // Seule notre page, dans son cadre principal, peut donner des ordres.
    if (e.sender !== fenetre?.webContents || e.senderFrame !== fenetre.webContents.mainFrame) return { ok: false, erreur: 'Refusé' }
    try { return { ok: true, valeur: await (f as (...x: unknown[]) => unknown)(...a) } }
    catch (x) { const erreur = expliquer(x); if (!['amis', 'messages', 'regie', 'signaux', 'staff', 'direct', 'personnage', 'dossier', 'etatJeu', 'actus', 'signaler', 'tickets', 'ticket', 'ouvrirTicket', 'relancerTicket', 'fermerTicket', 'raccourcis', 'explorer', 'apercu', 'changerSkin'].includes(nom)) noter(`${nom} : ${erreur}`); return { ok: false, erreur } }
  })

  ouvrirFenetre(noter)
}

function ouvrirFenetre(noter: (t: string) => void): void {
  fenetre = new BrowserWindow({
    width: 1180, height: 720, minWidth: 980, minHeight: 620, frame: false, show: false, backgroundColor: '#0c0710', title: 'DestinEvent',
    webPreferences: { preload: join(import.meta.dirname, '../preload/index.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, devTools: dev }
  })
  const w = fenetre.webContents
  fenetre.once('ready-to-show', () => {
    if (invisible) { fenetre?.setPosition(-6000, 0); fenetre?.showInactive() } // essais automatiques
    else fenetre?.show()
  })
  fenetre.on('closed', () => { fenetre = null; fermerPanel() })
  w.setWindowOpenHandler(() => ({ action: 'deny' }))
  w.on('will-navigate', e => e.preventDefault())
  // Sans cette ligne, une page en panne ne laisse aucune trace dans les logs.
  w.on('console-message', e => { if (e.level === 'error') noter(`Erreur d'affichage : ${e.message.slice(0, 300)}`) })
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