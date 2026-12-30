import { useState, type FormEvent } from 'react';
import { estNumeroValide, normaliserNumero, JOTALI_SUPPORT_WHATSAPP } from '../../lib/supabase';
import { inscrire, connecter } from './AuthContext';

export default function AuthPage() {
  const [mode, setMode] = useState<'connexion' | 'inscription'>('connexion');
  const [numero, setNumero] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [erreur, setErreur] = useState('');
  const [occupe, setOccupe] = useState(false);

  function lienMdpOublie() {
    const message = encodeURIComponent(
      'Bonjour JOTALI, j’ai oublié mon mot de passe pour le numéro ' + (numero || '[votre numéro]') + '.',
    );
    window.open(`https://wa.me/${JOTALI_SUPPORT_WHATSAPP}?text=${message}`, '_blank');
  }

  async function soumettre(e: FormEvent) {
    e.preventDefault();
    setErreur('');
    if (!estNumeroValide(numero)) {
      setErreur('Entrez un numéro WhatsApp sénégalais valide (ex. 771234567).');
      return;
    }
    if (motDePasse.length < 6) {
      setErreur('Le mot de passe doit contenir au moins 6 caractères.');
      return;
    }
    setOccupe(true);
    const normalise = normaliserNumero(numero);
    const res = mode === 'inscription' ? await inscrire(normalise, motDePasse) : await connecter(normalise, motDePasse);
    setOccupe(false);
    if (res.erreur) setErreur(res.erreur);
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5">
      <div className="mb-8 text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-nuit text-2xl font-bold text-white">
          J
        </div>
        <h1 className="text-2xl font-extrabold tracking-wider text-nuit">JOTALI</h1>
        <p className="mt-1 text-sm text-slate-500">Vos devis, factures et reçus sur WhatsApp en 30 secondes.</p>
      </div>

      <div className="mb-6 grid grid-cols-2 rounded-xl border border-bordure p-1">
        {(['connexion', 'inscription'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setMode(m);
              setErreur('');
            }}
            className={`rounded-lg py-2 text-sm font-semibold transition-colors ${
              mode === m ? 'bg-nuit text-white' : 'text-slate-500'
            }`}
          >
            {m === 'connexion' ? 'Connexion' : 'Inscription'}
          </button>
        ))}
      </div>

      <form onSubmit={soumettre} className="space-y-4">
        <div>
          <label className="label" htmlFor="numero">Numéro WhatsApp</label>
          <div className="flex items-center gap-2">
            <span className="rounded-xl border border-bordure bg-slate-50 px-3 py-3 text-sm font-medium text-slate-500">
              🇸🇳 +221
            </span>
            <input
              id="numero"
              className="input"
              type="tel"
              inputMode="numeric"
              placeholder="77 123 45 67"
              value={numero}
              onChange={(e) => setNumero(e.target.value)}
              autoComplete="tel"
            />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="mdp">Mot de passe</label>
          <input
            id="mdp"
            className="input"
            type="password"
            value={motDePasse}
            onChange={(e) => setMotDePasse(e.target.value)}
            autoComplete={mode === 'connexion' ? 'current-password' : 'new-password'}
          />
        </div>

        {erreur && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{erreur}</p>}

        <button type="submit" className="btn-primary" disabled={occupe}>
          {occupe ? 'Un instant…' : mode === 'connexion' ? 'Se connecter' : 'Créer mon compte'}
        </button>
      </form>

      <button type="button" onClick={lienMdpOublie} className="mt-4 text-center text-sm text-cobalt hover:underline">
        Mot de passe oublié ?
      </button>

      <p className="mt-8 text-center text-xs text-slate-400">
        En continuant, vous acceptez nos conditions d’utilisation.
      </p>
    </div>
  );
}
