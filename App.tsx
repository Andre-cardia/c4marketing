import { DeliverySelection } from './components/projects/DeliverySelection';
import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Link, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import type { ProtectedPath } from './lib/navigation';
import ProtectedRoute from './components/ProtectedRoute';
import {homeFor} from './lib/navigation';
import { useUserRole, UserRoleProvider } from './lib/UserRoleContext';
import { ThemeProvider } from './lib/ThemeContext';
import ResetPasswordHandler from './components/ResetPasswordHandler';

const Home = lazy(() => import('./pages/Home'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const PublicAgenda = lazy(() => import('./pages/PublicAgenda'));
const ProposalView = lazy(() => import('./pages/ProposalView'));
const Users = lazy(() => import('./pages/Users'));
const CreateProposal = lazy(() => import('./pages/CreateProposal'));
const Proposals = lazy(() => import('./pages/Proposals'));
const CommercialDashboard = lazy(() => import('./pages/CommercialDashboard'));
const Projects = lazy(() => import('./pages/Projects'));
const ContractView = lazy(() => import('./pages/ContractView'));
const TrafficManagement = lazy(() => import('./pages/services/TrafficManagement'));
const Hosting = lazy(() => import('./pages/services/Hosting'));
const LandingPage = lazy(() => import('./pages/services/LandingPage'));
const Website = lazy(() => import('./pages/services/Website'));
const Ecommerce = lazy(() => import('./pages/services/Ecommerce'));
const Consulting = lazy(() => import('./pages/services/Consulting'));
const AIAgents = lazy(() => import('./pages/services/AIAgents'));
const StrategyMeeting = lazy(() => import('./pages/services/traffic/StrategyMeeting'));
const CampaignStage = lazy(() => import('./pages/services/traffic/CampaignStage'));
const ExternalForm = lazy(() => import('./pages/external/ExternalForm'));
const Account = lazy(() => import('./pages/Account'));
const Meetings = lazy(() => import('./pages/Meetings'));
const ClientDashboard = lazy(() => import('./pages/client/ClientDashboard'));
const TrafficAgentChat = lazy(() => import('./pages/TrafficAgentChat'));
const BrainManager = lazy(() => import('./pages/BrainManager'));
const BrainTelemetry = lazy(() => import('./pages/BrainTelemetry'));
const SetPassword = lazy(() => import('./pages/SetPassword'));
const DashboardLayout = lazy(() => import('./components/DashboardLayout'));
const CRM = lazy(() => import('./pages/CRM'));
const CRMChat = lazy(() => import('./pages/CRMChat'));
const BrainWidgetWrapper = lazy(async () => ({
  default: (await import('./components/BrainWidgetWrapper')).BrainWidgetWrapper,
}));

const protectedPages = {
  '/dashboard': <DashboardLayout><Dashboard /></DashboardLayout>,
  '/users': <DashboardLayout><Users /></DashboardLayout>,
  '/proposals/new': <DashboardLayout><CreateProposal /></DashboardLayout>,
  '/contracts': <DashboardLayout><Proposals contracts /></DashboardLayout>,
  '/proposals': <DashboardLayout><Proposals /></DashboardLayout>,
  '/crm': <DashboardLayout><CRM /></DashboardLayout>,
  '/crm-chat': <DashboardLayout><CRMChat /></DashboardLayout>,
  '/commercial-dashboard': <DashboardLayout><CommercialDashboard /></DashboardLayout>,
  '/projects': <DashboardLayout><Projects /></DashboardLayout>,
  '/projects/:id/traffic': <DashboardLayout><TrafficManagement /></DashboardLayout>,
  '/projects/:id/traffic/strategy': <DashboardLayout><StrategyMeeting /></DashboardLayout>,
  '/projects/:id/traffic/campaign/:campaignId/:stageId': <DashboardLayout><CampaignStage /></DashboardLayout>,
  '/projects/:id/hosting': <DashboardLayout><Hosting /></DashboardLayout>,
  '/projects/:id/lp': <DashboardLayout><LandingPage /></DashboardLayout>,
  '/projects/:id/website': <DashboardLayout><Website /></DashboardLayout>,
  '/projects/:id/ecommerce': <DashboardLayout><Ecommerce /></DashboardLayout>,
  '/projects/:id/consulting': <DashboardLayout><Consulting /></DashboardLayout>,
  '/projects/:id/ai-agents': <DashboardLayout><AIAgents /></DashboardLayout>,
  '/meetings': <DashboardLayout><Meetings /></DashboardLayout>,
  '/account': <DashboardLayout><Account /></DashboardLayout>,
  '/brain': <DashboardLayout><BrainManager /></DashboardLayout>,
  '/brain-telemetry': <DashboardLayout><BrainTelemetry /></DashboardLayout>,
  '/traffic-agent': <DashboardLayout><TrafficAgentChat /></DashboardLayout>,
  '/client/preview/:acceptanceId': <ClientDashboard />,
  '/client': <ClientDashboard />,
} satisfies Record<ProtectedPath, React.ReactElement>;

function NotFound() {
    const { userRole } = useUserRole();
    return <main className="min-h-screen grid place-items-center bg-neutral-50 text-slate-900 dark:bg-neutral-950 dark:text-white p-6">
        <section className="space-y-5 max-w-md">
            <h1 className="text-3xl font-bold">Página não encontrada</h1>
            <p>O endereço pode ter mudado. Confira o link ou volte ao início para continuar.</p>
            <Link className="c4-primary" to={userRole ? homeFor(userRole) : '/'} replace>Voltar ao início</Link>
        </section>
    </main>;
}

function InternalAssistant() {
  const { pathname } = useLocation();
  if (['/', '/recover-password', '/update-password'].includes(pathname)) return null;
  return <BrainWidgetWrapper />;
}

function AppShellFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-neutral-950 px-6 text-white">
      <div className="rounded-2xl border border-white/10 bg-white/5 px-6 py-4 text-sm">
        Carregando sistema...
      </div>
    </div>
  );
}

const App: React.FC = () => {

  return (
    <UserRoleProvider>
      <ThemeProvider>
        <Router>
          <div className="relative min-h-screen bg-neutral-950">
            <Suspense fallback={<AppShellFallback />}>
              <Routes>
                {/* Public Routes */}
                <Route path="/" element={<Home />} />
                <Route path="/recover-password" element={<SetPassword />} />
                <Route path="/update-password" element={<SetPassword />} />
                <Route path="/agendar/:slug" element={<PublicAgenda />} />
                <Route path="/p/:slug" element={<ProposalView />} />
                <Route path="/p/:slug/contract" element={<ContractView />} />
                <Route path="/contracts/:id" element={<ContractView />} />
                <Route path="/external/*" element={<ExternalForm />} />

                {/* Protected Routes (Authenticated) */}
                <Route path="/agenda" element={<Navigate to="/meetings" replace />} />
                {(Object.keys(protectedPages) as ProtectedPath[]).map(path => (
                  <Route key={path} path={path} element={
                    <ProtectedRoute path={path}>{path.startsWith('/projects/:id/')
                      ? <DeliverySelection key={path}>{protectedPages[path]}</DeliverySelection>
                      : protectedPages[path]}</ProtectedRoute>
                  } />
                ))}
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>

            <ResetPasswordHandler />
            <Suspense fallback={null}>
              <InternalAssistant />
            </Suspense>
          </div>
        </Router>
      </ThemeProvider>
    </UserRoleProvider>
  );
};

export default App;
