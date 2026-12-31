/** Ce qu'on vient chercher dans l'explorateur. « extensions » vide : on choisit un dossier. */
export const USAGES = {
  java: { titre: 'Choisir Java 21', aide: 'Le fichier java.exe ou javaw.exe, dans le dossier bin de Java.', extensions: ['exe'] },
  skin: { titre: 'Choisir un skin', aide: 'Une image PNG de 64 × 64 pixels.', extensions: ['png'] },
  piece: { titre: 'Joindre un fichier', aide: 'Une image PNG ou JPG, ou un fichier de logs.', extensions: ['png', 'jpg', 'jpeg', 'txt', 'log'] },
  reglages: { titre: 'Importer des réglages', aide: 'Un fichier de réglages exporté par le launcher.', extensions: ['json'] },
  dossier: { titre: 'Choisir un dossier', aide: 'Ouvre le dossier voulu, puis valide.', extensions: [] }
} as const satisfies Record<string, { titre: string; aide: string; extensions: readonly string[] }>
export type Usage = keyof typeof USAGES
