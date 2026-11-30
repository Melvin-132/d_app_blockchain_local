# Clayde Chain

Le projet comprend trois interfaces : tableau de bord, explorateur et portefeuille
DApp. Pour la publication en ligne, elles utilisent le jeton ERC-20 CYD sur Sepolia
et se déploient gratuitement sur GitHub Pages.

- **Blockchain** — tableau de bord du réseau Ethereum Sepolia et de l’activité CYD.
- **Explorer** — recherche de blocs, transactions et adresses Sepolia.
- **DApp** — portefeuille CYD de démonstration, transferts, QR de réception et historique.

Le projet se trouve dans `d_app_blockchain_local`. L’ancien `d_app_blockchain` et ses
données ne sont ni déplacés, ni effacés, ni modifiés par ce projet.

## Démarrage local de la version Sepolia

Prérequis : Node.js 22.13+ et npm. Docker n’est pas nécessaire pour les interfaces
Sepolia.

Une seule fois, à la racine du dossier :

```powershell
npm install
Copy-Item .env.example .env
```

Après le déploiement du contrat, son adresse et son bloc sont enregistrés dans
`contracts/sepolia-deployment.json`. Lancez les interfaces sans démarrer de nœuds
Besu :

```powershell
npm run dev
```

Cette commande démarre les trois interfaces et ouvre automatiquement le portefeuille
dans le navigateur. Gardez le terminal ouvert. Les autres interfaces sont aussi
disponibles ici :

- Blockchain : <http://127.0.0.1:5173>
- Explorer : <http://127.0.0.1:5174>
- DApp : <http://127.0.0.1:5175>

Pour le détail de chaque dossier, fichier, extension, module et dépendance, consultez
le [guide complet de la structure du projet](./GUIDE_COMPLET_STRUCTURE_PROJET.md).

La DApp propose un parcours séparé pour créer un wallet ou en importer un. La création
demande un mot de passe local puis affiche une seule fois une phrase de récupération à
copier et sauvegarder. L’import accepte les longueurs standard BIP-39 (12, 15, 18, 21
ou 24 mots) et permet de choisir un mot de passe pour chiffrer le wallet dans ce navigateur.
Le portefeuille est maintenant autonome et ne demande aucune extension externe : les clés
locales signent les réseaux EVM, BTC, DOGE, SOL et TRX.
L’import d’un
fichier JSON chiffré et la réouverture des wallets déjà enregistrés
restent disponibles. Les wallets créés/importés localement sont signés dans le navigateur;
la phrase BIP-39 du wallet local dérive une adresse BTC distincte et la DApp signe ses transactions.
La page Recevoir permet de choisir explicitement un réseau pris en charge, puis affiche
l’adresse de réception dérivée localement, son QR, et les actions copier/partager; aucun
montant n’est imposé et le minimum est de 0,10 CYD. Le QR contient l’adresse publique,
pas une fausse adresse ni un lien d’envoi. ETH et les jetons ERC-20 partagent l’adresse
Ethereum; ETH/AVAX/CYD ont aussi le même format d’adresse EVM, mais ne sont recevables
que sur le réseau affiché. BTC, DOGE, SOL et TRX ont leurs propres dérivations et formats
d’adresse Mainnet. Les réseaux qui ne sont pas connectés ne sont pas proposés à la réception.
BTC, DOGE, SOL et TRX nécessitent un wallet local avec une phrase BIP-39 valide.
Une ancienne adresse BTC peut être suivie séparément en lecture seule; elle ne peut pas
être utilisée par ce wallet local pour dépenser ses fonds.
L’application affiche CYD à une valeur de référence
fixe de 0,50 USD par token, convertie dans la devise d’affichage choisie; cette référence
n’est ni un cours de marché ni une valeur réelle, et CYD reste exclu du total du portefeuille.
Le bouton Acheter explique les limites de paiement
par carte; aucun paiement Visa/Mastercard n’est traité par cette version.
Les transferts CYD et leurs frais restent sur Sepolia. ETH natif et les ERC-20 USDC, USDT,
LINK et UNI utilisent Ethereum Mainnet; les frais des transferts ERC-20 sont payés en ETH.
AVAX est transféré sur Avalanche C-Chain; ses frais sont payés en AVAX.
BTC est transféré sur Bitcoin Mainnet après signature locale; DOGE utilise encore
la signature locale et le relais Worker configuré. SOL utilise une adresse dérivée du wallet
local avec le chemin `m/44'/501'/0'/0'`; la DApp estime les frais et signe localement avant
de diffuser la transaction via le RPC public Solana Mainnet. Le RPC PublicNode est utilisé
par défaut, avec un repli vers le RPC officiel si le premier est inaccessible; chaque RPC
est vérifié pour confirmer qu’il s’agit bien de Mainnet. Ces fournisseurs reçoivent les
requêtes de lecture et l’adresse publique consultée.
TRX utilise l’adresse locale dérivée en `m/44'/195'/0'/0/0`; la DApp vérifie le genesis
Mainnet, estime la bande passante et l’activation éventuelle du compte destinataire, signe
localement puis diffuse une seule fois via le RPC TRON. PublicNode est utilisé par défaut,
avec repli vers TronGrid pour les lectures et la préparation. Une erreur de diffusion
incertaine n’est jamais renvoyée automatiquement : vérifiez le hash sur Tronscan avant
toute nouvelle tentative.
Ces opérations engagent de vrais actifs
et sont irréversibles. Dans l’aperçu du portefeuille,
le lien **Obtenir des ETH de test** ouvre le faucet Sepolia PoW PK910 dans un nouvel
onglet. L’utilisateur y saisit son adresse, lance le calcul demandé, puis réclame les
ETH de test lorsque le seuil est atteint. Ce calcul consomme les ressources de
l’ordinateur; le fournisseur indique également appliquer des limites, notamment par
adresse IP, donc le nombre de demandes quotidiennes n’est pas garanti. CYD est un jeton
de test sans valeur réelle. Vérifiez le réseau, le contrat, l’adresse et le montant avant toute
confirmation. Ce portefeuille web est un prototype pédagogique non audité : n’y utilisez
pas une phrase déjà utilisée pour conserver des fonds importants et n’y stockez pas de
sommes importantes.

