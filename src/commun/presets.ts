import type { Machine, Reglages } from './types'

/** Trois réglages tout prêts. Le preset n'est pas enregistré : on le reconnaît à ce qu'il règle. */
export const PRESETS = {
  live: { nom: 'Session Live', aide: 'Pour l\'événement : jeu prioritaire, connexion directe, launcher masqué.' },
  test: { nom: 'Test / QA', aide: 'Logs détaillés, et le launcher reste ouvert.' },
  faible: { nom: 'Faible config', aide: 'Launcher sans animations, moins de mémoire, vue à 6 chunks.' }
} as const
export type Preset = keyof typeof PRESETS

export const valeursPreset = (p: Preset, m: Machine): Partial<Reglages> => ({
  ramGo: p === 'faible' ? Math.min(3, m.ramConseilleeGo) : m.ramConseilleeGo,
  rejoindre: true, apresLancement: p === 'test' ? 'garder' : 'masquer',
  animations: p !== 'faible', distance: p === 'faible' ? 6 : 0, logsDetailles: p === 'test'
})
export const presetActif = (r: Reglages, m: Machine): Preset | null =>
  (Object.keys(PRESETS) as Preset[]).find(p => Object.entries(valeursPreset(p, m)).every(([k, v]) => r[k as keyof Reglages] === v)) ?? null