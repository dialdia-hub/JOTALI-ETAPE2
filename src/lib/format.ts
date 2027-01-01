import type { CouleurPdf, TonRelance } from './types';

export const PALETTE_PDF: { valeur: CouleurPdf; nom: string }[] = [
  { valeur: '#0F172A', nom: 'Bleu nuit' },
  { valeur: '#C2410C', nom: 'Terracotta' },
  { valeur: '#065F46', nom: 'Vert émeraude' },
  { valeur: '#881337', nom: 'Bordeaux' },
  { valeur: '#1D4ED8', nom: 'Bleu royal' },
  { valeur: '#18181B', nom: 'Noir charbon' },
];

export function normaliserCouleurPdf(couleur: string | null | undefined): CouleurPdf {
  const trouve = PALETTE_PDF.find((c) => c.valeur.toLowerCase() === (couleur || '').toLowerCase());
  return trouve ? trouve.valeur : '#0F172A';
}

export function hexVersRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(15, 23, 42, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function genererCodePublic(longueur = 4): string {
  const chars = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const bytes = new Uint8Array(longueur);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < longueur; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let code = '';
  for (let i = 0; i < longueur; i++) {
    code += chars[bytes[i] % chars.length];
  }
  return code;
}

export const URL_PRODUCTION = 'https://jotali.vercel.app';

export function lienPublicDocument(codePublic: string): string {
  const baseEnv = (import.meta.env.VITE_PUBLIC_URL as string | undefined)?.trim().replace(/\/+$/, '');
  const base = baseEnv || URL_PRODUCTION;
  return `${base}/d/${codePublic}`;
}

export function formaterFcfa(montant: number | string | null | undefined): string {
  const n = Number(montant ?? 0);
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(n))} FCFA`;
}

export function calculerLignes(lignes: { quantite: number; prix_unitaire: number }[]) {
  return lignes.reduce((somme, l) => somme + Number(l.quantite || 0) * Number(l.prix_unitaire || 0), 0);
}

export function formatDateFr(date: string | null | undefined): string {
  if (!date) return '—';
  const d = new Date(date + (date.length === 10 ? 'T00:00:00' : ''));
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
}

export function formatDateCourtFr(date: string | null | undefined): string {
  if (!date) return '—';
  const d = new Date(date + (date.length === 10 ? 'T00:00:00' : ''));
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function joursDepuis(dateIso: string | null | undefined): number {
  if (!dateIso) return 0;
  const d = new Date(dateIso + (dateIso.length === 10 ? 'T00:00:00' : ''));
  if (Number.isNaN(d.getTime())) return 0;
  const aujourdhui = new Date();
  aujourdhui.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);
  const diff = Math.floor((aujourdhui.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(diff, 0);
}

export function bornesMoisCourant(): { debut: string; fin: string } {
  const maintenant = new Date();
  return bornesMois(`${maintenant.getFullYear()}-${String(maintenant.getMonth() + 1).padStart(2, '0')}`);
}

export function bornesMois(anneeMois: string): { debut: string; fin: string } {
  const [anneeStr, moisStr] = anneeMois.split('-');
  const annee = Number(anneeStr);
  const moisIndex = Number(moisStr) - 1;
  const debut = new Date(annee, moisIndex, 1);
  const fin = new Date(annee, moisIndex + 1, 0);
  const toIso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { debut: toIso(debut), fin: toIso(fin) };
}

export function libelleStatut(statut: string): string {
  switch (statut) {
    case 'Brouillon':
      return 'Brouillon';
    case 'Envoye':
      return 'Envoyé';
    case 'Accepte':
      return 'Accepté';
    case 'Paye':
      return 'Payé';
    case 'Annule':
      return 'Annulé';
    default:
      return statut;
  }
}

export function classesBadgeStatut(statut: string): string {
  switch (statut) {
    case 'Brouillon':
      return 'bg-slate-100 text-slate-600';
    case 'Envoye':
      return 'bg-amber-50 text-ambre';
    case 'Accepte':
      return 'bg-emerald-50 text-cobalt';
    case 'Paye':
      return 'bg-green-50 text-green-700';
    case 'Annule':
      return 'bg-red-50 text-red-600';
    default:
      return 'bg-slate-100 text-slate-600';
  }
}

export function libelleModePaiement(mode: string): string {
  return mode === 'Especes' ? 'Espèces' : mode;
}

export const MODELES_RELANCE_DEFAUT: Record<TonRelance, string> = {
  Amical:
    'Bonjour {client}, j’espère que vous allez bien. Petit rappel amical concernant le document {numero} : il reste un solde de {reste} à régler. Vous pouvez le consulter ici : {lien}\nMerci et excellente journée !',
  Rappel:
    'Bonjour {client}, sauf erreur de notre part, le solde de {reste} pour le document {numero} est toujours en attente de règlement. Voici le lien du document : {lien}\nMerci de nous tenir informés dès que le paiement est effectué.',
  Ferme:
    'Bonjour {client}, malgré nos précédents rappels, le montant de {reste} relatif au document {numero} demeure impayé à ce jour. Merci de procéder au règlement dans les plus brefs délais. Document : {lien}',
};

export function remplirModeleRelance(
  modele: string,
  params: { client: string; reste: number; numero: string; lien: string },
): string {
  const texte = modele
    .split('{client}')
    .join(params.client)
    .split('{reste}')
    .join(formaterFcfa(params.reste))
    .split('{numero}')
    .join(params.numero);

  if (texte.includes('{lien}')) {
    return texte.split('{lien}').join(params.lien);
  }
  if (texte.includes(params.lien)) {
    return texte;
  }
  return `${texte}\n\nLien du document : ${params.lien}`;
}
