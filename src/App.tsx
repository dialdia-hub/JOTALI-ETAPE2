import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './features/auth/AuthContext';
import { EntrepriseProvider } from './features/entreprise/EntrepriseContext';
import AuthPage from './features/auth/AuthPage';
import TableauDeBordPage from './features/dashboard/TableauDeBordPage';
import EntreprisePage from './features/entreprise/EntreprisePage';
import ClientsPage from './features/clients/ClientsPage';
import DocumentsPage from './features/documents/DocumentsPage';
import DocumentFormPage from './features/documents/DocumentFormPage';
import DocumentDetailPage from './features/documents/DocumentDetailPage';
import RelancesPage from './features/relances/RelancesPage';
import CataloguePage from './features/catalogue/CataloguePage';
import BilanPage from './features/bilan/BilanPage';
import AbonnementPage from './features/abonnement/AbonnementPage';
import AdminPage from './features/admin/AdminPage';
import VuePubliquePage from './features/vue-publique/VuePubliquePage';
import ReglagesPage from './features/reglages/ReglagesPage';
import { PageAide, PageCgu, PageConfidentialite } from './features/legal/PagesLegales';

function NavigationBasse() {
  const onglets = [
    { chemin: '/', label: 'Accueil', exact: true, icone: 'M3 10.5 12 3l9 7.5M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5' },
    { chemin: '/documents', label: 'Documents', icone: 'M7 4h10a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm2 4h6M9 12h6m-6 4h4' },
    { chemin: '/relances', label: 'Relances', icone: 'M21 11.5a8.4 8.4 0 0 1-12.1 7.5L3 21l2-5.9A8.4 8.4 0 1 1 21 11.5z' },
    { chemin: '/clients', label: 'Clients', icone: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zm-12 13a8 8 0 0 1 16 0' },
    { chemin: '/entreprise', label: 'Entreprise', icone: 'M3 21h18M5 21V7l7-4 7 4v14M9 10h.01M9 14h.01M15 10h.01M15 14h.01' },
  ];

  const location = useLocation();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-bordure bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-2xl">
        {onglets.map((o) => {
          const actif = o.exact ? location.pathname === '/' : location.pathname.startsWith(o.chemin);
          return (
            <Link
              key={o.chemin}
              to={o.chemin}
              className={`flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium transition-colors ${
                actif ? 'text-cobalt' : 'text-slate-400 hover:text-nuit'
              }`}
            >
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d={o.icone} />
              </svg>
              {o.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function Entete() {
  const { profile, lectureSeule } = useAuth();
  const location = useLocation();
  const reglagesActif = location.pathname.startsWith('/reglages');
  const adminActif = location.pathname.startsWith('/admin');
  const plan = profile?.plan_abonnement || 'Gratuit';

  return (
    <header className="sticky top-0 z-30 border-b border-bordure bg-white/95 px-4 py-3 backdrop-blur">
      <div className="mx-auto flex max-w-2xl items-center justify-between">
        <Link to="/" className="text-lg font-extrabold tracking-wider text-nuit">
          JOTALI
        </Link>
        <div className="flex items-center gap-2">
          {profile?.role === 'super_admin' && (
            <Link
              to="/admin"
              className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors ${
                adminActif ? 'bg-cobalt text-white' : 'bg-nuit text-white hover:bg-cobalt'
              }`}
            >
              Admin
            </Link>
          )}
          <Link
            to="/abonnement"
            className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${
              lectureSeule
                ? 'bg-amber-50 text-ambre ring-1 ring-amber-200 hover:bg-amber-100'
                : plan === 'Business'
                  ? 'bg-amber-50 text-ambre hover:bg-amber-100'
                  : plan === 'Pro'
                    ? 'bg-emerald-50 text-cobalt hover:bg-emerald-100'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {lectureSeule ? 'Expiré' : `Plan ${plan}`}
          </Link>
          <Link
            to="/reglages"
            aria-label="Réglages"
            className={`rounded-lg p-1.5 transition-colors ${
              reglagesActif ? 'bg-emerald-50 text-cobalt' : 'text-slate-500 hover:bg-slate-100 hover:text-nuit'
            }`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10.3 4.3a1.7 1.7 0 0 1 3.4 0l.1.8a1.7 1.7 0 0 0 2.4 1.4l.8-.3a1.7 1.7 0 0 1 1.7 2.9l-.6.6a1.7 1.7 0 0 0 0 2.6l.6.6a1.7 1.7 0 0 1-1.7 2.9l-.8-.3a1.7 1.7 0 0 0-2.4 1.4l-.1.8a1.7 1.7 0 0 1-3.4 0l-.1-.8a1.7 1.7 0 0 0-2.4-1.4l-.8.3a1.7 1.7 0 0 1-1.7-2.9l.6-.6a1.7 1.7 0 0 0 0-2.6l-.6-.6a1.7 1.7 0 0 1 1.7-2.9l.8.3a1.7 1.7 0 0 0 2.4-1.4l.1-.8z" />
              <circle cx="12" cy="12" r="2.8" />
            </svg>
          </Link>
        </div>
      </div>
    </header>
  );
}

function RouteProtegee({ children }: { children: React.ReactNode }) {
  const { session, chargement } = useAuth();
  if (chargement) return <p className="p-6 text-center text-sm text-slate-500">Chargement…</p>;
  if (!session) return <Navigate to="/connexion" replace />;
  return (
    <>
      <Entete />
      {children}
      <NavigationBasse />
    </>
  );
}

function RouteSuperAdmin({ children }: { children: React.ReactNode }) {
  const { session, profile, chargement } = useAuth();
  if (chargement) return <p className="p-6 text-center text-sm text-slate-500">Chargement…</p>;
  if (!session) return <Navigate to="/connexion" replace />;
  if (!profile) return <p className="p-6 text-center text-sm text-slate-500">Chargement…</p>;
  if (profile.role !== 'super_admin') return <Navigate to="/" replace />;
  return (
    <>
      <Entete />
      {children}
      <NavigationBasse />
    </>
  );
}

function AppRoutes() {
  const { session, chargement } = useAuth();

  if (chargement) return <p className="p-6 text-center text-sm text-slate-500">Chargement…</p>;

  return (
    <Routes>
      <Route path="/connexion" element={session ? <Navigate to="/" replace /> : <AuthPage />} />
      <Route path="/d/:codePublic" element={<VuePubliquePage />} />
      <Route path="/doc/:codePublic" element={<VuePubliquePage />} />

      <Route path="/" element={<RouteProtegee><TableauDeBordPage /></RouteProtegee>} />
      <Route path="/documents" element={<RouteProtegee><DocumentsPage /></RouteProtegee>} />
      <Route path="/documents/nouveau" element={<RouteProtegee><DocumentFormPage /></RouteProtegee>} />
      <Route path="/documents/:id" element={<RouteProtegee><DocumentDetailPage /></RouteProtegee>} />
      <Route path="/documents/:id/modifier" element={<RouteProtegee><DocumentFormPage /></RouteProtegee>} />
      <Route path="/relances" element={<RouteProtegee><RelancesPage /></RouteProtegee>} />
      <Route path="/catalogue" element={<RouteProtegee><CataloguePage /></RouteProtegee>} />
      <Route path="/bilan" element={<RouteProtegee><BilanPage /></RouteProtegee>} />
      <Route path="/clients" element={<RouteProtegee><ClientsPage /></RouteProtegee>} />
      <Route path="/entreprise" element={<RouteProtegee><EntreprisePage /></RouteProtegee>} />
      <Route path="/abonnement" element={<RouteProtegee><AbonnementPage /></RouteProtegee>} />
      <Route path="/reglages" element={<RouteProtegee><ReglagesPage /></RouteProtegee>} />
      <Route path="/admin" element={<RouteSuperAdmin><AdminPage /></RouteSuperAdmin>} />

      <Route path="/legal/cgu" element={<PageCgu />} />
      <Route path="/legal/confidentialite" element={<PageConfidentialite />} />
      <Route path="/legal/aide" element={<PageAide />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <EntrepriseProvider>
        <AppRoutes />
      </EntrepriseProvider>
    </AuthProvider>
  );
}
