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
import type { DemandeAbonnement, ParametresPlateforme, Profile } from '../../lib/types';

type OngletAdmin = 'a_valider' | 'expirent_bientot' | 'expires' | 'actifs' | 'gratuits' | 'parametres';

function tarifParDefaut(plan: Profile['plan_abonnement'], jours: 30 | 365): string {
  if (plan === 'Gratuit') return '0';
  return String(TARIFS_FCFA[plan][jours === 365 ? 'Annuel' : 'Mensuel']);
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
  const [profilAChangerForfait, setProfilAChangerForfait] = useState<Profile | null>(null);
  const [planSelectionne, setPlanSelectionne] = useState<Profile['plan_abonnement']>('Pro');
  const [dureeForfait, setDureeForfait] = useState<30 | 365>(30);
  const [montantEncaisseForfait, setMontantEncaisseForfait] = useState('5000');
  const [profilResetMdp, setProfilResetMdp] = useState<Profile | null>(null);

  const charger = useCallback(async () => {
    if (monProfil?.role !== 'super_admin') return;
    setErreur('');

    // ISOLATION STRICTE : uniquement profiles, demandes_abonnement et parametres_plateforme
    const [resProfiles, resDemandes, resParams] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }),
      supabase.from('demandes_abonnement').select('*').order('created_at', { ascending: false }),
      supabase.from('parametres_plateforme').select('*').limit(1).maybeSingle(),
    ]);

    if (resProfiles.error || resDemandes.error) {
      setErreur('Erreur lors du chargement des données d’administration. Vérifiez vos droits Super-Admin.');
    }

    setProfiles((resProfiles.data as Profile[]) || []);
    setDemandes((resDemandes.data as DemandeAbonnement[]) || []);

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

  // Paiements validés hors comptes super_admin
  const demandesValideesClients = useMemo(
    () =>
      demandes.filter(
        (d) => d.statut === 'Validee' && profilsParId.get(d.user_id)?.role !== 'super_admin',
      ),
    [demandes, profilsParId],
  );

  // Total réellement encaissé en FCFA (demandes validées hors comptes super_admin)
  const totalEncaisse = useMemo(() => {
    return demandesValideesClients.reduce(
      (sum, d) => sum + Math.round(Number(d.montant_fcfa || 0)),
      0,
    );
  }, [demandesValideesClients]);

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
    setSucces(`Demande validée pour +${profilsParId.get(demande.user_id)?.whatsapp || ''}.`);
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

  async function confirmerProlongation(e: FormEvent) {
    e.preventDefault();
    if (!profilAProlonger) return;
    const jours = Math.round(Number(joursProlongation));
    if (!Number.isFinite(jours) || jours <= 0) {
      setErreur('Veuillez entrer un nombre de jours valide (> 0).');
      return;
    }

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
        plan_abonnement: profilAProlonger.plan_abonnement === 'Gratuit' ? 'Pro' : profilAProlonger.plan_abonnement,
      })
      .eq('id', profilAProlonger.id)
      .select('*')
      .maybeSingle();
    setOccupeId(null);
    if (error || !profilMaj) {
      setErreur(
        error
          ? `Impossible de prolonger cet abonnement : ${error.message}`
          : 'Mise à jour refusée (vérifiez la politique RLS Super-Admin sur profiles).',
      );
      return;
    }
    setProfiles((prev) => prev.map((item) => (item.id === profilMaj.id ? (profilMaj as Profile) : item)));
    setProfilAProlonger(null);
    setJoursProlongation('30');
    setSucces(`Compte prolongé de +${jours} jours (fin : ${formatDateFr(nouvelleFin)}).`);
    await Promise.all([charger(), rafraichirProfil()]);
  }

  async function confirmerChangementForfait(e: FormEvent) {
    e.preventDefault();
    if (!profilAChangerForfait) return;

    const estSuperAdminCible = profilAChangerForfait.role === 'super_admin';
    const estPayantHorsAdmin = planSelectionne !== 'Gratuit' && !estSuperAdminCible;
    const montantNettoye = Number(montantEncaisseForfait.replace(/\s+/g, '').replace(',', '.'));
    const montant = estPayantHorsAdmin ? Math.round(montantNettoye) : 0;

    if (estPayantHorsAdmin && (!Number.isFinite(montant) || montant < 0)) {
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
      return;
    }

    setProfiles((prev) =>
      prev.map((item) => (item.id === profilMaj.id ? (profilMaj as Profile) : item)),
    );

    let messagePaiement = '';
    if (estPayantHorsAdmin && montant > 0) {
      const referenceAuto = `ADMIN-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const { data: nouvelleDemande, error: errDemande } = await supabase
        .from('demandes_abonnement')
        .insert({
          user_id: profilAChangerForfait.id,
          plan_choisi: planSelectionne,
          periodicite: dureeForfait === 365 ? 'Annuel' : 'Mensuel',
          montant_fcfa: montant,
          mode_reglement: 'Wave',
          reference_transaction: referenceAuto,
          statut: 'Validee',
        })
        .select('*')
        .maybeSingle();
      if (errDemande || !nouvelleDemande) {
        setOccupeId(null);
        setProfilAChangerForfait(null);
        setErreur(
          `Forfait mis à jour, mais l’enregistrement du paiement (${formaterFcfa(montant)}) a échoué : ${errDemande?.message || 'insertion refusée par la base (vérifiez la politique RLS sur demandes_abonnement)'}`,
        );
        await Promise.all([charger(), rafraichirProfil()]);
        return;
      }
      setDemandes((prev) => [nouvelleDemande as DemandeAbonnement, ...prev]);
      messagePaiement = ` · ${formaterFcfa(montant)} encaissé (${referenceAuto})`;
    } else if (estSuperAdminCible && planSelectionne !== 'Gratuit') {
      messagePaiement = ' (compte Super-Admin : non comptabilisé dans les KPIs clients)';
    }

    setOccupeId(null);
    const whatsapp = profilAChangerForfait.whatsapp;
    setProfilAChangerForfait(null);
    setSucces(
      nouvelleFin
        ? `Forfait ${planSelectionne} activé pour +${whatsapp} jusqu’au ${formatDateFr(nouvelleFin)}${messagePaiement}.`
        : `Compte +${whatsapp} passé au forfait Gratuit (actif sans expiration).`,
    );
    await Promise.all([charger(), rafraichirProfil()]);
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
              setProfilAProlonger(p);
              setJoursProlongation('30');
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

      {/* 4 KPIs */}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl bg-nuit p-4 text-white">
          <p className="text-[11px] font-medium text-emerald-100">Total encaissé</p>
          <p className="mt-1 text-lg font-extrabold tracking-tight">{chargement ? '…' : formaterFcfa(totalEncaisse)}</p>
          <p className="mt-0.5 text-[10px] text-emerald-200/80">
            {demandesValideesClients.length} paiement{demandesValideesClients.length > 1 ? 's' : ''} validé{demandesValideesClients.length > 1 ? 's' : ''}
          </p>
        </div>
        <div className="card">
          <p className="text-[11px] font-medium text-slate-500">Total inscrits</p>
          <p className="mt-1 text-lg font-extrabold text-nuit">{chargement ? '…' : profiles.length}</p>
        </div>
        <div className="card border-cobalt/30 bg-emerald-50/40">
          <p className="text-[11px] font-medium text-cobalt">Abonnés payants actifs</p>
          <p className="mt-1 text-lg font-extrabold text-nuit">{chargement ? '…' : abonnesPayantsClients.length}</p>
          <p className="mt-0.5 text-[10px] text-slate-500">Hors super-admin</p>
        </div>
        <div className="card border-amber-200 bg-amber-50/70">
          <p className="text-[11px] font-medium text-ambre">Paiements à valider</p>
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
          <form onSubmit={confirmerProlongation} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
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
                onChange={(e) => setJoursProlongation(e.target.value)}
                required
              />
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
                Prolonger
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
                    className="input disabled:bg-slate-50 disabled:text-slate-400"
                    type="number"
                    min={0}
                    step={1}
                    value={montantEncaisseForfait}
                    onChange={(e) => setMontantEncaisseForfait(e.target.value)}
                    disabled={profilAChangerForfait.role === 'super_admin'}
                    required={profilAChangerForfait.role !== 'super_admin'}
                  />
                  {profilAChangerForfait.role === 'super_admin' ? (
                    <p className="mt-1 text-[11px] text-ambre">
                      Compte Super-Admin : aucun paiement n’est enregistré dans le Total encaissé.
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Mettez <span className="font-semibold text-nuit">0</span> si offert. Si supérieur à 0,
                      un paiement validé sera ajouté au Total encaissé (réf. ADMIN-…, Wave).
                    </p>
                  )}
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
