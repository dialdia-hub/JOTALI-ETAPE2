import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { formatDateFr, formaterFcfa, normaliserCouleurPdf } from '../../lib/format';
import { genererEtTelechargerPdf } from '../../lib/genererPdf';
import type { Client, Document, DocumentPublic, Entreprise } from '../../lib/types';
import DocumentPdf from '../documents/DocumentPdf';

export default function VuePubliquePage() {
  const { codePublic } = useParams();
  const [charge, setCharge] = useState(false);
  const [erreur, setErreur] = useState('');
  const [contenu, setContenu] = useState<DocumentPublic | null>(null);
  const [telechargement, setTelechargement] = useState(false);
  const [erreurPdf, setErreurPdf] = useState('');

  useEffect(() => {
    if (!codePublic) return;
    (async () => {
      const { data, error } = await supabase.rpc('get_document_public', { p_code_public: codePublic });
      if (error || !data) {
        setErreur('Ce document n’est pas disponible. Vérifiez le lien reçu.');
      } else {
        setContenu(data as unknown as DocumentPublic);
      }
      setCharge(true);
    })();
  }, [codePublic]);

  if (!charge) return <p className="p-6 text-center text-sm text-slate-500">Chargement…</p>;

  if (erreur || !contenu?.document)
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-5 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-nuit text-xl font-extrabold text-white">
          J
        </div>
        <p className="text-sm text-slate-500">{erreur || 'Document introuvable.'}</p>
      </div>
    );

  const doc = contenu.document as Document;
  const ent = contenu.entreprise as Entreprise | null;
  const client = contenu.client as Client | null;
  const couleur = normaliserCouleurPdf(ent?.couleur_pdf);
  const afficherCachet =
    typeof contenu.afficher_cachet === 'boolean'
      ? contenu.afficher_cachet
      : !contenu.afficher_mention_jotali && Boolean(ent?.cachet_url);

  async function telechargerPdf() {
    setTelechargement(true);
    setErreurPdf('');
    try {
      await genererEtTelechargerPdf({
        document: doc,
        entreprise: ent,
        client,
        mentionJotali: contenu?.afficher_mention_jotali ?? false,
        afficherCachet,
      });
    } catch {
      setErreurPdf('Impossible de générer le PDF. Réessayez.');
    } finally {
      setTelechargement(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pb-16 pt-6">
      <div className="mb-4 text-center">
        <span
          className="mb-2 inline-block rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white"
          style={{ backgroundColor: couleur }}
        >
          {doc.type_document} {doc.numero_document || ''}
        </span>
        <p className="text-sm font-semibold" style={{ color: couleur }}>
          {ent?.nom_entreprise || 'Document'} vous partage ce {doc.type_document.toLowerCase()}
        </p>
      </div>

      <div className="mb-4">
        <button
          type="button"
          onClick={telechargerPdf}
          disabled={telechargement}
          className="w-full rounded-xl px-4 py-3 text-center text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
          style={{ backgroundColor: couleur }}
        >
          {telechargement ? 'Génération du PDF…' : 'Télécharger PDF'}
        </button>
        {erreurPdf && (
          <p className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-center text-xs text-red-700">{erreurPdf}</p>
        )}
      </div>

      <div className="overflow-x-auto rounded-2xl border border-bordure bg-slate-100 p-3">
        <DocumentPdf
          document={doc}
          entreprise={ent}
          client={client}
          mentionJotali={contenu.afficher_mention_jotali}
          afficherCachet={afficherCachet}
        />
      </div>
      <p className="mt-4 text-center text-xs text-slate-400">
        Émis le {formatDateFr(doc.date_emission)} · {formaterFcfa(doc.montant_total)}
      </p>
    </div>
  );
}
