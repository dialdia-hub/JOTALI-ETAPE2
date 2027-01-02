import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { JOTALI_SUPPORT_WHATSAPP, supabase } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import {
  classesStatutDemande,
  estLectureSeule,
  expireBientot,
  joursRestantsAbonnement,
  libelleStatutDemande,
  TARIFS_FCFA,
} from '../../lib/abonnement';
import { formatDateCourtFr, formatDateFr, formaterFcfa } from '../../lib/format';
import type {
  DemandeAbonnement,
  ModeReglementAbonnement,
  ParametresPlateforme,
  PeriodiciteAbonnement,
  PlanPayant,
} from '../../lib/types';
import BandeauAbonnement from './BandeauAbonnement';

const MODES_REGLEMENT: ModeReglementAbonnement[] = ['Wave', 'Orange Money', 'Virement'];

const PLANS_INFO = [
  {
    id: 'Gratuit' as const,
    nom: 'Gratuit',
    badge: null,
    description: 'Pour démarrer et tester JOTALI.',
    prixMensuel: 0,
    prixAnnuel: 0,
    avantages: [
      '5 documents à vie (compteur jamais décrémenté)',
      'Mention « Créé avec JOTALI » sur les PDF',
      'N’expire jamais',
    ],
  },
  {
    id: 'Pro' as const,
    nom: 'Pro',
    badge: 'Populaire',
    description: 'Pour les indépendants et artisans actifs.',
    prixMensuel: 5000,
    prixAnnuel: 50000,
    avantages: [
      'Documents illimités',
      'Sans mention JOTALI',
      'Acomptes & encaissements partiels',
      'Relances WhatsApp pré-remplies',
    ],
  },
  {
    id: 'Business' as const,
    nom: 'Business',
    badge: 'Recommandé',
    description: 'Pour les entreprises en croissance.',
    prixMensuel: 10000,
    prixAnnuel: 100000,
    avantages: [
      'Tout le plan Pro',
      'Cachet & signature sur PDF',
      'Reçu automatique',
      'Bilan du mois',
      'Catalogue d’articles',
      'Export Excel',
    ],
  },
];

