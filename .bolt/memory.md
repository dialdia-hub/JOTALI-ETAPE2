# Project memory

## Product intent & audience

- Projet **Jotali** : PWA mobile-first francophone pour gestion de Devis / Factures / Reçus, destinée à des entrepreneurs au Sénégal.
- Cible : indépendants/TPE sénégalais sans logiciel de facturation, partage client par WhatsApp, montants en FCFA.
- Étape 1 en cours de construction sur la Bolt Database intégrée (vide) à partir d'un schéma SQL fourni par l'utilisateur (appliqué tel quel, sans modification de structure).
- Économie de tokens : priorité confirmée ; le schéma a été fourni pour exécution directe plutôt que recréé.

## Brand personality & voice

- Français systématique, ton pédagogue et structuré (étapes numérotées, points d'attention, résumé final apprécié).
- Valoriser les approches économes en tokens.

## Visual design & UX direction

- Design « Bleu Cobalt & Ambre », palette stricte : fond blanc #FFFFFF, bordures #E2E8F0, texte #1E293B, titres/navigation bleu nuit #0F172A, boutons cobalt #2563EB (texte blanc, survol #1D4ED8), accents ambre #D97706 réservés aux badges « En attente » et montants clés.
- Accent PDF configurable par entreprise : Bleu nuit (#0F172A) ou Terracotta (#C2410C).
- Mobile-first : navigation basse (Clients, Documents, Entreprise, Réglages), PWA installable (manifest.json).
- Architecture modulaire en `src/features/` : auth, entreprise, clients, documents, vue-publique, legal. Stack React + TypeScript + Tailwind. Interface 100 % en français.

## Decisions, constraints & rationale

- Base de données (schéma fourni, appliqué en une migration) :
  - Tables `profiles` (plan_abonnement, compteur_docs_vie), `entreprises` (logo/cachet via bucket storage public « logos », infos paiement Wave/OM, TVA active off par défaut), `clients`, `documents` (types Devis/Facture/Reçu, statuts Brouillon/Envoyé/Accepté/Payé/Annulé, lignes en jsonb, `reste_a_payer` générée, montants entiers FCFA).
  - RLS activée partout, politiques « _own » sur `auth.uid()` ; storage « logos » public en lecture, écriture par dossier utilisateur.
  - Trigger `handle_document_lifecycle` : numérotation auto (DEV/FAC/REC-AAAA-NNN), limite de 5 documents à vie sur plan Gratuit, verrouillage du contenu après sortie du statut Brouillon.
  - Fonction publique `get_document_public(p_code_public)` pour la vue publique sans connexion ; mention « Créé avec Jotali » affichée uniquement si plan Gratuit.
- Authentification : numéro WhatsApp sénégalais normalisé `221XXXXXXXXX` + mot de passe, converti en interne en `{numero}@jotali.local` pour l'auth Email/Password de la base intégrée (sans SMS, confirmation email désactivée). Création auto des lignes `profiles` et `entreprises` à l'inscription. « Mot de passe oublié ? » ouvre un WhatsApp pré-rempli vers le support Jotali. Aucun identifiant en clair dans le chat ; identifiants en stockage sécurisé uniquement.
- Fonctionnalités clés : PDF A4 avec modèles Classique/Moderne/Minimaliste/Luxe, envoi WhatsApp pré-rempli avec lien, vue publique `/doc/:code_public`, pages légales (CGU, confidentialité, Aide mentionnant l'absence de mode hors ligne au lancement), suppression de compte via WhatsApp.
- Connexion d'un projet Supabase externe nécessite un plan Bolt payant ; repli (coller du SQL) déconseillé car coûteux en tokens — ici, le SQL fourni a été exécuté dans la base intégrée gratuite.
- Si base Supabase en pause (plan gratuit, inactivité > 1 semaine), la réactiver depuis le dashboard avant connexion.

## Open questions & assumptions

- Le plan a été proposé et soumis au passage en mode Build ; à confirmer/valider le résultat de l'exécution (migration + app Étape 1).
- Absence de mode hors ligne au lancement (PWA installable mais en ligne) — assumer et communiquer ainsi.
- Étapes futures possibles (mode hors ligne, autres fonctionnalités) non définies.