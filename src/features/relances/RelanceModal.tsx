import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { formatDateCourtFr, formaterFcfa, lienPublicDocument, MODELES_RELANCE_DEFAUT, remplirModeleRelance } from '../../lib/format';
import type { DocumentAvecClient, ParametresPlateforme, Relance, TonRelance } from '../../lib/types';

const TONS: { valeur: TonRelance; label: string; description: string }[] = [
  { valeur: 'Amical', label: 'Amical', description: 'Premier contact doux' },
  { valeur: 'Rappel', label: 'Rappel', description: 'Suivi courtois' },
  { valeur: 'Ferme', label: 'Ferme', description: 'Relance urgente' },
];

interface Props {
  document: DocumentAvecClient;
  userId: string;
  modeles: ParametresPlateforme | null;
  historiqueRelances?: Relance[];
  onFermer: () => void;
  onRelanceEnvoyee: (relance: Relance) => void;
}

function recupererModele(ton: TonRelance, modeles: ParametresPlateforme | null): string {
  if (ton === 'Amical') return modeles?.msg_relance_amical || MODELES_RELANCE_DEFAUT.Amical;
  if (ton === 'Rappel') return modeles?.msg_relance_rappel || MODELES_RELANCE_DEFAUT.Rappel;
  return modeles?.msg_relance_ferme || MODELES_RELANCE_DEFAUT.Ferme;
}

export default function RelanceModal({
  document: doc,
  userId,
  modeles,
  historiqueRelances = [],
  onFermer,
  onRelanceEnvoyee,
}: Props) {
  const [ton, setTon] = useState<TonRelance>('Amical');
  const [message, setMessage] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState('');

  const lienPublic = lienPublicDocument(doc.code_public);
  const nomClient = doc.clients?.nom_client || 'Client';
  const telClient = (doc.clients?.tel_whatsapp || '').replace(/[^0-9]/g, '');
  const numeroDoc = doc.numero_document || doc.type_document;

  useEffect(() => {
    const brut = recupererModele(ton, modeles);
    setMessage(
      remplirModeleRelance(brut, {
        client: nomClient,
        reste: Number(doc.reste_a_payer),
        numero: numeroDoc,
        lien: lienPublic,
      }),
    );
  }, [ton, modeles, nomClient, doc.reste_a_payer, numeroDoc, lienPublic]);

  async function envoyer() {
    setErreur('');
    if (!message.trim()) {
      setErreur('Le message ne peut pas être vide.');
      return;
    }

    setOccupe(true);
    const { data, error } = await supabase
      .from('relances')
      .insert({
        user_id: userId,
        document_id: doc.id,
        client_id: doc.client_id,
        ton,
        message_envoye: message.trim(),
      })
      .select()
      .single();
    setOccupe(false);

    if (error) {
      setErreur("Échec de l'enregistrement de la relance. Réessayez.");
      return;
    }

    const urlWa = `https://wa.me/${telClient}?text=${encodeURIComponent(message.trim())}`;
    const lien = window.document.createElement('a');
    lien.href = urlWa;
    lien.target = '_blank';
    lien.rel = 'noopener noreferrer';
    window.document.body.appendChild(lien);
    lien.click();
    lien.remove();

    onRelanceEnvoyee(data as Relance);
    onFermer();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-nuit/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titre-relance"
      onClick={(e) => {
        if (e.target === e.currentTarget && !occupe) onFermer();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              {doc.type_document} · {numeroDoc}
            </p>
            <h2 id="titre-relance" className="text-lg font-bold text-nuit">
              Relancer {nomClient}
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

        <div className="mb-4 flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5">
          <div>
            <p className="text-xs text-slate-600">{telClient ? `+${telClient}` : 'Numéro manquant'}</p>
            <p className="text-xs text-slate-500">
              {historiqueRelances.length} relance{historiqueRelances.length > 1 ? 's' : ''} déjà envoyée{historiqueRelances.length > 1 ? 's' : ''}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] font-medium text-slate-500">Reste à payer</p>
            <p className="text-sm font-bold text-ambre">{formaterFcfa(doc.reste_a_payer)}</p>
          </div>
        </div>

        <div className="mb-4">
          <label className="label">Ton du message</label>
          <div className="grid grid-cols-3 gap-2">
            {TONS.map((t) => (
              <button
                key={t.valeur}
                type="button"
                onClick={() => setTon(t.valeur)}
                className={`rounded-xl border px-2.5 py-2.5 text-left transition-colors ${
                  ton === t.valeur
                    ? 'border-cobalt bg-emerald-50 text-cobalt'
                    : 'border-bordure bg-white text-anthracite hover:bg-slate-50'
                }`}
              >
                <p className="text-sm font-semibold">{t.label}</p>
                <p className={`text-[10px] ${ton === t.valeur ? 'text-cobalt/80' : 'text-slate-400'}`}>
                  {t.description}
                </p>
              </button>
            ))}
          </div>
        </div>

        <div className="mb-4">
          <label className="label" htmlFor="rel-msg">
            Message WhatsApp (modifiable)
          </label>
          <textarea
            id="rel-msg"
            className="input min-h-36 resize-y leading-relaxed"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          <p className="mt-1.5 text-[11px] text-slate-400">
            Lien public inclus : {lienPublic}
          </p>
        </div>

        {erreur && <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{erreur}</p>}

        <div className="flex gap-2">
          <button type="button" className="btn-secondary flex-1" onClick={onFermer} disabled={occupe}>
            Annuler
          </button>
          <button type="button" className="btn-primary flex-[1.7]" onClick={envoyer} disabled={occupe}>
            {occupe ? 'Enregistrement…' : 'Envoyer sur WhatsApp'}
          </button>
        </div>

        {historiqueRelances.length > 0 && (
          <div className="mt-5 border-t border-bordure pt-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
              Historique des relances
            </p>
            <ul className="space-y-2">
              {historiqueRelances.slice(0, 3).map((r) => (
                <li key={r.id} className="rounded-xl bg-slate-50 px-3 py-2 text-xs">
                  <div className="mb-0.5 flex items-center justify-between">
                    <span className="font-semibold text-nuit">{r.ton}</span>
                    <span className="text-slate-400">{formatDateCourtFr(r.created_at)}</span>
                  </div>
                  <p className="line-clamp-2 text-slate-600">{r.message_envoye}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
