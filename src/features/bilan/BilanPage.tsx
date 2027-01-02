import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import { bornesMois, formaterFcfa, libelleModePaiement, libelleStatut } from '../../lib/format';
import type { DocumentAvecClient, Encaissement, ModePaiement } from '../../lib/types';
import BandeauAbonnement from '../abonnement/BandeauAbonnement';
import BadgePlanBusiness from '../abonnement/BadgePlanBusiness';

const MODES: ModePaiement[] = ['Wave', 'Orange Money', 'Especes', 'Virement'];

function echapperCsv(val: string | number | null | undefined): string {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  return `"${s.split('"').join('""')}"`;
}

export default function BilanPage() {
  const { session, profile } = useAuth();
  const maintenant = new Date();
  const [mois, setMois] = useState(
    `${maintenant.getFullYear()}-${String(maintenant.getMonth() + 1).padStart(2, '0')}`,
  );
  const [docs, setDocs] = useState<DocumentAvecClient[]>([]);
  const [tousEncaissements, setTousEncaissements] = useState<Encaissement[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState('');

  const estBusiness = profile?.plan_abonnement === 'Business';

  const charger = useCallback(async () => {
    if (!session?.user || !estBusiness) {
      setChargement(false);
      return;
    }
    setChargement(true);
    setErreur('');
    const { debut, fin } = bornesMois(mois);
    const [resDocs, resEnc] = await Promise.all([
      supabase
        .from('documents')
        .select('*, clients(*)')
        .eq('user_id', session.user.id)
        .gte('date_emission', debut)
        .lte('date_emission', fin)
        .order('date_emission', { ascending: false }),
      supabase
        .from('encaissements')
        .select('*')
        .eq('user_id', session.user.id)
        .order('date_paiement', { ascending: false }),
    ]);

    if (resDocs.error || resEnc.error) {
      const details = [resDocs.error?.message, resEnc.error?.message].filter(Boolean).join(' · ');
      setErreur(`Erreur de chargement du bilan : ${details}`);
    }

    setDocs((resDocs.data as DocumentAvecClient[]) || []);
    setTousEncaissements((resEnc.data as Encaissement[]) || []);
    setChargement(false);
  }, [session?.user?.id, estBusiness, mois]);

  useEffect(() => {
    charger();
  }, [charger]);

  const { debut: debutMois, fin: finMois } = useMemo(() => bornesMois(mois), [mois]);

  const encaissements = useMemo(
    () =>
      tousEncaissements.filter((e) => {
        const dp = (e.date_paiement || '').slice(0, 10);
        return dp >= debutMois && dp <= finMois;
      }),
    [tousEncaissements, debutMois, finMois],
  );

  const docsValides = useMemo(
    () => docs.filter((d) => d.statut !== 'Brouillon' && d.statut !== 'Annule'),
    [docs],
  );

  const totalFacture = useMemo(
    () =>
      docsValides
        .filter((d) => d.type_document === 'Facture')
        .reduce((sum, d) => sum + Math.round(Number(d.montant_total || 0)), 0),
    [docsValides],
  );

  const totalEncaisse = useMemo(() => {
    const encaisseParDoc = new Map<string, number>();
    const recuAutoIds = new Set<string>();
    for (const e of tousEncaissements) {
      encaisseParDoc.set(
        e.document_id,
        (encaisseParDoc.get(e.document_id) || 0) + Math.round(Number(e.montant || 0)),
      );
      if (e.recu_auto_id) recuAutoIds.add(e.recu_auto_id);
    }

    let total = encaissements.reduce((sum, e) => sum + Math.round(Number(e.montant || 0)), 0);

    for (const d of docsValides) {
      if (d.type_document === 'Devis' || recuAutoIds.has(d.id)) continue;
      const payeDoc =
        d.statut === 'Paye' || d.type_document === 'Recu'
          ? Math.max(Math.round(Number(d.montant_paye || 0)), Math.round(Number(d.montant_total || 0)))
          : Math.round(Number(d.montant_paye || 0));
      const dejaCouvert = encaisseParDoc.get(d.id) || 0;
      total += Math.max(payeDoc - dejaCouvert, 0);
    }

    return total;
  }, [tousEncaissements, encaissements, docsValides]);

  const resteAEncaisser = useMemo(
    () =>
      docsValides
        .filter((d) => d.type_document !== 'Devis')
        .reduce((sum, d) => sum + Math.max(Math.round(Number(d.reste_a_payer || 0)), 0), 0),
    [docsValides],
  );

  const parMode = useMemo(() => {
    return MODES.map((mode) => {
      const lignes = encaissements.filter((e) => e.mode_paiement === mode);
      const total = lignes.reduce((sum, e) => sum + Math.round(Number(e.montant || 0)), 0);
      const pct = totalEncaisse > 0 ? Math.round((total / totalEncaisse) * 100) : 0;
      return { mode, label: libelleModePaiement(mode), total, count: lignes.length, pct };
    });
  }, [encaissements, totalEncaisse]);

  const topClients = useMemo(() => {
    const map = new Map<string, { nom: string; totalFacture: number; nbDocs: number }>();
    docsValides
      .filter((d) => d.type_document !== 'Devis')
      .forEach((d) => {
        const key = d.client_id || 'inconnu';
        const nom = d.clients?.nom_client || 'Client sans nom';
        const cur = map.get(key) || { nom, totalFacture: 0, nbDocs: 0 };
        cur.totalFacture += Math.round(Number(d.montant_total || 0));
        cur.nbDocs += 1;
        map.set(key, cur);
      });
    return Array.from(map.values())
      .sort((a, b) => b.totalFacture - a.totalFacture)
      .slice(0, 5);
  }, [docsValides]);

  function exporterExcelCsv() {
    const docsParId = new Map<string, DocumentAvecClient>();
    docs.forEach((d) => docsParId.set(d.id, d));

    const lignes: string[] = [];
    lignes.push(`"BILAN MENSUEL JOTALI — ${mois}"`);
    lignes.push(`"Total facturé";"${totalFacture}"`);
    lignes.push(`"Total encaissé";"${totalEncaisse}"`);
    lignes.push(`"Reste à encaisser";"${resteAEncaisser}"`);
    lignes.push('');
    lignes.push('"DOCUMENTS DU MOIS"');
    lignes.push(['Type', 'Numéro', 'Client', 'Statut', 'Date émission', 'Total HT', 'TVA', 'Total TTC', 'Payé', 'Reste à payer'].map(echapperCsv).join(';'));
    docs.forEach((d) => {
      lignes.push(
        [
          d.type_document,
          d.numero_document || 'Brouillon',
          d.clients?.nom_client || '',
          libelleStatut(d.statut),
          d.date_emission,
          Math.round(Number(d.sous_total_ht || 0)),
          Math.round(Number(d.montant_tva || 0)),
          Math.round(Number(d.montant_total || 0)),
          Math.round(Number(d.montant_paye || 0)),
          Math.round(Number(d.reste_a_payer || 0)),
        ]
          .map(echapperCsv)
          .join(';'),
      );
    });

    lignes.push('');
    lignes.push('"ENCAISSEMENTS DU MOIS"');
    lignes.push(['Date paiement', 'Mode de paiement', 'Montant FCFA', 'Référence', 'Document'].map(echapperCsv).join(';'));
    encaissements.forEach((e) => {
      const docLie = docsParId.get(e.document_id);
      lignes.push(
        [
          e.date_paiement,
          libelleModePaiement(e.mode_paiement),
          Math.round(Number(e.montant || 0)),
          e.reference || '',
          docLie?.numero_document || e.document_id,
        ]
          .map(echapperCsv)
          .join(';'),
      );
    });

    const blob = new Blob(['\uFEFF' + lignes.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = window.document.createElement('a');
    a.href = url;
    a.download = `JOTALI-Bilan-${mois}.csv`;
    window.document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pb-24 pt-6">
      <BandeauAbonnement />

      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-nuit">Bilan du mois</h1>
            {!estBusiness && <BadgePlanBusiness compact />}
          </div>
          <p className="mt-0.5 text-sm text-slate-500">
            Récapitulatif mensuel et export Excel des documents et encaissements.
          </p>
        </div>
        {estBusiness && (
          <input
            type="month"
            value={mois}
            onChange={(e) => setMois(e.target.value)}
            className="rounded-xl border border-bordure bg-white px-3 py-2 text-sm font-semibold text-nuit outline-none focus:border-cobalt"
          />
        )}
      </div>

      {!estBusiness ? (
        <div className="card border-amber-200 bg-amber-50/40 py-8 text-center space-y-3">
          <BadgePlanBusiness />
          <h2 className="text-lg font-bold text-nuit">Pilotez votre chiffre d’affaires</h2>
          <p className="mx-auto max-w-md text-sm text-slate-600">
            Consultez votre bilan mensuel détaillé (Wave, Orange Money, Espèces, Virement), vos meilleurs clients et exportez vos données vers Excel.
          </p>
          <Link to="/abonnement" className="btn-primary mx-auto inline-block max-w-xs">
            Passer au plan Business
          </Link>
        </div>
      ) : chargement ? (
        <p className="text-center text-sm text-slate-500">Chargement…</p>
      ) : (
        <div className="space-y-5">
          {erreur && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{erreur}</p>}

          {/* 3 KPIs mensuels */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl bg-nuit p-4 text-white">
              <p className="text-xs font-medium text-emerald-100">Total facturé</p>
              <p className="mt-1 text-xl font-extrabold">{formaterFcfa(totalFacture)}</p>
            </div>
            <div className="card border-cobalt/30 bg-emerald-50/40">
              <p className="text-xs font-medium text-cobalt">Total encaissé</p>
              <p className="mt-1 text-xl font-extrabold text-nuit">{formaterFcfa(totalEncaisse)}</p>
            </div>
            <div className="card border-amber-200 bg-amber-50/70">
              <p className="text-xs font-medium text-ambre">Reste à encaisser</p>
              <p className="mt-1 text-xl font-extrabold text-nuit">{formaterFcfa(resteAEncaisser)}</p>
            </div>
          </div>

          <button type="button" onClick={exporterExcelCsv} className="btn-primary flex items-center justify-center gap-2">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
            </svg>
            Exporter en Excel (.csv)
          </button>

          {/* Ventilation par mode de paiement */}
          <section className="card space-y-3">
            <h2 className="text-sm font-bold text-nuit">Encaissements par mode de paiement</h2>
            <ul className="space-y-3">
              {parMode.map((m) => (
                <li key={m.mode}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-semibold text-nuit">
                      {m.label} <span className="font-normal text-slate-400">({m.count})</span>
                    </span>
                    <span className="font-bold text-anthracite">
                      {formaterFcfa(m.total)} · {m.pct} %
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-cobalt transition-all"
                      style={{ width: `${m.pct}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {/* Top clients */}
          <section className="card space-y-3">
            <h2 className="text-sm font-bold text-nuit">Top clients du mois</h2>
            {topClients.length === 0 ? (
              <p className="text-sm text-slate-500">Aucune facture validée sur cette période.</p>
            ) : (
              <ul className="divide-y divide-bordure">
                {topClients.map((c, idx) => (
                  <li key={`${c.nom}-${idx}`} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-nuit text-xs font-bold text-white">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-nuit">{c.nom}</p>
                        <p className="text-xs text-slate-500">
                          {c.nbDocs} document{c.nbDocs > 1 ? 's' : ''}
                        </p>
                      </div>
                    </div>
                    <p className="shrink-0 font-bold text-cobalt">{formaterFcfa(c.totalFacture)}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
