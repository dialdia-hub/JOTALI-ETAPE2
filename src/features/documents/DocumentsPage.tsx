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
  const { session, profile, bloqueEcriture, rafraichirProfil } = useAuth();
  const [docs, setDocs] = useState<Document[]>([]);
  const [chargement, setChargement] = useState(true);
  const [filtre, setFiltre] = useState<'Tous' | 'Devis' | 'Facture' | 'Recu'>('Tous');
  const [docASupprimer, setDocASupprimer] = useState<Document | null>(null);
  const [suppressionId, setSuppressionId] = useState<string | null>(null);
  const [erreur, setErreur] = useState('');
  const [succes, setSucces] = useState('');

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

  async function confirmerSuppressionDoc() {
    if (!docASupprimer || !session?.user) return;
    const cible = docASupprimer;
    setErreur('');
    setSucces('');
    setSuppressionId(cible.id);

    let supprime = false;

    const { error: errRpc } = await supabase.rpc('supprimer_document_utilisateur', {
      p_document_id: cible.id,
    });

    if (!errRpc) {
      supprime = true;
    } else if (
      errRpc.code === 'PGRST202' ||
      errRpc.message.includes('supprimer_document_utilisateur')
    ) {
      const { data, error } = await supabase
        .from('documents')
        .delete()
        .eq('id', cible.id)
        .eq('user_id', session.user.id)
        .select('id');

      if (error) {
        setSuppressionId(null);
        setErreur(
          error.code === '23503'
            ? 'Ce document est encore lié à un autre enregistrement et ne peut pas être supprimé.'
            : `Impossible de supprimer ce document (${error.message}).`,
        );
        setDocASupprimer(null);
        return;
      }

      if (data && data.length > 0) {
        supprime = true;
      }
    } else {
      setSuppressionId(null);
      setErreur(errRpc.message || 'Impossible de supprimer ce document.');
      setDocASupprimer(null);
      return;
    }

    setSuppressionId(null);

    if (!supprime) {
      setErreur(
        'Suppression bloquée par Supabase : exécutez le fichier SQL supabase/migrations/20270101_fix_suppression_clients_documents_quota.sql dans le SQL Editor de Supabase.',
      );
      setDocASupprimer(null);
      return;
    }

    setDocs((liste) => liste.filter((item) => item.id !== cible.id));
    setDocASupprimer(null);
    setSucces(
      cible.statut !== 'Brouillon' && profile?.plan_abonnement === 'Gratuit'
        ? 'Document supprimé définitivement. Votre compteur de documents gratuits utilisés reste inchangé.'
        : 'Document supprimé définitivement.',
    );
    await rafraichirProfil();
  }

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

      {erreur && <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{erreur}</p>}
      {succes && <p className="mb-4 rounded-xl bg-green-50 px-4 py-3 text-sm text-green-700">{succes}</p>}

      {chargement ? (
        <p className="text-center text-sm text-slate-500">Chargement…</p>
      ) : affiches.length === 0 ? (
        <div className="card text-center text-sm text-slate-500">
          Aucun document pour le moment. Créez votre premier devis, facture ou reçu.
        </div>
      ) : (
        <ul className="space-y-3">
          {affiches.map((d) => (
            <li key={d.id} className="card flex items-center justify-between gap-2">
              <Link
                to={`/documents/${d.id}`}
                className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-lg transition-colors hover:opacity-85"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold text-nuit">
                      {d.type_document === 'Recu' ? 'Reçu' : d.type_document}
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
              {!bloqueEcriture && (
                <button
                  type="button"
                  onClick={() => {
                    setErreur('');
                    setSucces('');
                    setDocASupprimer(d);
                  }}
                  disabled={suppressionId === d.id}
                  className="shrink-0 rounded-lg border border-bordure p-2 text-red-600 hover:bg-red-50 disabled:opacity-50"
                  aria-label={`Supprimer ${d.numero_document || 'ce brouillon'}`}
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {docASupprimer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="titre-suppr-doc"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <h2 id="titre-suppr-doc" className="text-base font-bold text-nuit">
              Supprimer ce document ?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Voulez-vous vraiment supprimer{' '}
              <span className="font-semibold text-nuit">
                {docASupprimer.numero_document || 'ce brouillon'}
              </span>{' '}
              ? Cette action est définitive (les paiements et relances associés seront aussi retirés).
            </p>
            {docASupprimer.statut !== 'Brouillon' && profile?.plan_abonnement === 'Gratuit' && (
              <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-ambre">
                Plan Gratuit : supprimer un document validé ne remet pas votre compteur à zéro (il reste comptabilisé dans vos 5 documents gratuits).
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                className="rounded-xl border border-bordure px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                onClick={() => setDocASupprimer(null)}
                disabled={Boolean(suppressionId)}
              >
                Annuler
              </button>
              <button
                type="button"
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                onClick={confirmerSuppressionDoc}
                disabled={Boolean(suppressionId)}
              >
                {suppressionId ? 'Suppression…' : 'Supprimer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
