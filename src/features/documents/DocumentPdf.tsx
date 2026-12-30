import { formatDateFr, formaterFcfa, hexVersRgba, normaliserCouleurPdf } from '../../lib/format';
import type { Client, Document, Entreprise } from '../../lib/types';

interface Props {
  document: Document;
  entreprise: Entreprise | null;
  client: Client | null;
  mentionJotali?: boolean;
  afficherCachet?: boolean;
  innerRef?: (node: HTMLDivElement | null) => void;
}

function EnTete({ document: doc, ent, couleur }: { document: Document; ent: Entreprise | null; couleur: string }) {
  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          {ent?.logo_url && <img src={ent.logo_url} alt="" className="h-14 w-14 object-contain" />}
          <div>
            <p className="text-lg font-extrabold tracking-tight" style={{ color: couleur }}>
              {ent?.nom_entreprise || 'Votre entreprise'}
            </p>
            {ent?.slogan_activite && <p className="text-xs text-slate-500">{ent.slogan_activite}</p>}
            {(ent?.adresse || ent?.telephone_whatsapp || ent?.ninea_rc) && (
              <p className="mt-1 text-[10px] text-slate-500">
                {[ent?.adresse, ent?.telephone_whatsapp && `Tél : ${ent.telephone_whatsapp}`, ent?.ninea_rc && `NINEA/RC : ${ent.ninea_rc}`]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
          </div>
        </div>
        <div className="text-right">
          <p className="text-xl font-extrabold uppercase tracking-wide" style={{ color: couleur }}>
            {doc.type_document}
          </p>
          <p className="text-xs font-semibold text-slate-600">{doc.numero_document || 'Brouillon'}</p>
        </div>
      </div>
      <div className="mt-3 border-b-2" style={{ borderColor: couleur }} />
    </div>
  );
}

function PiedDePage({
  ent,
  mentionJotali,
  couleur,
  teinteDouce,
}: {
  ent: Entreprise | null;
  mentionJotali?: boolean;
  couleur: string;
  teinteDouce: string;
}) {
  return (
    <div className="mt-8 space-y-3">
      {ent?.infos_paiement_client && (
        <div
          className="rounded-xl p-3 text-[10px]"
          style={{ backgroundColor: teinteDouce, borderLeft: `3px solid ${couleur}` }}
        >
          <p className="mb-1 text-[9px] font-bold uppercase tracking-wider" style={{ color: couleur }}>
            Paiement (Wave / Orange Money / Virement)
          </p>
          <p className="whitespace-pre-line font-medium text-anthracite">{ent.infos_paiement_client}</p>
        </div>
      )}
      <div className="border-t pt-3 text-center text-[10px] text-slate-500" style={{ borderColor: hexVersRgba(couleur, 0.2) }}>
        <p>{ent?.pied_de_page || 'Merci pour votre confiance.'}</p>
        {mentionJotali && (
          <p className="mt-1.5 font-extrabold tracking-wider" style={{ color: couleur }}>
            Créé avec JOTALI
          </p>
        )}
      </div>
    </div>
  );
}

export default function DocumentPdf({
  document: doc,
  entreprise: ent,
  client,
  mentionJotali,
  afficherCachet = false,
  innerRef,
}: Props) {
  const couleur = normaliserCouleurPdf(ent?.couleur_pdf);
  const teinteDouce = hexVersRgba(couleur, 0.08);
  const modele = doc.modele_pdf;
  const lignes = doc.lignes_items || [];
  const estMinimaliste = modele === 'Minimaliste';
  const estBandeau = modele === 'Classique' || modele === 'Luxe';

  return (
    <div
      ref={innerRef}
      className={`mx-auto w-full text-[11px] leading-relaxed text-anthracite ${estMinimaliste ? 'p-6' : 'p-8'}`}
      style={{
        aspectRatio: '1 / 1.414',
        maxWidth: '800px',
        backgroundColor: '#FFFFFF',
        fontFamily: "'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', sans-serif",
        borderTop: estMinimaliste ? `4px solid ${couleur}` : undefined,
      }}
    >
      {/* Bandeau supérieur pour Classique / Luxe */}
      {estBandeau && (
        <div
          className="-m-8 mb-6 p-8 text-white"
          style={{
            backgroundColor: couleur,
            borderBottom: modele === 'Luxe' ? '4px solid rgba(255,255,255,0.28)' : undefined,
          }}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              {ent?.logo_url && <img src={ent.logo_url} alt="" className="h-12 w-12 rounded bg-white object-contain p-0.5" />}
              <div>
                <p className="text-lg font-extrabold tracking-tight">{ent?.nom_entreprise || 'Votre entreprise'}</p>
                {ent?.slogan_activite && <p className="text-xs text-white/80">{ent.slogan_activite}</p>}
              </div>
            </div>
            <div className="text-right">
              <p className={`text-xl font-extrabold uppercase ${modele === 'Luxe' ? 'tracking-[0.2em]' : 'tracking-widest'}`}>
                {doc.type_document}
              </p>
              <p className="text-xs text-white/90">{doc.numero_document || 'Brouillon'}</p>
            </div>
          </div>
          {(ent?.adresse || ent?.telephone_whatsapp || ent?.ninea_rc) && (
            <p className="mt-3 text-[10px] text-white/80">
              {[ent?.adresse, ent?.telephone_whatsapp && `Tél : ${ent.telephone_whatsapp}`, ent?.ninea_rc && `NINEA/RC : ${ent.ninea_rc}`]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </div>
      )}

      {estMinimaliste && (
        <div className="mb-6 flex items-start justify-between pb-4" style={{ borderBottom: `1.5px solid ${couleur}` }}>
          <div className="flex items-center gap-3">
            {ent?.logo_url && <img src={ent.logo_url} alt="" className="h-11 w-11 object-contain" />}
            <div>
              <p className="text-base font-extrabold" style={{ color: couleur }}>
                {ent?.nom_entreprise || 'Votre entreprise'}
              </p>
              {ent?.slogan_activite && <p className="text-xs text-slate-500">{ent.slogan_activite}</p>}
            </div>
          </div>
          <div className="text-right">
            <p className="text-sm font-extrabold uppercase tracking-wider" style={{ color: couleur }}>
              {doc.type_document}
            </p>
            <p className="text-xs text-slate-500">{doc.numero_document || 'Brouillon'}</p>
          </div>
        </div>
      )}

      {modele === 'Moderne' && <EnTete document={doc} ent={ent} couleur={couleur} />}

      {/* Encadré Client (teinte 8% d'opacité) + dates */}
      <div className="mt-4 flex items-start justify-between gap-4">
        <div
          className="min-w-[48%] rounded-xl p-3"
          style={{ backgroundColor: teinteDouce, borderLeft: `3px solid ${couleur}` }}
        >
          <p className="mb-1 text-[9px] font-bold uppercase tracking-wider" style={{ color: couleur }}>
            Client
          </p>
          <p className="font-bold text-nuit">{client?.nom_client || '—'}</p>
          {client?.adresse_ville && <p className="text-slate-600">{client.adresse_ville}</p>}
          {client && <p className="text-slate-600">+{client.tel_whatsapp}</p>}
        </div>
        <div className="pt-1 text-right">
          <p className="text-slate-500">
            Émis le <span className="font-semibold" style={{ color: couleur }}>{formatDateFr(doc.date_emission)}</span>
          </p>
          {doc.date_echeance && (
            <p className="text-slate-500">
              Échéance : <span className="font-semibold" style={{ color: couleur }}>{formatDateFr(doc.date_echeance)}</span>
            </p>
          )}
          {doc.type_document === 'Recu' && doc.statut === 'Paye' && (
            <span
              className="mt-1.5 inline-block rounded-full px-2.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-white"
              style={{ backgroundColor: '#065F46' }}
            >
              Soldé / Payé
            </span>
          )}
        </div>
      </div>

      {/* Tableau des lignes */}
      <table className="mt-5 w-full border-collapse">
        <thead>
          <tr
            style={
              estMinimaliste
                ? { backgroundColor: teinteDouce, borderBottom: `2px solid ${couleur}` }
                : { backgroundColor: couleur }
            }
          >
            {(['Désignation', 'Qté', 'Prix unitaire', 'Montant'] as const).map((h, i) => (
              <th
                key={h}
                className={`px-2.5 py-2 text-left text-[10px] font-bold uppercase ${i === 0 ? '' : 'text-right'} ${
                  estMinimaliste ? '' : 'text-white'
                }`}
                style={estMinimaliste ? { color: couleur } : undefined}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.map((l, i) => {
            const montant = Number(l.quantite) * Number(l.prix_unitaire);
            return (
              <tr
                key={i}
                style={i % 2 === 1 && !estMinimaliste ? { backgroundColor: hexVersRgba(couleur, 0.03) } : undefined}
              >
                <td className="border-b border-bordure px-2.5 py-2 font-medium">{l.designation}</td>
                <td className="border-b border-bordure px-2.5 py-2 text-right">{l.quantite}</td>
                <td className="border-b border-bordure px-2.5 py-2 text-right">{formaterFcfa(l.prix_unitaire)}</td>
                <td className="border-b border-bordure px-2.5 py-2 text-right font-semibold">{formaterFcfa(montant)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Totaux */}
      <div className="mt-4 flex justify-end">
        <div className="w-64 space-y-1">
          <div className="flex justify-between text-slate-500">
            <span>Sous-total HT</span>
            <span>{formaterFcfa(doc.sous_total_ht)}</span>
          </div>
          {Number(doc.montant_tva) > 0 && (
            <div className="flex justify-between text-slate-500">
              <span>TVA 18 %</span>
              <span>{formaterFcfa(doc.montant_tva)}</span>
            </div>
          )}
          <div
            className="flex justify-between rounded-lg px-3 py-2 text-sm font-extrabold text-white"
            style={{ backgroundColor: couleur }}
          >
            <span>{doc.type_document === 'Recu' ? 'Montant encaissé' : 'Total'}</span>
            <span>{formaterFcfa(doc.montant_total)}</span>
          </div>
          {doc.type_document !== 'Devis' && Number(doc.montant_paye) > 0 && doc.type_document !== 'Recu' && (
            <>
              <div className="flex justify-between pt-1 text-slate-500">
                <span>Payé</span>
                <span>{formaterFcfa(doc.montant_paye)}</span>
              </div>
              <div className="flex justify-between font-bold text-ambre">
                <span>Reste à payer</span>
                <span>{formaterFcfa(doc.reste_a_payer)}</span>
              </div>
            </>
          )}
        </div>
      </div>

      {doc.notes_client && (
        <div
          className="mt-5 rounded-xl p-3"
          style={{ backgroundColor: teinteDouce, borderLeft: `3px solid ${couleur}` }}
        >
          <p className="mb-1 text-[9px] font-bold uppercase tracking-wider" style={{ color: couleur }}>
            {doc.type_document === 'Recu' && doc.document_origine_id ? 'Détails du règlement' : 'Notes'}
          </p>
          <p className="whitespace-pre-line text-anthracite">{doc.notes_client}</p>
        </div>
      )}

      {afficherCachet && ent?.cachet_url && (
        <div className="mt-5 flex justify-end">
          <div className="text-center">
            <img src={ent.cachet_url} alt="Cachet et signature" className="mx-auto h-16 max-w-[160px] object-contain" />
            <p className="mt-1 text-[9px] font-semibold uppercase tracking-wide text-slate-400">
              Cachet & Signature
            </p>
          </div>
        </div>
      )}

      <PiedDePage ent={ent} mentionJotali={mentionJotali} couleur={couleur} teinteDouce={teinteDouce} />
    </div>
  );
}
