# CampusConnect — UMECI SOCIAL

Réseau social étudiant en français, construit dans la structure du dossier UMECI_SOCIAL.

## Lancer le site sur l’ordinateur

1. Ouvre PowerShell dans le dossier UMECI_SOCIAL.
2. Lance `py -m http.server 8000` (ou `python -m http.server 8000`).
3. Ouvre http://localhost:8000.

Le port 8000 est aussi configuré dans Supabase pour les liens d’inscription et de récupération. Si tu changes de port, mets à jour Authentication > URL Configuration dans Supabase.

## État du mode partagé

Le projet Supabase **CampusConnect-UMECI** est créé et connecté au site :

- Le schéma de base a été appliqué au projet.
- `js/supabase-config.js` contient l’URL du projet et sa clé publique publishable.
- La clé secrète du projet n’est pas utilisée dans le navigateur.
- Les URL de confirmation et de récupération sont autorisées pour `http://localhost:8000/**`.

Les comptes, profils, publications, photos, commentaires, réactions, signets et signalements sont enregistrés dans Supabase. Les images de publication sont dans un espace privé et les accès aux données sont limités par les règles RLS. Le schéma renforcé a été appliqué au projet Supabase le 7 décembre 2026. La migration est conservée dans `supabase/migrations/20261207072307_security_hardening.sql`.

**Adresse publique actuelle :** https://startling-stardust-452725.netlify.app/. Cette copie contient encore des changements locaux de site qui restent à redéployer. Après chaque publication, vérifie que cette adresse est autorisée dans Authentication > URL Configuration de Supabase.

La configuration Supabase étant active, les comptes de démonstration ne fonctionnent pas. Ils servent seulement si les deux valeurs de `js/supabase-config.js` sont laissées vides : maya.kouassi@example.com, mot de passe Campus2026. Ces comptes ne sont pas de vrais comptes étudiants.

## Inscription et matricule

L’inscription demande prénom, nom, matricule, filière, niveau, e-mail et mot de passe. L’adresse peut être personnelle ou scolaire. Le contrôle exige le préfixe CM ou UM suivi de 6 à 8 caractères alphanumériques. La base applique le même contrôle et empêche la réutilisation d’un matricule. Le matricule reste privé et n’apparaît pas dans le profil public.

Sans connexion à une base officielle de l’école, ce contrôle vérifie le format et l’unicité, pas l’inscription réelle à l’UMECI. Les badges de l’interface indiquent désormais le format déclaré, pas une validation par l’université.

## Ce qui est partagé

- Comptes et récupération par e-mail via Supabase Auth.
- Profils visibles selon leur réglage de confidentialité.
- Publications, photos, réactions, commentaires, signets et signalements.
- Annuaire étudiant limité aux champs de profil prévus; l’e-mail et le matricule ne sont pas affichés.

Les photos sont compressées avant l’envoi. Les publications et leurs images sont lisibles par les utilisateurs connectés. Les événements, groupes et quelques préférences restent locaux pour le moment. Les anciennes données du navigateur ne sont pas transférées automatiquement vers Supabase. La photo de profil reste locale dans cette version.

## E-mails de confirmation et de récupération

Supabase demande de confirmer l’adresse avant la première connexion. Son service d’envoi intégré est limité à 2 e-mails par heure pour tout le projet et ne livre qu’aux adresses des membres de l’équipe Supabase. Ce message est traduit clairement dans le formulaire d’inscription. Pour envoyer les confirmations et liens de récupération aux étudiants, configure un service SMTP personnalisé dans Authentication > Emails > SMTP Settings, puis règle son quota dans Authentication > Rate Limits. Garde la confirmation d’adresse activée.

Après publication, l’adresse Netlify doit aussi être autorisée dans Authentication > URL Configuration. Les quotas et règles d’envoi du fournisseur SMTP choisi s’appliquent en plus de ceux de Supabase.

## Offre gratuite et limites

L’offre gratuite Supabase comprend actuellement une base de données de 500 Mo, 1 Go de stockage de fichiers et 5 Go de transfert mis en cache; les projets inactifs peuvent être mis en pause après une semaine. Cela convient pour un prototype ou un petit pilote, mais les photos et leur consultation par toute l’université peuvent faire dépasser ces quotas. Consulte la [tarification Supabase](https://supabase.com/pricing) avant d’ouvrir le service à tous les étudiants.

## Pages et fichiers

- `index.html` : fil d’actualité.
- `pages/inscription.html` : inscription UMECI.
- `pages/connexion.html` : connexion par e-mail et mot de passe.
- `pages/nouveau-mot-de-passe.html` : choix d’un nouveau mot de passe depuis le lien reçu.
- `pages/profil.html` : profil et réglages.
- `pages/communaute.html` : communautés et annuaire étudiant.
- `js/supabase-config.js` : URL et clé publique du projet Supabase.
- `supabase/schema.sql` : tables, contrôle du matricule, règles d’accès et stockage photo.
- `supabase/migrations/` : migrations appliquées au projet Supabase.
- `js/` : scripts des pages et interactions.
- `css/` : styles communs et styles propres aux pages.

## Identité visuelle

Le thème utilise le bordeaux UMECI (#8B0000) sur une base ivoire et anthracite, avec des touches sable et dorées.