La galerie NFT sépare les NFT détenus, vérifiés via Blockscout, d’une collection
illustrative originale fictive. Les œuvres fictives n’ont ni contrat ni identifiant
on-chain et ne sont ni détenues ni transférables. Les autres actifs affichés dans le
catalogue et leurs cours ne signifient pas que leurs soldes sont synchronisés ou que
leur transfert est pris en charge; les transferts implémentés sont ETH natif, USDC, USDT,
LINK et UNI sur Ethereum Mainnet, AVAX sur Avalanche C-Chain, BTC sur Bitcoin Mainnet,
DOGE sur Dogecoin Mainnet, SOL sur Solana Mainnet, TRX sur TRON Mainnet, ainsi que CYD ERC-20 sur Sepolia.

## Ancien réseau local Besu (historique)

Les scripts `npm run dev:besu`, `npm run network:up` et `npm run network:down` décrivent
l’ancien réseau QBFT local et ne sont pas nécessaires pour la version Sepolia ou le
site GitHub Pages. Les sections ci-dessous qui parlent de Genesis, de portefeuille
préfinancé et de l’index `.besu` concernent uniquement ces anciennes données locales.

Les anciens scripts Besu et les données `.besu` sont conservés à titre historique.
Ils ne sont pas utilisés par les interfaces Sepolia actuelles.

### Persistance du réseau Besu local

Chaque validateur Besu utilise un volume Docker nommé distinct (`validator1-data`
à `validator4-data`) pour conserver sa base de données entre les arrêts et les
redémarrages des conteneurs. Les volumes apparaissent dans **Docker Desktop >
Volumes** sous le nom de projet `clayde-local-platform`. Les clés des validateurs
et la configuration Genesis restent dans `.besu/generated`.

`npm run network:down` arrête les conteneurs sans supprimer les volumes. Ne lancez
pas `docker compose down --volumes` et ne supprimez pas ces volumes dans Docker
Desktop, sinon les données locales de la chaîne seront effacées.

## Builds

Les trois interfaces peuvent être construites séparément ou ensemble :

```powershell
npm run build
```

Les builds sont dans `apps/blockchain/dist`, `apps/explorer/dist` et `apps/dapp/dist`.
Cette étape n’est pas nécessaire pour lancer les interfaces localement.

## Publication gratuite sur GitHub Pages avec CYD sur Sepolia

La publication GitHub Pages sert les trois interfaces comme pages statiques et lit
le réseau Sepolia directement depuis le navigateur. Le contrat proposé se trouve
dans `contracts/ClaydeToken.sol` : il crée une seule fois 1 000 000 CYD ERC-20, sans
fonction d’émission supplémentaire. CYD est un jeton de test sans valeur réelle;
Sepolia ETH reste la monnaie native nécessaire aux frais. Ce déploiement ne convertit
pas les anciens soldes CYD de Besu et ne crée aucun pont entre les deux réseaux.

