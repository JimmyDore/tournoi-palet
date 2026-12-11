# 20: Vote du public pour le meilleur déguisement

**What to build:** Laisser tout le monde (organisateurs et public) voter depuis son téléphone pour le meilleur déguisement d'équipe, une fois par navigateur. Grilling avec Jimmy les 10 et 11/12, réponses de Jean et Tristan le 10/12 (`docs/grilling.md`, section « Vote du meilleur déguisement »).

- **Candidates** : les équipes qui ont un nom de déguisement. Champ « Déguisement » sur chaque ligne de l'onglet Pointage, modifiable à tout moment, avec un compteur « N équipes déguisées ».
- **Cycle de vie** dans la console : fermé, ouvert, fermé, rouvert éventuellement, puis révélé. Les votes sont conservés à la réouverture. Après la révélation, tout est figé (vote et déguisements).
- **Vote** dans `/e/:id` : un bandeau « Vote du meilleur déguisement ouvert » tant que le vote est ouvert. La liste affiche le nom du déguisement en gros et le nom de l'équipe dessous, par ordre alphabétique des déguisements. Un seul choix, modifiable tant que le vote est ouvert (seul le dernier compte).
- **Un vote par navigateur** : jeton aléatoire dans localStorage, envoyé avec le vote. Une navigation privée permet de revoter, on l'accepte. Pas de limite par IP.
- **Première écriture publique** du site : une route POST publique dédiée qui n'accepte que la commande de vote, refusée si le vote n'est pas ouvert ou si l'équipe n'est pas candidate.
- **Résultats** : cachés au public pendant le vote, visibles en direct dans la console. Bouton « Révéler » après la fermeture : podium sur la télé (écran « Meilleur déguisement ») et sur `/e/:id`. Les ex-aequo sont affichés tels quels, les organisateurs tranchent de vive voix.
- **Télé** : tant que le vote est ouvert, un écran « Votez pour le meilleur déguisement » (QR code et liste, sans compteurs) entre dans la rotation.
- **Modifications pendant le vote** : renommer un déguisement garde les votes (le vote porte sur l'équipe). Retirer le nom sort l'équipe de la liste et ses votes ne comptent plus, avec un avertissement « N votes seront perdus ».
- **Journal** : ouverture, fermeture, révélation et changements de déguisement. Pas les votes un par un.

**Blocked by:** 04, 07

**Status:** in-progress

- [x] Déguisement, ouverture, fermeture, révélation et vote sont des commandes du moteur, avec refus clairs (vote fermé, équipe non candidate, résultat déjà révélé…)
- [x] Un même jeton ne compte qu'une fois, et son dernier choix remplace le précédent
- [x] Aucun compteur n'est visible côté public avant la révélation
- [x] Écrans télé « Votez » et « Meilleur déguisement », bandeau et vote sur `/e/:id`
- [ ] Testé sur téléphone pendant une répétition
- [ ] Déployé et vérifié en prod

## Avancement (2026-12-11)

Développé : module `src/engine/costume.ts` (commandes, vues, tests), route publique `POST /api/public/editions/:id/costume-vote`, votes hors journal et non diffusés aux abonnés publics, champ « Déguisement » dans l'onglet Pointage, onglet console « Déguisements », carte de vote et podium sur `/e/:id`, écrans télé « Vote des déguisements » et « Meilleur déguisement ». Vérifié en local dans le navigateur (téléphone 390 px, télé 1920×1080, console). Restent : test sur de vrais téléphones et déploiement.
