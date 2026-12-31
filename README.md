# Launcher DestinEvent

Application Windows (Electron, React, TypeScript) qui connecte le joueur avec Microsoft, installe Java 21, Minecraft 1.21.1, NeoForge et le pack de mods, puis rejoint le serveur.

Tout se règle dans [`config/launcher.config.json`](config/launcher.config.json) :

| Clé | Rôle |
|---|---|
| `microsoftClientId` | Identifiant de l'application Microsoft. Au départ : celui du modèle Selvania, repris de ton panneau (étape 1) |
| `microsoftRedirection` | Adresse de retour de cet identifiant. **À vider (`""`) quand tu mets ton propre `CLIENT_ID`** |
| `serveur` | Nom, adresse et port du serveur Minecraft |
| `urls.site` | Adresse du site : amis, messages et panneau staff passent par elle |
| `urls.manifestes` | Adresse de la liste des mods |
| `urls.actus` | Actualités, écrites dans le panneau staff |
| `urls.etat`, `urls.session` | État du serveur, boucle en cours et maintenance : l'annonce bloque le bouton Jouer, la fermeture totale remplace tout le launcher par le message du staff |
| `discordApplication` | Identifiant de l'application Discord dont le nom s'affiche sur le profil des joueurs. Public |
| `miseAJour` | Compte et dépôt GitHub pour la mise à jour automatique du launcher |

Ce fichier part chez les joueurs : n'y mets jamais de mot de passe. Un `CLIENT_ID` est public, ce n'est pas un secret.

## 1. Obtenir ton CLIENT_ID Microsoft

Le launcher utilise pour l'instant l'identifiant du modèle Selvania. Il ne t'appartient pas : si son auteur ou Microsoft le coupe, plus aucun joueur ne peut se connecter. Prépare le tien avant l'événement.

