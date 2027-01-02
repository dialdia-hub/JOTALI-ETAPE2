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
import { genererEtTelechargerPdf, genererPdfBlob } from '../../lib/genererPdf';

export default function DocumentDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { session, profile, bloqueEcriture, rafraichirProfil } = useAuth();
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
  const [pdfPret, setPdfPret] = useState<{ blob: Blob; filename: string; file: File } | null>(null);
  const [lienWaSecours, setLienWaSecours] = useState<string | null>(null);
  const [modaleSuppression, setModaleSuppression] = useState(false);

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

  // Pré-génère le PDF dès le chargement d'un document validé pour que
  // navigator.share() s'exécute sans délai dans le geste tactile (iOS/Android).
  useEffect(() => {
    if (!doc || doc.statut === 'Brouillon') {
      setPdfPret(null);
      return;
    }
    let annule = false;
    const estGratuit = profile?.plan_abonnement === 'Gratuit';
    genererPdfBlob({
      document: doc,
      entreprise,
      client,
      mentionJotali: estGratuit,
      afficherCachet: estBusiness,
    })
      .then(({ blob, filename }) => {
        if (annule) return;
        const file = new File([blob], filename, { type: 'application/pdf' });
        setPdfPret({ blob, filename, file });
      })
      .catch(() => {
        if (!annule) setPdfPret(null);
      });
    return () => {
      annule = true;
    };
  }, [doc, entreprise, client, profile?.plan_abonnement, estBusiness]);

  function lienPublic(): string {
    return doc?.code_public ? lienPublicDocument(doc.code_public) : '';
  }

  function formatNombre(valeur: number | string | null | undefined): string {
    return new Intl.NumberFormat('fr-FR')
      .format(Math.max(Math.round(Number(valeur ?? 0)), 0))
      .replace(/\u202f|\u00a0/g, ' ');
  }

  function libelleTypeDoc(): string {
    if (!doc) return '';
    return doc.type_document === 'Recu' ? 'Reçu' : doc.type_document;
  }

  function texteWhatsApp(): string {
    if (!doc) return '';
    const nomClient = client?.nom_client || 'client';
    const typeLibelle = libelleTypeDoc();
    const numero = doc.numero_document || '';
    const total = formatNombre(doc.montant_total);
    const resteDoc = formatNombre(doc.reste_a_payer);
    const lien = lienPublic();
    const nomEntreprise = entreprise?.nom_entreprise || 'JOTALI';
    return `Bonjour ${nomClient}, voici votre ${typeLibelle} n° ${numero} d'un montant de ${total} FCFA (Reste à payer : ${resteDoc} FCFA). Vous pouvez aussi le consulter en ligne ici : ${lien} — Cordialement, ${nomEntreprise}.`;
  }

  function construireUrlWhatsApp(texte: string): string {
    const telClientNettoye = (client?.tel_whatsapp || '').replace(/\D/g, '');
    return `https://wa.me/${telClientNettoye}?text=${encodeURIComponent(texte)}`;
  }

  function ouvrirLienWhatsApp(texte: string) {
    const url = construireUrlWhatsApp(texte);
    const a = window.document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    window.document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function envoyerWhatsApp() {
    if (!doc) return;
    ouvrirLienWhatsApp(texteWhatsApp());
  }

  function telechargerBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = window.document.createElement('a');
    a.href = url;
    a.download = filename;
    window.document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function copierPressePapier(texte: string) {
    try {
      navigator.clipboard?.writeText(texte).catch(() => {});
    } catch {
      // Ignorer si non disponible
    }
  }

  async function envoyerPdfSurWhatsApp() {
    if (!doc) return;
    setErreur('');
    setSucces('');
    setLienWaSecours(null);

    const texte = texteWhatsApp();
    const typeLibelle = libelleTypeDoc();
    const numero = doc.numero_document || '';
    const nomEntreprise = entreprise?.nom_entreprise || 'JOTALI';
    const titrePartage = `${typeLibelle} ${numero} - ${nomEntreprise}`.trim();

    // Copie systématique du message (utile si WhatsApp ignore la légende sur Android/iOS)
    copierPressePapier(texte);

    // 1. Chemin synchrone prioritaire : le PDF est déjà en mémoire => geste tactile préservé
    if (
      pdfPret &&
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function'
    ) {
      const chargeAvecTexte: ShareData = {
        files: [pdfPret.file],
        title: titrePartage,
        text: texte,
      };
      const chargeFichierSeul: ShareData = {
        files: [pdfPret.file],
        title: titrePartage,
      };

      const peutAvecTexte =
        typeof navigator.canShare !== 'function' || navigator.canShare(chargeAvecTexte);
      const peutFichierSeul =
        typeof navigator.canShare === 'function' && navigator.canShare(chargeFichierSeul);

      if (peutAvecTexte || peutFichierSeul) {
        try {
          await navigator.share(peutAvecTexte ? chargeAvecTexte : chargeFichierSeul);
          if (!peutAvecTexte) {
            setSucces('PDF partagé. Le message a été copié : collez-le dans WhatsApp si besoin.');
          }
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
          // Continue vers le secours ci-dessous
        }
      }
    }

    // 2. Secours : télécharge le PDF (déjà prêt ou généré à la volée) + ouvre wa.me avec le même message
    setOccupe(true);
    try {
      let resultat = pdfPret;
      if (!resultat) {
        const { blob, filename } = await genererPdfBlob({
          document: doc,
          entreprise,
          client,
          mentionJotali,
          afficherCachet: estBusiness,
        });
        resultat = {
          blob,
          filename,
          file: new File([blob], filename, { type: 'application/pdf' }),
        };
        setPdfPret(resultat);
      }
      telechargerBlob(resultat.blob, resultat.filename);

      const urlWa = construireUrlWhatsApp(texte);
      setLienWaSecours(urlWa);
      ouvrirLienWhatsApp(texte);
      setSucces('PDF téléchargé et message copié. Appuyez sur le lien ci-dessous si WhatsApp ne s’ouvre pas automatiquement.');
    } catch {
      setErreur('Impossible de générer le PDF. Réessayez.');
    } finally {
      setOccupe(false);
    }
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
    const etaitBrouillon = doc.statut === 'Brouillon';
    setDoc(data as Document);
    if (etaitBrouillon && statut !== 'Brouillon') {
      await rafraichirProfil();
    }
  }

  async function convertirDevis(cible: 'Facture' | 'Recu') {
    if (!doc || !session?.user || doc.type_document !== 'Devis') return;
    setOccupe(true);
    setErreur('');
    setSucces('');

    const aujourdhui = new Date().toISOString().slice(0, 10);
    let nouveau = null;
    let errInsert = null;
    for (let essai = 0; essai < 5; essai++) {
      const res = await supabase
        .from('documents')
        .insert({
          user_id: session.user.id,
          client_id: doc.client_id,
          document_origine_id: doc.id,
          code_public: genererCodePublic(),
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
      nouveau = res.data;
      errInsert = res.error;
      if (!errInsert || errInsert.code !== '23505') break;
    }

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
    await rafraichirProfil();
    navigate(`/documents/${nouveauDoc.id}`);
  }

  async function supprimer() {
    if (!doc || !session?.user) return;
    setOccupe(true);
    setErreur('');
    setSucces('');
    let supprime = false;

    const { error: errRpc } = await supabase.rpc('supprimer_document_utilisateur', {
      p_document_id: doc.id,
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
        .eq('id', doc.id)
        .eq('user_id', session.user.id)
        .select('id');

      if (error) {
        setOccupe(false);
        setModaleSuppression(false);
        setErreur(
          error.code === '23503'
            ? 'Ce document est encore lié à un autre enregistrement et ne peut pas être supprimé.'
            : `Impossible de supprimer ce document (${error.message}).`,
        );
        return;
      }

      if (data && data.length > 0) {
        supprime = true;
      }
    } else {
      setOccupe(false);
      setModaleSuppression(false);
      setErreur(errRpc.message || 'Impossible de supprimer ce document.');
      return;
    }

    setOccupe(false);
    setModaleSuppression(false);

    if (!supprime) {
      setErreur(
        'Suppression bloquée par Supabase : exécutez le fichier SQL supabase/migrations/20270101_fix_suppression_clients_documents_quota.sql dans le SQL Editor de Supabase.',
      );
      return;
    }

    await rafraichirProfil();
    navigate('/documents');
  }

  async function telechargerPdf() {
    if (!doc) return;
    setOccupe(true);
    setErreur('');
    try {
      await genererEtTelechargerPdf({
        document: doc,
        entreprise,
        client,
        mentionJotali,
        afficherCachet: estBusiness,
      });
    } catch {
      setErreur('Impossible de générer le PDF. Réessayez.');
    } finally {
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
          <div className="flex flex-wrap items-center gap-3">
            {lienWaSecours && (
              <a
                href={lienWaSecours}
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-[#15803D] underline"
              >
                Ouvrir WhatsApp →
              </a>
            )}
            {recuGenereId && (
              <Link to={`/documents/${recuGenereId}`} className="font-bold text-cobalt underline">
                Voir le reçu généré →
              </Link>
            )}
          </div>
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
              onClick={() => setModaleSuppression(true)}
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
            <button
              type="button"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 py-3 text-center text-sm font-semibold text-white transition-colors hover:bg-[#15803D] disabled:opacity-50"
              onClick={envoyerPdfSurWhatsApp}
              disabled={occupe}
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
                className="shrink-0"
              >
                <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.86 9.86 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2zm0 18.15h-.01a8.2 8.2 0 0 1-4.18-1.15l-.3-.18-3.11.82.83-3.04-.2-.31a8.18 8.18 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24 2.2 0 4.27.86 5.82 2.42a8.18 8.18 0 0 1 2.41 5.83c0 4.54-3.7 8.23-8.24 8.23zm4.52-6.16c-.25-.12-1.47-.72-1.69-.8-.23-.09-.39-.13-.56.12-.16.25-.64.81-.78.97-.15.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.38-1.72-.15-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.13-.15.17-.25.25-.42.08-.16.04-.31-.02-.43-.06-.12-.56-1.35-.77-1.85-.2-.48-.41-.42-.56-.42h-.48c-.17 0-.44.06-.66.31-.23.25-.87.85-.87 2.07s.89 2.4 1.01 2.57c.13.16 1.75 2.67 4.24 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.08.15-1.18-.06-.1-.23-.16-.48-.29z" />
              </svg>
              <span>{occupe ? 'Génération…' : 'Envoyer le PDF sur WhatsApp'}</span>
            </button>
            <button className="btn-primary" onClick={telechargerPdf} disabled={occupe}>
              {occupe ? 'Génération…' : 'Télécharger PDF'}
            </button>
            <button className="btn-secondary" onClick={envoyerWhatsApp}>
              Envoyer sur WhatsApp
            </button>
            <button className="btn-secondary" onClick={() => setApercuPdf(!apercuPdf)}>
              {apercuPdf ? 'Masquer l’aperçu' : 'Aperçu du PDF'}
            </button>
          </>
        )}

        {!estBrouillon && !estAnnule && !bloqueEcriture && (
          <Link to={`/documents/${doc.id}/modifier`} className="btn-secondary block">
            Modifier / Rectifier
          </Link>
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

        {!estBrouillon && !bloqueEcriture && (
          <button
            type="button"
            className="w-full py-2 text-sm font-semibold text-red-600 hover:underline"
            onClick={() => setModaleSuppression(true)}
            disabled={occupe}
          >
            Supprimer le document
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

      {modaleSuppression && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="titre-suppr-doc-detail"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <h2 id="titre-suppr-doc-detail" className="text-base font-bold text-nuit">
              {estBrouillon ? 'Supprimer ce brouillon ?' : 'Supprimer ce document ?'}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Voulez-vous vraiment supprimer{' '}
              <span className="font-semibold text-nuit">{doc.numero_document || 'ce brouillon'}</span> ?
              Cette action est définitive{!estBrouillon ? ' (les paiements et relances associés seront aussi retirés).' : '.'}
            </p>
            {!estBrouillon && profile?.plan_abonnement === 'Gratuit' && (
              <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-ambre">
                Plan Gratuit : supprimer un document validé ne remet pas votre compteur à zéro (il reste comptabilisé dans vos 5 documents gratuits).
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                className="rounded-xl border border-bordure px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                onClick={() => setModaleSuppression(false)}
                disabled={occupe}
              >
                Annuler
              </button>
              <button
                type="button"
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                onClick={supprimer}
                disabled={occupe}
              >
                {occupe ? 'Suppression…' : 'Supprimer'}
              </button>
            </div>
          </div>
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
