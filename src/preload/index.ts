import { contextBridge, ipcRenderer } from 'electron'
import { COMMANDES } from '../commun/types'

const EVENEMENTS = ['progression', 'journal', 'plantage', 'miseAJour', 'avis', 'aller']
const pont: Record<string, unknown> = {
  ecouter: (nom: string, f: (v: unknown) => void) => {
    if (!EVENEMENTS.includes(nom)) throw new Error('Évènement inconnu')
    const relais = (_: unknown, v: unknown): void => f(v)
    ipcRenderer.on(`evt:${nom}`, relais)
    return () => ipcRenderer.removeListener(`evt:${nom}`, relais)
  }
}
for (const c of COMMANDES) pont[c] = (...a: unknown[]) => ipcRenderer.invoke(`cmd:${c}`, ...a)
contextBridge.exposeInMainWorld('destin', pont)