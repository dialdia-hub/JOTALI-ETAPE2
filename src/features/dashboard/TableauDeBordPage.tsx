import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import { useEntreprise } from '../entreprise/EntrepriseContext';
import {
  bornesMoisCourant,
  classesBadgeStatut,
  formatDateCourtFr,
  formaterFcfa,
  joursDepuis,
  libelleStatut,
} from '../../lib/format';
import type { DocumentAvecClient, Encaissement, ParametresPlateforme, Relance } from '../../lib/types';
import RelanceModal from '../relances/RelanceModal';
import BandeauAbonnement from '../abonnement/BandeauAbonnement';
import BadgePlanBusiness from '../abonnement/BadgePlanBusiness';

export default function TableauDeBordPage() {
  const { session, profile, bloqueEcriture } = useAuth();
  const { entreprise } = useEntreprise();
  const [docs, setDocs] = useState<DocumentAvecClient[]>([]);
  const [tousEncaissements, setTousEncaissements] = useState<Encaissement[]>([]);
  const [relances, setRelances] = useState<Relance[]>([]);
  const [modeles, setModeles] = useState<ParametresPlateforme | null>(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState('');
  const [docRelance, setDocRelance] = useState<DocumentAvecClient | null>(null);

  const charger = useCallback(async () => {
    if (!session?.user) return;
    setErreur('');

    const [resDocs, resEnc, resRel, resParams] = await Promise.all([
      supabase
        .from('documents')
        .select('*, clients(*)')
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('encaissements')
        .select('*')
        .eq('user_id', session.user.id),
      supabase
        .from('relances')
        .select('*')
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: false }),
      supabase.from('parametres_plateforme').select('*').limit(1).maybeSingle(),
    ]);

    if (resDocs.error || resEnc.error) {
      const details = [resDocs.error?.message, resEnc.error?.message].filter(Boolean).join(' · ');
      setErreur(`Erreur de chargement des montants : ${details}`);
    }

    setDocs((resDocs.data as DocumentAvecClient[]) || []);
    setTousEncaissements((resEnc.data as Encaissement[]) || []);
    setRelances((resRel.data as Relance[]) || []);
    setModeles((resParams.data as ParametresPlateforme) || null);
    setChargement(false);
  }, [session?.user?.id]);

  useEffect(() => {
    charger();
  }, [charger]);

  const { debut: debutMois, fin: finMois } = useMemo(() => bornesMoisCourant(), []);

  // Cumul exact du mois : versements réels + reçus/documents payés sans ligne d'encaissement
  // (évite tout double comptage avec les reçus auto générés par le plan Business via recu_auto_id)
  const { encaisseCeMois, nbPaiementsMois } = useMemo(() => {
    const encaisseParDoc = new Map<string, number>();
    const recuAutoIds = new Set<string>();
    let total = 0;
    let count = 0;

    for (const e of tousEncaissements) {
      const montant = Math.round(Number(e.montant || 0));
      encaisseParDoc.set(e.document_id, (encaisseParDoc.get(e.document_id) || 0) + montant);
      if (e.recu_auto_id) recuAutoIds.add(e.recu_auto_id);

      const dateP = (e.date_paiement || '').slice(0, 10);
      if (dateP >= debutMois && dateP <= finMois) {
        total += montant;
        count += 1;
      }
    }

    for (const d of docs) {
      if (d.type_document === 'Devis' || d.statut === 'Brouillon' || d.statut === 'Annule') continue;
      if (recuAutoIds.has(d.id)) continue;
      const dateE = (d.date_emission || '').slice(0, 10);
      if (dateE < debutMois || dateE > finMois) continue;

      const payeDoc =
        d.statut === 'Paye' || d.type_document === 'Recu'
          ? Math.max(Math.round(Number(d.montant_paye || 0)), Math.round(Number(d.montant_total || 0)))
          : Math.round(Number(d.montant_paye || 0));
      const dejaCouvert = encaisseParDoc.get(d.id) || 0;
      const resteNonCouvert = Math.max(payeDoc - dejaCouvert, 0);
      if (resteNonCouvert > 0) {
        total += resteNonCouvert;
        count += 1;
      }
    }

    return { encaisseCeMois: total, nbPaiementsMois: count };
  }, [tousEncaissements, docs, debutMois, finMois]);

  const devisConvertisIds = useMemo(() => {
    const ids = new Set<string>();
    docs.forEach((d) => {
      if (d.document_origine_id) ids.add(d.document_origine_id);
    });
    return ids;
  }, [docs]);

  const resteAEncaisser = useMemo(
    () =>
      docs
        .filter(
          (d) =>
            (d.statut === 'Envoye' || d.statut === 'Accepte') &&
            d.type_document !== 'Devis' &&
            !devisConvertisIds.has(d.id),
        )
        .reduce((sum, d) => sum + Math.max(Math.round(Number(d.reste_a_payer || 0)), 0), 0),
    [docs, devisConvertisIds],
  );

  const devisEnAttente = useMemo(
    () => docs.filter((d) => d.type_document === 'Devis' && d.statut === 'Envoye' && !devisConvertisIds.has(d.id)),
    [docs, devisConvertisIds],
  );

  const montantDevisEnAttente = useMemo(
    () => devisEnAttente.reduce((sum, d) => sum + Math.round(Number(d.montant_total || 0)), 0),
    [devisEnAttente],
  );

  const derniersDocs = useMemo(() => docs.slice(0, 5), [docs]);

  const clientsARelancer = useMemo(
    () =>
      docs
        .filter(
          (d) =>
            d.type_document !== 'Devis' &&
            (d.statut === 'Envoye' || d.statut === 'Accepte') &&
            Number(d.reste_a_payer) > 0,
        )
        .sort((a, b) => a.date_emission.localeCompare(b.date_emission)),
    [docs],
  );

  const relancesParDoc = useMemo(() => {
    const map = new Map<string, Relance[]>();
    relances.forEach((r) => {
      const list = map.get(r.document_id) || [];
      list.push(r);
      map.set(r.document_id, list);
    });
    return map;
  }, [relances]);

  const nomMois = new Date().toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const limiteAtteinte = profile?.plan_abonnement === 'Gratuit' && (profile?.compteur_docs_vie ?? 0) >= 5;

  return (
    <div className="mx-auto max-w-2xl px-4 pb-24 pt-6">
      <BandeauAbonnement />

      <div className="mb-5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Tableau de bord · {nomMois}</p>
          <h1 className="truncate text-xl font-bold text-nuit">
            {entreprise?.nom_entreprise || 'Bienvenue sur JOTALI'}
          </h1>
        </div>
        {!limiteAtteinte && !bloqueEcriture && (
          <Link
            to="/documents/nouveau"
            className="shrink-0 rounded-xl bg-cobalt px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-cobalt-dark"
          >
            + Nouveau
          </Link>
        )}
      </div>

      {erreur && <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{erreur}</p>}

      {/* 3 cartes KPIs */}
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl bg-nuit p-4 text-white">
          <p className="text-xs font-medium text-emerald-100">Encaissé ce mois</p>
          <p className="mt-1.5 text-xl font-bold tracking-tight">
            {chargement ? '…' : formaterFcfa(encaisseCeMois)}
          </p>
          <p className="mt-1 text-[11px] text-emerald-200/80">
            {nbPaiementsMois} paiement{nbPaiementsMois > 1 ? 's' : ''} enregistré{nbPaiementsMois > 1 ? 's' : ''}
          </p>
        </div>

        <Link
          to="/relances"
          className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 transition-colors hover:bg-amber-50"
        >
          <p className="text-xs font-medium text-ambre">Reste à encaisser</p>
          <p className="mt-1.5 text-xl font-bold tracking-tight text-nuit">
            {chargement ? '…' : formaterFcfa(resteAEncaisser)}
          </p>
          <p className="mt-1 text-[11px] text-slate-600">
            {clientsARelancer.length} facture{clientsARelancer.length > 1 ? 's' : ''}/reçu{clientsARelancer.length > 1 ? 's' : ''} à solder
          </p>
        </Link>

        <Link
          to="/documents"
          className="rounded-2xl border border-bordure bg-white p-4 transition-colors hover:bg-slate-50"
        >
          <p className="text-xs font-medium text-cobalt">Devis en attente</p>
          <p className="mt-1.5 text-xl font-bold tracking-tight text-nuit">
            {chargement ? '…' : formaterFcfa(montantDevisEnAttente)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {devisEnAttente.length} devis envoyé{devisEnAttente.length > 1 ? 's' : ''}
          </p>
        </Link>
      </div>

      {/* Raccourcis Catalogue & Bilan mensuel */}
      <div className="mb-6 grid grid-cols-2 gap-3">
        <Link
          to="/catalogue"
          className="card flex items-center justify-between gap-2 transition-colors hover:bg-slate-50"
        >
          <div className="min-w-0">
            <p className="text-sm font-bold text-nuit">Catalogue</p>
            <p className="truncate text-[11px] text-slate-500">Articles & tarifs</p>
          </div>
          {profile?.plan_abonnement !== 'Business' && <BadgePlanBusiness compact asSpan />}
        </Link>
        <Link
          to="/bilan"
          className="card flex items-center justify-between gap-2 transition-colors hover:bg-slate-50"
        >
          <div className="min-w-0">
            <p className="text-sm font-bold text-nuit">Bilan du mois</p>
            <p className="truncate text-[11px] text-slate-500">Stats & export Excel</p>
          </div>
          {profile?.plan_abonnement !== 'Business' && <BadgePlanBusiness compact asSpan />}
        </Link>
      </div>

      {/* Clients à relancer */}
      <section className="mb-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-nuit">Clients à relancer</h2>
          <Link to="/relances" className="text-xs font-semibold text-cobalt hover:underline">
            Voir tout ({clientsARelancer.length})
          </Link>
        </div>

        {chargement ? (
          <div className="card text-center text-sm text-slate-500">Chargement…</div>
        ) : clientsARelancer.length === 0 ? (
          <div className="card text-center text-sm text-slate-500">
            Aucun impayé en cours. Tous vos clients sont à jour !
          </div>
        ) : (
          <ul className="space-y-2.5">
            {clientsARelancer.slice(0, 4).map((d) => {
              const jours = joursDepuis(d.date_emission);
              const nbRelances = (relancesParDoc.get(d.id) || []).length;
              return (
                <li key={d.id} className="card flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <Link to={`/documents/${d.id}`} className="truncate font-semibold text-nuit hover:text-cobalt">
                      {d.clients?.nom_client || 'Client'}
                    </Link>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {d.numero_document || d.type_document} · J+{jours}
                      {nbRelances > 0 ? ` · ${nbRelances} relance${nbRelances > 1 ? 's' : ''}` : ''}
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-ambre">{formaterFcfa(d.reste_a_payer)}</p>
                  </div>
                  <button
                    type="button"
                    disabled={bloqueEcriture}
                    onClick={() => setDocRelance(d)}
                    className="shrink-0 rounded-xl bg-cobalt px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-cobalt-dark disabled:opacity-40"
                  >
                    Relancer
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 5 derniers documents */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-nuit">5 derniers documents</h2>
          <Link to="/documents" className="text-xs font-semibold text-cobalt hover:underline">
            Tous les documents
          </Link>
        </div>

        {chargement ? (
          <div className="card text-center text-sm text-slate-500">Chargement…</div>
        ) : derniersDocs.length === 0 ? (
          <div className="card text-center text-sm text-slate-500">
            Aucun document pour le moment.{' '}
            <Link to="/documents/nouveau" className="font-semibold text-cobalt hover:underline">
              Créer votre premier document
            </Link>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {derniersDocs.map((d) => (
              <li key={d.id}>
                <Link
                  to={`/documents/${d.id}`}
                  className="card flex items-center justify-between gap-3 transition-colors hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-nuit">
                        {d.type_document}
                      </span>
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${classesBadgeStatut(d.statut)}`}>
                        {libelleStatut(d.statut)}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-sm font-semibold text-nuit">
                      {d.numero_document || 'Brouillon sans numéro'}
                      {d.clients?.nom_client ? ` · ${d.clients.nom_client}` : ''}
                    </p>
                    <p className="text-xs text-slate-500">{formatDateCourtFr(d.date_emission)}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-bold text-nuit">{formaterFcfa(d.montant_total)}</p>
                    {d.type_document !== 'Devis' && Number(d.reste_a_payer) > 0 && d.statut !== 'Annule' && d.statut !== 'Brouillon' && (
                      <p className="text-[11px] font-semibold text-ambre">
                        Reste {formaterFcfa(d.reste_a_payer)}
                      </p>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {docRelance && session?.user && (
        <RelanceModal
          document={docRelance}
          userId={session.user.id}
          modeles={modeles}
          historiqueRelances={relancesParDoc.get(docRelance.id) || []}
          onFermer={() => setDocRelance(null)}
          onRelanceEnvoyee={(nouvelle) => setRelances((prev) => [nouvelle, ...prev])}
        />
      )}
    </div>
  );
}
