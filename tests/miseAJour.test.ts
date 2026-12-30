import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MiseAJour } from '../src/commun/types'
import { MiseAJourLauncher, type Moteur } from '../src/main/services/miseAJour'

class FauxMoteur extends EventEmitter { checkForUpdates = vi.fn(async () => null); quitAndInstall = vi.fn() }

describe('mise à jour du launcher', () => {
  let dossier: string, fichier: string, moteur: FauxMoteur, occupe: boolean, vus: MiseAJour[], maj: MiseAJourLauncher, ouvert: boolean
  const creer = (version = '1.0.0'): void => {
    moteur = new FauxMoteur(); vus = []; occupe = false; ouvert = false
    maj = new MiseAJourLauncher(moteur as unknown as Moteur, { fichier, version, occupe: () => occupe, emettre: m => vus.push(m), noter: () => {} })
    void maj.demarrer().then(() => { ouvert = true })
  }
  const passer = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
  beforeEach(() => { vi.useFakeTimers(); dossier = mkdtempSync(join(tmpdir(), 'maj-')); fichier = join(dossier, 'maj.json') })
  afterEach(() => { maj.arreter(); vi.useRealTimers(); rmSync(dossier, { recursive: true, force: true }) })

  it("installe sans fenêtre et relance avant d'ouvrir l'accueil", async () => {
    creer(); moteur.emit('update-available', { version: '1.1.0' }); moteur.emit('download-progress', { percent: 40 }); await passer(0)
    expect(maj.etat).toEqual({ etat: 'telechargement', version: '1.1.0', part: 0.4 }); expect(ouvert).toBe(false)
    moteur.emit('update-downloaded', { version: '1.1.0' }); await passer(0)
    expect(moteur.quitAndInstall).toHaveBeenCalledExactlyOnceWith(true, true); expect(ouvert).toBe(false)
  })
  it("s'ouvre tout de suite quand il est à jour", async () => { creer(); moteur.emit('update-not-available'); await passer(0); expect(ouvert).toBe(true); expect(maj.etat.etat).toBe('a-jour') })
  it("s'ouvre sans réseau, et sur une erreur", async () => {
    creer(); await passer(7900); expect(ouvert).toBe(false); await passer(200); expect(ouvert).toBe(true)
    maj.arreter(); creer(); moteur.emit('error', new Error('panne')); await passer(0); expect(ouvert).toBe(true)
  })
  it("n'attend pas un téléchargement bloqué, puis prévient avant de redémarrer", async () => {
    creer(); moteur.emit('update-available', { version: '1.1.0' }); await passer(30100); expect(ouvert).toBe(true)
    moteur.emit('update-downloaded', { version: '1.1.0' }); expect(maj.etat).toEqual({ etat: 'prete', version: '1.1.0', dans: 15, propose: false })
    await passer(10000); expect(moteur.quitAndInstall).not.toHaveBeenCalled()
    await passer(6000); expect(moteur.quitAndInstall).toHaveBeenCalledOnce()
  })
  it('attend la fin d\'une installation du jeu, puis reprend', async () => {
    creer(); moteur.emit('update-not-available'); await passer(3600000); expect(moteur.checkForUpdates).toHaveBeenCalledTimes(2)
    occupe = true; moteur.emit('update-available', { version: '1.1.0' }); moteur.emit('update-downloaded', { version: '1.1.0' })
    await passer(600000); expect(moteur.quitAndInstall).not.toHaveBeenCalled(); expect(maj.etat).toMatchObject({ etat: 'prete', dans: null })
    occupe = false; maj.libre(); await passer(5000); occupe = true; await passer(30000); expect(moteur.quitAndInstall).not.toHaveBeenCalled()
    occupe = false; maj.libre(); await passer(16000); expect(moteur.quitAndInstall).toHaveBeenCalledOnce()
  })
  it('ne coupe jamais une partie : propose « Maintenant » ou « Plus tard » à sa fermeture', async () => {
    creer(); moteur.emit('update-not-available'); await passer(0)
    occupe = true; maj.jeuOuvert(); moteur.emit('update-available', { version: '1.1.0' }); moteur.emit('update-downloaded', { version: '1.1.0' })
    await passer(7200000); expect(maj.etat).toEqual({ etat: 'prete', version: '1.1.0', dans: null, propose: false })
    occupe = false; maj.jeuFerme(); expect(maj.etat).toEqual({ etat: 'prete', version: '1.1.0', dans: null, propose: true })
    await passer(600000); expect(moteur.quitAndInstall).not.toHaveBeenCalled()
    maj.reporter(); expect(maj.etat).toMatchObject({ propose: false }); maj.libre(); await passer(60000); expect(moteur.quitAndInstall).not.toHaveBeenCalled()
    maj.installer(); expect(moteur.quitAndInstall).toHaveBeenCalledOnce()
  })
  it('respecte « Plus tard »', async () => {
    creer(); moteur.emit('update-available', { version: '1.1.0' }); maj.reporter(); await passer(0); expect(ouvert).toBe(true)
    moteur.emit('update-downloaded', { version: '1.1.0' }); maj.libre(); await passer(60000); expect(moteur.quitAndInstall).not.toHaveBeenCalled()
  })
  it('ne redémarre pas en boucle si une version refuse de s\'installer', async () => {
    writeFileSync(fichier, '{"version":"1.1.0"}'); creer()
    moteur.emit('update-available', { version: '1.1.0' }); await passer(0); expect(ouvert).toBe(true)
    moteur.emit('update-downloaded', { version: '1.1.0' }); await passer(60000); expect(moteur.quitAndInstall).not.toHaveBeenCalled()
    maj.arreter(); creer('1.1.0'); expect(existsSync(fichier)).toBe(false)
  })
})
