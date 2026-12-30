export type CouleurPdf = '#0F172A' | '#C2410C' | '#065F46' | '#881337' | '#1D4ED8' | '#18181B';

export interface Profile {
  id: string;
  whatsapp: string;
  role: 'user' | 'super_admin';
  plan_abonnement: 'Gratuit' | 'Pro' | 'Business';
  statut_compte: 'Actif' | 'Lecture_Seule' | 'Suspendu';
  date_fin_abonnement: string | null;
  plan_suivant: 'Pro' | 'Business' | null;
  date_fin_plan_suivant: string | null;
  compteur_docs_vie: number;
  created_at: string;
}

export interface Entreprise {
  id: string;
  user_id: string;
  nom_entreprise: string;
  slogan_activite: string | null;
  adresse: string | null;
  telephone_whatsapp: string | null;
  ninea_rc: string | null;
  logo_url: string | null;
  cachet_url: string | null;
  couleur_pdf: CouleurPdf;
  tva_active: boolean;
  infos_paiement_client: string | null;
  pied_de_page: string | null;
  created_at: string;
}

export interface Client {
  id: string;
  user_id: string;
  nom_client: string;
  tel_whatsapp: string;
  adresse_ville: string | null;
  notes: string | null;
  created_at: string;
}

export interface LigneItem {
  designation: string;
  quantite: number;
  prix_unitaire: number;
}

export interface Document {
  id: string;
  user_id: string;
  client_id: string | null;
  document_origine_id: string | null;
  code_public: string;
  numero_document: string | null;
  type_document: 'Devis' | 'Facture' | 'Recu';
  modele_pdf: 'Classique' | 'Moderne' | 'Minimaliste' | 'Luxe';
  statut: 'Brouillon' | 'Envoye' | 'Accepte' | 'Paye' | 'Annule';
  date_emission: string;
  date_echeance: string | null;
  lignes_items: LigneItem[];
  sous_total_ht: number;
  montant_tva: number;
  montant_total: number;
  montant_paye: number;
  reste_a_payer: number;
  notes_client: string | null;
  created_at: string;
}

export type DocumentAvecClient = Document & {
  clients: Client | null;
};

export interface DocumentPublic {
  document: Document;
  entreprise: Entreprise | null;
  client: Client | null;
  afficher_mention_jotali: boolean;
  afficher_cachet?: boolean;
}

export type ModePaiement = 'Wave' | 'Orange Money' | 'Especes' | 'Virement';

export interface Encaissement {
  id: string;
  user_id: string;
  document_id: string;
  montant: number;
  mode_paiement: ModePaiement;
  date_paiement: string;
  reference: string | null;
  recu_auto_id: string | null;
  created_at: string;
}

export interface ArticleCatalogue {
  id: string;
  user_id: string;
  designation: string;
  prix_unitaire: number;
  unite: string | null;
  created_at: string;
}

export type TonRelance = 'Amical' | 'Rappel' | 'Ferme';

export interface Relance {
  id: string;
  user_id: string;
  document_id: string;
  client_id: string | null;
  ton: TonRelance;
  message_envoye: string;
  created_at: string;
}

export interface ParametresPlateforme {
  id: string;
  numero_wave: string | null;
  numero_orange_money: string | null;
  rib_virement: string | null;
  msg_relance_amical: string | null;
  msg_relance_rappel: string | null;
  msg_relance_ferme: string | null;
  whatsapp_support: string | null;
}

export type PlanPayant = 'Pro' | 'Business';
export type PeriodiciteAbonnement = 'Mensuel' | 'Annuel';
export type ModeReglementAbonnement = 'Wave' | 'Orange Money' | 'Virement';
export type StatutDemandeAbonnement = 'En_attente' | 'Validee' | 'Refusee' | 'Annulee';

export interface DemandeAbonnement {
  id: string;
  user_id: string;
  plan_choisi: PlanPayant;
  periodicite: PeriodiciteAbonnement;
  montant_fcfa: number;
  mode_reglement: ModeReglementAbonnement;
  reference_transaction: string;
  statut: StatutDemandeAbonnement;
  motif_refus: string | null;
  created_at: string;
}
