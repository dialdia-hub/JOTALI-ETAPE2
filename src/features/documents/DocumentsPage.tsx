import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import { formaterFcfa, libelleStatut } from '../../lib/format';
import type { Document } from '../../lib/types';
import BandeauAbonnement from '../abonnement/BandeauAbonnement';

function BadgeStatut({ statut }: { statut: Document['statut'] }) {
  const styles: Record<Document['statut'], string> = {
    Brouillon: 'bg-slate-100 text-slate-600',
    Envoye: 'bg-amber-50 text-ambre',
    Accepte: 'bg-green-50 text-green-700',
    Paye: 'bg-green-50 text-green-700',
    Annule: 'bg-red-50 text-red-600',
  };
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${styles[statut]}`}>
      {libelleStatut(statut)}
    </span>
  );
}

export default function DocumentsPage() {
  const { session, profile, bloqueEcriture } = useAuth();
  const [docs, setDocs] = useState<Document[]>([]);
  const [chargement, setChargement] = useState(true);
  const [filtre, setFiltre] = useState<'Tous' | 'Devis' | 'Facture' | 'Recu'>('Tous');

  useEffect(() => {
    if (!session?.user) return;
    (async () => {
      const { data } = await supabase
        .from('documents')
        .select('*')
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: false });
      setDocs(data || []);
      setChargement(false);
    })();
  }, [session?.user?.id]);

  const affiches = filtre === 'Tous' ? docs : docs.filter((d) => d.type_document === filtre);
  const limiteAtteinte = profile?.plan_abonnement === 'Gratuit' && (profile?.compteur_docs_vie ?? 0) >= 5;

  return (
    <div className="mx-auto max-w-2xl px-4 pb-24 pt-6">
      <BandeauAbonnement />

      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-bold text-nuit">Documents</h1>
        {!limiteAtteinte && !bloqueEcriture && (
          <Link
            to="/documents/nouveau"
            className="rounded-xl bg-cobalt px-4 py-2 text-sm font-semibold text-white hover:bg-cobalt-dark"
          >
            + Nouveau
          </Link>
        )}
      </div>

      {limiteAtteinte && !bloqueEcriture && (
        <p className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-ambre">
          Vous avez utilisé vos 5 documents gratuits.{' '}
          <Link to="/abonnement" className="font-semibold underline">
            Passez au plan Pro
          </Link>{' '}
          pour en créer davantage.
        </p>
      )}

      <div className="mb-4 grid grid-cols-4 gap-1 rounded-xl border border-bordure p-1">
        {([
          { valeur: 'Tous', label: 'Tous' },
          { valeur: 'Devis', label: 'Devis' },
          { valeur: 'Facture', label: 'Factures' },
          { valeur: 'Recu', label: 'Reçus' },
        ] as const).map((f) => (
          <button
            key={f.valeur}
            onClick={() => setFiltre(f.valeur)}
            className={`rounded-lg py-1.5 text-xs font-semibold transition-colors ${
              filtre === f.valeur ? 'bg-nuit text-white' : 'text-slate-500'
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
          Aucun document pour le moment. Créez votre premier devis, facture ou reçu.
        </div>
      ) : (
        <ul className="space-y-3">
          {affiches.map((d) => (
            <li key={d.id}>
              <Link
                to={`/documents/${d.id}`}
                className="card flex items-center justify-between gap-3 transition-colors hover:bg-slate-50"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold text-nuit">
                      {d.type_document}
                    </span>
                    <BadgeStatut statut={d.statut} />
                  </div>
                  <p className="mt-1 truncate text-sm font-semibold text-nuit">
                    {d.numero_document || 'Brouillon sans numéro'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {new Date(d.date_emission + 'T00:00:00').toLocaleDateString('fr-FR')}
                  </p>
                </div>
                <p className={`shrink-0 text-sm font-bold ${d.reste_a_payer > 0 ? 'text-ambre' : 'text-nuit'}`}>
                  {formaterFcfa(d.montant_total)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