1. Démarrez les interfaces localement (`npm install`, puis `npm run dev`) et
   créez un wallet dans **DApp CYD**. Téléchargez son fichier de sauvegarde chiffré.
2. Copiez l’adresse publique affichée et obtenez des Sepolia ETH de test pour cette
   adresse auprès d’un faucet compatible. Les ETH de test ne sont pas de l’argent réel.
3. Dans un autre terminal à la racine du projet, lancez `npm run token:deploy`.
   Saisissez le chemin du fichier JSON téléchargé et son mot de passe. Le mot de passe
   n’est pas affiché; le script demande ensuite de taper `DEPLOY` pour confirmer.
   Le contrat attribue 1 000 000 CYD à cette adresse, paie le gaz avec ses Sepolia ETH,
   puis inscrit automatiquement l’adresse du contrat et le bloc dans
   `contracts/sepolia-deployment.json`. La clé est seulement déchiffrée en mémoire.
4. Dans GitHub, activez **Settings > Pages > Build and deployment > Source: GitHub
   Actions**. Le
   workflow `.github/workflows/deploy-pages.yml` publie automatiquement les trois
   interfaces à chaque mise à jour de `main`. Pour que Pages reste gratuit sur GitHub
   Free, le dépôt doit être public; aucun secret de portefeuille n’est requis dans le
   dépôt.
5. Pour activer les cours d’actions, créez un compte Finnhub et obtenez une clé API.
   Ne placez jamais cette clé dans le code ou dans une variable `VITE_*`. Depuis la
   racine du projet, ouvrez le dossier du Worker puis connectez Wrangler à votre compte
   Cloudflare :

   ```powershell
   Set-Location .\cloudflare\stock-quotes
   npx wrangler login
   npx wrangler deploy
   npx wrangler secret put FINNHUB_API_KEY
   npx wrangler deploy
   ```

   Le premier déploiement crée le Worker; `secret put` demande ensuite la clé dans le
   terminal. Elle est enregistrée chez Cloudflare et n’est pas incluse dans le dépôt.
   Le dernier déploiement l’active. Le Worker autorise le domaine GitHub Pages du projet
   et les deux origines locales Vite. Il sert les six symboles boursiers autorisés et
   relaie les cours crypto d’un catalogue limité via Kraken. Si le Worker est indisponible,
   le navigateur récupère directement les cours et bougies Kraken, ainsi que les fiches
   CoinPaprika. Les mini-graphiques affichent la variation depuis l’ouverture UTC; le
   graphique détaillé charge les bougies réelles pour la période choisie.
6. L’adresse de ce Worker est déjà la valeur par défaut de la DApp. Il n’est donc pas
   nécessaire d’avoir accès aux paramètres Actions du dépôt GitHub. Si vous déployez un
   autre Worker, vous pouvez remplacer cette adresse par `VITE_STOCK_QUOTES_URL` dans
   `.env` en local ou par la variable Actions `STOCK_QUOTES_URL` pour GitHub Pages.
7. Pour diffuser des transactions DOGE, créez un jeton API BlockCypher puis enregistrez-le
   uniquement comme secret du Worker; ne le mettez jamais dans `.env`, une variable
   `VITE_*` ou le dépôt :

   ```powershell
   Set-Location .\cloudflare\stock-quotes
   npx wrangler secret put BLOCKCYPHER_API_TOKEN
   npx wrangler deploy
   ```

   La commande demande le secret dans le terminal. Sans ce secret, les soldes et
   estimations DOGE restent consultables, mais la diffusion DOGE est refusée. La
   signature de la transaction reste locale; le Worker ne reçoit que la transaction
   déjà signée.
8. Publiez les changements du projet sur la branche
   `main`. Après la réussite de l’action, ouvre
   <https://melvin-132.github.io/d_app_blockchain_local/>. Les pages sont aussi
   disponibles sous `/blockchain/`, `/explorer/` et `/dapp/`.

GitHub Pages et Cloudflare exécutent les deux parties en ligne : les données restent
accessibles quand votre ordinateur est éteint. Les nouvelles routes crypto nécessitent
un redéploiement du Worker pour bénéficier du cache et des routes les plus récentes. Le
navigateur utilise aussi Kraken directement en secours pour les cours et les graphiques.
La clé Finnhub n’est nécessaire que pour les cours boursiers. Les cours crypto sont
fournis par Kraken et les fiches descriptives par CoinPaprika, via le Worker ou leurs API
publiques, sans clé intégrée à la DApp. Les conversions d’affichage USD/EUR/XAF, etc.,
utilisent les taux de change USD publics d’open.er-api.com; cette requête ne transmet
pas d’adresse de portefeuille. Si le fournisseur est indisponible, les montants dans
une devise autre que USD ne sont pas estimés à partir d’un taux fictif.
« Acheter » ne réalise pas d’achat par carte : pour ETH/CYD, il ouvre la réception du
wallet. « Vendre » reste désactivé tant qu’aucun fournisseur de swap n’est connecté.

