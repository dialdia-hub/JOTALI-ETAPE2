import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import { useEntreprise } from './EntrepriseContext';
import { hexVersRgba, normaliserCouleurPdf, PALETTE_PDF } from '../../lib/format';
import type { Entreprise } from '../../lib/types';
import BandeauAbonnement from '../abonnement/BandeauAbonnement';
import BadgePlanBusiness from '../abonnement/BadgePlanBusiness';

export default function EntreprisePage() {
  const { session, profile, bloqueEcriture } = useAuth();
  const { entreprise, recharger } = useEntreprise();
  const [form, setForm] = useState<Partial<Entreprise>>({});
  const [occupe, setOccupe] = useState(false);
  const [uploadEnCours, setUploadEnCours] = useState<'logo' | 'cachet' | null>(null);
  const [message, setMessage] = useState('');
  const [erreur, setErreur] = useState('');
  const fichierLogoRef = useRef<HTMLInputElement>(null);
  const fichierCachetRef = useRef<HTMLInputElement>(null);

  const estBusiness = profile?.plan_abonnement === 'Business';

  useEffect(() => {
    if (entreprise) {
      setForm(entreprise);
    }
  }, [entreprise]);

  function champ<K extends keyof Entreprise>(nom: K, valeur: Entreprise[K]) {
    setForm((f) => ({ ...f, [nom]: valeur }));
  }

  async function uploadImage(file: File, type: 'logo' | 'cachet') {
    if (!session?.user || bloqueEcriture) return;
    if (type === 'cachet' && !estBusiness) return;

    setErreur('');
    setMessage('');
    setUploadEnCours(type);
    const extension = file.name.split('.').pop()?.toLowerCase() || 'png';
    const chemin = `${session.user.id}/${type}.${extension}`;
    const { error: errUpload } = await supabase.storage
      .from('logos')
      .upload(chemin, file, { upsert: true, contentType: file.type });
    setUploadEnCours(null);

    if (errUpload) {
      setErreur(`Échec de l'envoi du ${type}. Réessayez.`);
      return;
    }
    const { data } = supabase.storage.from('logos').getPublicUrl(chemin);
    const urlAvecCacheBust = `${data.publicUrl}?t=${Date.now()}`;
    if (type === 'logo') {
      setForm((f) => ({ ...f, logo_url: urlAvecCacheBust }));
    } else {
      setForm((f) => ({ ...f, cachet_url: urlAvecCacheBust }));
    }
  }

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (!session?.user || bloqueEcriture) return;
    setOccupe(true);
    setMessage('');
    setErreur('');
    const { id: _id, created_at: _c, user_id: _u, ...donnees } = form;
    const { error } = await supabase.from('entreprises').update(donnees).eq('user_id', session.user.id);
    setOccupe(false);
    if (error) {
      if (error.message.includes('couleur_pdf') || error.message.includes('check constraint')) {
        setErreur(
          "Cette couleur PDF n'est pas encore autorisée par la contrainte SQL de la table entreprises. Mettez à jour la contrainte couleur_pdf dans Supabase.",
        );
      } else {
        setErreur('Échec de la sauvegarde. Réessayez.');
      }
    } else {
      setMessage('Fiche entreprise enregistrée.');
      recharger();
    }
  }

  const couleurActive = normaliserCouleurPdf(form.couleur_pdf);
  const teinteDouce = hexVersRgba(couleurActive, 0.08);

  return (
    <div className="mx-auto max-w-2xl px-4 pb-24 pt-6">
      <BandeauAbonnement />

      <h1 className="mb-1 text-xl font-bold text-nuit">Fiche entreprise</h1>
      <p className="mb-6 text-sm text-slate-500">
        Ces informations apparaissent sur vos documents PDF.
      </p>

      <form onSubmit={enregistrer} className="space-y-5">
        {/* Logo */}
        <div className="card">
          <label className="label">Logo</label>
          <div className="flex items-center gap-4">
            {form.logo_url ? (
              <img src={form.logo_url} alt="Logo" className="h-16 w-16 rounded-xl border border-bordure object-contain" />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-xl border border-dashed border-bordure text-xs text-slate-400">
                Aucun
              </div>
            )}
            <div className="flex-1 space-y-2">
              <button
                type="button"
                className="btn-secondary"
                disabled={bloqueEcriture || uploadEnCours === 'logo'}
                onClick={() => fichierLogoRef.current?.click()}
              >
                {uploadEnCours === 'logo' ? 'Envoi…' : 'Choisir une image'}
              </button>
              {form.logo_url && !bloqueEcriture && (
                <button
                  type="button"
                  className="text-xs text-red-600 hover:underline"
                  onClick={() => champ('logo_url', '')}
                >
                  Retirer le logo
                </button>
              )}
              <input
                ref={fichierLogoRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) uploadImage(f, 'logo');
                }}
              />
            </div>
          </div>
        </div>

        {/* Cachet & Signature numérique (Plan Business) */}
        <div className={`card ${estBusiness ? '' : 'border-amber-200 bg-amber-50/20'}`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-bold text-nuit">Cachet & Signature numérique</p>
              <p className="text-xs text-slate-500">Affiché automatiquement en bas de vos PDF.</p>
            </div>
            {!estBusiness && <BadgePlanBusiness />}
          </div>

          {estBusiness ? (
            <div className="flex items-center gap-4">
              {form.cachet_url ? (
                <img
                  src={form.cachet_url}
                  alt="Cachet et signature"
                  className="h-16 w-24 rounded-xl border border-bordure bg-white object-contain p-1"
                />
              ) : (
                <div className="flex h-16 w-24 items-center justify-center rounded-xl border border-dashed border-bordure text-[11px] text-slate-400">
                  Aucun cachet
                </div>
              )}
              <div className="flex-1 space-y-2">
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={bloqueEcriture || uploadEnCours === 'cachet'}
                  onClick={() => fichierCachetRef.current?.click()}
                >
                  {uploadEnCours === 'cachet' ? 'Envoi…' : 'Choisir le cachet / signature'}
                </button>
                {form.cachet_url && !bloqueEcriture && (
                  <button
                    type="button"
                    className="text-xs text-red-600 hover:underline"
                    onClick={() => champ('cachet_url', '')}
                  >
                    Retirer le cachet
                  </button>
                )}
                <input
                  ref={fichierCachetRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) uploadImage(f, 'cachet');
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white px-3.5 py-3">
              <p className="text-xs text-slate-600">
                Ajoutez votre cachet officiel et votre signature sur tous vos devis, factures et reçus PDF.
              </p>
              <Link to="/abonnement" className="text-xs font-bold text-ambre hover:underline">
                Passer au plan Business →
              </Link>
            </div>
          )}
        </div>

        {/* Informations générales */}
        <div className="card space-y-4">
          <div>
            <label className="label" htmlFor="nom">Nom commercial *</label>
            <input id="nom" className="input" value={form.nom_entreprise || ''} onChange={(e) => champ('nom_entreprise', e.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="slogan">Slogan / Activité</label>
            <input id="slogan" className="input" value={form.slogan_activite || ''} onChange={(e) => champ('slogan_activite', e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="adresse">Adresse</label>
            <input id="adresse" className="input" value={form.adresse || ''} onChange={(e) => champ('adresse', e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="tel">Téléphone WhatsApp</label>
            <input id="tel" className="input" type="tel" value={form.telephone_whatsapp || ''} onChange={(e) => champ('telephone_whatsapp', e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="ninea">NINEA / RC (optionnel)</label>
            <input id="ninea" className="input" value={form.ninea_rc || ''} onChange={(e) => champ('ninea_rc', e.target.value)} />
          </div>
        </div>

        {/* Paiement & pied de page */}
        <div className="card space-y-4">
          <div>
            <label className="label" htmlFor="paiement">Informations de paiement client</label>
            <textarea
              id="paiement"
              className="input min-h-20"
              placeholder="Wave : 77 000 00 00&#10;Orange Money : 78 000 00 00"
              value={form.infos_paiement_client || ''}
              onChange={(e) => champ('infos_paiement_client', e.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="pied">Pied de page des PDF</label>
            <input id="pied" className="input" value={form.pied_de_page || ''} onChange={(e) => champ('pied_de_page', e.target.value)} />
          </div>
        </div>

        {/* TVA & Personnalisation bicolore PDF (tous plans) */}
        <div className="card space-y-4">
          <label className="flex items-center justify-between">
            <span className="text-sm font-medium text-nuit">TVA 18 %</span>
            <button
              type="button"
              role="switch"
              aria-checked={!!form.tva_active}
              onClick={() => champ('tva_active', !form.tva_active)}
              className={`relative h-6 w-11 rounded-full transition-colors ${form.tva_active ? 'bg-cobalt' : 'bg-slate-300'}`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                  form.tva_active ? 'translate-x-[22px]' : 'translate-x-0.5'
                }`}
              />
            </button>
          </label>

          <div className="border-t border-bordure pt-4">
            <div className="mb-2 flex items-center justify-between">
              <label className="text-sm font-semibold text-nuit">Couleur des documents PDF</label>
              <span className="text-[11px] font-medium text-slate-400">Accessible à tous les plans</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {PALETTE_PDF.map((c) => {
                const active = couleurActive === c.valeur;
                return (
                  <button
                    key={c.valeur}
                    type="button"
                    disabled={bloqueEcriture}
                    onClick={() => champ('couleur_pdf', c.valeur)}
                    className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all disabled:opacity-50 ${
                      active
                        ? 'border-2 bg-white shadow-sm'
                        : 'border-bordure bg-white hover:bg-slate-50'
                    }`}
                    style={active ? { borderColor: c.valeur } : undefined}
                  >
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white"
                      style={{ backgroundColor: c.valeur }}
                    >
                      {active && (
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M20 6 9 17l-5-5" />
                        </svg>
                      )}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-bold text-nuit">{c.nom}</span>
                      <span className="block text-[10px] text-slate-400">{c.valeur}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Aperçu bicolore en temps réel */}
            <div className="mt-4 overflow-hidden rounded-xl border border-bordure bg-white p-3">
              <div className="mb-2 flex items-center justify-between border-b-2 pb-2" style={{ borderColor: couleurActive }}>
                <span className="text-xs font-extrabold" style={{ color: couleurActive }}>
                  {form.nom_entreprise || 'Votre entreprise'}
                </span>
                <span className="text-xs font-extrabold uppercase tracking-wider" style={{ color: couleurActive }}>
                  FACTURE
                </span>
              </div>
              <div className="mb-2 grid grid-cols-2 gap-2">
                <div className="rounded-lg p-2 text-[10px]" style={{ backgroundColor: teinteDouce, borderLeft: `2px solid ${couleurActive}` }}>
                  <span className="font-bold uppercase" style={{ color: couleurActive }}>Client</span>
                  <span className="block text-anthracite">Teinte douce 8%</span>
                </div>
                <div className="rounded-lg p-2 text-[10px]" style={{ backgroundColor: teinteDouce, borderLeft: `2px solid ${couleurActive}` }}>
                  <span className="font-bold uppercase" style={{ color: couleurActive }}>Paiement</span>
                  <span className="block text-anthracite">Wave / OM</span>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-white" style={{ backgroundColor: couleurActive }}>
                <span>Total</span>
                <span>150 000 FCFA</span>
              </div>
            </div>
          </div>
        </div>

        {message && <p className="rounded-xl bg-green-50 px-4 py-3 text-sm text-green-700">{message}</p>}
        {erreur && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{erreur}</p>}

        <button type="submit" className="btn-primary" disabled={occupe || bloqueEcriture}>
          {bloqueEcriture ? 'Compte en lecture seule' : occupe ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </form>
    </div>
  );
}
