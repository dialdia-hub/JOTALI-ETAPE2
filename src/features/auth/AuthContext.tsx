import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { estBloqueEcriture, estLectureSeule } from '../../lib/abonnement';
import type { Profile } from '../../lib/types';

interface AuthContext {
  session: Session | null;
  profile: Profile | null;
  chargement: boolean;
  lectureSeule: boolean;
  bloqueEcriture: boolean;
  rafraichirProfil: () => Promise<void>;
}

const AuthContexte = createContext<AuthContext>({
  session: null,
  profile: null,
  chargement: true,
  lectureSeule: false,
  bloqueEcriture: false,
  rafraichirProfil: async () => {},
});

export function useAuth() {
  return useContext(AuthContexte);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [chargement, setChargement] = useState(true);

  const rafraichirProfil = useCallback(async (userId?: string) => {
    const id = userId || session?.user?.id;
    if (!id) return;
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    setProfile((data as Profile | null) ?? null);
    setChargement(false);
  }, [session?.user?.id]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (!data.session) setChargement(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nouvelleSession) => {
      setSession(nouvelleSession);
      if (!nouvelleSession) {
        setProfile(null);
        setChargement(false);
      }
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session?.user?.id) return;
    rafraichirProfil(session.user.id);
  }, [session?.user?.id, rafraichirProfil]);

  const lectureSeule = estLectureSeule(profile);
  const bloqueEcriture = estBloqueEcriture(profile);

  return (
    <AuthContexte.Provider
      value={{ session, profile, chargement, lectureSeule, bloqueEcriture, rafraichirProfil }}
    >
      {children}
    </AuthContexte.Provider>
  );
}

export async function inscrire(numero: string, motDePasse: string): Promise<{ erreur?: string }> {
  const email = `${numero}@jotali.local`;
  const { data, error } = await supabase.auth.signUp({ email, password: motDePasse });
  if (error) return { erreur: traduireErreur(error.message) };
  const user = data.user;
  if (user) {
    const { error: errProfil } = await supabase.from('profiles').insert({ id: user.id, whatsapp: numero });
    if (errProfil) return { erreur: traduireErreur(errProfil.message) };
    await supabase.from('entreprises').insert({ user_id: user.id });
  }
  return {};
}

export async function connecter(numero: string, motDePasse: string): Promise<{ erreur?: string }> {
  const { error } = await supabase.auth.signInWithPassword({
    email: `${numero}@jotali.local`,
    password: motDePasse,
  });
  if (error) return { erreur: traduireErreur(error.message) };
  return {};
}

export async function deconnecter() {
  await supabase.auth.signOut();
}

function traduireErreur(message: string): string {
  if (message.includes('already registered') || message.includes('already exists')) {
    return 'Ce numéro est déjà inscrit. Connectez-vous.';
  }
  if (message.includes('Invalid login credentials')) {
    return 'Numéro ou mot de passe incorrect.';
  }
  if (message.includes('Password')) {
    return 'Le mot de passe doit contenir au moins 6 caractères.';
  }
  return 'Une erreur est survenue. Vérifiez votre connexion et réessayez.';
}
