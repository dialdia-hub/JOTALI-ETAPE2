import { useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { formaterFcfa, genererCodePublic, libelleModePaiement } from '../../lib/format';
import type { Document, ModePaiement } from '../../lib/types';

const MODES_PAIEMENT: { valeur: ModePaiement; label: string }[] = [
  { valeur: 'Wave', label: 'Wave' },
  { valeur: 'Orange Money', label: 'Orange Money' },
  { valeur: 'Especes', label: 'Espèces' },
  { valeur: 'Virement', label: 'Virement' },
];

interface Props {
  document: Document;
  userId: string;
  estBusiness: boolean;
  onFermer: () => void;
  onSucces: (recuAutoId?: string | null) => Promise<void> | void;
}

export default function EncaissementModal({
  document: doc,
  userId,
  estBusiness,
  onFermer,
  onSucces,
}: Props) {
  const reste = Math.max(Math.round(Number(doc.reste_a_payer)), 0);
  const [montant, setMontant] = useState(String(reste));
  const [modePaiement, setModePaiement] = useState<ModePaiement>('Wave');
  const [datePaiement, setDatePaiement] = useState(new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState('');

  async function soumettre(e: FormEvent) {
    e.preventDefault();
    setErreur('');

    const valeur = Math.round(Number(montant));
    if (!Number.isFinite(valeur) || valeur <= 0) {
      setErreur('Veuillez saisir un montant valide supérieur à 0 FCFA.');
      return;
    }
    if (valeur > reste) {
      setErreur(`Le montant ne peut pas dépasser le reste à payer (${formaterFcfa(reste)}).`);
      return;
    }
    if (!datePaiement) {
      setErreur('Veuillez sélectionner une date de paiement.');
      return;
    }

    setOccupe(true);
    const { data: encInsere, error } = await supabase
      .from('encaissements')
      .insert({
        user_id: userId,
        document_id: doc.id,
        montant: valeur,
        mode_paiement: modePaiement,
        date_paiement: datePaiement,
        reference: reference.trim() || null,
      })
      .select()
      .single();

    if (error || !encInsere) {
      setOccupe(false);
      if (error?.message.toLowerCase().includes('plafond') || error?.message.toLowerCase().includes('dépasse')) {
        setErreur(`Montant refusé : il dépasse le reste à payer (${formaterFcfa(reste)}).`);
      } else {
        setErreur("Impossible d'enregistrer l'encaissement. Vérifiez les champs et réessayez.");
      }
      return;
    }

    let recuAutoId: string | null = null;

    // Fonction exclusive Plan Business : génération automatique d'un Reçu lié via recu_auto_id
    if (estBusiness && doc.type_document === 'Facture') {
      const { data: factureMaj } = await supabase
        .from('documents')
        .select('montant_total, montant_paye, reste_a_payer')
        .eq('id', doc.id)
        .maybeSingle();

      const totalFacture = Math.round(Number(factureMaj?.montant_total ?? doc.montant_total));
      const dejaPaye = Math.round(Number(factureMaj?.montant_paye ?? Number(doc.montant_paye) + valeur));
      const nouveauReste = Math.max(Math.round(Number(factureMaj?.reste_a_payer ?? totalFacture - dejaPaye)), 0);
      const numeroFacture = doc.numero_document || 'Facture';
      const refTexte = reference.trim() ? ` · Réf. ${reference.trim()}` : '';

      const resumeReglement = [
        nouveauReste === 0
          ? `Reçu pour solde — ${numeroFacture} · SOLDÉ`
          : `Reçu d'acompte — ${numeroFacture}`,
        `Total facture : ${formaterFcfa(totalFacture)}`,
        `Déjà payé : ${formaterFcfa(dejaPaye)}`,
        `Reste à payer : ${nouveauReste === 0 ? '0 FCFA (Soldé)' : formaterFcfa(nouveauReste)}`,
        `Mode : ${libelleModePaiement(modePaiement)}${refTexte}`,
      ].join('\n');

      let recuCree: { id: string } | null = null;
      for (let essai = 0; essai < 5; essai++) {
        const resRecu = await supabase
          .from('documents')
          .insert({
            user_id: userId,
            client_id: doc.client_id,
            document_origine_id: doc.id,
            code_public: genererCodePublic(),
            type_document: 'Recu',
            modele_pdf: doc.modele_pdf,
            statut: 'Paye',
            date_emission: datePaiement,
            lignes_items: [
              {
                designation: `Encaissement — Facture ${numeroFacture} (${libelleModePaiement(modePaiement)})`,
                quantite: 1,
                prix_unitaire: valeur,
              },
            ],
            sous_total_ht: valeur,
            montant_tva: 0,
            montant_total: valeur,
            montant_paye: valeur,
            notes_client: resumeReglement,
          })
          .select('id')
          .single();
        recuCree = resRecu.data as { id: string } | null;
        if (!resRecu.error || resRecu.error.code !== '23505') break;
      }

      if (recuCree?.id) {
        recuAutoId = recuCree.id as string;
        await supabase
          .from('encaissements')
          .update({ recu_auto_id: recuAutoId })
          .eq('id', (encInsere as { id: string }).id)
          .eq('user_id', userId);
      }
    }

    setOccupe(false);
    await onSucces(recuAutoId);
    onFermer();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-nuit/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titre-encaissement"
      onClick={(e) => {
        if (e.target === e.currentTarget && !occupe) onFermer();
      }}
    >
      <div className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              {doc.type_document} · {doc.numero_document || 'Sans numéro'}
            </p>
            <h2 id="titre-encaissement" className="text-lg font-bold text-nuit">
              Enregistrer un encaissement
            </h2>
          </div>
          <button
            type="button"
            onClick={onFermer}
            disabled={occupe}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-nuit"
            aria-label="Fermer"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="mb-5 grid grid-cols-3 gap-2 rounded-xl border border-bordure bg-slate-50 p-3 text-center">
          <div>
            <p className="text-[11px] font-medium text-slate-500">Total</p>
            <p className="mt-0.5 text-xs font-bold text-nuit">{formaterFcfa(doc.montant_total)}</p>
          </div>
          <div className="border-x border-bordure px-1">
            <p className="text-[11px] font-medium text-slate-500">Déjà payé</p>
            <p className="mt-0.5 text-xs font-bold text-green-700">{formaterFcfa(doc.montant_paye)}</p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Reste</p>
            <p className="mt-0.5 text-xs font-bold text-ambre">{formaterFcfa(reste)}</p>
          </div>
        </div>

        {estBusiness && doc.type_document === 'Facture' && (
          <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-anthracite">
            <span className="font-bold text-ambre">Plan Business :</span> un reçu numéroté automatiquement sera généré et lié à ce versement.
          </p>
        )}

        <form onSubmit={soumettre} className="space-y-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-sm font-medium text-nuit" htmlFor="enc-montant">
                Montant encaissé (FCFA) *
              </label>
              <button
                type="button"
                className="text-xs font-semibold text-cobalt hover:underline"
                onClick={() => setMontant(String(reste))}
              >
                Tout solder
              </button>
            </div>
            <input
              id="enc-montant"
              className="input text-base font-bold text-nuit"
              type="number"
              inputMode="numeric"
              min={1}
              max={reste}
              step={1}
              value={montant}
              onChange={(e) => setMontant(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="label">Mode de paiement *</label>
            <div className="grid grid-cols-2 gap-2">
              {MODES_PAIEMENT.map((m) => (
                <button
                  key={m.valeur}
                  type="button"
                  onClick={() => setModePaiement(m.valeur)}
                  className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
                    modePaiement === m.valeur
                      ? 'border-cobalt bg-emerald-50 text-cobalt'
                      : 'border-bordure bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="enc-date">
                Date du paiement *
              </label>
              <input
                id="enc-date"
                className="input"
                type="date"
                value={datePaiement}
                onChange={(e) => setDatePaiement(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="enc-ref">
                Référence (optionnel)
              </label>
              <input
                id="enc-ref"
                className="input"
                placeholder="Ex. TX-4821"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              />
            </div>
          </div>

          {erreur && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{erreur}</p>}

          <div className="flex gap-2 pt-1">
            <button type="button" className="btn-secondary flex-1" onClick={onFermer} disabled={occupe}>
              Annuler
            </button>
            <button type="submit" className="btn-primary flex-[1.6]" disabled={occupe}>
              {occupe ? 'Enregistrement…' : 'Valider l’encaissement'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
