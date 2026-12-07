import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './hooks/useAuth';

// Layouts
import AppLayout from './layouts/AppLayout';
import AuthLayout from './layouts/AuthLayout';

// Pages
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Contacts from './pages/Contacts';
import ContactDetail from './pages/ContactDetail';
import ContactGroups from './pages/ContactGroups';
import CsvImport from './pages/CsvImport';
import ExportContacts from './pages/ExportContacts';
import Tags from './pages/Tags';
import TagDetail from './pages/TagDetail';
import WhatsAppAccounts from './pages/WhatsAppAccounts';
import WhatsAppAccountDetail from './pages/WhatsAppAccountDetail';
import WhatsAppConnect from './pages/WhatsAppConnect';
import WhatsAppBusinessProfile from './pages/WhatsAppBusinessProfile';
import WhatsAppHealth from './pages/WhatsAppHealth';
import Webhooks from './pages/Webhooks';
import Templates from './pages/Templates';
import TemplateDetail from './pages/TemplateDetail';
import MediaUploads from './pages/MediaUploads';
import InteractiveButtons from './pages/InteractiveButtons';
import Inbox from './pages/Inbox';
import LeadManager from './pages/LeadManager';
import LeadDetail from './pages/LeadDetail';
import CampaignList from './pages/CampaignList';
import CampaignBuilder from './pages/CampaignBuilder';
import CampaignDetail from './pages/CampaignDetail';
import CampaignReport from './pages/CampaignReport';
import CampaignReports from './pages/CampaignReports';
import MessageReports from './pages/MessageReports';
import ContactReports from './pages/ContactReports';
import Analytics from './pages/Analytics/Analytics';
import AiAssistant from './pages/AiAssistant';
import TeamManagement from './pages/TeamManagement';
import ActivityLogs from './pages/ActivityLogs';
import Settings from './pages/Settings';

import WhatsAppOAuthCallback from './pages/WhatsAppOAuthCallback';
import PrivacyPolicy from './pages/PrivacyPolicy';
import TermsOfService from './pages/TermsOfService';

function isInboxOnlyRole(role) {
  const r = String(role || '').toLowerCase();
  return r === 'marketer' || r === 'agent';
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={isInboxOnlyRole(user.role) ? '/inbox' : '/dashboard'} replace />;
}

