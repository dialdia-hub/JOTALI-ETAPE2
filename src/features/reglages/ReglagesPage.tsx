import { Link } from 'react-router-dom';
import { JOTALI_SUPPORT_WHATSAPP } from '../../lib/supabase';
import { formatDateFr } from '../../lib/format';
import { deconnecter, useAuth } from '../auth/AuthContext';
import BadgePlanBusiness from '../abonnement/BadgePlanBusiness';

function lienSuppression(nomUtilisateur: string) {
  return `https://wa.me/${JOTALI_SUPPORT_WHATSAPP}?text=${encodeURIComponent(
    `Bonjour JOTALI, je demande la suppression de mon compte et de mes données pour le numéro ${nomUtilisateur}.`,
  )}`;
}

export default function ReglagesPage() {
  const { profile } = useAuth();

  return (
    <div className="mx-auto max-w-2xl px-4 pb-24 pt-6">
      <h1 className="mb-6 text-xl font-bold text-nuit">Réglages</h1>

      <div className="card mb-4">
        <p className="text-sm text-slate-500">Numéro WhatsApp</p>
        <p className="font-semibold text-nuit">+{profile?.whatsapp}</p>
        <p className="mt-2 text-sm text-slate-500">
          Plan : <span className="font-semibold text-nuit">{profile?.plan_abonnement}</span>
          {profile?.plan_abonnement === 'Gratuit' && ` · ${profile?.compteur_docs_vie}/5 documents utilisés`}
          {profile?.plan_abonnement !== 'Gratuit' && profile?.date_fin_abonnement && (
            <> · Expire le {formatDateFr(profile.date_fin_abonnement)}</>
          )}
        </p>
        <Link to="/abonnement" className="btn-primary mt-4 block">
          Gérer mon abonnement
        </Link>
      </div>

      {profile?.role === 'super_admin' && (
        <div className="card mb-4 border-cobalt/30 bg-emerald-50/50">
          <p className="text-sm font-bold text-nuit">Espace administration</p>
          <p className="mt-0.5 text-xs text-slate-600">
            Validation des paiements manuels, gestion des abonnés et paramètres de la plateforme.
          </p>
          <Link to="/admin" className="btn-primary mt-3 block">
            Ouvrir le portail Super-Admin
          </Link>
        </div>
      )}

      <div className="card mb-4 divide-y divide-bordure">
        <Link to="/abonnement" className="block py-3 font-medium text-nuit hover:text-cobalt">
          Abonnement & paiements
        </Link>
        <Link to="/catalogue" className="flex items-center justify-between py-3 font-medium text-nuit hover:text-cobalt">
          <span>Catalogue d’articles</span>
          {profile?.plan_abonnement !== 'Business' && <BadgePlanBusiness compact asSpan />}
        </Link>
        <Link to="/bilan" className="flex items-center justify-between py-3 font-medium text-nuit hover:text-cobalt">
          <span>Bilan du mois & export Excel</span>
          {profile?.plan_abonnement !== 'Business' && <BadgePlanBusiness compact asSpan />}
        </Link>
        <Link to="/legal/cgu" className="block py-3 font-medium text-nuit hover:text-cobalt">
          Conditions d’utilisation
        </Link>
        <Link to="/legal/confidentialite" className="block py-3 font-medium text-nuit hover:text-cobalt">
          Politique de confidentialité
        </Link>
        <Link to="/legal/aide" className="block py-3 font-medium text-nuit hover:text-cobalt">
          Aide
        </Link>
      </div>

      <div className="card mb-4">
        <p className="mb-2 font-medium text-nuit">Suppression du compte</p>
        <p className="mb-3 text-sm text-slate-500">
          La suppression est définitive et efface vos clients, documents et votre fiche entreprise.
        </p>
        <a
          href={lienSuppression(profile?.whatsapp || '')}
          target="_blank"
          rel="noreferrer"
          className="btn-secondary block border-red-200 text-red-600 hover:bg-red-50"
        >
          Demander la suppression de mon compte
        </a>
      </div>

      <button onClick={deconnecter} className="btn-secondary">
        Se déconnecter
      </button>
    </div>
  );
}
