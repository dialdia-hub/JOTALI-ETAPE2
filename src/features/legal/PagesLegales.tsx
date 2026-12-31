import { ReactNode } from 'react';

function Page({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl px-4 pb-24 pt-6">
      <h1 className="mb-6 text-xl font-bold text-nuit">{titre}</h1>
      <div className="space-y-4 text-sm leading-relaxed text-anthracite">{children}</div>
    </div>
  );
}

function H2({ children }: { children: ReactNode }) {
  return <h2 className="pt-2 text-base font-bold text-nuit">{children}</h2>;
}

export function PageCgu() {
  return (
    <Page titre="Conditions d'utilisation">
      <p>Dernière mise à jour : décembre 2026.</p>
      <H2>1. Le service</H2>
      <p>
        JOTALI permet aux entrepreneurs de créer des devis, factures et reçus au format PDF, de les partager
        par WhatsApp et de suivre leur paiement. Les montants sont exprimés en francs CFA (FCFA).
      </p>
      <H2>2. Votre compte</H2>
      <p>
        L'accès se fait avec votre numéro WhatsApp sénégalais et un mot de passe. Vous êtes responsable de la
        confidentialité de votre mot de passe et de l'exactitude des informations de votre fiche entreprise.
      </p>
      <H2>3. Plan gratuit et limites</H2>
      <p>
        Le plan Gratuit permet de créer 5 documents à vie. Les plans payants (Pro, Business) lèvent cette
        limite et retirent la mention « Créé avec JOTALI » de vos documents.
      </p>
      <H2>4. Validité des documents</H2>
      <p>
        Une fois validé (sorti du statut « Brouillon »), un document reçoit un numéro définitif et son contenu
        est verrouillé. Vous pouvez toutefois suivre son statut : envoyé, accepté, payé ou annulé.
      </p>
      <H2>5. Suppression</H2>
      <p>
        Vous pouvez demander la suppression de votre compte et de vos données à tout moment depuis la page
        Réglages, via WhatsApp.
      </p>
    </Page>
  );
}

export function PageConfidentialite() {
  return (
    <Page titre="Politique de confidentialité">
      <p>Dernière mise à jour : décembre 2026.</p>
      <H2>Données collectées</H2>
      <p>
        JOTALI collecte uniquement les données nécessaires au service : votre numéro WhatsApp, votre mot de
        passe (stocké sous forme chiffrée, jamais en clair), votre fiche entreprise, vos clients et vos
        documents.
      </p>
      <H2>Utilisation</H2>
      <p>
        Vos données servent exclusivement au fonctionnement de l'application : génération de vos PDF, partage
        de vos documents via les liens que vous envoyez, et suivi de vos paiements. Elles ne sont ni vendues
        ni transmises à des tiers.
      </p>
      <H2>Vos documents partagés</H2>
      <p>
        Un document validé est consultable via son lien unique (code public) par toute personne qui possède ce
        lien, sans connexion. Ne partagez ce lien qu'avec les destinataires prévus.
      </p>
      <H2>Vos droits</H2>
      <p>
        Vous pouvez demander l'accès, la rectification ou la suppression de vos données depuis la page
        Réglages, via WhatsApp.
      </p>
    </Page>
  );
}

export function PageAide() {
  return (
    <Page titre="Aide">
      <H2>Comment créer un document ?</H2>
      <p>
        1. Complétez votre fiche Entreprise (nom, logo, coordonnées).<br />
        2. Ajoutez vos Clients.<br />
        3. Dans Documents, touchez « + Nouveau », choisissez Devis, Facture ou Reçu, remplissez les lignes puis
        validez.<br />
        4. Envoyez le document sur WhatsApp ou partagez son lien.
      </p>
      <H2>Pourquoi mon document est-il verrouillé ?</H2>
      <p>
        Après validation, un document reçoit un numéro officiel et son contenu est figé pour garantir la
        cohérence de vos échanges avec vos clients. Pour modifier un devis, recréez un nouveau brouillon.
      </p>
      <H2>Mode hors ligne</H2>
      <p>
        Au lancement, JOTALI nécessite une connexion Internet pour créer et consulter vos documents. Le mode
        hors ligne n'est pas disponible pour le moment.
      </p>
      <H2>Mot de passe oublié ?</H2>
      <p>
        Depuis l'écran de connexion, le lien « Mot de passe oublié ? » ouvre une conversation WhatsApp
        pré-remplie avec notre support.
      </p>
    </Page>
  );
}
