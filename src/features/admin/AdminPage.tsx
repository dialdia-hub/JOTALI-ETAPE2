import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import {
  ajouterJoursIso,
  aujourdhuiIso,
  classesStatutDemande,
  joursRestantsAbonnement,
  libelleStatutDemande,
  TARIFS_FCFA,
} from '../../lib/abonnement';
import { formatDateCourtFr, formatDateFr, formaterFcfa } from '../../lib/format';
import type {
  DemandeAbonnement,
  ModeReglementAbonnement,
  ParametresPlateforme,
  Profile,
} from '../../lib/types';

type OngletAdmin =
  | 'a_valider'
  | 'expirent_bientot'
  | 'expires'
  | 'actifs'
  | 'gratuits'
  | 'paiements'
  | 'parametres';

function tarifParDefaut(plan: Profile['plan_abonnement'], jours: 30 | 365): string {
  if (plan === 'Gratuit') return '0';
  return String(TARIFS_FCFA[plan][jours === 365 ? 'Annuel' : 'Mensuel']);
}

function tarifPourDuree(plan: Profile['plan_abonnement'], jours: number): string {
  if (plan === 'Gratuit') return '0';
  const periodicite = jours >= 300 ? 'Annuel' : 'Mensuel';
  return String(TARIFS_FCFA[plan][periodicite]);
}

function estStatutValidee(statut: string | null | undefined): boolean {
  if (!statut) return false;
  return statut
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') === 'validee';
}

