# Déploiement du tournoi de palets

Production : https://tournoi-palet.jimmydore.fr, sur le VPS Hetzner `77.42.23.215`
(alias SSH `hetzner`), à côté des autres stacks Docker.

## Comment ça marche

Chaque push sur `main` lance `.github/workflows/deploy.yml` :

1. **test** : `npm ci`, `npm run typecheck`, `npm test` puis `npm run build` sur Node 24.
2. **deploy** (si les tests passent) :
   - vérifie que `ADMIN_PASSWORD` est présent et ne contient ni antislash ni
     retour à la ligne ;
   - rejoint le réseau Tailscale (nœud éphémère `tag:ci`) et envoie le SHA et les
     secrets à `deploy@100.102.104.76`. La clé `DEPLOY_SSH_KEY` ne permet qu'une
     commande, `deploy-project tournoi-palet` (`edge/deploy-project` dans vps-infra), qui fait
     la suite sur le serveur ;
   - met à jour le clone `/root/tournoi-palet` (dépôt public, HTTPS) sur ce SHA, après avoir
     vérifié qu'il est sur `main` ;
   - écrit `/root/tournoi-palet/.env` (mode 600, les secrets de l'app), reçu par stdin ;
   - crée `/root/tournoi-palet-data` (uid 1000, mode 700) ;
   - `docker compose up -d --build --remove-orphans` puis `docker image prune -f` ;
   - attend que les conteneurs soient sains, vus depuis le serveur ;
   - si les secrets R2 sont là, écrit `/root/.tournoi-palet-backup.env` et installe
     `/etc/cron.d/tournoi-palet-backup` ; sinon, supprime les deux.
3. **health** : attend jusqu'à 150 s que `https://tournoi-palet.jimmydore.fr/health`
   réponde 200 en GET et en HEAD.

Le conteneur `tournoi-palet-web` écoute sur le port 8787 sans le publier. Il
rejoint le réseau Docker externe
`edge`, où le Caddy public (stack edge de vps-infra) le trouve par son nom. La
route est dans `deploy/site.caddy`. Les autres variables sont dans `docker-compose.yml`.

`/health` (GET et HEAD) lance une requête SQLite et ouvre un vrai WebSocket
vers `/ws` du serveur lui-même. Il répond `200 {"status":"ok","database":"ok","websocket":"ok"}`,
ou `503` avec le composant en `error`.

Pour redéployer sans nouveau commit : onglet Actions, « Deploy to Hetzner »,
« Run workflow » (ou `gh workflow run deploy.yml -R JimmyDore/tournoi-palet`).

## Secrets GitHub Actions

| Secret | Rôle |
|---|---|
| `DEPLOY_SSH_KEY` | clé SSH de CI, à commande imposée (`deploy-project tournoi-palet`) ; sa clé publique est dans `/home/deploy/.ssh/authorized_keys` sur le serveur |
| `DEPLOY_KNOWN_HOSTS` | clé d'hôte du serveur à son adresse Tailscale, `100.102.104.76` |
| `TS_OAUTH_CLIENT_ID`, `TS_OAUTH_SECRET` | client OAuth Tailscale `tag:ci`, pour que le runner rejoigne le réseau |
| `ADMIN_PASSWORD` | secret de l'app (ni antislash ni retour à la ligne) |
| `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | accès au bucket Cloudflare R2 `hetzner-backups` (les mêmes que les autres projets) |
| `SLACK_WEBHOOK_URL` | alerte Slack si une sauvegarde échoue (facultatif) |

Sans les trois secrets R2, le déploiement marche mais les sauvegardes sont
désactivées.

## Ce qui vit hors de ce dépôt

- **DNS** : enregistrement A `tournoi-palet.jimmydore.fr → 77.42.23.215` chez IONOS.
- **Reverse proxy / TLS** : la route
  `tournoi-palet.jimmydore.fr { reverse_proxy tournoi-palet-web:8787 }` est dans
  `deploy/site.caddy`. Le déploiement l'installe dans le Caddy public (stack
  edge de vps-infra) après `caddy validate`, puis recharge Caddy à chaud ; une
  route refusée fait échouer le déploiement sans toucher aux autres sites.
  Jamais à la main sur le serveur : le prochain déploiement l'écraserait.
- **Sur le serveur** : `/root/tournoi-palet/.env`, `/root/tournoi-palet-data/`,
  `/root/.tournoi-palet-backup.env`, `/etc/cron.d/tournoi-palet-backup`,
  `/var/log/tournoi-palet-backup.log`.

## Sauvegardes

Tous les jours à 04:00 (heure du serveur), `deploy/backup.sh` :

1. demande au conteneur un snapshot cohérent :
   `docker exec tournoi-palet-web node scripts/backup.mjs /data/snapshot.db` ;
2. l'envoie avec rclone (conteneur éphémère) vers
   `r2:hetzner-backups/tournoi-palet/<AAAAMMJJ_HHMMSS>/tournoi-palet.db` ;
3. supprime les sauvegardes de plus de 365 jours sous `tournoi-palet/` ;
4. supprime le snapshot local.

Slack n'est prévenu qu'en cas d'échec. Lancer une sauvegarde à la main et lire
les logs :

```sh
ssh hetzner /root/tournoi-palet/deploy/backup.sh
ssh hetzner tail -n 50 /var/log/tournoi-palet-backup.log
```

### Copies pendant le tournoi

En plus, l'app copie la base à chaque fin de partie de poule (et de tour de
tableau) dans `/root/tournoi-palet-data/backups/<édition>-<jalon>-<AAAAMMJJ-HHMMSS>.db`
(UTC, 40 copies gardées par édition). Elles restent sur le serveur : pour en
restaurer une, suivre l'étape 4 ci-dessous avec ce fichier. Le bouton
« Exporter l'édition » de la console télécharge aussi toute l'édition en JSON.

## Restaurer une sauvegarde

Sur le serveur (`ssh hetzner`) :

```sh
ENV=/root/.tournoi-palet-backup.env

# 1. Lister les sauvegardes et choisir une date
docker run --rm --env-file $ENV rclone/rclone:1 lsd r2:hetzner-backups/tournoi-palet

# 2. La télécharger
D=20260918_023000   # à adapter
mkdir -p /root/tournoi-palet-restore
docker run --rm --env-file $ENV -v /root/tournoi-palet-restore:/restore \
  rclone/rclone:1 copy "r2:hetzner-backups/tournoi-palet/$D/" /restore/

# 3. Arrêter l'app et mettre les données actuelles de côté
cd /root/tournoi-palet
docker compose stop tournoi-palet-web
mkdir -p /root/tournoi-palet-data/avant-restauration
```

```sh
mv /root/tournoi-palet-data/tournoi-palet.db* /root/tournoi-palet-data/avant-restauration/

# 4. Mettre la sauvegarde en place (propriétaire uid 1000) et redémarrer
install -o 1000 -g 1000 -m 600 /root/tournoi-palet-restore/tournoi-palet.db /root/tournoi-palet-data/tournoi-palet.db
docker compose start tournoi-palet-web
curl -fsS https://tournoi-palet.jimmydore.fr/health
```

Quand tout est vérifié, supprimer `/root/tournoi-palet-restore` et
`/root/tournoi-palet-data/avant-restauration`.

## Secrets de l'app

Ils sont rangés dans le trousseau macOS (session) :

```sh
security find-generic-password -s tournoi-palet-admin-password -w
```

Pour en changer un : générer une nouvelle valeur, la mettre dans le trousseau
(`security add-generic-password -U -s tournoi-palet-admin-password -a ADMIN_PASSWORD -w`,
qui la demande), dans le secret
(`security find-generic-password -s tournoi-palet-admin-password -w | gh secret set ADMIN_PASSWORD -R JimmyDore/tournoi-palet`),
puis relancer le workflow.
