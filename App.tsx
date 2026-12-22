import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FeedbackProvider } from './components/cockpit/feedback';
import { CockpitLayout } from './components/cockpit/CockpitLayout';
import { Login } from './pages/Login';
// Eager: the home page (most-used + LCP)
import { CockpitDashboard } from './pages/CockpitDashboard';

// Lazy: every other page is split into its own chunk so they're loaded
// on-demand (huge improvement for first paint, esp. on mobile)
const CockpitCave        = lazy(() => import('./pages/CockpitCave').then(m => ({ default: m.CockpitCave })));
const CockpitTidy        = lazy(() => import('./pages/CockpitTidy').then(m => ({ default: m.CockpitTidy })));
const CockpitAddWine     = lazy(() => import('./pages/CockpitAddWine').then(m => ({ default: m.CockpitAddWine })));
const CockpitQuickAdd    = lazy(() => import('./pages/CockpitQuickAdd').then(m => ({ default: m.CockpitQuickAdd })));
const CockpitWineDetails = lazy(() => import('./pages/CockpitWineDetails').then(m => ({ default: m.CockpitWineDetails })));
const CockpitPlan        = lazy(() => import('./pages/CockpitPlan').then(m => ({ default: m.CockpitPlan })));
const CockpitSommelier   = lazy(() => import('./pages/CockpitSommelier').then(m => ({ default: m.CockpitSommelier })));
const CockpitInsights    = lazy(() => import('./pages/CockpitInsights').then(m => ({ default: m.CockpitInsights })));
const CockpitTasting     = lazy(() => import('./pages/CockpitTasting').then(m => ({ default: m.CockpitTasting })));
const SommelierTools     = lazy(() => import('./pages/SommelierTools').then(m => ({ default: m.SommelierTools })));
const ResetPassword      = lazy(() => import('./pages/ResetPassword').then(m => ({ default: m.ResetPassword })));
const Settings           = lazy(() => import('./pages/Settings').then(m => ({ default: m.Settings })));
const Wishlist           = lazy(() => import('./pages/Wishlist').then(m => ({ default: m.Wishlist })));
const CockpitCellarJournal = lazy(() => import('./pages/CockpitCellarJournal').then(m => ({ default: m.CockpitCellarJournal })));
const RegionMap          = lazy(() => import('./pages/RegionMap').then(m => ({ default: m.RegionMap })));
const EditWine           = lazy(() => import('./pages/EditWine').then(m => ({ default: m.EditWine })));
const Bar                = lazy(() => import('./pages/Bar').then(m => ({ default: m.Bar })));
const SpiritDetails      = lazy(() => import('./pages/SpiritDetails').then(m => ({ default: m.SpiritDetails })));
const EditSpirit         = lazy(() => import('./pages/EditSpirit').then(m => ({ default: m.EditSpirit })));
const PublicShare        = lazy(() => import('./pages/PublicShare').then(m => ({ default: m.PublicShare })));
const ShareDinner        = lazy(() => import('./pages/ShareDinner').then(m => ({ default: m.ShareDinner })));

const PageLoader: React.FC = () => (
  <div className="flex items-center justify-center h-64">
    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-wine-600"></div>
  </div>
);

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading, isConfigured } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-wine-600"></div>
      </div>
    );
  }

  if (!isConfigured || !user) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
};

const AppRoutes: React.FC = () => {
  return (
    <Routes>
      {/* Public Route */}
      <Route path="/login" element={<Login />} />
      <Route path="/reset-password" element={<Suspense fallback={<PageLoader />}><ResetPassword /></Suspense>} />
      {/* Partage public : sans compte, hors ProtectedRoute */}
      <Route path="/p/:token" element={<Suspense fallback={<PageLoader />}><PublicShare /></Suspense>} />

      {/* Protected Routes with new Cockpit Layout */}
      <Route element={<ProtectedRoute><CockpitLayout /></ProtectedRoute>}>
        <Route path="/" element={<CockpitDashboard />} />
        <Route path="/cave" element={<Suspense fallback={<PageLoader />}><CockpitCave /></Suspense>} />
        <Route path="/cave/au-propre" element={<Suspense fallback={<PageLoader />}><CockpitTidy /></Suspense>} />
        <Route path="/add-wine" element={<Suspense fallback={<PageLoader />}><CockpitAddWine /></Suspense>} />
        <Route path="/add-wine/rafale" element={<Suspense fallback={<PageLoader />}><CockpitQuickAdd /></Suspense>} />
        <Route path="/wine/:id" element={<Suspense fallback={<PageLoader />}><CockpitWineDetails /></Suspense>} />
        <Route path="/wine/:id/edit" element={<Suspense fallback={<PageLoader />}><EditWine /></Suspense>} />
        <Route path="/plan" element={<Suspense fallback={<PageLoader />}><CockpitPlan /></Suspense>} />
        {/* Anciennes pages fusionnées : redirections pour les favoris */}
        <Route path="/cellar-map" element={<Navigate to="/plan" replace />} />
        <Route path="/analytics" element={<Navigate to="/insights" replace />} />
        <Route path="/settings" element={<Suspense fallback={<PageLoader />}><Settings /></Suspense>} />
        <Route path="/sommelier" element={<Suspense fallback={<PageLoader />}><CockpitSommelier /></Suspense>} />
        <Route path="/bar" element={<Suspense fallback={<PageLoader />}><Bar /></Suspense>} />
        <Route path="/spirit/:id" element={<Suspense fallback={<PageLoader />}><SpiritDetails /></Suspense>} />
        <Route path="/spirit/:id/edit" element={<Suspense fallback={<PageLoader />}><EditSpirit /></Suspense>} />
        <Route path="/tasting" element={<Suspense fallback={<PageLoader />}><CockpitTasting /></Suspense>} />
        <Route path="/tasting/:wineId" element={<Suspense fallback={<PageLoader />}><CockpitTasting /></Suspense>} />
        <Route path="/journal" element={<Suspense fallback={<PageLoader />}><CockpitCellarJournal /></Suspense>} />
        <Route path="/wishlist" element={<Suspense fallback={<PageLoader />}><Wishlist /></Suspense>} />
        <Route path="/compare" element={<Navigate to="/cave" replace />} />
        <Route path="/drink-now" element={<Navigate to="/insights" replace />} />
        <Route path="/regions" element={<Suspense fallback={<PageLoader />}><RegionMap /></Suspense>} />
        <Route path="/insights" element={<Suspense fallback={<PageLoader />}><CockpitInsights /></Suspense>} />
        <Route path="/sommelier-tools" element={<Suspense fallback={<PageLoader />}><SommelierTools /></Suspense>} />
        <Route path="/partages/diner" element={<Suspense fallback={<PageLoader />}><ShareDinner /></Suspense>} />
        <Route path="/partages/diner/:id" element={<Suspense fallback={<PageLoader />}><ShareDinner /></Suspense>} />
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <FeedbackProvider>
            <AppRoutes />
          </FeedbackProvider>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
