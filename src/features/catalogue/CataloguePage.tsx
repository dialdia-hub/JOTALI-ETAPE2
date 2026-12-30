import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import { formaterFcfa } from '../../lib/format';
import type { ArticleCatalogue } from '../../lib/types';
import BandeauAbonnement from '../abonnement/BandeauAbonnement';
import BadgePlanBusiness from '../abonnement/BadgePlanBusiness';

export default function CataloguePage() {
  const { session, profile, bloqueEcriture } = useAuth();
  const [articles, setArticles] = useState<ArticleCatalogue[]>([]);
  const [recherche, setRecherche] = useState('');
  const [chargement, setChargement] = useState(true);
  const [formOuvert, setFormOuvert] = useState(false);
  const [editionId, setEditionId] = useState<string | null>(null);
  const [designation, setDesignation] = useState('');
  const [prixUnitaire, setPrixUnitaire] = useState('');
  const [unite, setUnite] = useState('unité');
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState('');

  const estBusiness = profile?.plan_abonnement === 'Business';

  const charger = useCallback(async () => {
    if (!session?.user) return;
    const { data } = await supabase
      .from('catalogue_articles')
      .select('*')
      .eq('user_id', session.user.id)
      .order('designation', { ascending: true });
    setArticles((data as ArticleCatalogue[]) || []);
    setChargement(false);
  }, [session?.user?.id]);

  useEffect(() => {
    charger();
  }, [charger]);

  function ouvrirCreation() {
    setEditionId(null);
    setDesignation('');
    setPrixUnitaire('');
    setUnite('unité');
    setErreur('');
    setFormOuvert(true);
  }

  function ouvrirEdition(art: ArticleCatalogue) {
    setEditionId(art.id);
    setDesignation(art.designation);
    setPrixUnitaire(String(Math.round(Number(art.prix_unitaire))));
    setUnite(art.unite || '');
    setErreur('');
    setFormOuvert(true);
  }

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (!session?.user || !estBusiness || bloqueEcriture) return;
    setErreur('');
    const prix = Math.round(Number(prixUnitaire));
    if (!designation.trim() || !Number.isFinite(prix) || prix < 0) {
      setErreur('Désignation obligatoire et prix unitaire valide.');
      return;
    }

    setOccupe(true);
    let error;
    if (editionId) {
      ({ error } = await supabase
        .from('catalogue_articles')
        .update({
          designation: designation.trim(),
          prix_unitaire: prix,
          unite: unite.trim() || null,
        })
        .eq('id', editionId)
        .eq('user_id', session.user.id));
    } else {
      ({ error } = await supabase.from('catalogue_articles').insert({
        user_id: session.user.id,
        designation: designation.trim(),
        prix_unitaire: prix,
        unite: unite.trim() || null,
      }));
    }
    setOccupe(false);
    if (error) {
      setErreur("Impossible d'enregistrer cet article. Réessayez.");
      return;
    }
    setFormOuvert(false);
    setEditionId(null);
    setDesignation('');
    setPrixUnitaire('');
    setUnite('unité');
    await charger();
  }

  async function supprimer(id: string) {
    if (!session?.user || !estBusiness || bloqueEcriture) return;
    const { error } = await supabase
      .from('catalogue_articles')
      .delete()
      .eq('id', id)
      .eq('user_id', session.user.id);
    if (!error) setArticles((prev) => prev.filter((a) => a.id !== id));
  }

  const filtres = articles.filter((a) =>
    a.designation.toLowerCase().includes(recherche.toLowerCase()),
  );

  return (
    <div className="mx-auto max-w-2xl px-4 pb-24 pt-6">
      <BandeauAbonnement />

      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-nuit">Catalogue d’articles</h1>
            {!estBusiness && <BadgePlanBusiness compact />}
          </div>
          <p className="mt-0.5 text-sm text-slate-500">
            Vos articles et prestations fréquents, insérables en 1 clic dans vos devis et factures.
          </p>
        </div>
        {estBusiness && !bloqueEcriture && (
          <button
            type="button"
            onClick={() => (formOuvert ? setFormOuvert(false) : ouvrirCreation())}
            className="shrink-0 rounded-xl bg-cobalt px-4 py-2 text-sm font-semibold text-white hover:bg-cobalt-dark"
          >
            {formOuvert ? 'Fermer' : '+ Ajouter'}
          </button>
        )}
      </div>

      {!estBusiness ? (
        <div className="card border-amber-200 bg-amber-50/40 text-center space-y-3 py-8">
          <BadgePlanBusiness />
          <h2 className="text-lg font-bold text-nuit">Gagnez du temps avec votre catalogue</h2>
          <p className="mx-auto max-w-md text-sm text-slate-600">
            Enregistrez vos prestations, tarifs FCFA et unités une seule fois, puis remplissez vos devis et factures en un clic.
          </p>
          <Link to="/abonnement" className="btn-primary mx-auto inline-block max-w-xs">
            Passer au plan Business
          </Link>
        </div>
      ) : (
        <>
          {formOuvert && !bloqueEcriture && (
            <form onSubmit={enregistrer} className="card mb-5 space-y-4">
              <h2 className="text-sm font-bold text-nuit">
                {editionId ? 'Modifier l’article' : 'Nouvel article / prestation'}
              </h2>
              <div>
                <label className="label" htmlFor="cat-des">Désignation *</label>
                <input
                  id="cat-des"
                  className="input"
                  placeholder="Ex. Conception site vitrine"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label" htmlFor="cat-prix">Prix unitaire (FCFA) *</label>
                  <input
                    id="cat-prix"
                    className="input"
                    type="number"
                    min={0}
                    step={1}
                    placeholder="50000"
                    value={prixUnitaire}
                    onChange={(e) => setPrixUnitaire(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="label" htmlFor="cat-unite">Unité</label>
                  <input
                    id="cat-unite"
                    className="input"
                    placeholder="unité, jour, forfait…"
                    value={unite}
                    onChange={(e) => setUnite(e.target.value)}
                  />
                </div>
              </div>
              {erreur && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{erreur}</p>}
              <div className="flex gap-2">
                <button type="button" className="btn-secondary flex-1" onClick={() => setFormOuvert(false)}>
                  Annuler
                </button>
                <button type="submit" className="btn-primary flex-[1.5]" disabled={occupe}>
                  {occupe ? 'Enregistrement…' : editionId ? 'Mettre à jour' : 'Ajouter au catalogue'}
                </button>
              </div>
            </form>
          )}

          <input
            className="input mb-4"
            placeholder="Rechercher un article…"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
          />

          {chargement ? (
            <p className="text-center text-sm text-slate-500">Chargement…</p>
          ) : filtres.length === 0 ? (
            <div className="card text-center text-sm text-slate-500">
              {articles.length === 0
                ? 'Votre catalogue est vide. Ajoutez votre premier article ou prestation.'
                : 'Aucun article trouvé.'}
            </div>
          ) : (
            <ul className="space-y-2.5">
              {filtres.map((a) => (
                <li key={a.id} className="card flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-nuit">{a.designation}</p>
                    <p className="text-xs text-slate-500">
                      <span className="font-bold text-cobalt">{formaterFcfa(a.prix_unitaire)}</span>
                      {a.unite ? ` / ${a.unite}` : ''}
                    </p>
                  </div>
                  {!bloqueEcriture && (
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => ouvrirEdition(a)}
                        className="rounded-lg border border-bordure px-3 py-1.5 text-xs font-semibold text-nuit hover:bg-slate-50"
                      >
                        Modifier
                      </button>
                      <button
                        type="button"
                        onClick={() => supprimer(a.id)}
                        className="rounded-lg border border-bordure p-1.5 text-red-600 hover:bg-red-50"
                        aria-label={`Supprimer ${a.designation}`}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                          <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                        </svg>
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
