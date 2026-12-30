import { Link } from 'react-router-dom';
import { expireBientot, estLectureSeule, estSuspendu, joursRestantsAbonnement } from '../../lib/abonnement';
import { formatDateFr } from '../../lib/format';
import { useAuth } from '../auth/AuthContext';

export default function BandeauAbonnement({ compact = false }: { compact?: boolean }) {
  const { profile } = useAuth();
  if (!profile) return null;

  const suspendu = estSuspendu(profile);
  const lectureSeule = estLectureSeule(profile);
  const bientot = expireBientot(profile, 3);
  const restants = joursRestantsAbonnement(profile);

  if (!suspendu && !lectureSeule && !bientot) return null;

  const titre = suspendu
    ? 'Compte suspendu'
    : lectureSeule
      ? 'Compte en lecture seule'
      : `Votre abonnement expire ${restants === 0 ? 'aujourd’hui' : `dans ${restants} jour${restants && restants > 1 ? 's' : ''}`}`;

  const message = suspendu
    ? 'Votre accès en écriture est suspendu. Contactez le support ou régularisez votre abonnement.'
    : lectureSeule
      ? 'Votre abonnement a expiré : la création et la modification sont bloquées. Vos documents restent consultables et téléchargeables.'
      : `Renouvelez avant le ${formatDateFr(profile.date_fin_abonnement)} pour éviter le passage en lecture seule.`;

  return (
    <div
      className={`mb-4 rounded-2xl border ${
        suspendu ? 'border-red-200 bg-red-50' : 'border-amber-200 bg-amber-50'
      } ${compact ? 'px-3.5 py-2.5' : 'px-4 py-3.5'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className={`text-sm font-bold ${suspendu ? 'text-red-700' : 'text-ambre'}`}>{titre}</p>
          <p className="mt-0.5 text-xs text-anthracite">{message}</p>
        </div>
        <Link
          to="/abonnement"
          className="shrink-0 rounded-xl bg-ambre px-3.5 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90"
        >
          Renouveler
        </Link>
      </div>
    </div>
  );
}