Pour BTC, déverrouiller un wallet local créé/importé avec une phrase BIP-39 valide. La DApp
dérive l’adresse Bitcoin Mainnet BIP-84 (`m/84'/0'/0'/0/0`), lit son solde et estime les frais
avec Blockstream; la signature est effectuée localement avant la diffusion. Aucun plugin
UniSat n’est nécessaire. Une ancienne adresse peut être ajoutée dans Recevoir > Bitcoin >
« Suivre une ancienne adresse BTC (lecture seule) » : cela n’importe aucune clé, ne déplace
pas de fonds et ne permet pas de dépenser depuis cette ancienne adresse. CYD reste dans le
wallet local existant; aucun contrat ni solde CYD n’est migré ou modifié.

Pour SOL, déverrouiller un wallet local créé ou importé à partir d’une phrase BIP-39 valide.
La DApp dérive le premier compte avec le chemin `m/44'/501'/0'/0'`, puis lit son solde sur
Solana Mainnet. Vérifier l’adresse affichée avant d’y envoyer des fonds : une phrase ou un
chemin différent produit une autre adresse. Les fonds d’un ancien compte Phantom ne sont
pas déplacés ni automatiquement suivis; ils n’apparaîtront ici que si l’adresse dérivée est
la même. L’envoi vérifie l’adresse source, le message et la signature locale avant diffusion.
Le RPC public Solana Mainnet est toujours nécessaire pour lire les soldes, estimer les frais
et diffuser les transactions; aucune extension Phantom n’est requise.

Pour retrouver un wallet MetaMask antérieur dans cette version autonome, utilisez la phrase
de récupération du wallet pour l’importer dans Clayde Wallet et vérifiez que l’adresse EVM
affichée correspond à l’adresse attendue. Un wallet importé uniquement par clé privée ou
avec un chemin de dérivation différent peut ne pas partager ses adresses BTC/SOL. Cette
opération restaure les mêmes clés lorsqu’elles correspondent; elle ne transfère aucun fonds.
Le solde CYD et les autres actifs ne sont ni déplacés ni modifiés par l’import.

DOGE Mainnet utilise l’adresse P2PKH dérivée en `m/44'/3'/0'/0/0`; l’application gère la
première adresse de réception et son adresse de change. DOGE utilise BlockCypher pour ses
UTXO et le Worker Cloudflare configuré ci-dessus pour diffuser les transactions déjà signées
localement. SOL, TRX et EVM sont aussi dérivés/signés localement. Ces réseaux Mainnet utilisent de vrais fonds; vérifiez
réseau, destinataire, montant et frais avant d’approuver une transaction irréversible.

Le wallet est déchiffré en mémoire pendant son utilisation; seul le keystore chiffré
est conservé dans le stockage local du navigateur. La session d’onglet ne contient
que l’adresse et la navigation; après un rechargement, un wallet local demande à
nouveau son mot de passe. Le tableau de bord lit les blocs
récents via le RPC public Sepolia. L’historique CYD est chargé depuis l’indexeur
Blockscout Sepolia; sa disponibilité dépend donc du RPC et d’un service public tiers.
Ces interfaces n’exécutent pas Clayde Chain : elles affichent les données du contrat
ERC-20 sur le réseau de test Sepolia, qui peut être réinitialisé.

## Ancienne démo GitHub Codespaces

La démo Codespaces utilisant Besu a été abandonnée : son tunnel public renvoyait une
erreur 502. La publication recommandée est GitHub Pages avec le contrat ERC-20 de
test Sepolia décrit ci-dessus.

## Arborescence

```text
apps/
  blockchain/      # tableau de bord
  explorer/        # explorateur Sepolia
  dapp/            # portefeuille chiffré et interfaces de transfert
contracts/         # contrat CYD à offre fixe
contracts/sepolia-deployment.json # adresse publique et bloc de déploiement
.github/workflows/ # publication GitHub Pages
scripts/dev-sepolia.mjs # serve les interfaces localement sans Besu
src/shared/        # connecteurs EVM, BTC, DOGE, SOL et TRX partagés
```