export default function AbonnementPage() {
  const { session, profile, rafraichirProfil } = useAuth();
  const [periodicite, setPeriodicite] = useState<PeriodiciteAbonnement>('Mensuel');
  const [planChoisi, setPlanChoisi] = useState<PlanPayant>('Pro');
  const [modeReglement, setModeReglement] = useState<ModeReglementAbonnement>('Wave');
  const [reference, setReference] = useState('');
  const [params, setParams] = useState<ParametresPlateforme | null>(null);
  const [demandes, setDemandes] = useState<DemandeAbonnement[]>([]);
  const [editionEnCours, setEditionEnCours] = useState(false);
  const [chargement, setChargement] = useState(true);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState('');
  const [succes, setSucces] = useState('');

  const charger = useCallback(async () => {
    if (!session?.user) return;
    const [resParams, resDemandes] = await Promise.all([
      supabase.from('parametres_plateforme').select('*').limit(1).maybeSingle(),
      supabase
        .from('demandes_abonnement')
        .select('*')
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: false }),
    ]);
    setParams((resParams.data as ParametresPlateforme | null) ?? null);
    setDemandes((resDemandes.data as DemandeAbonnement[]) || []);
    setChargement(false);
  }, [session?.user?.id]);

  useEffect(() => {
    charger();
  }, [charger]);

  const demandeEnAttente = demandes.find((d) => d.statut === 'En_attente') || null;
  const montant = TARIFS_FCFA[planChoisi][periodicite];
  const restants = joursRestantsAbonnement(profile);
  const lectureSeule = estLectureSeule(profile);
  const bientot = expireBientot(profile, 3);

  function ouvrirModification(demande: DemandeAbonnement) {
    setModeReglement(demande.mode_reglement);
    setReference(demande.reference_transaction);
    setEditionEnCours(true);
    setErreur('');
    setSucces('');
  }

  async function verifierUniciteReference(refNettoyee: string, excludeId?: string): Promise<boolean> {
    const query = supabase
      .from('demandes_abonnement')
      .select('id')
      .eq('reference_transaction', refNettoyee)
      .limit(1);
    const { data } = await query;
    const rows = (data as { id: string }[]) || [];
    if (rows.length === 0) return true;
    return excludeId ? rows.every((r) => r.id === excludeId) : false;
  }

  async function soumettreDemande(e: FormEvent) {
    e.preventDefault();
    if (!session?.user) return;
    setErreur('');
    setSucces('');

    if (demandeEnAttente && !editionEnCours) {
      setErreur('Vous avez déjà une demande en attente. Modifiez-la ou annulez-la avant d’en créer une nouvelle.');
      return;
    }

    const refClean = reference.trim();
    if (refClean.length < 3) {
      setErreur('Veuillez saisir une référence de transaction valide.');
      return;
    }

    setOccupe(true);
    const estUnique = await verifierUniciteReference(refClean, editionEnCours ? demandeEnAttente?.id : undefined);
    if (!estUnique) {
      setOccupe(false);
      setErreur('Cette référence de transaction a déjà été soumise. Vérifiez votre reçu de paiement.');
      return;
    }

    if (editionEnCours && demandeEnAttente) {
      const { error } = await supabase
        .from('demandes_abonnement')
        .update({
          mode_reglement: modeReglement,
          reference_transaction: refClean,
        })
        .eq('id', demandeEnAttente.id)
        .eq('user_id', session.user.id);

      setOccupe(false);
      if (error) {
        if (error.message.toLowerCase().includes('unique') || error.message.toLowerCase().includes('duplicate') || error.code === '23505') {
          setErreur('Cette référence de transaction a déjà été soumise. Vérifiez votre reçu de paiement.');
        } else {
          setErreur("Impossible de modifier la demande. Réessayez.");
        }
        return;
      }
      setEditionEnCours(false);
      setSucces('Votre demande en attente a été mise à jour.');
    } else {
      const { error } = await supabase.from('demandes_abonnement').insert({
        user_id: session.user.id,
        whatsapp_abonne: profile?.whatsapp || '',
        plan_choisi: planChoisi,
        periodicite,
        montant_fcfa: montant,
        mode_reglement: modeReglement,
        reference_transaction: refClean,
        statut: 'En_attente',
      });

      setOccupe(false);
      if (error) {
        if (error.message.toLowerCase().includes('unique') || error.message.toLowerCase().includes('duplicate') || error.code === '23505') {
          setErreur('Cette référence de transaction a déjà été soumise. Vérifiez votre reçu de paiement.');
        } else {
          setErreur("Impossible d'envoyer la demande. Vérifiez qu'aucune autre demande n'est en attente.");
        }
        return;
      }
      setReference('');
      setSucces('Demande envoyée ! Notre équipe la validera dès réception du paiement.');
    }

    await Promise.all([charger(), rafraichirProfil()]);
  }

  async function annulerDemande(id: string) {
    if (!session?.user) return;
    setOccupe(true);
    setErreur('');
    setSucces('');
    const { error } = await supabase
      .from('demandes_abonnement')
      .update({ statut: 'Annulee' })
      .eq('id', id)
      .eq('user_id', session.user.id);
    setOccupe(false);
    if (error) {
      setErreur("Impossible d'annuler cette demande. Réessayez.");
      return;
    }
    setEditionEnCours(false);
    setReference('');
    setSucces('Demande annulée.');
    await charger();
  }

  function copier(valeur: string) {
    navigator.clipboard?.writeText(valeur).catch(() => {});
  }

  function ouvrirActivationWhatsApp(plan: PlanPayant, prix: number) {
    setErreur('');
    const brutSupport = (params?.whatsapp_support || '').replace(/\D/g, '');
    const numeroSupport =
      !brutSupport || ['221770000000', '221000000000', '770000000'].includes(brutSupport)
        ? JOTALI_SUPPORT_WHATSAPP
        : brutSupport;
    const montantTexte = new Intl.NumberFormat('fr-FR').format(Math.round(prix)).replace(/\u202f|\u00a0/g, ' ');
    const numeroAbonne = profile?.whatsapp || '';
    const message = `Bonjour JOTALI, je souhaite activer le forfait ${plan} (${periodicite} - ${montantTexte} FCFA) pour mon compte WhatsApp ${numeroAbonne}. Voici ma preuve de paiement Wave / Orange Money :`;
    const url = `https://wa.me/${numeroSupport}?text=${encodeURIComponent(message)}`;
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pb-24 pt-6">
      <div className="mb-5">
        <h1 className="text-xl font-bold text-nuit">Mon abonnement</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Choisissez le plan adapté à votre activité et payez par Wave, Orange Money ou virement.
        </p>
      </div>

      <BandeauAbonnement />

      {/* Statut actuel */}
      <div className="card mb-6 bg-nuit text-white">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-emerald-200/90">Plan actuel</p>
            <p className="mt-1 text-2xl font-extrabold tracking-tight">{profile?.plan_abonnement || 'Gratuit'}</p>
            <p className="mt-1 text-xs text-emerald-100">
              {profile?.plan_abonnement === 'Gratuit'
                ? 'N’expire jamais'
                : profile?.date_fin_abonnement
                  ? `Expire le ${formatDateFr(profile.date_fin_abonnement)}${restants !== null && restants >= 0 ? ` (${restants} jour${restants > 1 ? 's' : ''} restant${restants > 1 ? 's' : ''})` : ''}`
                  : 'Actif'}
            </p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold ${
              lectureSeule || bientot
                ? 'bg-ambre text-white'
                : profile?.statut_compte === 'Suspendu'
                  ? 'bg-red-600 text-white'
                  : 'bg-cobalt text-white'
            }`}
          >
            {lectureSeule ? 'Lecture seule' : profile?.statut_compte || 'Actif'}
          </span>
        </div>

        {profile?.plan_abonnement === 'Gratuit' && (
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-emerald-100">Documents utilisés à vie</span>
              <span className="font-bold text-white">{profile.compteur_docs_vie} / 5</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-ambre transition-all"
                style={{ width: `${Math.min((profile.compteur_docs_vie / 5) * 100, 100)}%` }}
              />
            </div>
          </div>
        )}

        {profile?.plan_suivant && profile.date_fin_plan_suivant && (
          <p className="mt-3 rounded-xl bg-white/10 px-3 py-2 text-xs text-slate-200">
            Relais programmé : passage automatique au plan <span className="font-bold text-white">{profile.plan_suivant}</span>{' '}
            jusqu’au {formatDateFr(profile.date_fin_plan_suivant)}.
          </p>
        )}
      </div>

      {/* Sélecteur Mensuel / Annuel */}
      <div className="mb-4 flex items-center justify-center">
        <div className="inline-grid grid-cols-2 rounded-xl border border-bordure bg-slate-50 p-1">
          {(['Mensuel', 'Annuel'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriodicite(p)}
              className={`rounded-lg px-5 py-2 text-sm font-semibold transition-colors ${
                periodicite === p ? 'bg-nuit text-white shadow-sm' : 'text-slate-500 hover:text-nuit'
              }`}
            >
              {p}
              {p === 'Annuel' && (
                <span className="ml-1.5 rounded-full bg-ambre px-2 py-0.5 text-[10px] font-bold text-white">
                  2 mois offerts
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* 3 Plans */}
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {PLANS_INFO.map((p) => {
          const estBusiness = p.id === 'Business';
          const estSelectionne = p.id !== 'Gratuit' && planChoisi === p.id;
          const prix = periodicite === 'Annuel' ? p.prixAnnuel : p.prixMensuel;

          return (
            <div
              key={p.id}
              onClick={() => {
                if (p.id !== 'Gratuit' && !demandeEnAttente) setPlanChoisi(p.id);
              }}
              className={`relative flex flex-col rounded-2xl border p-4 transition-all ${
                p.id !== 'Gratuit' && !demandeEnAttente ? 'cursor-pointer' : ''
              } ${
                estBusiness
                  ? estSelectionne
                    ? 'border-2 border-ambre bg-amber-50/40'
                    : 'border-amber-300 bg-amber-50/20'
                  : estSelectionne
                    ? 'border-2 border-cobalt bg-emerald-50/30'
                    : 'border-bordure bg-white'
              }`}
            >
              {p.badge && (
                <span
                  className={`absolute -top-2.5 right-3 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white ${
                    estBusiness ? 'bg-ambre' : 'bg-cobalt'
                  }`}
                >
                  {p.badge}
                </span>
              )}
              <p className={`text-base font-extrabold ${estBusiness ? 'text-ambre' : 'text-nuit'}`}>{p.nom}</p>
              <p className="mt-1 text-xs text-slate-500">{p.description}</p>
              <p className="mt-3 text-xl font-extrabold text-nuit">
                {prix === 0 ? '0 F' : formaterFcfa(prix)}
                {prix > 0 && (
                  <span className="text-xs font-medium text-slate-500">
                    /{periodicite === 'Annuel' ? 'an' : 'mois'}
                  </span>
                )}
              </p>
              <ul className="mt-3 flex-1 space-y-1.5 text-xs text-anthracite">
                {p.avantages.map((a) => (
                  <li key={a} className="flex items-start gap-1.5">
                    <span className={`font-bold ${estBusiness ? 'text-ambre' : 'text-cobalt'}`}>✓</span>
                    <span>{a}</span>
                  </li>
                ))}
              </ul>
              {p.id !== 'Gratuit' && (
                <div className="mt-4 space-y-2">
                  <button
                    type="button"
                    disabled={Boolean(demandeEnAttente)}
                    onClick={() => setPlanChoisi(p.id)}
                    className={`w-full rounded-xl py-2 text-xs font-semibold transition-colors disabled:opacity-50 ${
                      estBusiness
                        ? 'bg-ambre text-white hover:opacity-90'
                        : estSelectionne
                          ? 'bg-cobalt text-white'
                          : 'border border-bordure bg-white text-nuit hover:bg-slate-50'
                    }`}
                  >
                    {estSelectionne ? `Plan ${p.nom} sélectionné` : `Choisir ${p.nom}`}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      ouvrirActivationWhatsApp(p.id, prix);
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-2 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#15803D]"
                  >
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                      className="shrink-0"
                    >
                      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.86 9.86 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2zm0 18.15h-.01a8.2 8.2 0 0 1-4.18-1.15l-.3-.18-3.11.82.83-3.04-.2-.31a8.18 8.18 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24 2.2 0 4.27.86 5.82 2.42a8.18 8.18 0 0 1 2.41 5.83c0 4.54-3.7 8.23-8.24 8.23zm4.52-6.16c-.25-.12-1.47-.72-1.69-.8-.23-.09-.39-.13-.56.12-.16.25-.64.81-.78.97-.15.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.38-1.72-.15-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.13-.15.17-.25.25-.42.08-.16.04-.31-.02-.43-.06-.12-.56-1.35-.77-1.85-.2-.48-.41-.42-.56-.42h-.48c-.17 0-.44.06-.66.31-.23.25-.87.85-.87 2.07s.89 2.4 1.01 2.57c.13.16 1.75 2.67 4.24 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.08.15-1.18-.06-.1-.23-.16-.48-.29z" />
                    </svg>
                    <span>Activer via WhatsApp</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Coordonnées de paiement */}
      <section className="card mb-5 space-y-3">
        <h2 className="text-sm font-bold text-nuit">Coordonnées de paiement manuel</h2>
        <p className="text-xs text-slate-500">
          Effectuez votre transfert puis renseignez la référence exacte ci-dessous.
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="rounded-xl border border-bordure bg-slate-50 p-3">
            <p className="text-[11px] font-semibold uppercase text-slate-400">Wave</p>
            <p className="mt-0.5 text-sm font-bold text-nuit">{params?.numero_wave || 'Non renseigné'}</p>
            {params?.numero_wave && (
              <button
                type="button"
                onClick={() => copier(params.numero_wave!)}
                className="mt-1 text-[11px] font-semibold text-cobalt hover:underline"
              >
                Copier
              </button>
            )}
          </div>
          <div className="rounded-xl border border-bordure bg-slate-50 p-3">
            <p className="text-[11px] font-semibold uppercase text-slate-400">Orange Money</p>
            <p className="mt-0.5 text-sm font-bold text-nuit">{params?.numero_orange_money || 'Non renseigné'}</p>
            {params?.numero_orange_money && (
              <button
                type="button"
                onClick={() => copier(params.numero_orange_money!)}
                className="mt-1 text-[11px] font-semibold text-cobalt hover:underline"
              >
                Copier
              </button>
            )}
          </div>
          <div className="rounded-xl border border-bordure bg-slate-50 p-3">
            <p className="text-[11px] font-semibold uppercase text-slate-400">Virement (RIB)</p>
            <p className="mt-0.5 break-all text-xs font-bold text-nuit">{params?.rib_virement || 'Non renseigné'}</p>
            {params?.rib_virement && (
              <button
                type="button"
                onClick={() => copier(params.rib_virement!)}
                className="mt-1 text-[11px] font-semibold text-cobalt hover:underline"
              >
                Copier
              </button>
            )}
          </div>
        </div>
      </section>

      {erreur && <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{erreur}</p>}
      {succes && <p className="mb-4 rounded-xl bg-green-50 px-4 py-3 text-sm text-green-700">{succes}</p>}

      {/* Demande en attente OU Formulaire nouvelle demande */}
      {chargement ? (
        <div className="card text-center text-sm text-slate-500">Chargement…</div>
      ) : demandeEnAttente && !editionEnCours ? (
        <section className="card border-amber-200 bg-amber-50/50 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${classesStatutDemande(demandeEnAttente.statut)}`}>
                {libelleStatutDemande(demandeEnAttente.statut)}
              </span>
              <h2 className="mt-2 text-base font-bold text-nuit">
                Demande {demandeEnAttente.plan_choisi} ({demandeEnAttente.periodicite})
              </h2>
              <p className="text-xs text-slate-600">
                {formaterFcfa(demandeEnAttente.montant_fcfa)} · {demandeEnAttente.mode_reglement} · Réf.{' '}
                <span className="font-bold text-nuit">{demandeEnAttente.reference_transaction}</span>
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Envoyée le {formatDateCourtFr(demandeEnAttente.created_at)}. Une seule demande en attente est autorisée à la fois.
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => ouvrirModification(demandeEnAttente)}
              disabled={occupe}
              className="btn-primary flex-1 py-2.5 text-xs"
            >
              Modifier la référence / mode
            </button>
            <button
              type="button"
              onClick={() => annulerDemande(demandeEnAttente.id)}
              disabled={occupe}
              className="btn-secondary flex-1 border-red-200 py-2.5 text-xs text-red-600 hover:bg-red-50"
            >
              Annuler la demande
            </button>
          </div>
        </section>
      ) : (
        <form onSubmit={soumettreDemande} className="card space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-nuit">
              {editionEnCours ? 'Modifier ma demande en attente' : 'Soumettre ma preuve de paiement'}
            </h2>
            {!editionEnCours && (
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-cobalt">
                {planChoisi} · {formaterFcfa(montant)}
              </span>
            )}
          </div>

          <div>
            <label className="label">Mode de règlement</label>
            <div className="grid grid-cols-3 gap-2">
              {MODES_REGLEMENT.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setModeReglement(m)}
                  className={`rounded-xl border px-2 py-2.5 text-xs font-semibold transition-colors sm:text-sm ${
                    modeReglement === m
                      ? 'border-cobalt bg-emerald-50 text-cobalt'
                      : 'border-bordure bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="label" htmlFor="ref-tx">
              Référence de transaction *
            </label>
            <input
              id="ref-tx"
              className="input"
              placeholder="Ex. WV-2026-984512 ou OM-..."
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              required
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Chaque référence doit être unique pour éviter les doublons.
            </p>
          </div>

          <div className="flex gap-2">
            {editionEnCours && (
              <button
                type="button"
                className="btn-secondary flex-1"
                onClick={() => {
                  setEditionEnCours(false);
                  setErreur('');
                }}
                disabled={occupe}
              >
                Annuler
              </button>
            )}
            <button type="submit" className="btn-primary flex-[1.6]" disabled={occupe}>
              {occupe
                ? 'Envoi…'
                : editionEnCours
                  ? 'Enregistrer la modification'
                  : 'Envoyer ma demande de validation'}
            </button>
          </div>
        </form>
      )}

      {/* Historique des demandes */}
      {demandes.length > 0 && (
        <section className="card mt-5">
          <h2 className="mb-3 text-sm font-bold text-nuit">Historique de mes demandes</h2>
          <ul className="divide-y divide-bordure">
            {demandes.map((d) => (
              <li key={d.id} className="flex items-start justify-between gap-3 py-2.5 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-nuit">
                    {d.plan_choisi} ({d.periodicite}) · {formaterFcfa(d.montant_fcfa)}
                  </p>
                  <p className="text-slate-500">
                    {d.mode_reglement} · Réf. {d.reference_transaction} · {formatDateCourtFr(d.created_at)}
                  </p>
                  {d.motif_refus && (
                    <p className="mt-1 text-red-600">Motif du refus : {d.motif_refus}</p>
                  )}
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${classesStatutDemande(d.statut)}`}>
                  {libelleStatutDemande(d.statut)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