1. Va sur [entra.microsoft.com](https://entra.microsoft.com), puis **Applications → Inscriptions d'applications → Nouvelle inscription**.
2. Nom : `DestinEvent`. Types de comptes : **Comptes Microsoft personnels uniquement**.
3. URI de redirection : plateforme **Client public / natif (mobile et bureau)**, valeur `http://localhost`.
4. Dans **Authentification**, active **Autoriser les flux clients publics**.
5. Copie l'**ID d'application (client)** dans `microsoftClientId` et mets `microsoftRedirection` à `""`. La connexion passera alors par le navigateur du joueur. Ne crée pas de secret : il ne sert à rien ici.
6. Demande à Mojang l'accès à l'API Minecraft avec le formulaire [aka.ms/mce-reviewappid](https://aka.ms/mce-reviewappid). Tant que ce n'est pas accepté, le launcher affiche « Mojang n'a pas encore autorisé ce launcher ». **Fais cette demande tôt : le délai dépend d'eux.**

Garde l'identifiant Selvania tant que Mojang n'a pas accepté le tien, puis change les deux lignes et relance `npm run build`.

## 2. Lancer en développement

Il faut [Node.js](https://nodejs.org) 22.12 ou plus récent.

```powershell
npm install
```

```powershell
npm run dev
```

Pour essayer sans compte Microsoft, copie `.env.example` en `.env` et remplis `DESTIN_TEST=UnPseudo`. Un bouton « Mode test : entrer comme … » apparaît, à ne pas confondre avec le mode test des paramètres : celui-ci lance vraiment le jeu. Il ne fonctionne que sur un serveur en `online-mode=false`, et il n'existe pas dans le launcher installé.

```powershell
npm test
```

## 3. Mettre les mods en ligne

```powershell
npm run manifeste
```

La commande remplit `launcher/web/launcher/manifeste/` avec `manifest.json`, le mod DestinEvent, le pack de ressources et la config. Envoie ce dossier sur ton hébergement, au même endroit que le reste du panneau. Il doit répondre à `https://destinevent.alwaysdata.net/launcher/manifeste/manifest.json`.

- Les mods des autres auteurs sont téléchargés chez Modrinth, à la source. Leur liste est dans `outils/mods_tiers/index.json`.
- Pour une nouvelle version du mod : remplace le `.jar` dans `joueurs/mods`, relance la commande, renvoie le dossier. Les joueurs l'ont au clic suivant sur Jouer.
- Envoie `manifest.json` **en dernier**, pour qu'aucun joueur ne lise une liste dont les fichiers ne sont pas encore là.

Exemples : [`exemples/manifest.json`](exemples/manifest.json) et [`exemples/news.json`](exemples/news.json). Pour les actualités, qui s'écrivent dans le panneau staff, `tag` et `link` sont facultatifs ; un `tag` contenant « Teaser » met l'annonce en avant.

Ce que le launcher fait chez le joueur (`%APPDATA%\DestinEvent`) :

- `mods/` : un ancien mod du pack est supprimé, un fichier ajouté par le joueur est déplacé dans `mods-ecartes/`.
- `config/` : installé une fois, puis les choix du joueur sont gardés. Seule l'adresse du serveur est remise à jour.
- Mondes, captures et packs personnels : jamais touchés. Dans `options.txt`, seuls le pack de l'événement et, si le joueur le demande, la distance de vue sont écrits ; sa valeur revient quand il coupe ce réglage.
- Nettoyage à l'ouverture : logs du jeu de plus de 14 jours, rapports de plantage de plus de 30 jours (les cinq derniers restent), téléchargements interrompus. Après une mise à jour du pack, les anciens NeoForge.
- Pack en avance : une nouvelle version est prise toute seule, à un moment tiré au sort, si le jeu est déjà installé.

## 4. L'installateur unique

Les joueurs n'ont besoin que d'un fichier : `installateur/DestinEvent-Installateur.exe`. Il ne contient aucune version. Il lit la dernière *release* du dépôt, la télécharge, vérifie son empreinte SHA-512 et l'installe. Si une ancienne version est présente, il la met à jour ; l'ancien « DestinEvent Launcher » séparé est remplacé. Les réglages et les mondes ne sont pas touchés.

**Il n'est donc pas à recompiler quand le launcher change.** Il est joint à chaque release et servi par le site : `https://destinevent.alwaysdata.net/telecharger/DestinEvent-Installateur.exe`.

Seulement si tu modifies `installateur/Installateur.cs` :

```powershell
npm run installateur
```

Il n'est pas signé : Windows affichera « Éditeur inconnu » (Informations complémentaires → Exécuter quand même). Seul un certificat de signature payant retire ce message.

`npm run build` compile le paquet `dist/DestinEvent-Paquet-<version>.exe` que cet installateur télécharge. GitHub le fait à ta place à chaque publication, la commande ne sert qu'à vérifier chez toi.

## 5. Mise à jour automatique

**Pour publier :** augmente `version` dans `package.json`, puis envoie sur `main` (*Commit* et *Push* dans GitHub Desktop). [`publier.yml`](.github/workflows/publier.yml) teste, compile et crée la release en quelques minutes. L'avancement est dans l'onglet **Actions** du dépôt. Si le numéro n'a pas changé, rien n'est publié. **Ne crée pas la release toi-même** : si elle existe déjà sans ses fichiers, GitHub la complète au prochain envoi.

**Chez le joueur :**

- À l'ouverture, une nouvelle version est téléchargée et installée sans rien demander, puis le launcher se rouvre. « Ouvrir sans attendre » la garde pour la fermeture.
- S'il est déjà ouvert, il cherche toutes les heures. Il prévient quinze secondes avant de redémarrer, jamais pendant une partie, une installation ou une connexion.
- Pendant une partie, il ne fait rien. À la fermeture de Minecraft, il propose « Maintenant » ou « Plus tard ».
- Sans réseau, il s'ouvre au bout de huit secondes. Une version qui refuse de s'installer n'est pas retentée en boucle.

Le dépôt doit rester public : c'est là que les launchers lisent les versions. À la main, il faut joindre à la release `v<version>` les trois fichiers de `dist/` (le `.exe`, le `.exe.blockmap` et `latest.yml`) et `installateur/DestinEvent-Installateur.exe`.

## 6. Amis, messages et panneau staff

- **Amis** : le joueur prouve son compte auprès de Mojang, comme pour entrer sur un serveur. Le site ne reçoit jamais son jeton Minecraft. Les messages sont effacés du site après 90 jours. Les skins des joueurs viennent directement de Mojang et sont gardés sur le PC (dossier `skins`, trois cents au plus) : ils s'affichent tout de suite, même sans Internet, et sont vérifiés derrière après une heure. Tout est effacé à la déconnexion.
- **Temps réel** : `direct.json` est lu toutes les trois secondes. « n » relit les actualités, le statut et la régie ; « s » le statut, quand la partie ouvre ou que des joueurs entrent ; « t » les tickets. Sans lui, le serveur est interrogé toutes les dix secondes et les actualités toutes les minutes. Launcher réduit, une notification annonce une nouvelle actualité.
- **Support** : tickets et logs envoyés au staff, avec leurs réponses. Les logs sont nettoyés sur le PC du joueur (jetons, mots de passe, adresses, chemins, discussions), puis une deuxième fois par le site.
- **Explorateur de fichiers** : skin, Java, pièces jointes, import et export des réglages. Il ne lit que les noms, tailles et dates, et l'aperçu d'une image. Le sélecteur de Windows reste accessible si un dossier est illisible.
- **Accès Panel Staff** : coupé au départ (*Paramètres*, onglet *Affichage*). Il ouvre le panneau du site dans une fenêtre à part, qui ne peut aller nulle part ailleurs. Le mot de passe est vérifié par le site, jamais par le launcher, qui garde seulement la session, chiffrée par Windows (`panel.bin`), pendant trente jours après la dernière ouverture.
- **Mode test** : au même endroit, une fois l'accès activé. Un faux joueur et de faux amis (`services/demo.ts`) répondent à la place du compte, du site et du jeu, en mémoire seulement. Le statut du serveur et les actualités restent les vrais.
- **Ordre de mise en ligne** : le site d'abord, le launcher ensuite. La version 0.0.11 a besoin des routes `/tickets` et des tables créées par `schema3.sql` (le site les crée tout seul à la première visite).
- **Site en panne** : `services/copies.ts` rend les dernières réponses connues, avec leur empreinte. Un joueur déjà installé peut lancer le jeu.

## Organisation

- `src/main/services/` : `auth` (Microsoft → Xbox → Minecraft), `synchro` (mods), `telechargement` (SHA-1, reprises), `java`, `minecraft` (NeoForge et lancement), `statut` (serveur et actus), `miseAJour` (le launcher lui-même), `amis` (amis et messages), `skins` (têtes et personnages), `temps` (temps de jeu, gardé dans `temps.json` sur le PC du joueur), `copies` (hors ligne), `veilleur` (notifications), `presence` (Discord), `diagnostic`, `captures`, `nettoyage`. `fenetrePanel.ts` ouvre le panneau staff.
- `src/preload/` : la seule passerelle avec l'interface (`contextIsolation`, `sandbox`).
- `src/renderer/` : l'interface. `ecrans/` contient une page par fichier, `composants/` ce qu'elles partagent.
- `src/commun/legal.json` : conditions d'utilisation, confidentialité et mention de non-affiliation. Les textes sont affichés par la page `/legal/` du site, que *Paramètres → À propos* ouvre ; le launcher n'affiche lui-même que la non-affiliation. Après une modification, lance `npm run manifeste` : il recopie dans `launcher/web/commun/` ce que le site partage avec le launcher (textes, logo, polices, décor) et l'installateur dans `launcher/web/telecharger/`.
- `installateur/` : le code de l'installateur unique. Essai complet, sans rien installer : `node tests/installateur/essai.mjs`. Sa police, Chakra Petch, est sous licence SIL OFL.
- Logo : remplace `build/logo-source.png` (PNG transparent), puis lance `npm run logo`. L'icône de l'application est refaite avec.
- Musique de fond : `src/renderer/assets/musique.mp3`. « Cornfield Chase » de Rafael Krux, publié sur FreePD et signalé en CC0 (domaine public). Pour en changer, remplace le fichier par un morceau que tu as le droit de diffuser.

Le jeton Minecraft reste dans le processus principal. La session Microsoft est chiffrée par Windows, et les logs copiés masquent les jetons et le nom Windows du joueur.
