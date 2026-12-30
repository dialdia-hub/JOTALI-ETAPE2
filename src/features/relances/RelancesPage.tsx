import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import { formatDateCourtFr, formaterFcfa, joursDepuis } from '../../lib/format';
import type { DocumentAvecClient, ParametresPlateforme, Relance } from '../../lib/types';
import RelanceModal from './RelanceModal';
import BandeauAbonnement from '../abonnement/BandeauAbonnement';

type FiltreRelance = 'tous' | 'partiel' | 'aucun';

export default function RelancesPage() {
  const { session, bloqueEcriture } = useAuth();
  const [docs, setDocs] = useState<DocumentAvecClient[]>([]);
  const [relances, setRelances] = useState<Relance[]>([]);
  const [modeles, setModeles] = useState<ParametresPlateforme | null>(null);
  const [filtre, setFiltre] = useState<FiltreRelance>('tous');
  const [chargement, setChargement] = useState(true);
  const [docActif, setDocActif] = useState<DocumentAvecClient | null>(null);

  const charger = useCallback(async () => {
    if (!session?.user) return;
    const [resDocs, resRel, resParams] = await Promise.all([
      supabase
        .from('documents')
        .select('*, clients(*)')
        .eq('user_id', session.user.id)
        .in('statut', ['Envoye', 'Accepte'])
        .neq('type_document', 'Devis')
        .gt('reste_a_payer', 0)
        .order('date_emission', { ascending: true }),
      supabase
        .from('relances')
        .select('*')
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: false }),
      supabase.from('parametres_plateforme').select('*').limit(1).maybeSingle(),
    ]);

    setDocs((resDocs.data as DocumentAvecClient[]) || []);
    setRelances((resRel.data as Relance[]) || []);
    setModeles((resParams.data as ParametresPlateforme) || null);
    setChargement(false);
  }, [session?.user?.id]);

  useEffect(() => {
    charger();
  }, [charger]);

  const relancesParDoc = useMemo(() => {
    const map = new Map<string, Relance[]>();
    relances.forEach((r) => {
      const list = map.get(r.document_id) || [];
      list.push(r);
      map.set(r.document_id, list);
    });
    return map;
  }, [relances]);

  const affiches = useMemo(() => {
    if (filtre === 'partiel') return docs.filter((d) => Number(d.montant_paye) > 0);
    if (filtre === 'aucun') return docs.filter((d) => Number(d.montant_paye) === 0);
    return docs;
  }, [docs, filtre]);

  const totalReste = useMemo(
    () => affiches.reduce((sum, d) => sum + Math.max(Math.round(Number(d.reste_a_payer || 0)), 0), 0),
    [affiches],
  );

  return (
    <div className="mx-auto max-w-2xl px-4 pb-24 pt-6">
      <BandeauAbonnement />

      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-nuit">Relances WhatsApp</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Triées du plus ancien au plus récent
          </p>
        </div>
        <div className="shrink-0 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-right">
          <p className="text-[10px] font-medium uppercase text-slate-500">Total dû</p>
          <p className="text-sm font-bold text-ambre">{formaterFcfa(totalReste)}</p>
        </div>
      </div>

      {/* Filtres rapides */}
      <div className="mb-5 grid grid-cols-3 gap-1 rounded-xl border border-bordure p-1">
        {(
          [
            { id: 'tous', label: 'Tous' },
            { id: 'partiel', label: 'Partiellement payés' },
            { id: 'aucun', label: 'Aucun versement' },
          ] as const
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFiltre(f.id)}
            className={`rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors sm:text-xs ${
              filtre === f.id ? 'bg-nuit text-white' : 'text-slate-500 hover:text-nuit'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {chargement ? (
        <p className="text-center text-sm text-slate-500">Chargement…</p>
      ) : affiches.length === 0 ? (
        <div className="card text-center text-sm text-slate-500">
          {docs.length === 0
            ? 'Aucun client à relancer. Tous vos documents validés sont soldés.'
            : 'Aucun document ne correspond à ce filtre.'}
        </div>
      ) : (
        <ul className="space-y-3">
          {affiches.map((d) => {
            const jours = joursDepuis(d.date_emission);
            const historique = relancesParDoc.get(d.id) || [];
            const nbRelances = historique.length;
            const estPartiel = Number(d.montant_paye) > 0;
            const urgenceClass =
              jours >= 30
                ? 'bg-red-50 text-red-700'
                : jours >= 14
                  ? 'bg-amber-50 text-ambre'
                  : 'bg-slate-100 text-slate-600';

            return (
              <li key={d.id} className="card space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${urgenceClass}`}>
                        {jours} jour{jours > 1 ? 's' : ''}
                      </span>
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-cobalt">
                        {nbRelances} relance{nbRelances > 1 ? 's' : ''}
                      </span>
                      {estPartiel && (
                        <span className="rounded-full bg-green-50 px-2.5 py-0.5 text-[11px] font-semibold text-green-700">
                          Acompte versé
                        </span>
                      )}
                    </div>
                    <Link
                      to={`/documents/${d.id}`}
                      className="mt-2 block truncate text-base font-bold text-nuit hover:text-cobalt"
                    >
                      {d.clients?.nom_client || 'Client sans nom'}
                    </Link>
                    <p className="text-xs text-slate-500">
                      {d.type_document} {d.numero_document || ''} · Émis le {formatDateCourtFr(d.date_emission)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[11px] text-slate-500">Reste à payer</p>
                    <p className="text-base font-bold text-ambre">{formaterFcfa(d.reste_a_payer)}</p>
                    {estPartiel && (
                      <p className="text-[11px] text-slate-400">
                        Payé : {formaterFcfa(d.montant_paye)}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex gap-2">
                  <Link to={`/documents/${d.id}`} className="btn-secondary flex-1 py-2.5 text-xs">
                    Voir le document
                  </Link>
                  <button
                    type="button"
                    disabled={bloqueEcriture}
                    onClick={() => setDocActif(d)}
                    className="btn-primary flex-[1.5] py-2.5 text-xs"
                  >
                    Relancer sur WhatsApp
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {docActif && session?.user && (
        <RelanceModal
          document={docActif}
          userId={session.user.id}
          modeles={modeles}
          historiqueRelances={relancesParDoc.get(docActif.id) || []}
          onFermer={() => setDocActif(null)}
          onRelanceEnvoyee={(nouvelle) => setRelances((prev) => [nouvelle, ...prev])}
        />
      )}
    </div>
  );
}