export default function AdminPage() {
  const { profile: monProfil, rafraichirProfil } = useAuth();
  const [onglet, setOnglet] = useState<OngletAdmin>('a_valider');
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [demandes, setDemandes] = useState<DemandeAbonnement[]>([]);
  const [params, setParams] = useState<ParametresPlateforme | null>(null);
  const [formParams, setFormParams] = useState({
    numero_wave: '',
    numero_orange_money: '',
    rib_virement: '',
    whatsapp_support: '',
    msg_relance_amical: '',
    msg_relance_rappel: '',
    msg_relance_ferme: '',
  });
  const [recherche, setRecherche] = useState('');
  const [chargement, setChargement] = useState(true);
  const [occupeId, setOccupeId] = useState<string | null>(null);
  const [erreur, setErreur] = useState('');
  const [succes, setSucces] = useState('');

  // Modales actions admin
  const [demandeARefuser, setDemandeARefuser] = useState<DemandeAbonnement | null>(null);
  const [motifRefus, setMotifRefus] = useState('');
  const [profilAProlonger, setProfilAProlonger] = useState<Profile | null>(null);
  const [joursProlongation, setJoursProlongation] = useState('30');
  const [montantEncaisseProlongation, setMontantEncaisseProlongation] = useState('5000');
  const [modeReglementProlongation, setModeReglementProlongation] =
    useState<ModeReglementAbonnement>('Wave');
  const [profilAChangerForfait, setProfilAChangerForfait] = useState<Profile | null>(null);
  const [planSelectionne, setPlanSelectionne] = useState<Profile['plan_abonnement']>('Pro');
  const [dureeForfait, setDureeForfait] = useState<30 | 365>(30);
  const [montantEncaisseForfait, setMontantEncaisseForfait] = useState('5000');
  const [modeReglementForfait, setModeReglementForfait] =
    useState<ModeReglementAbonnement>('Wave');
  const [profilResetMdp, setProfilResetMdp] = useState<Profile | null>(null);

  const charger = useCallback(async (conserverErreur = false) => {
    if (monProfil?.role !== 'super_admin') return;
    if (!conserverErreur) setErreur('');

    // ISOLATION STRICTE : uniquement profiles, demandes_abonnement et parametres_plateforme
    const [resProfiles, resDemandes, resParams] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }),
      supabase.from('demandes_abonnement').select('*').order('created_at', { ascending: false }),
      supabase.from('parametres_plateforme').select('*').limit(1).maybeSingle(),
    ]);

    if (resProfiles.error || resDemandes.error) {
      const details = [resProfiles.error?.message, resDemandes.error?.message].filter(Boolean).join(' · ');
      const message = `Erreur de chargement admin : ${details || 'vérifiez vos droits Super-Admin.'}`;
      setErreur((prev) => (conserverErreur && prev ? `${prev} | ${message}` : message));
    }

    if (!resProfiles.error && resProfiles.data) {
      setProfiles(resProfiles.data as Profile[]);
    }
    if (!resDemandes.error && resDemandes.data) {
      setDemandes(resDemandes.data as DemandeAbonnement[]);
    }

    const p = (resParams.data as ParametresPlateforme | null) ?? null;
    setParams(p);
    if (p) {
      setFormParams({
        numero_wave: p.numero_wave || '',
        numero_orange_money: p.numero_orange_money || '',
        rib_virement: p.rib_virement || '',
        whatsapp_support: p.whatsapp_support || '',
        msg_relance_amical: p.msg_relance_amical || '',
        msg_relance_rappel: p.msg_relance_rappel || '',
        msg_relance_ferme: p.msg_relance_ferme || '',
      });
    }
    setChargement(false);
    return resDemandes.error ? null : ((resDemandes.data as DemandeAbonnement[] | null) ?? []);
  }, [monProfil?.role]);

  useEffect(() => {
    charger();
  }, [charger]);

  const profilsParId = useMemo(() => {
    const map = new Map<string, Profile>();
    profiles.forEach((p) => map.set(p.id, p));
    return map;
  }, [profiles]);

  const terme = recherche.replace(/\s+/g, '').toLowerCase();
  const correspondRecherche = useCallback(
    (p: Profile | undefined) => {
      if (!terme) return true;
      return Boolean(p?.whatsapp?.replace(/\s+/g, '').toLowerCase().includes(terme));
    },
    [terme],
  );

  // Catégories KPIs & onglets
  const demandesEnAttente = useMemo(
    () => demandes.filter((d) => d.statut === 'En_attente'),
    [demandes],
  );

  const abonnesActifs = useMemo(
    () =>
      profiles.filter((p) => {
        if (p.plan_abonnement === 'Gratuit' || p.statut_compte !== 'Actif') return false;
        const restants = joursRestantsAbonnement(p);
        return restants === null || restants >= 0;
      }),
    [profiles],
  );

  const abonnesExpirentBientot = useMemo(
    () =>
      abonnesActifs.filter((p) => {
        const restants = joursRestantsAbonnement(p);
        return restants !== null && restants >= 0 && restants <= 7;
      }),
    [abonnesActifs],
  );

  const abonnesExpiresOuImpayes = useMemo(
    () =>
      profiles.filter((p) => {
        if (p.statut_compte === 'Lecture_Seule' || p.statut_compte === 'Suspendu') return true;
        if (p.plan_abonnement !== 'Gratuit') {
          const restants = joursRestantsAbonnement(p);
          return restants !== null && restants < 0;
        }
        return false;
      }),
    [profiles],
  );

  const abonnesGratuits = useMemo(
    () => profiles.filter((p) => p.plan_abonnement === 'Gratuit' && p.statut_compte === 'Actif'),
    [profiles],
  );

  // Clients payants actifs hors comptes super_admin (pour ne pas fausser les KPIs de revenus)
  const abonnesPayantsClients = useMemo(
    () => abonnesActifs.filter((p) => p.role !== 'super_admin'),
    [abonnesActifs],
  );

  // Toutes les demandes validées (clients + saisies manuelles admin)
  const demandesValideesToutes = useMemo(
    () => demandes.filter((d) => estStatutValidee(d.statut)),
    [demandes],
  );

  const maintenant = useMemo(() => new Date(), []);
  const moisCourant = maintenant.getMonth();
  const anneeCourante = maintenant.getFullYear();
  const prefixeMoisLocal = `${anneeCourante}-${String(moisCourant + 1).padStart(2, '0')}`;
  const prefixeAnnee = String(anneeCourante);
  const libelleMoisCourant = useMemo(
    () =>
      maintenant.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }),
    [maintenant],
  );

  // Cumul du mois en cours, de l'année en cours, et cumul global de secours si décalage de date
  const {
    totalMensuelEncaisse,
    nbPaiementsMois,
    totalAnnuelEncaisse,
    nbPaiementsAnnee,
    totalGlobalEncaisse,
  } = useMemo(() => {
    let mensuel = 0;
    let countMois = 0;
    let annuel = 0;
    let countAnnee = 0;
    let global = 0;

    for (const d of demandesValideesToutes) {
      const montant = Math.round(Number(d.montant_fcfa || 0));
      global += montant;

      const brut = String(d.created_at || '');
      const datePaiement = new Date(brut);
      const valideDate = !Number.isNaN(datePaiement.getTime());

      const memeMois =
        brut.startsWith(prefixeMoisLocal) ||
        (valideDate &&
          datePaiement.getFullYear() === anneeCourante &&
          datePaiement.getMonth() === moisCourant);
      const memeAnnee =
        brut.startsWith(prefixeAnnee) ||
        (valideDate && datePaiement.getFullYear() === anneeCourante);

      if (memeMois) {
        mensuel += montant;
        countMois += 1;
      }
      if (memeAnnee) {
        annuel += montant;
        countAnnee += 1;
      }
    }

    return {
      totalMensuelEncaisse: mensuel,
      nbPaiementsMois: countMois,
      totalAnnuelEncaisse: annuel,
      nbPaiementsAnnee: countAnnee,
      totalGlobalEncaisse: global,
    };
  }, [demandesValideesToutes, prefixeMoisLocal, prefixeAnnee, anneeCourante, moisCourant]);

  if (monProfil && monProfil.role !== 'super_admin') {
    return <Navigate to="/" replace />;
  }

  async function validerDemande(demande: DemandeAbonnement) {
    setOccupeId(demande.id);
    setErreur('');
    setSucces('');
    const { error } = await supabase.rpc('valider_demande_abonnement', {
      p_demande_id: demande.id,
    });
    setOccupeId(null);
    if (error) {
      setErreur(
        error.message.includes('schema cache') || error.message.includes('Could not find')
          ? 'Fonction SQL valider_demande_abonnement introuvable : exécutez le fichier SQL Étape 3 dans Supabase.'
          : error.message || 'Impossible de valider la demande.',
      );
      return;
    }
    const cibleProfil = profilsParId.get(demande.user_id);
    setSucces(
      `Demande validée pour +${cibleProfil?.whatsapp || ''} · ${formaterFcfa(demande.montant_fcfa)} ajouté au Total encaissé.`,
    );
    await Promise.all([charger(), rafraichirProfil()]);
  }

  async function confirmerRefus(e: FormEvent) {
    e.preventDefault();
    if (!demandeARefuser) return;
    setOccupeId(demandeARefuser.id);
    setErreur('');
    setSucces('');
    const { error } = await supabase
      .from('demandes_abonnement')
      .update({
        statut: 'Refusee',
        motif_refus: motifRefus.trim() || 'Paiement non vérifié.',
      })
      .eq('id', demandeARefuser.id);
    setOccupeId(null);
    if (error) {
      setErreur('Impossible de refuser cette demande.');
      return;
    }
    setDemandeARefuser(null);
    setMotifRefus('');
    setSucces('Demande refusée.');
    await charger();
  }

  async function enregistrerPaiementAdmin(paramsPaiement: {
    userId: string;
    whatsapp: string;
    planChoisi: 'Pro' | 'Business';
    periodicite: 'Mensuel' | 'Annuel';
    montant: number;
    modeReglement: ModeReglementAbonnement;
  }): Promise<
    | { ok: true; demande: DemandeAbonnement; reference: string }
    | { ok: false; erreur: string }
  > {
    const referenceAuto = `ADMIN-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const { data: inseree, error: errInsert } = await supabase
      .from('demandes_abonnement')
      .insert({
        user_id: paramsPaiement.userId,
        whatsapp_abonne: paramsPaiement.whatsapp,
        plan_choisi: paramsPaiement.planChoisi,
        periodicite: paramsPaiement.periodicite,
        montant_fcfa: paramsPaiement.montant,
        mode_reglement: paramsPaiement.modeReglement,
        reference_transaction: referenceAuto,
        statut: 'Validee',
      })
      .select('*')
      .maybeSingle();

    if (errInsert) {
      const code = errInsert.code ? ` [${errInsert.code}]` : '';
      const detail = errInsert.details ? ` (${errInsert.details})` : '';
      return {
        ok: false,
        erreur: `${errInsert.message}${code}${detail}`,
      };
    }

    if (!inseree) {
      return {
        ok: false,
        erreur:
          'Aucune ligne retournée après insertion (vérifiez les politiques RLS INSERT et SELECT Super-Admin sur demandes_abonnement).',
      };
    }

    let finale = inseree as DemandeAbonnement;

    // Si un déclencheur SQL force le statut à En_attente à l'insertion, on le passe immédiatement à Validee
    if (!estStatutValidee(finale.statut)) {
      const { data: maj, error: errMaj } = await supabase
        .from('demandes_abonnement')
        .update({ statut: 'Validee', motif_refus: null })
        .eq('id', finale.id)
        .select('*')
        .maybeSingle();

      if (errMaj || !maj || !estStatutValidee((maj as DemandeAbonnement).statut)) {
        return {
          ok: false,
          erreur: errMaj
            ? `Paiement créé avec le statut « ${finale.statut} », mais passage en Validee refusé : ${errMaj.message}`
            : `Paiement créé avec le statut « ${finale.statut} » (vérifiez la politique UPDATE ou un trigger SQL sur demandes_abonnement).`,
        };
      }
      finale = maj as DemandeAbonnement;
    }

    return { ok: true, demande: finale, reference: referenceAuto };
  }

  async function confirmerProlongation(e: FormEvent) {
    e.preventDefault();
    if (!profilAProlonger) return;
    const jours = Math.round(Number(joursProlongation));
    if (!Number.isFinite(jours) || jours <= 0) {
      setErreur('Veuillez entrer un nombre de jours valide (> 0).');
      return;
    }

    const montantNettoye = Number(montantEncaisseProlongation.replace(/\s+/g, '').replace(',', '.'));
    const montant = Math.round(montantNettoye);
    if (!Number.isFinite(montant) || montant < 0) {
      setErreur('Veuillez entrer un montant encaissé valide (0 ou plus).');
      return;
    }

    const planFinal =
      profilAProlonger.plan_abonnement === 'Gratuit' ? 'Pro' : profilAProlonger.plan_abonnement;
    const today = aujourdhuiIso();
    const base =
      profilAProlonger.date_fin_abonnement && profilAProlonger.date_fin_abonnement > today
        ? profilAProlonger.date_fin_abonnement
        : today;
    const nouvelleFin = ajouterJoursIso(base, jours);

    setOccupeId(profilAProlonger.id);
    setErreur('');
    setSucces('');
    const { data: profilMaj, error } = await supabase
      .from('profiles')
      .update({
        date_fin_abonnement: nouvelleFin,
        statut_compte: 'Actif',
        plan_abonnement: planFinal,
      })
      .eq('id', profilAProlonger.id)
      .select('*')
      .maybeSingle();

    if (error || !profilMaj) {
      setOccupeId(null);
      setErreur(
        error
          ? `Impossible de prolonger cet abonnement : ${error.message}`
          : 'Mise à jour refusée (vérifiez la politique RLS Super-Admin sur profiles).',
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setProfiles((prev) =>
      prev.map((item) => (item.id === profilMaj.id ? (profilMaj as Profile) : item)),
    );

    let messagePaiement = '';
    if (montant > 0) {
      const resPaiement = await enregistrerPaiementAdmin({
        userId: profilAProlonger.id,
        whatsapp: (profilMaj as Profile).whatsapp || profilAProlonger.whatsapp,
        planChoisi: planFinal,
        periodicite: jours >= 300 ? 'Annuel' : 'Mensuel',
        montant,
        modeReglement: modeReglementProlongation,
      });

      if (!resPaiement.ok) {
        setOccupeId(null);
        setProfilAProlonger(null);
        setErreur(
          `Abonnement prolongé, mais l’enregistrement du paiement (${formaterFcfa(montant)}) a échoué : ${resPaiement.erreur}`,
        );
        window.scrollTo({ top: 0, behavior: 'smooth' });
        await Promise.all([charger(true), rafraichirProfil()]);
        return;
      }

      setDemandes((prev) => [resPaiement.demande, ...prev.filter((d) => d.id !== resPaiement.demande.id)]);
      messagePaiement = ` · ${formaterFcfa(montant)} encaissé (${modeReglementProlongation}, ${resPaiement.reference})`;
      const [listeDemandes] = await Promise.all([charger(true), rafraichirProfil()]);
      if (listeDemandes && !listeDemandes.some((d) => d.id === resPaiement.demande.id)) {
        setDemandes((prev) =>
          prev.some((d) => d.id === resPaiement.demande.id) ? prev : [resPaiement.demande, ...prev],
        );
        setOccupeId(null);
        setProfilAProlonger(null);
        setErreur(
          'Paiement inséré, mais la lecture globale (SELECT) sur demandes_abonnement ne le retourne pas : vérifiez la politique RLS SELECT Super-Admin.',
        );
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
    } else {
      await Promise.all([charger(true), rafraichirProfil()]);
    }

    setOccupeId(null);
    setProfilAProlonger(null);
    setJoursProlongation('30');
    setSucces(`Compte prolongé de +${jours} jours (fin : ${formatDateFr(nouvelleFin)})${messagePaiement}.`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function confirmerChangementForfait(e: FormEvent) {
    e.preventDefault();
    if (!profilAChangerForfait) return;

    const estPayant = planSelectionne !== 'Gratuit';
    const montantNettoye = Number(montantEncaisseForfait.replace(/\s+/g, '').replace(',', '.'));
    const montant = estPayant ? Math.round(montantNettoye) : 0;

    if (estPayant && (!Number.isFinite(montant) || montant < 0)) {
      setErreur('Veuillez entrer un montant encaissé valide (0 ou plus).');
      return;
    }

    const nouvelleFin =
      planSelectionne === 'Gratuit' ? null : ajouterJoursIso(aujourdhuiIso(), dureeForfait);

    setOccupeId(profilAChangerForfait.id);
    setErreur('');
    setSucces('');
    const { data: profilMaj, error } = await supabase
      .from('profiles')
      .update({
        plan_abonnement: planSelectionne,
        statut_compte: 'Actif',
        date_fin_abonnement: nouvelleFin,
      })
      .eq('id', profilAChangerForfait.id)
      .select('*')
      .maybeSingle();

    if (error || !profilMaj) {
      setOccupeId(null);
      setErreur(
        error
          ? `Impossible de mettre à jour le forfait : ${error.message}`
          : 'Mise à jour refusée (vérifiez la politique RLS Super-Admin sur profiles).',
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setProfiles((prev) =>
      prev.map((item) => (item.id === profilMaj.id ? (profilMaj as Profile) : item)),
    );

    let messagePaiement = '';
    if (estPayant && montant > 0) {
      const resPaiement = await enregistrerPaiementAdmin({
        userId: profilAChangerForfait.id,
        whatsapp: (profilMaj as Profile).whatsapp || profilAChangerForfait.whatsapp,
        planChoisi: planSelectionne,
        periodicite: dureeForfait === 365 ? 'Annuel' : 'Mensuel',
        montant,
        modeReglement: modeReglementForfait,
      });

      if (!resPaiement.ok) {
        setOccupeId(null);
        setProfilAChangerForfait(null);
        setErreur(
          `Forfait mis à jour, mais l’enregistrement du paiement (${formaterFcfa(montant)}) a échoué : ${resPaiement.erreur}`,
        );
        window.scrollTo({ top: 0, behavior: 'smooth' });
        await Promise.all([charger(true), rafraichirProfil()]);
        return;
      }

      setDemandes((prev) => [resPaiement.demande, ...prev.filter((d) => d.id !== resPaiement.demande.id)]);
      messagePaiement = ` · ${formaterFcfa(montant)} encaissé (${modeReglementForfait}, ${resPaiement.reference})`;
      const [listeDemandes] = await Promise.all([charger(true), rafraichirProfil()]);
      if (listeDemandes && !listeDemandes.some((d) => d.id === resPaiement.demande.id)) {
        setDemandes((prev) =>
          prev.some((d) => d.id === resPaiement.demande.id) ? prev : [resPaiement.demande, ...prev],
        );
        setOccupeId(null);
        setProfilAChangerForfait(null);
        setErreur(
          'Paiement inséré, mais la lecture globale (SELECT) sur demandes_abonnement ne le retourne pas : vérifiez la politique RLS SELECT Super-Admin.',
        );
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
    } else {
      await Promise.all([charger(true), rafraichirProfil()]);
    }

    setOccupeId(null);
    const whatsapp = profilAChangerForfait.whatsapp;
    setProfilAChangerForfait(null);
    setSucces(
      nouvelleFin
        ? `Forfait ${planSelectionne} activé pour +${whatsapp} jusqu’au ${formatDateFr(nouvelleFin)}${messagePaiement}.`
        : `Compte +${whatsapp} passé au forfait Gratuit (actif sans expiration).`,
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function basculerSuspension(p: Profile) {
    const nouveauStatut = p.statut_compte === 'Suspendu' ? 'Actif' : 'Suspendu';
    setOccupeId(p.id);
    setErreur('');
    setSucces('');
    const { error } = await supabase
      .from('profiles')
      .update({ statut_compte: nouveauStatut })
      .eq('id', p.id);
    setOccupeId(null);
    if (error) {
      setErreur('Impossible de modifier le statut du compte.');
      return;
    }
    setSucces(nouveauStatut === 'Suspendu' ? `Compte +${p.whatsapp} suspendu.` : `Compte +${p.whatsapp} réactivé.`);
    await charger();
  }

  async function sauvegarderParametres(e: FormEvent) {
    e.preventDefault();
    setOccupeId('params');
    setErreur('');
    setSucces('');

    let error;
    if (params?.id) {
      ({ error } = await supabase
        .from('parametres_plateforme')
        .update(formParams)
        .eq('id', params.id));
    } else {
      ({ error } = await supabase.from('parametres_plateforme').insert(formParams));
    }
    setOccupeId(null);
    if (error) {
      setErreur("Impossible d'enregistrer les paramètres de la plateforme.");
      return;
    }
    setSucces('Paramètres de la plateforme enregistrés.');
    await charger();
  }

  function renderCarteProfil(p: Profile) {
    const restants = joursRestantsAbonnement(p);
    const estSuspendu = p.statut_compte === 'Suspendu';
    const occupe = occupeId === p.id;
    return (
      <li key={p.id} className="card space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-base font-bold text-nuit">+{p.whatsapp}</p>
            <p className="text-xs text-slate-500">
              Inscrit le {formatDateCourtFr(p.created_at)}
              {p.plan_abonnement === 'Gratuit' && ` · ${p.compteur_docs_vie}/5 docs`}
              {p.plan_abonnement !== 'Gratuit' && p.date_fin_abonnement && (
                <>
                  {' '}· Fin le {formatDateCourtFr(p.date_fin_abonnement)}
                  {restants !== null && (
                    <span className={restants < 0 ? ' font-semibold text-red-600' : restants <= 7 ? ' font-semibold text-ambre' : ''}>
                      {' '}({restants < 0 ? `expiré depuis ${Math.abs(restants)}j` : `J-${restants}`})
                    </span>
                  )}
                </>
              )}
            </p>
            {p.plan_suivant && p.date_fin_plan_suivant && (
              <p className="mt-1 text-[11px] font-medium text-cobalt">
                Relais programmé : {p.plan_suivant} jusqu’au {formatDateCourtFr(p.date_fin_plan_suivant)}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {p.role === 'super_admin' && (
              <span className="rounded-full bg-nuit px-2.5 py-0.5 text-[11px] font-bold text-white">
                Admin
              </span>
            )}
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                p.plan_abonnement === 'Business'
                  ? 'bg-amber-50 text-ambre'
                  : p.plan_abonnement === 'Pro'
                    ? 'bg-emerald-50 text-cobalt'
                    : 'bg-slate-100 text-slate-600'
              }`}
            >
              {p.plan_abonnement}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                estSuspendu
                  ? 'bg-red-50 text-red-700'
                  : p.statut_compte === 'Lecture_Seule'
                    ? 'bg-amber-50 text-ambre'
                    : 'bg-green-50 text-green-700'
              }`}
            >
              {p.statut_compte === 'Lecture_Seule' ? 'Lecture seule' : p.statut_compte}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={occupe}
            onClick={() => {
              const planCible = p.plan_abonnement === 'Gratuit' ? 'Pro' : p.plan_abonnement;
              setProfilAProlonger(p);
              setJoursProlongation('30');
              setMontantEncaisseProlongation(tarifPourDuree(planCible, 30));
              setModeReglementProlongation('Wave');
            }}
            className="rounded-xl bg-cobalt px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-cobalt-dark disabled:opacity-50"
          >
            + Prolonger
          </button>
          <button
            type="button"
            disabled={occupe}
            onClick={() => {
              const planInitial = p.plan_abonnement === 'Gratuit' ? 'Pro' : p.plan_abonnement;
              setProfilAChangerForfait(p);
              setPlanSelectionne(planInitial);
              setDureeForfait(30);
              setMontantEncaisseForfait(tarifParDefaut(planInitial, 30));
              setModeReglementForfait('Wave');
            }}
            className="rounded-xl border border-cobalt/40 bg-emerald-50 px-3 py-2 text-xs font-semibold text-cobalt transition-colors hover:bg-emerald-100 disabled:opacity-50"
          >
            Activer / Changer forfait
          </button>
          <button
            type="button"
            disabled={occupe}
            onClick={() => basculerSuspension(p)}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-50 ${
              estSuspendu
                ? 'border-green-200 bg-green-50 text-green-700 hover:bg-green-100'
                : 'border-red-200 bg-white text-red-600 hover:bg-red-50'
            }`}
          >
            {estSuspendu ? 'Réactiver' : 'Suspendre'}
          </button>
          <button
            type="button"
            disabled={occupe}
            onClick={() => setProfilResetMdp(p)}
            className="rounded-xl border border-bordure bg-white px-3 py-2 text-xs font-semibold text-nuit transition-colors hover:bg-slate-50"
          >
            Réinit. mot de passe
          </button>
        </div>
      </li>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 pb-24 pt-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-cobalt">Portail Super-Admin</p>
          <h1 className="text-xl font-extrabold text-nuit">Administration JOTALI</h1>
        </div>
        <span className="rounded-full bg-nuit px-3 py-1 text-[11px] font-semibold text-white">
          Données métier isolées
        </span>
      </div>

      {/* KPIs Revenus : Mensuel + Annuel cumulé */}
      <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-2xl bg-nuit p-4 text-white">
          <p className="text-[11px] font-medium text-emerald-100">Total mensuel encaissé</p>
          <p className="mt-1 text-2xl font-extrabold tracking-tight">
            {chargement ? '…' : formaterFcfa(totalMensuelEncaisse)}
          </p>
          <p className="mt-0.5 text-[11px] capitalize text-emerald-200/85">
            {libelleMoisCourant} · {nbPaiementsMois} paiement{nbPaiementsMois > 1 ? 's' : ''}
          </p>
        </div>
        <div className="rounded-2xl bg-cobalt p-4 text-white">
          <p className="text-[11px] font-medium text-emerald-50">Total annuel cumulé encaissé</p>
          <p className="mt-1 text-2xl font-extrabold tracking-tight">
            {chargement ? '…' : formaterFcfa(totalAnnuelEncaisse)}
          </p>
          <p className="mt-0.5 text-[11px] text-emerald-100/90">
            Cumul {anneeCourante} · {nbPaiementsAnnee} paiement{nbPaiementsAnnee > 1 ? 's' : ''}
            {totalGlobalEncaisse !== totalAnnuelEncaisse && (
              <> · Total historique : {formaterFcfa(totalGlobalEncaisse)}</>
            )}
          </p>
        </div>
      </div>

      {/* 3 KPIs Abonnés */}
      <div className="mb-5 grid grid-cols-3 gap-2.5 sm:gap-3">
        <div className="card p-3.5 sm:p-4">
          <p className="text-[11px] font-medium text-slate-500">Total inscrits</p>
          <p className="mt-1 text-lg font-extrabold text-nuit">{chargement ? '…' : profiles.length}</p>
        </div>
        <div className="card border-cobalt/30 bg-emerald-50/40 p-3.5 sm:p-4">
          <p className="text-[11px] font-medium text-cobalt">Payants actifs</p>
          <p className="mt-1 text-lg font-extrabold text-nuit">{chargement ? '…' : abonnesPayantsClients.length}</p>
          <p className="mt-0.5 text-[10px] text-slate-500">Hors super-admin</p>
        </div>
        <div className="card border-amber-200 bg-amber-50/70 p-3.5 sm:p-4">
          <p className="text-[11px] font-medium text-ambre">À valider</p>
          <p className="mt-1 text-lg font-extrabold text-nuit">{chargement ? '…' : demandesEnAttente.length}</p>
          <p className="mt-0.5 text-[10px] text-slate-500">En attente</p>
        </div>
      </div>

      {erreur && <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{erreur}</p>}
      {succes && <p className="mb-4 rounded-xl bg-green-50 px-4 py-3 text-sm text-green-700">{succes}</p>}

      {/* Barre de recherche */}
      {onglet !== 'parametres' && (
        <input
          className="input mb-4"
          placeholder="Rechercher un abonné par numéro WhatsApp (ex. 771234567)…"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
        />
      )}

      {/* 5 onglets filtrés + Paramètres */}
      <div className="mb-5 flex flex-wrap gap-1.5 rounded-xl border border-bordure bg-slate-50 p-1">
        {(
          [
            { id: 'a_valider', label: `À valider (${demandesEnAttente.length})` },
            { id: 'expirent_bientot', label: `Expirent bientôt (${abonnesExpirentBientot.length})` },
            { id: 'expires', label: `Expirés / impayés (${abonnesExpiresOuImpayes.length})` },
            { id: 'actifs', label: `Actifs (${abonnesActifs.length})` },
            { id: 'gratuits', label: `Gratuits (${abonnesGratuits.length})` },
            { id: 'paiements', label: `Paiements (${demandesValideesToutes.length})` },
            { id: 'parametres', label: 'Paramètres' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setOnglet(t.id)}
            className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
              onglet === t.id ? 'bg-nuit text-white' : 'text-slate-600 hover:bg-white hover:text-nuit'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {chargement ? (
        <div className="card text-center text-sm text-slate-500">Chargement…</div>
      ) : onglet === 'a_valider' ? (
        (() => {
          const filtrees = demandesEnAttente.filter((d) => correspondRecherche(profilsParId.get(d.user_id)));
          if (filtrees.length === 0) {
            return <div className="card text-center text-sm text-slate-500">Aucune demande de paiement en attente.</div>;
          }
          return (
            <ul className="space-y-3">
              {filtrees.map((d) => {
                const p = profilsParId.get(d.user_id);
                const occupe = occupeId === d.id;
                return (
                  <li key={d.id} className="card space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${classesStatutDemande(d.statut)}`}>
                            {libelleStatutDemande(d.statut)}
                          </span>
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-nuit">
                            {d.plan_choisi} · {d.periodicite}
                          </span>
                        </div>
                        <p className="mt-2 text-base font-bold text-nuit">
                          +{p?.whatsapp || 'Numéro inconnu'}
                        </p>
                        <p className="text-xs text-slate-500">
                          Plan actuel : {p?.plan_abonnement || '—'}
                          {p?.date_fin_abonnement ? ` (fin ${formatDateCourtFr(p.date_fin_abonnement)})` : ''}
                        </p>
                        <p className="mt-1 text-xs text-anthracite">
                          {d.mode_reglement} · Réf. <span className="font-bold">{d.reference_transaction}</span> ·{' '}
                          {formatDateCourtFr(d.created_at)}
                        </p>
                      </div>
                      <p className="text-lg font-extrabold text-ambre">{formaterFcfa(d.montant_fcfa)}</p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={occupe}
                        onClick={() => validerDemande(d)}
                        className="btn-primary flex-1 py-2.5 text-xs"
                      >
                        {occupe ? 'Validation…' : 'Valider la demande'}
                      </button>
                      <button
                        type="button"
                        disabled={occupe}
                        onClick={() => {
                          setDemandeARefuser(d);
                          setMotifRefus('');
                        }}
                        className="btn-secondary flex-1 border-red-200 py-2.5 text-xs text-red-600 hover:bg-red-50"
                      >
                        Refuser
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          );
        })()
      ) : onglet === 'expirent_bientot' ? (
        <ul className="space-y-3">
          {abonnesExpirentBientot.filter(correspondRecherche).length === 0 ? (
            <li className="card text-center text-sm text-slate-500">Aucun abonnement n’expire dans les 7 prochains jours.</li>
          ) : (
            abonnesExpirentBientot.filter(correspondRecherche).map(renderCarteProfil)
          )}
        </ul>
      ) : onglet === 'expires' ? (
        <ul className="space-y-3">
          {abonnesExpiresOuImpayes.filter(correspondRecherche).length === 0 ? (
            <li className="card text-center text-sm text-slate-500">Aucun compte expiré ou suspendu.</li>
          ) : (
            abonnesExpiresOuImpayes.filter(correspondRecherche).map(renderCarteProfil)
          )}
        </ul>
      ) : onglet === 'actifs' ? (
        <ul className="space-y-3">
          {abonnesActifs.filter(correspondRecherche).length === 0 ? (
            <li className="card text-center text-sm text-slate-500">Aucun abonné payant actif.</li>
          ) : (
            abonnesActifs.filter(correspondRecherche).map(renderCarteProfil)
          )}
        </ul>
      ) : onglet === 'gratuits' ? (
        <ul className="space-y-3">
          {abonnesGratuits.filter(correspondRecherche).length === 0 ? (
            <li className="card text-center text-sm text-slate-500">Aucun inscrit sur le plan Gratuit.</li>
          ) : (
            abonnesGratuits.filter(correspondRecherche).map(renderCarteProfil)
          )}
        </ul>
      ) : onglet === 'paiements' ? (
        (() => {
          const filtrees = demandesValideesToutes.filter((d) =>
            correspondRecherche(profilsParId.get(d.user_id)),
          );
          if (filtrees.length === 0) {
            return (
              <div className="card text-center text-sm text-slate-500">
                Aucun paiement validé enregistré pour le moment.
              </div>
            );
          }
          return (
            <ul className="space-y-3">
              {filtrees.map((d) => {
                const p = profilsParId.get(d.user_id);
                const estAdmin = p?.role === 'super_admin';
                return (
                  <li key={d.id} className="card flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-nuit">+{p?.whatsapp || 'Numéro inconnu'}</p>
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-cobalt">
                          {d.plan_choisi} · {d.periodicite}
                        </span>
                        {estAdmin && (
                          <span className="rounded-full bg-nuit px-2 py-0.5 text-[10px] font-semibold text-white">
                            Admin
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {d.mode_reglement} · Réf. {d.reference_transaction} · {formatDateCourtFr(d.created_at)}
                      </p>
                    </div>
                    <p className="shrink-0 text-base font-extrabold text-cobalt">
                      +{formaterFcfa(d.montant_fcfa)}
                    </p>
                  </li>
                );
              })}
            </ul>
          );
        })()
      ) : (
        <form onSubmit={sauvegarderParametres} className="card space-y-5">
          <div>
            <h2 className="text-base font-bold text-nuit">Coordonnées de paiement</h2>
            <p className="text-xs text-slate-500">Affichées sur la page Abonnements des utilisateurs.</p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="p-wave">Numéro Wave</label>
              <input
                id="p-wave"
                className="input"
                value={formParams.numero_wave}
                onChange={(e) => setFormParams((f) => ({ ...f, numero_wave: e.target.value }))}
              />
            </div>
            <div>
              <label className="label" htmlFor="p-om">Numéro Orange Money</label>
              <input
                id="p-om"
                className="input"
                value={formParams.numero_orange_money}
                onChange={(e) => setFormParams((f) => ({ ...f, numero_orange_money: e.target.value }))}
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="p-rib">RIB / Coordonnées bancaires</label>
            <input
              id="p-rib"
              className="input"
              value={formParams.rib_virement}
              onChange={(e) => setFormParams((f) => ({ ...f, rib_virement: e.target.value }))}
            />
          </div>
          <div>
            <label className="label" htmlFor="p-wa-support">Numéro WhatsApp support</label>
            <input
              id="p-wa-support"
              className="input"
              placeholder="Ex. 221782950153"
              value={formParams.whatsapp_support}
              onChange={(e) => setFormParams((f) => ({ ...f, whatsapp_support: e.target.value }))}
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Utilisé par le bouton « Activer via WhatsApp » (format international, ex. 221782950153).
            </p>
          </div>

          <div className="border-t border-bordure pt-4">
            <h2 className="text-base font-bold text-nuit">Modèles de messages de relance WhatsApp</h2>
            <p className="text-xs text-slate-500">
              Variables disponibles : {'{client}'}, {'{reste}'}, {'{numero}'}, {'{lien}'}.
            </p>
          </div>

          <div>
            <label className="label" htmlFor="p-amical">Modèle Amical</label>
            <textarea
              id="p-amical"
              className="input min-h-24"
              value={formParams.msg_relance_amical}
              onChange={(e) => setFormParams((f) => ({ ...f, msg_relance_amical: e.target.value }))}
            />
          </div>
          <div>
            <label className="label" htmlFor="p-rappel">Modèle Rappel</label>
            <textarea
              id="p-rappel"
              className="input min-h-24"
              value={formParams.msg_relance_rappel}
              onChange={(e) => setFormParams((f) => ({ ...f, msg_relance_rappel: e.target.value }))}
            />
          </div>
          <div>
            <label className="label" htmlFor="p-ferme">Modèle Ferme</label>
            <textarea
              id="p-ferme"
              className="input min-h-24"
              value={formParams.msg_relance_ferme}
              onChange={(e) => setFormParams((f) => ({ ...f, msg_relance_ferme: e.target.value }))}
            />
          </div>

          <button type="submit" className="btn-primary" disabled={occupeId === 'params'}>
            {occupeId === 'params' ? 'Enregistrement…' : 'Enregistrer les paramètres'}
          </button>
        </form>
      )}

      {/* Modale Refus */}
      {demandeARefuser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-nuit/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <form onSubmit={confirmerRefus} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <h2 className="text-lg font-bold text-nuit">Refuser la demande</h2>
            <p className="text-xs text-slate-500">
              Réf. <span className="font-semibold text-nuit">{demandeARefuser.reference_transaction}</span> ·{' '}
              {formaterFcfa(demandeARefuser.montant_fcfa)}
            </p>
            <div>
              <label className="label" htmlFor="motif-refus">Motif du refus *</label>
              <textarea
                id="motif-refus"
                className="input min-h-24"
                placeholder="Ex. Référence introuvable sur notre relevé Wave."
                value={motifRefus}
                onChange={(e) => setMotifRefus(e.target.value)}
                required
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn-secondary flex-1"
                onClick={() => setDemandeARefuser(null)}
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={occupeId === demandeARefuser.id}
                className="flex-1 rounded-xl bg-red-600 px-4 py-3 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                Confirmer le refus
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modale Prolongation manuelle */}
      {profilAProlonger && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-nuit/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <form onSubmit={confirmerProlongation} className="max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <h2 className="text-lg font-bold text-nuit">Prolonger l’abonnement</h2>
            <p className="text-sm text-slate-600">
              Abonné : <span className="font-bold text-nuit">+{profilAProlonger.whatsapp}</span> ({profilAProlonger.plan_abonnement})
            </p>
            <div>
              <label className="label" htmlFor="jours-prol">Nombre de jours à ajouter *</label>
              <input
                id="jours-prol"
                className="input"
                type="number"
                min={1}
                step={1}
                value={joursProlongation}
                onChange={(e) => {
                  const val = e.target.value;
                  setJoursProlongation(val);
                  const n = Number(val);
                  const planCible =
                    profilAProlonger.plan_abonnement === 'Gratuit' ? 'Pro' : profilAProlonger.plan_abonnement;
                  if (Number.isFinite(n) && n > 0) {
                    setMontantEncaisseProlongation(tarifPourDuree(planCible, n));
                  }
                }}
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="montant-prol">Montant encaissé (FCFA)</label>
              <input
                id="montant-prol"
                className="input"
                type="number"
                min={0}
                step={1}
                value={montantEncaisseProlongation}
                onChange={(e) => setMontantEncaisseProlongation(e.target.value)}
                required
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Mettez <span className="font-semibold text-nuit">0</span> si offert / test. Sinon ce montant s’ajoute immédiatement au Total encaissé.
              </p>
            </div>
            <div>
              <label className="label">Mode de règlement</label>
              <div className="grid grid-cols-3 gap-2">
                {(['Wave', 'Orange Money', 'Virement'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setModeReglementProlongation(mode)}
                    className={`rounded-xl border px-2 py-2 text-xs font-semibold transition-colors ${
                      modeReglementProlongation === mode
                        ? 'border-cobalt bg-emerald-50 text-cobalt'
                        : 'border-bordure bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn-secondary flex-1"
                onClick={() => setProfilAProlonger(null)}
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={occupeId === profilAProlonger.id}
                className="btn-primary flex-1"
              >
                {occupeId === profilAProlonger.id ? 'Validation…' : 'Prolonger'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modale Activer / Changer forfait */}
      {profilAChangerForfait && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-nuit/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={confirmerChangementForfait}
            className="max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div>
              <h2 className="text-lg font-bold text-nuit">Activer / Changer forfait</h2>
              <p className="mt-0.5 text-sm text-slate-600">
                Abonné : <span className="font-bold text-nuit">+{profilAChangerForfait.whatsapp}</span>{' '}
                (actuel : {profilAChangerForfait.plan_abonnement})
              </p>
            </div>

            <div>
              <label className="label">Forfait à appliquer</label>
              <div className="grid grid-cols-3 gap-2">
                {(['Gratuit', 'Pro', 'Business'] as const).map((plan) => {
                  const actif = planSelectionne === plan;
                  return (
                    <button
                      key={plan}
                      type="button"
                      onClick={() => {
                        setPlanSelectionne(plan);
                        setMontantEncaisseForfait(tarifParDefaut(plan, dureeForfait));
                      }}
                      className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
                        actif
                          ? plan === 'Business'
                            ? 'border-ambre bg-amber-50 text-ambre'
                            : 'border-cobalt bg-emerald-50 text-cobalt'
                          : 'border-bordure bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {plan}
                    </button>
                  );
                })}
              </div>
            </div>

            {planSelectionne !== 'Gratuit' ? (
              <div className="space-y-4">
                <div>
                  <label className="label">Durée d’activation</label>
                  <div className="grid grid-cols-2 gap-2">
                    {([30, 365] as const).map((jours) => {
                      const actif = dureeForfait === jours;
                      return (
                        <button
                          key={jours}
                          type="button"
                          onClick={() => {
                            setDureeForfait(jours);
                            setMontantEncaisseForfait(tarifParDefaut(planSelectionne, jours));
                          }}
                          className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
                            actif
                              ? 'border-cobalt bg-emerald-50 text-cobalt'
                              : 'border-bordure bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {jours} jours
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="label" htmlFor="montant-encaisse-forfait">
                    Montant encaissé (FCFA)
                  </label>
                  <input
                    id="montant-encaisse-forfait"
                    className="input"
                    type="number"
                    min={0}
                    step={1}
                    value={montantEncaisseForfait}
                    onChange={(e) => setMontantEncaisseForfait(e.target.value)}
                    required
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Mettez <span className="font-semibold text-nuit">0</span> si offert / test. Si supérieur à 0,
                    un paiement validé sera immédiatement ajouté au Total encaissé (réf. ADMIN-…).
                  </p>
                </div>

                <div>
                  <label className="label">Mode de règlement</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['Wave', 'Orange Money', 'Virement'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setModeReglementForfait(mode)}
                        className={`rounded-xl border px-2 py-2 text-xs font-semibold transition-colors ${
                          modeReglementForfait === mode
                            ? 'border-cobalt bg-emerald-50 text-cobalt'
                            : 'border-bordure bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>

                <p className="rounded-xl bg-emerald-50/70 px-3 py-2 text-xs text-nuit">
                  Statut : <span className="font-bold">Actif</span> · Fin prévue le{' '}
                  <span className="font-bold">
                    {formatDateFr(ajouterJoursIso(aujourdhuiIso(), dureeForfait))}
                  </span>
                </p>
              </div>
            ) : (
              <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Le compte repassera en forfait <span className="font-semibold text-nuit">Gratuit</span>,
                statut <span className="font-semibold text-nuit">Actif</span>, sans date d’expiration.
              </p>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                className="btn-secondary flex-1"
                onClick={() => setProfilAChangerForfait(null)}
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={occupeId === profilAChangerForfait.id}
                className="btn-primary flex-1"
              >
                {occupeId === profilAChangerForfait.id ? 'Activation…' : 'Confirmer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modale Réinitialisation mot de passe */}
      {profilResetMdp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-nuit/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <h2 className="text-lg font-bold text-nuit">Réinitialiser le mot de passe</h2>
            <p className="text-sm text-slate-600">
              Compte : <span className="font-bold text-nuit">+{profilResetMdp.whatsapp}</span>
            </p>
            <p className="rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-anthracite">
              Pour des raisons de sécurité, la clé d’administration Supabase Auth n’est jamais exposée dans le navigateur.
              Définissez le nouveau mot de passe temporaire de l’utilisateur <span className="font-semibold">{profilResetMdp.whatsapp}@jotali.local</span> dans{' '}
              <span className="font-semibold">Supabase &gt; Authentication &gt; Users</span>, puis transmettez-le lui via WhatsApp.
            </p>
            <div className="flex gap-2">
              <button type="button" className="btn-secondary flex-1" onClick={() => setProfilResetMdp(null)}>
                Fermer
              </button>
              <a
                href={`https://wa.me/${profilResetMdp.whatsapp}?text=${encodeURIComponent(
                  `Bonjour, votre accès JOTALI (+${profilResetMdp.whatsapp}) vient d’être réinitialisé par notre équipe support. Vous pouvez vous reconnecter dès maintenant.`,
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary flex-[1.4] block"
              >
                Prévenir sur WhatsApp
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
