import { useEffect, useState, type FormEvent } from 'react';
import { supabase, normaliserNumero } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import type { Client } from '../../lib/types';
import BandeauAbonnement from '../abonnement/BandeauAbonnement';

export default function ClientsPage() {
  const { session, bloqueEcriture } = useAuth();
  const [clients, setClients] = useState<Client[]>([]);
  const [chargement, setChargement] = useState(true);
  const [recherche, setRecherche] = useState('');
  const [ajoutOuvert, setAjoutOuvert] = useState(false);
  const [nom, setNom] = useState('');
  const [tel, setTel] = useState('');
  const [ville, setVille] = useState('');
  const [erreur, setErreur] = useState('');
  const [succes, setSucces] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [clientASupprimer, setClientASupprimer] = useState<Client | null>(null);
  const [suppressionId, setSuppressionId] = useState<string | null>(null);

  useEffect(() => {
    if (!session?.user) return;
    (async () => {
      const { data } = await supabase
        .from('clients')
        .select('*')
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: false });
      setClients(data || []);
      setChargement(false);
    })();
  }, [session?.user?.id]);

  async function ajouter(e: FormEvent) {
    e.preventDefault();
    if (!session?.user) return;
    setErreur('');
    const normalise = normaliserNumero(tel);
    if (!nom.trim() || !/^221[0-9]{9}$/.test(normalise)) {
      setErreur('Nom obligatoire et numéro WhatsApp valide (ex. 771234567).');
      return;
    }
    setOccupe(true);
    const { data, error } = await supabase
      .from('clients')
      .insert({ user_id: session.user.id, nom_client: nom.trim(), tel_whatsapp: normalise, adresse_ville: ville.trim() })
      .select()
      .single();
    setOccupe(false);
    if (error) {
      setErreur("Échec de l'ajout. Réessayez.");
      return;
    }
    setClients((c) => [data, ...c]);
    setNom('');
    setTel('');
    setVille('');
    setAjoutOuvert(false);
  }

  async function confirmerSuppression() {
    if (!clientASupprimer || !session?.user) return;
    const cible = clientASupprimer;
    setErreur('');
    setSucces('');
    setSuppressionId(cible.id);

    let supprime = false;

    const { error: errRpc } = await supabase.rpc('supprimer_client_utilisateur', {
      p_client_id: cible.id,
    });

    if (!errRpc) {
      supprime = true;
    } else if (
      errRpc.code === 'PGRST202' ||
      errRpc.message.includes('supprimer_client_utilisateur')
    ) {
      const { data, error } = await supabase
        .from('clients')
        .delete()
        .eq('id', cible.id)
        .eq('user_id', session.user.id)
        .select('id');

      if (error) {
        setSuppressionId(null);
        if (error.message.includes('verrouillé')) {
          setErreur(
            "Suppression bloquée par Supabase (client lié à un document validé). Exécutez le fichier SQL supabase/migrations/20270101_fix_suppression_clients_documents_quota.sql dans le SQL Editor.",
          );
        } else if (error.code === '23503') {
          setErreur('Ce client est encore lié à des enregistrements existants et ne peut pas être supprimé.');
        } else {
          setErreur(`Échec de la suppression du client (${error.message}).`);
        }
        setClientASupprimer(null);
        return;
      }

      if (data && data.length > 0) {
        supprime = true;
      }
    } else {
      setSuppressionId(null);
      setErreur(errRpc.message || 'Échec de la suppression du client.');
      setClientASupprimer(null);
      return;
    }

    setSuppressionId(null);

    if (!supprime) {
      setErreur(
        'Suppression bloquée par Supabase : exécutez le fichier SQL supabase/migrations/20270101_fix_suppression_clients_documents_quota.sql dans le SQL Editor de Supabase.',
      );
      setClientASupprimer(null);
      return;
    }

    setClients((c) => c.filter((cl) => cl.id !== cible.id));
    setClientASupprimer(null);
    setSucces(`Client « ${cible.nom_client} » supprimé.`);
  }

  const resultats = clients.filter(
    (c) =>
      c.nom_client.toLowerCase().includes(recherche.toLowerCase()) ||
      c.tel_whatsapp.includes(recherche.replace(/\s/g, '')),
  );

  return (
    <div className="mx-auto max-w-2xl px-4 pb-24 pt-6">
      <BandeauAbonnement />

      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-bold text-nuit">Clients</h1>
        {!bloqueEcriture && (
          <button onClick={() => setAjoutOuvert(!ajoutOuvert)} className="rounded-xl bg-cobalt px-4 py-2 text-sm font-semibold text-white hover:bg-cobalt-dark">
            {ajoutOuvert ? 'Fermer' : '+ Ajouter'}
          </button>
        )}
      </div>

      {ajoutOuvert && (
        <form onSubmit={ajouter} className="card mb-6 space-y-4">
          <div>
            <label className="label" htmlFor="c-nom">Nom du client *</label>
            <input id="c-nom" className="input" value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Ex. Fatou Ndiaye" required />
          </div>
          <div>
            <label className="label" htmlFor="c-tel">WhatsApp *</label>
            <input id="c-tel" className="input" type="tel" inputMode="numeric" value={tel} onChange={(e) => setTel(e.target.value)} placeholder="77 123 45 67" required />
          </div>
          <div>
            <label className="label" htmlFor="c-ville">Adresse / Ville</label>
            <input id="c-ville" className="input" value={ville} onChange={(e) => setVille(e.target.value)} placeholder="Ex. Dakar, Sacré-Cœur" />
          </div>
          {erreur && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{erreur}</p>}
          <button type="submit" className="btn-primary" disabled={occupe}>
            {occupe ? 'Ajout…' : 'Ajouter le client'}
          </button>
        </form>
      )}

      {!ajoutOuvert && erreur && (
        <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{erreur}</p>
      )}
      {succes && (
        <p className="mb-4 rounded-xl bg-green-50 px-4 py-3 text-sm text-green-700">{succes}</p>
      )}

      <input
        className="input mb-4"
        placeholder="Rechercher un client…"
        value={recherche}
        onChange={(e) => setRecherche(e.target.value)}
      />

      {chargement ? (
        <p className="text-center text-sm text-slate-500">Chargement…</p>
      ) : resultats.length === 0 ? (
        <div className="card text-center text-sm text-slate-500">
          {clients.length === 0 ? 'Aucun client pour le moment. Ajoutez votre premier client.' : 'Aucun résultat pour cette recherche.'}
        </div>
      ) : (
        <ul className="space-y-3">
          {resultats.map((c) => (
            <li key={c.id} className="card flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-semibold text-nuit">{c.nom_client}</p>
                <p className="truncate text-sm text-slate-500">
                  +{c.tel_whatsapp}
                  {c.adresse_ville ? ` · ${c.adresse_ville}` : ''}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <a
                  href={`https://wa.me/${c.tel_whatsapp}`}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-bordure p-2 text-green-600 hover:bg-green-50"
                  aria-label={`Contacter ${c.nom_client} sur WhatsApp`}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 2a8 8 0 1 1-4.1 14.9l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 0 1 12 4zm-3 3.5c-.2 0-.5 0-.7.3-.2.3-.9.9-.9 2.1s.9 2.4 1 2.6c.1.2 1.8 2.9 4.5 3.9 2.2.9 2.7.7 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.6-.3l-2-1c-.3-.1-.5-.1-.7.1l-.9 1.1c-.2.2-.3.2-.6.1a6.5 6.5 0 0 1-3.2-2.8c-.2-.4 0-.5.2-.7l.5-.6c.1-.2.1-.4 0-.6l-.9-2.1c-.2-.5-.4-.4-.7-.4h-.1z"/></svg>
                </a>
                {!bloqueEcriture && (
                  <button
                    type="button"
                    onClick={() => {
                      setErreur('');
                      setSucces('');
                      setClientASupprimer(c);
                    }}
                    disabled={suppressionId === c.id}
                    className="rounded-lg border border-bordure p-2 text-red-600 hover:bg-red-50 disabled:opacity-50"
                    aria-label={`Supprimer ${c.nom_client}`}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {clientASupprimer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="titre-suppr-client"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <h2 id="titre-suppr-client" className="text-base font-bold text-nuit">
              Supprimer ce client ?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Voulez-vous vraiment supprimer <span className="font-semibold text-nuit">{clientASupprimer.nom_client}</span> ?
              Ses documents existants seront conservés sans fiche client rattachée.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                className="rounded-xl border border-bordure px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                onClick={() => setClientASupprimer(null)}
                disabled={Boolean(suppressionId)}
              >
                Annuler
              </button>
              <button
                type="button"
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                onClick={confirmerSuppression}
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
