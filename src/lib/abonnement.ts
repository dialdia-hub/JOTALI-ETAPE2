import type { PeriodiciteAbonnement, PlanPayant, Profile } from './types';

export const TARIFS_FCFA: Record<PlanPayant, Record<PeriodiciteAbonnement, number>> = {
  Pro: {
    Mensuel: 5000,
    Annuel: 50000,
  },
  Business: {
    Mensuel: 10000,
    Annuel: 100000,
  },
};

export function aujourdhuiIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function ajouterJoursIso(dateBaseIso: string, jours: number): string {
  const d = new Date(dateBaseIso + 'T00:00:00');
  d.setDate(d.getDate() + jours);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function joursRestantsAbonnement(profile: Profile | null): number | null {
  if (!profile || profile.plan_abonnement === 'Gratuit' || !profile.date_fin_abonnement) {
    return null;
  }
  const dateIso = profile.date_fin_abonnement.slice(0, 10);
  const fin = new Date(dateIso + 'T00:00:00');
  const today = new Date(aujourdhuiIso() + 'T00:00:00');
  if (Number.isNaN(fin.getTime())) return null;
  return Math.floor((fin.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function estExpire(profile: Profile | null): boolean {
  const restants = joursRestantsAbonnement(profile);
  return restants !== null && restants < 0;
}

export function estLectureSeule(profile: Profile | null): boolean {
  if (!profile) return false;
  if (profile.statut_compte === 'Lecture_Seule') return true;
  if (profile.plan_abonnement !== 'Gratuit' && estExpire(profile)) return true;
  return false;
}

export function estSuspendu(profile: Profile | null): boolean {
  return profile?.statut_compte === 'Suspendu';
}

export function estBloqueEcriture(profile: Profile | null): boolean {
  return estLectureSeule(profile) || estSuspendu(profile);
}

export function expireBientot(profile: Profile | null, seuilJours = 3): boolean {
  const restants = joursRestantsAbonnement(profile);
  return restants !== null && restants >= 0 && restants <= seuilJours;
}

export function libelleStatutDemande(statut: string): string {
  switch (statut) {
    case 'En_attente':
      return 'En attente';
    case 'Validee':
      return 'Validée';
    case 'Refusee':
      return 'Refusée';
    case 'Annulee':
      return 'Annulée';
    default:
      return statut;
  }
}

export function classesStatutDemande(statut: string): string {
  switch (statut) {
    case 'En_attente':
      return 'bg-amber-50 text-ambre border border-amber-200';
    case 'Validee':
      return 'bg-green-50 text-green-700 border border-green-200';
    case 'Refusee':
      return 'bg-red-50 text-red-600 border border-red-200';
    case 'Annulee':
      return 'bg-slate-100 text-slate-600 border border-bordure';
    default:
      return 'bg-slate-100 text-slate-600';
  }
}
