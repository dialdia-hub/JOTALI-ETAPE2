import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import { useEntreprise } from '../entreprise/EntrepriseContext';
import {
  classesBadgeStatut,
  formatDateCourtFr,
  formatDateFr,
  formaterFcfa,
  genererCodePublic,
  libelleModePaiement,
  libelleStatut,
  lienPublicDocument,
} from '../../lib/format';
import type { Client, Document, DocumentAvecClient, Encaissement } from '../../lib/types';
import DocumentPdf from './DocumentPdf';
import EncaissementModal from './EncaissementModal';
import BandeauAbonnement from '../abonnement/BandeauAbonnement';
import html2pdf from 'html2pdf.js';
import { createRoot } from 'react-dom/client';

export default function DocumentDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { session, profile, bloqueEcriture } = useAuth();
  const { entreprise } = useEntreprise();
  const [doc, setDoc] = useState<Document | null>(null);
  const [docOrigine, setDocOrigine] = useState<Pick<Document, 'id' | 'type_document' | 'numero_document' | 'montant_total' | 'montant_paye' | 'reste_a_payer'> | null>(null);
  const [client, setClient] = useState<Client | null>(null);
  const [encaissements, setEncaissements] = useState<Encaissement[]>([]);
  const [docConverti, setDocConverti] = useState<Pick<Document, 'id' | 'type_document' | 'numero_document'> | null>(null);
  const [recuGenereId, setRecuGenereId] = useState<string | null>(null);
  const [charge, setCharge] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState('');
  const [succes, setSucces] = useState('');
  const [apercuPdf, setApercuPdf] = useState(false);
  const [modaleEncaissement, setModaleEncaissement] = useState(false);

  const estBusiness = profile?.plan_abonnement === 'Business';

  const chargerDocument = useCallback(async () => {
    if (!id || !session?.user) return;
    const [resDoc, resEnc, resConverti] = await Promise.all([
      supabase
        .from('documents')
        .select('*, clients(*)')
        .eq('id', id)
        .eq('user_id', session.user.id)
        .maybeSingle(),
      supabase
        .from('encaissements')
        .select('*')
        .eq('document_id', id)
        .eq('user_id', session.user.id)
        .order('date_paiement', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase
        .from('documents')
        .select('id, type_document, numero_document')
        .eq('document_origine_id', id)
        .eq('user_id', session.user.id)
        .neq('type_document', 'Recu')
        .limit(1)
        .maybeSingle(),
    ]);

    if (resDoc.data) {
      const d = resDoc.data as DocumentAvecClient;
      setDoc(d);
      setClient(d.clients);
      if (d.document_origine_id) {
        const { data: orig } = await supabase
          .from('documents')
          .select('id, type_document, numero_document, montant_total, montant_paye, reste_a_payer')
          .eq('id', d.document_origine_id)
          .eq('user_id', session.user.id)
          .maybeSingle();
        setDocOrigine(
          (orig as Pick<Document, 'id' | 'type_document' | 'numero_document' | 'montant_total' | 'montant_paye' | 'reste_a_payer'>) || null,
        );
      } else {
        setDocOrigine(null);
      }
    } else {
      setDoc(null);
      setDocOrigine(null);
      setErreur('Document introuvable.');
    }
    setEncaissements((resEnc.data as Encaissement[]) || []);
    setDocConverti((resConverti.data as Pick<Document, 'id' | 'type_document' | 'numero_document'>) || null);
    setCharge(true);
  }, [id, session?.user]);

  useEffect(() => {
    chargerDocument();
  }, [chargerDocument]);

  function lienPublic(): string {
    return doc?.code_public ? lienPublicDocument(doc.code_public) : '';
  }

  function envoyerWhatsApp() {
    if (!doc) return;
    const message =
      doc.type_document === 'Devis'
        ? `Bonjour, voici votre devis ${doc.numero_document} d'un montant de ${formaterFcfa(doc.montant_total)}. Bonne journée !`
        : doc.type_document === 'Facture'
          ? `Bonjour, voici votre facture ${doc.numero_document} d'un montant de ${formaterFcfa(doc.montant_total)}. Merci de votre confiance.`
          : `Bonjour, voici votre reçu ${doc.numero_document} d'un montant de ${formaterFcfa(doc.montant_total)}. Merci !`;
    const url = `https://wa.me/${client?.tel_whatsapp || ''}?text=${encodeURIComponent(message + '\n\n' + lienPublic())}`;
    const a = window.document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    window.document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function changerStatut(statut: Document['statut']) {
    if (!doc) return;
    setOccupe(true);
    setErreur('');
    setSucces('');
    const payload: Partial<Document> = { statut };
    if (statut === 'Paye' && doc.type_document !== 'Devis') {
      payload.montant_paye = doc.montant_total;
    }
    const { data, error } = await supabase.from('documents').update(payload).eq('id', doc.id).select().single();
    setOccupe(false);
    if (error) {
      if (error.message.includes('verrouillé')) setErreur('Le contenu de ce document est verrouillé.');
      else if (error.message.includes('Limite de 5'))
        setErreur('Limite de 5 documents gratuits à vie atteinte. Passez au plan Pro.');
      else setErreur('Échec de la mise à jour. Réessayez.');
      return;
    }
    setDoc(data as Document);
  }

  async function convertirDevis(cible: 'Facture' | 'Recu') {
    if (!doc || !session?.user || doc.type_document !== 'Devis') return;
    setOccupe(true);
    setErreur('');
    setSucces('');

    const aujourdhui = new Date().toISOString().slice(0, 10);
    const { data: nouveau, error: errInsert } = await supabase
      .from('documents')
      .insert({
        user_id: session.user.id,
        client_id: doc.client_id,
        document_origine_id: doc.id,
        code_public: genererCodePublic(6),
        type_document: cible,
        modele_pdf: doc.modele_pdf,
        statut: 'Envoye',
        date_emission: aujourdhui,
        date_echeance: doc.date_echeance,
        lignes_items: doc.lignes_items,
        sous_total_ht: doc.sous_total_ht,
        montant_tva: doc.montant_tva,
        montant_total: doc.montant_total,
        montant_paye: 0,
        notes_client: doc.notes_client,
      })
      .select()
      .single();

    if (errInsert || !nouveau) {
      setOccupe(false);
      if (errInsert?.message.includes('Limite de 5')) {
        setErreur('Limite de 5 documents gratuits à vie atteinte. Passez au plan Pro pour convertir ce devis.');
      } else {
        setErreur('Impossible de convertir ce devis. Réessayez.');
      }
      return;
    }

    const nouveauDoc = nouveau as Document;

    if (encaissements.length > 0) {
      const { error: errTransfert } = await supabase
        .from('encaissements')
        .update({ document_id: nouveauDoc.id })
        .eq('document_id', doc.id)
        .eq('user_id', session.user.id);

      if (errTransfert) {
        await supabase.from('documents').update({ montant_paye: doc.montant_paye }).eq('id', nouveauDoc.id);
      }
    } else if (Number(doc.montant_paye) > 0) {
      await supabase.from('encaissements').insert({
        user_id: session.user.id,
        document_id: nouveauDoc.id,
        montant: Math.round(Number(doc.montant_paye)),
        mode_paiement: 'Especes',
        date_paiement: aujourdhui,
        reference: `Acompte transféré depuis ${doc.numero_document || 'Devis'}`,
      });
    }

    if (doc.statut !== 'Accepte') {
      await supabase.from('documents').update({ statut: 'Accepte' }).eq('id', doc.id).eq('user_id', session.user.id);
    }

    setOccupe(false);
    navigate(`/documents/${nouveauDoc.id}`);
  }

  async function supprimer() {
    if (!doc) return;
    const { error } = await supabase.from('documents').delete().eq('id', doc.id);
    if (!error) navigate('/documents');
  }

  async function telechargerPdf() {
    if (!doc || !entreprise) return;
    setOccupe(true);
    const conteneur = window.document.createElement('div');
    conteneur.style.position = 'fixed';
    conteneur.style.left = '-10000px';
    conteneur.style.top = '0';
    window.document.body.appendChild(conteneur);
    try {
      await new Promise<void>((resolu) => {
        createRoot(conteneur).render(
          <DocumentPdf
            document={doc}
            entreprise={entreprise}
            client={client}
            mentionJotali={mentionJotali}
            afficherCachet={estBusiness}
          />,
        );
        setTimeout(resolu, 300);
      });
      await html2pdf()
        .set({
          margin: 0,
          filename: `${doc.numero_document || doc.type_document}.pdf`,
          image: { type: 'jpeg', quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        })
        .from(conteneur)
        .save();
    } finally {
      conteneur.remove();
      setOccupe(false);
    }
  }

  if (!charge) return <p className="p-6 text-center text-sm text-slate-500">Chargement…</p>;
  if (!doc)
    return (
      <div className="mx-auto max-w-2xl p-6 text-center">
        <p className="text-sm text-slate-500">{erreur || 'Document introuvable.'}</p>
        <Link to="/documents" className="mt-4 inline-block text-sm font-semibold text-cobalt">
          Retour aux documents
        </Link>
      </div>
    );

  const estBrouillon = doc.statut === 'Brouillon';
  const estDevis = doc.type_document === 'Devis';
  const estAnnule = doc.statut === 'Annule';
  const reste = Math.max(Math.round(Number(doc.reste_a_payer)), 0);
  const peutEncaisser =
    !estBrouillon && !estDevis && !estAnnule && reste > 0 && !bloqueEcriture;
  const peutConvertir =
    estDevis && (doc.statut === 'Envoye' || doc.statut === 'Accepte') && !docConverti && !bloqueEcriture;
  const mentionJotali = profile?.plan_abonnement === 'Gratuit';
  const estRecuSurFacture = doc.type_document === 'Recu' && docOrigine?.type_document === 'Facture';

  return (
    <div className="mx-auto max-w-2xl px-4 pb-24 pt-6">
      <BandeauAbonnement />

      <Link to="/documents" className="mb-4 inline-block text-sm font-medium text-cobalt hover:underline">
        ← Retour aux documents
      </Link>

      <div className="card mb-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase text-slate-400">{doc.type_document}</p>
            <h1 className="text-lg font-bold text-nuit">{doc.numero_document || 'Brouillon'}</h1>
            <p className="text-sm text-slate-500">
              {client?.nom_client || '—'} · {formatDateFr(doc.date_emission)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] font-medium text-slate-400">
              {doc.type_document === 'Recu' ? 'Montant encaissé' : 'Total'}
            </p>
            <p className="text-xl font-extrabold text-nuit">{formaterFcfa(doc.montant_total)}</p>
            {!estDevis && doc.type_document !== 'Recu' && Number(doc.montant_paye) > 0 && (
              <p className="text-xs text-green-700">Payé : {formaterFcfa(doc.montant_paye)}</p>
            )}
            {!estDevis && !estAnnule && reste > 0 && (
              <p className="text-xs font-bold text-ambre">Reste : {formaterFcfa(reste)}</p>
            )}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${classesBadgeStatut(doc.statut)}`}>
            {libelleStatut(doc.statut)}
          </span>
          {docOrigine && (
            <Link
              to={`/documents/${docOrigine.id}`}
              className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 hover:text-cobalt"
            >
              Lié à {docOrigine.type_document} {docOrigine.numero_document || ''} →
            </Link>
          )}
          {docConverti && (
            <Link
              to={`/documents/${docConverti.id}`}
              className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-cobalt hover:underline"
            >
              Converti en {docConverti.type_document} {docConverti.numero_document || ''} →
            </Link>
          )}
        </div>

        {/* Rappel clair pour un reçu automatique lié à une facture */}
        {estRecuSurFacture && docOrigine && (
          <div className="mt-4 rounded-xl border border-bordure bg-slate-50 p-3">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Rappel — Facture {docOrigine.numero_document || ''}
              </p>
              {Number(docOrigine.reste_a_payer) <= 0 && (
                <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-[10px] font-bold uppercase text-green-700">
                  Soldé
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div>
                <p className="text-[10px] text-slate-500">Total facture</p>
                <p className="font-bold text-nuit">{formaterFcfa(docOrigine.montant_total)}</p>
              </div>
              <div className="border-x border-bordure px-1">
                <p className="text-[10px] text-slate-500">Déjà payé</p>
                <p className="font-bold text-green-700">{formaterFcfa(docOrigine.montant_paye)}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-500">Reste à payer</p>
                <p className={`font-bold ${Number(docOrigine.reste_a_payer) <= 0 ? 'text-green-700' : 'text-ambre'}`}>
                  {Number(docOrigine.reste_a_payer) <= 0 ? '0 FCFA' : formaterFcfa(docOrigine.reste_a_payer)}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {erreur && <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{erreur}</p>}
      {succes && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-green-50 px-4 py-3 text-sm text-green-700">
          <span>{succes}</span>
          {recuGenereId && (
            <Link to={`/documents/${recuGenereId}`} className="font-bold text-cobalt underline">
              Voir le reçu généré →
            </Link>
          )}
        </div>
      )}

      <div className="mb-5 space-y-2.5">
        {estBrouillon && !bloqueEcriture && (
          <>
            <Link to={`/documents/${doc.id}/modifier`} className="btn-secondary block">
              Modifier le brouillon
            </Link>
            <button className="btn-primary" onClick={() => changerStatut('Envoye')} disabled={occupe}>
              Valider et numéroter
            </button>
            <button
              className="w-full py-2 text-sm font-semibold text-red-600 hover:underline"
              onClick={supprimer}
              disabled={occupe}
            >
              Supprimer le brouillon
            </button>
          </>
        )}

        {peutEncaisser && (
          <button
            type="button"
            className="btn-primary"
            onClick={() => setModaleEncaissement(true)}
            disabled={occupe}
          >
            Encaisser ({formaterFcfa(reste)})
          </button>
        )}

        {peutConvertir && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className="btn-primary"
              onClick={() => convertirDevis('Facture')}
              disabled={occupe}
            >
              {occupe ? 'Conversion…' : 'Convertir en Facture'}
            </button>
            <button
              type="button"
              className="btn-secondary border-cobalt text-cobalt hover:bg-emerald-50"
              onClick={() => convertirDevis('Recu')}
              disabled={occupe}
            >
              {occupe ? 'Conversion…' : 'Convertir en Reçu'}
            </button>
          </div>
        )}

        {!estBrouillon && estDevis && doc.statut === 'Envoye' && !docConverti && !bloqueEcriture && (
          <button className="btn-secondary" onClick={() => changerStatut('Accepte')} disabled={occupe}>
            Marquer comme accepté
          </button>
        )}

        {!estBrouillon && (
          <>
            <button className="btn-secondary" onClick={envoyerWhatsApp}>
              Envoyer sur WhatsApp
            </button>
            <button className="btn-secondary" onClick={() => setApercuPdf(!apercuPdf)}>
              {apercuPdf ? 'Masquer l’aperçu' : 'Aperçu du PDF'}
            </button>
            {apercuPdf && (
              <button className="btn-primary" onClick={telechargerPdf} disabled={occupe}>
                {occupe ? 'Génération…' : 'Télécharger le PDF'}
              </button>
            )}
          </>
        )}

        {!estBrouillon && !estAnnule && !bloqueEcriture && (
          <button
            className="w-full py-2 text-sm font-semibold text-slate-500 hover:underline"
            onClick={() => changerStatut('Annule')}
            disabled={occupe}
          >
            Annuler le document
          </button>
        )}
      </div>

      {/* Historique des versements reçus */}
      {!estBrouillon && (!estDevis || encaissements.length > 0) && doc.type_document !== 'Recu' && (
        <section className="card mb-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-nuit">Historique des versements</h2>
            <span className="text-xs font-medium text-slate-500">
              {encaissements.length} paiement{encaissements.length > 1 ? 's' : ''}
            </span>
          </div>
          {encaissements.length === 0 ? (
            <p className="text-sm text-slate-500">Aucun versement enregistré pour ce document.</p>
          ) : (
            <ul className="divide-y divide-bordure">
              {encaissements.map((enc) => (
                <li key={enc.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-nuit">{libelleModePaiement(enc.mode_paiement)}</p>
                    <p className="truncate text-xs text-slate-500">
                      {formatDateCourtFr(enc.date_paiement)}
                      {enc.reference ? ` · Réf. ${enc.reference}` : ''}
                    </p>
                    {enc.recu_auto_id && (
                      <Link
                        to={`/documents/${enc.recu_auto_id}`}
                        className="mt-0.5 inline-block text-xs font-semibold text-cobalt hover:underline"
                      >
                        Voir le reçu →
                      </Link>
                    )}
                  </div>
                  <p className="shrink-0 text-sm font-bold text-green-700">
                    +{formaterFcfa(enc.montant)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {apercuPdf && (
        <div className="overflow-x-auto rounded-2xl border border-bordure bg-slate-100 p-3">
          <DocumentPdf
            document={doc}
            entreprise={entreprise}
            client={client}
            mentionJotali={mentionJotali}
            afficherCachet={estBusiness}
          />
        </div>
      )}

      {modaleEncaissement && session?.user && (
        <EncaissementModal
          document={doc}
          userId={session.user.id}
          estBusiness={estBusiness}
          onFermer={() => setModaleEncaissement(false)}
          onSucces={async (nouveauRecuId) => {
            setRecuGenereId(nouveauRecuId || null);
            setSucces(
              nouveauRecuId
                ? 'Encaissement enregistré et reçu généré automatiquement.'
                : 'Encaissement enregistré avec succès.',
            );
            await chargerDocument();
          }}
        />
      )}
    </div>
  );
}
