import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import type { Entreprise } from '../../lib/types';

interface EntrepriseContext {
  entreprise: Entreprise | null;
  recharger: () => Promise<void>;
}

const EntrepriseContexte = createContext<EntrepriseContext>({ entreprise: null, recharger: async () => {} });

export function useEntreprise() {
  return useContext(EntrepriseContexte);
}

export function EntrepriseProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [entreprise, setEntreprise] = useState<Entreprise | null>(null);

  async function recharger() {
    if (!session?.user) return;
    const { data } = await supabase.from('entreprises').select('*').eq('user_id', session.user.id).maybeSingle();
    setEntreprise(data);
  }

  useEffect(() => {
    setEntreprise(null);
    recharger();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id]);

  return (
    <EntrepriseContexte.Provider value={{ entreprise, recharger }}>{children}</EntrepriseContexte.Provider>
  );
}