// Protected Route Guard with Role-Based Access Control (RBAC)
function ProtectedRoute({ children, requireSuperAdmin = false, allowedRoles = null }) {
  const { user, loading, isSuperAdmin } = useAuth();

  if (loading) {
    return (
      <div className="min-vh-100 d-flex align-items-center justify-content-center">
        <div className="spinner-border text-primary" role="status"></div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const isSuper = isSuperAdmin ? isSuperAdmin() : (user.role === 'superadmin');
  const fallbackRoute = isInboxOnlyRole(user.role) ? '/inbox' : '/dashboard';

  if (requireSuperAdmin && !isSuper) {
    return <Navigate to={fallbackRoute} replace />;
  }

  // Guard routes against non-permitted roles (e.g. Marketer / Agent restricted strictly to Inbox)
  if (allowedRoles && Array.isArray(allowedRoles) && !isSuper) {
    if (!allowedRoles.includes(user.role)) {
      return <Navigate to={fallbackRoute} replace />;
    }
  }

  return children;
}

export default function App() {
  return (
    <Routes>
      {/* Public Legal & Compliance Pages */}
      <Route path="/privacy" element={<PrivacyPolicy />} />
      <Route path="/privacy-policy" element={<PrivacyPolicy />} />
      <Route path="/terms" element={<TermsOfService />} />
      <Route path="/tos" element={<TermsOfService />} />

      {/* Public Auth Routes & OAuth Callbacks */}
      <Route path="/whatsapp/callback" element={<WhatsAppOAuthCallback />} />
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<Login initialView="forgot" />} />
        <Route path="/register" element={<Register />} />
      </Route>

      {/* Protected SaaS App Routes */}
      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<HomeRedirect />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route path="/inbox" element={<Inbox />} />
        <Route
          path="/leads"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin', 'marketer', 'agent']}>
              <LeadManager />
            </ProtectedRoute>
          }
        />
        <Route
          path="/leads/:id"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin', 'marketer', 'agent']}>
              <LeadDetail />
            </ProtectedRoute>
          }
        />
        <Route
          path="/contacts"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <Contacts />
            </ProtectedRoute>
          }
        />
        <Route
          path="/contacts/groups"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <ContactGroups />
            </ProtectedRoute>
          }
        />
        <Route
          path="/contacts/:id"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <ContactDetail />
            </ProtectedRoute>
          }
        />
        <Route
          path="/imports"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <CsvImport />
            </ProtectedRoute>
          }
        />
        <Route
          path="/export"
          element={
            <ProtectedRoute allowedRoles={['owner']}>
              <ExportContacts />
            </ProtectedRoute>
          }
        />
        <Route
          path="/contacts/export"
          element={<Navigate to="/export" replace />}
        />
        <Route
          path="/tags"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <Tags />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tags/:id"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <TagDetail />
            </ProtectedRoute>
          }
        />
        <Route
          path="/contacts/tags"
          element={<Navigate to="/tags" replace />}
        />
        <Route
          path="/connect"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <WhatsAppConnect />
            </ProtectedRoute>
          }
        />
        <Route
          path="/whatsapp"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <WhatsAppAccounts />
            </ProtectedRoute>
          }
        />
        <Route
          path="/business-profile"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <WhatsAppBusinessProfile />
            </ProtectedRoute>
          }
        />
        <Route
          path="/health"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <WhatsAppHealth />
            </ProtectedRoute>
          }
        />
        <Route
          path="/webhooks"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <Webhooks />
            </ProtectedRoute>
          }
        />
        <Route
          path="/whatsapp/accounts/:id"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <WhatsAppAccountDetail />
            </ProtectedRoute>
          }
        />
        <Route
          path="/whatsapp/:id"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <WhatsAppAccountDetail />
            </ProtectedRoute>
          }
        />
        <Route
          path="/templates"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <Templates />
            </ProtectedRoute>
          }
        />
        <Route
          path="/templates/:id"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <TemplateDetail />
            </ProtectedRoute>
          }
        />
        <Route
          path="/media-uploads"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <MediaUploads />
            </ProtectedRoute>
          }
        />
        <Route
          path="/interactive-buttons"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <InteractiveButtons />
            </ProtectedRoute>
          }
        />
        <Route
          path="/whatsapp/interactive-buttons"
          element={<Navigate to="/interactive-buttons" replace />}
        />
        <Route path="/automations/*" element={<HomeRedirect />} />
        <Route path="/automations" element={<HomeRedirect />} />
        <Route path="/products/*" element={<HomeRedirect />} />
        <Route path="/products" element={<HomeRedirect />} />
        <Route
          path="/campaigns"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <CampaignList />
            </ProtectedRoute>
          }
        />
        <Route
          path="/campaigns/new"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <CampaignBuilder />
            </ProtectedRoute>
          }
        />
        <Route
          path="/campaigns/:id"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <CampaignDetail />
            </ProtectedRoute>
          }
        />
        <Route
          path="/campaigns/:id/report"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <CampaignReport />
            </ProtectedRoute>
          }
        />
        <Route
          path="/campaign-reports"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <CampaignReports />
            </ProtectedRoute>
          }
        />
        <Route
          path="/campaigns/reports"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <CampaignReports />
            </ProtectedRoute>
          }
        />
        <Route
          path="/message-reports"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <MessageReports />
            </ProtectedRoute>
          }
        />
        <Route
          path="/messages/reports"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <MessageReports />
            </ProtectedRoute>
          }
        />
        <Route
          path="/contact-reports"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <ContactReports />
            </ProtectedRoute>
          }
        />
        <Route
          path="/contacts/reports"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <ContactReports />
            </ProtectedRoute>
          }
        />
        <Route
          path="/analytics"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <Analytics />
            </ProtectedRoute>
          }
        />
        <Route
          path="/analytics/:tab"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <Analytics />
            </ProtectedRoute>
          }
        />
        <Route
          path="/ai-assistant"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <AiAssistant />
            </ProtectedRoute>
          }
        />
        <Route
          path="/team"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <TeamManagement />
            </ProtectedRoute>
          }
        />
        <Route path="/billing" element={<HomeRedirect />} />
        <Route
          path="/activity-logs"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <ActivityLogs />
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings"
          element={
            <ProtectedRoute allowedRoles={['owner', 'admin']}>
              <Settings />
            </ProtectedRoute>
          }
        />

        {/* Legacy Multi-Tenant / SuperAdmin Routes Redirected in Single-Company Mode */}
        <Route path="/superadmin" element={<HomeRedirect />} />
      </Route>

      <Route path="/admin/*" element={<HomeRedirect />} />
      <Route path="/admin" element={<HomeRedirect />} />

      {/* Fallback */}
      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}
