import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import { useEntreprise } from '../entreprise/EntrepriseContext';
import { calculerLignes, formaterFcfa, genererCodePublic } from '../../lib/format';
import type { ArticleCatalogue, Client, Document, LigneItem } from '../../lib/types';
import BandeauAbonnement from '../abonnement/BandeauAbonnement';

const MODELES = ['Classique', 'Moderne', 'Minimaliste', 'Luxe'] as const;

function nouveauDoc(type: Document['type_document']) {
  return {
    type_document: type,
    modele_pdf: 'Moderne' as Document['modele_pdf'],
    statut: 'Brouillon' as Document['statut'],
    date_emission: new Date().toISOString().slice(0, 10),
    date_echeance: '',
    client_id: '',
    lignes_items: [{ designation: '', quantite: 1, prix_unitaire: 0 }] as LigneItem[],
    notes_client: '',
    montant_paye: 0,
  };
}

export default function DocumentFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { session, profile, bloqueEcriture, rafraichirProfil } = useAuth();
  const { entreprise } = useEntreprise();
  const [clients, setClients] = useState<Client[]>([]);
  const [catalogue, setCatalogue] = useState<ArticleCatalogue[]>([]);
  const [catalogueOuvert, setCatalogueOuvert] = useState(false);
  const [rechercheCatalogue, setRechercheCatalogue] = useState('');
  const [type, setType] = useState<Document['type_document']>('Devis');
  const [form, setForm] = useState(nouveauDoc('Devis'));
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState('');
  const [charge, setCharge] = useState(!id);
  const [numeroDocument, setNumeroDocument] = useState<string | null>(null);
  const [montantPayeOriginal, setMontantPayeOriginal] = useState<number>(0);

  const estBusiness = profile?.plan_abonnement === 'Business';

  useEffect(() => {
    if (!session?.user) return;
    supabase
      .from('clients')
      .select('*')
      .eq('user_id', session.user.id)
      .order('nom_client')
      .then(({ data }) => setClients(data || []));

    if (estBusiness) {
      supabase
        .from('catalogue_articles')
        .select('*')
        .eq('user_id', session.user.id)
        .order('designation')
        .then(({ data }) => setCatalogue((data as ArticleCatalogue[]) || []));
    }
  }, [session?.user?.id, estBusiness]);

  useEffect(() => {
    if (!id || !session?.user) return;
    (async () => {
      const { data } = await supabase
        .from('documents')
        .select('*')
        .eq('id', id)
        .eq('user_id', session.user.id)
        .maybeSingle();
      if (!data) {
        setErreur('Document introuvable.');
      } else {
        setType(data.type_document);
        setNumeroDocument(data.numero_document || null);
        setMontantPayeOriginal(Number(data.montant_paye) || 0);
        setForm({
          type_document: data.type_document,
          modele_pdf: data.modele_pdf,
          statut: data.statut,
          date_emission: data.date_emission,
          date_echeance: data.date_echeance || '',
          client_id: data.client_id || '',
          lignes_items: (data.lignes_items as LigneItem[]).length
            ? (data.lignes_items as LigneItem[])
            : [{ designation: '', quantite: 1, prix_unitaire: 0 }],
          notes_client: data.notes_client || '',
          montant_paye: Number(data.montant_paye),
        });
      }
      setCharge(true);
    })();
  }, [id, session?.user]);

  const lignes = form.lignes_items;
  const sousTotal = calculerLignes(lignes);
  const tva = entreprise?.tva_active ? Math.round(sousTotal * 0.18) : 0;
  const total = sousTotal + tva;
  const estRectification = !!id && form.statut !== 'Brouillon' && form.statut !== 'Annule';
  const verrouille = bloqueEcriture || (!!id && form.statut === 'Annule');

  function ajouterDepuisCatalogue(art: ArticleCatalogue) {
    const nouvelleLigne: LigneItem = {
      designation: art.unite ? `${art.designation} (${art.unite})` : art.designation,
      quantite: 1,
      prix_unitaire: Math.round(Number(art.prix_unitaire)),
    };
    setForm((f) => {
      const idxVide = f.lignes_items.findIndex((l) => !l.designation.trim() && Number(l.prix_unitaire) === 0);
      if (idxVide >= 0) {
        const maj = f.lignes_items.map((l, i) => (i === idxVide ? nouvelleLigne : l));
        return { ...f, lignes_items: maj };
      }
      return { ...f, lignes_items: [...f.lignes_items, nouvelleLigne] };
    });
    setCatalogueOuvert(false);
    setRechercheCatalogue('');
  }

  function setLigne(index: number, champ: keyof LigneItem, valeur: string | number) {
    setForm((f) => {
      const nouvelles = f.lignes_items.map((l, i) => (i === index ? { ...l, [champ]: valeur } : l));
      return { ...f, lignes_items: nouvelles };
    });
  }

  async function enregistrer(e: FormEvent, valider = false) {
    e.preventDefault();
    if (!session?.user) return;
    setErreur('');
    const lignesPropres = lignes.filter((l) => l.designation.trim());
    if (lignesPropres.length === 0) {
      setErreur('Ajoutez au moins une ligne avec une désignation.');
      return;
    }
    if (!form.client_id) {
      setErreur('Sélectionnez un client.');
      return;
    }
    setOccupe(true);

    // Cas 1 : Rectification d'un document déjà validé (conserve numéro, lien public et quota)
    if (estRectification && id) {
      const nouveauMontantPaye =
        type === 'Recu' ? total : Math.min(montantPayeOriginal, total);

      const { error: errRpc } = await supabase.rpc('rectifier_document_utilisateur', {
        p_document_id: id,
        p_client_id: form.client_id,
        p_date_emission: form.date_emission,
        p_date_echeance: form.date_echeance || null,
        p_modele_pdf: form.modele_pdf,
        p_lignes_items: lignesPropres,
        p_sous_total_ht: sousTotal,
        p_montant_tva: tva,
        p_montant_total: total,
        p_montant_paye: nouveauMontantPaye,
        p_notes_client: form.notes_client,
      });

      if (!errRpc) {
        setOccupe(false);
        navigate(`/documents/${id}`);
        return;
      }

      if (
        errRpc.code === 'PGRST202' ||
        errRpc.message.includes('rectifier_document_utilisateur')
      ) {
        const { data: majData, error: errUpd } = await supabase
          .from('documents')
          .update({
            client_id: form.client_id,
            date_emission: form.date_emission,
            date_echeance: form.date_echeance || null,
            modele_pdf: form.modele_pdf,
            lignes_items: lignesPropres,
            sous_total_ht: sousTotal,
            montant_tva: tva,
            montant_total: total,
            montant_paye: nouveauMontantPaye,
            notes_client: form.notes_client,
          })
          .eq('id', id)
          .eq('user_id', session.user.id)
          .select('id');

        setOccupe(false);
        if (!errUpd && majData && majData.length > 0) {
          navigate(`/documents/${id}`);
          return;
        }
        if (errUpd?.message.includes('verrouillé')) {
          setErreur(
            'Modification bloquée en base : exécutez le Bloc 2 SQL dans Supabase pour autoriser la rectification.',
          );
        } else if (errUpd) {
          setErreur(`Échec de la rectification (${errUpd.message}).`);
        } else {
          setErreur('Rectification refusée par la base (0 ligne modifiée).');
        }
        return;
      }

      setOccupe(false);
      setErreur(errRpc.message || 'Échec de la rectification.');
      return;
    }

    const lignesSanitizees = lignesPropres.map((l) => ({
      designation: l.designation.trim(),
      quantite: Number.isFinite(Number(l.quantite)) && Number(l.quantite) > 0 ? Number(l.quantite) : 1,
      prix_unitaire:
        Number.isFinite(Number(l.prix_unitaire)) && Number(l.prix_unitaire) >= 0
          ? Math.round(Number(l.prix_unitaire))
          : 0,
    }));
    const sousTotalNet = Math.round(calculerLignes(lignesSanitizees));
    const tvaNet = entreprise?.tva_active ? Math.round(sousTotalNet * 0.18) : 0;
    const totalNet = sousTotalNet + tvaNet;

    const payload = {
      type_document: type,
      modele_pdf: form.modele_pdf,
      statut: valider ? (type === 'Recu' ? 'Paye' : 'Envoye') : 'Brouillon',
      date_emission: form.date_emission,
      date_echeance: form.date_echeance || null,
      client_id: form.client_id,
      lignes_items: lignesSanitizees,
      sous_total_ht: sousTotalNet,
      montant_tva: tvaNet,
      montant_total: totalNet,
      montant_paye: valider && type === 'Recu' ? totalNet : Math.max(0, Math.round(Number(form.montant_paye) || 0)),
      notes_client: form.notes_client,
    };

    let res;
    if (id) {
      res = await supabase.from('documents').update(payload).eq('id', id).eq('user_id', session.user.id).select().single();
    } else {
      for (let essai = 0; essai < 5; essai++) {
        res = await supabase
          .from('documents')
          .insert({ ...payload, user_id: session.user.id, code_public: genererCodePublic() })
          .select()
          .single();
        if (!res.error || res.error.code !== '23505') break;
      }
    }
    setOccupe(false);
    if (!res || res.error) {
      const msg = res?.error?.message || '';
      const code = res?.error?.code ? ` [${res.error.code}]` : '';
      const details = res?.error?.details ? ` (${res.error.details})` : '';
      if (msg.includes('Limite de 5')) {
        setErreur('Limite de 5 documents gratuits à vie atteinte. Passez au plan Pro.');
      } else if (msg.includes('verrouillé')) {
        setErreur('Ce document est validé et verrouillé : exécutez la mise à jour SQL de rectification dans Supabase.');
      } else {
        setErreur(
          msg
            ? `Échec de l'enregistrement : ${msg}${code}${details}`
            : "Échec de l'enregistrement. Vérifiez les champs et réessayez.",
        );
      }
      return;
    }
    if (valider) {
      await rafraichirProfil();
    }
    navigate(`/documents/${res.data.id}`);
  }

  if (!charge) return <p className="p-6 text-center text-sm text-slate-500">Chargement…</p>;

  return (
    <div className="mx-auto max-w-2xl px-4 pb-24 pt-6">
      <BandeauAbonnement />

      <h1 className="mb-4 text-xl font-bold text-nuit">
        {estRectification
          ? `Rectifier ${numeroDocument || 'le document'}`
          : id
            ? 'Modifier le document'
            : 'Nouveau document'}
      </h1>

      {estRectification && (
        <p className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-ambre">
          Mode rectification : vos corrections mettent à jour ce document (n°{' '}
          <span className="font-bold text-nuit">{numeroDocument || '—'}</span>) sans changer son
          numéro ni son lien de partage, et sans consommer un nouveau document de votre forfait.
        </p>
      )}

      {!verrouille && !estRectification && (
        <div className="mb-6 grid grid-cols-3 gap-1 rounded-xl border border-bordure p-1">
          {(['Devis', 'Facture', 'Recu'] as const).map((t) => (
            <button
              key={t}
              type="button"
              disabled={!!id}
              onClick={() => {
                setType(t);
                setForm((f) => ({ ...f, type_document: t }));
              }}
              className={`rounded-lg py-2 text-sm font-semibold transition-colors disabled:opacity-60 ${
                type === t ? 'bg-nuit text-white' : 'text-slate-500'
              }`}
            >
              {t === 'Recu' ? 'Reçu' : t}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={(e) => enregistrer(e)} className="space-y-5">
        <div className="card space-y-4">
          <div>
            <label className="label" htmlFor="d-client">Client *</label>
            <select
              id="d-client"
              className="input"
              value={form.client_id}
              disabled={verrouille}
              onChange={(e) => setForm((f) => ({ ...f, client_id: e.target.value }))}
              required
            >
              <option value="">— Choisir un client —</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom_client} (+{c.tel_whatsapp})
                </option>
              ))}
            </select>
            {clients.length === 0 && (
              <p className="mt-1 text-xs text-slate-500">
                Vous n’avez pas encore de client. Allez dans l’onglet « Clients » pour en ajouter un.
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="d-emission">Date d’émission</label>
              <input
                id="d-emission"
                className="input"
                type="date"
                value={form.date_emission}
                disabled={verrouille}
                onChange={(e) => setForm((f) => ({ ...f, date_emission: e.target.value }))}
              />
            </div>
            <div>
              <label className="label" htmlFor="d-echeance">Échéance (optionnel)</label>
              <input
                id="d-echeance"
                className="input"
                type="date"
                value={form.date_echeance}
                disabled={verrouille}
                onChange={(e) => setForm((f) => ({ ...f, date_echeance: e.target.value }))}
              />
            </div>
          </div>
        </div>

        <div className="card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-sm font-medium text-nuit">Articles / Prestations</label>
            {!verrouille && estBusiness && (
              <button
                type="button"
                onClick={() => setCatalogueOuvert(true)}
                className="rounded-lg border border-cobalt/30 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-cobalt transition-colors hover:bg-emerald-100"
              >
                + Depuis le catalogue
              </button>
            )}
          </div>
          {lignes.map((l, i) => (
            <div key={i} className="grid grid-cols-[1fr_5rem_6rem_auto] items-center gap-2">
              <input
                className="input"
                placeholder="Désignation"
                value={l.designation}
                disabled={verrouille}
                onChange={(e) => setLigne(i, 'designation', e.target.value)}
              />
              <input
                className="input px-2 text-center"
                type="number"
                min={1}
                value={l.quantite}
                disabled={verrouille}
                onChange={(e) => setLigne(i, 'quantite', Number(e.target.value))}
                aria-label="Quantité"
              />
              <input
                className="input px-2 text-right"
                type="number"
                min={0}
                value={l.prix_unitaire}
                disabled={verrouille}
                onChange={(e) => setLigne(i, 'prix_unitaire', Number(e.target.value))}
                aria-label="Prix unitaire (FCFA)"
              />
              {!verrouille && lignes.length > 1 && (
                <button
                  type="button"
                  className="p-2 text-red-500 hover:text-red-700"
                  onClick={() => setForm((f) => ({ ...f, lignes_items: f.lignes_items.filter((_, j) => j !== i) }))}
                  aria-label="Supprimer la ligne"
                >
                  ✕
                </button>
              )}
            </div>
          ))}
          {!verrouille && (
            <button
              type="button"
              className="text-sm font-semibold text-cobalt hover:underline"
              onClick={() => setForm((f) => ({ ...f, lignes_items: [...f.lignes_items, { designation: '', quantite: 1, prix_unitaire: 0 }] }))}
            >
              + Ajouter une ligne
            </button>
          )}

          <div className="mt-3 space-y-1 border-t border-bordure pt-3 text-sm">
            <div className="flex justify-between text-slate-500">
              <span>Sous-total HT</span>
              <span>{formaterFcfa(sousTotal)}</span>
            </div>
            {entreprise?.tva_active && (
              <div className="flex justify-between text-slate-500">
                <span>TVA 18 %</span>
                <span>{formaterFcfa(tva)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-bold text-nuit">
              <span>Total</span>
              <span className={total > 0 ? 'text-ambre' : ''}>{formaterFcfa(total)}</span>
            </div>
          </div>
        </div>

        <div className="card space-y-4">
          <div>
            <label className="label">Modèle du PDF</label>
            <div className="grid grid-cols-2 gap-2">
              {MODELES.map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={verrouille}
                  onClick={() => setForm((f) => ({ ...f, modele_pdf: m }))}
                  className={`rounded-xl border px-3 py-2 text-sm font-medium transition-colors disabled:opacity-60 ${
                    form.modele_pdf === m ? 'border-cobalt bg-emerald-50 text-cobalt' : 'border-bordure text-slate-600'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="label" htmlFor="d-notes">Notes pour le client (optionnel)</label>
            <textarea
              id="d-notes"
              className="input min-h-20"
              value={form.notes_client}
              disabled={verrouille}
              onChange={(e) => setForm((f) => ({ ...f, notes_client: e.target.value }))}
              placeholder="Ex. Merci de votre confiance. Validité : 15 jours."
            />
          </div>
        </div>

        {erreur && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{erreur}</p>}

        {verrouille ? (
          <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
            {bloqueEcriture
              ? 'Votre compte est en lecture seule : la création et la modification de documents sont temporairement bloquées.'
              : 'Ce document est annulé et ne peut plus être modifié.'}
          </p>
        ) : estRectification ? (
          <div className="space-y-3">
            <button type="submit" className="btn-primary" disabled={occupe}>
              {occupe ? 'Enregistrement…' : 'Enregistrer les modifications'}
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={occupe}
              onClick={() => navigate(`/documents/${id}`)}
            >
              Annuler
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <button type="submit" className="btn-secondary" disabled={occupe}>
              {occupe ? 'Enregistrement…' : 'Enregistrer en brouillon'}
            </button>
            <button type="button" className="btn-primary" disabled={occupe} onClick={(e) => enregistrer(e, true)}>
              {occupe ? 'Un instant…' : 'Valider et numéroter'}
            </button>
          </div>
        )}
      </form>

      {catalogueOuvert && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-nuit/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCatalogueOuvert(false);
          }}
        >
          <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold text-nuit">Ajouter depuis le catalogue</h2>
              <button
                type="button"
                onClick={() => setCatalogueOuvert(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-nuit"
                aria-label="Fermer"
              >
                ✕
              </button>
            </div>
            <input
              className="input mb-3"
              placeholder="Rechercher un article…"
              value={rechercheCatalogue}
              onChange={(e) => setRechercheCatalogue(e.target.value)}
            />
            {catalogue.filter((a) => a.designation.toLowerCase().includes(rechercheCatalogue.toLowerCase())).length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">
                Aucun article disponible dans votre catalogue.
              </p>
            ) : (
              <ul className="divide-y divide-bordure">
                {catalogue
                  .filter((a) => a.designation.toLowerCase().includes(rechercheCatalogue.toLowerCase()))
                  .map((a) => (
                    <li key={a.id}>
                      <button
                        type="button"
                        onClick={() => ajouterDepuisCatalogue(a)}
                        className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-slate-50"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-nuit">{a.designation}</p>
                          {a.unite && <p className="text-xs text-slate-500">Unité : {a.unite}</p>}
                        </div>
                        <span className="shrink-0 text-sm font-bold text-cobalt">
                          {formaterFcfa(a.prix_unitaire)}
                        </span>
                      </button>
                    </li>
                  ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
