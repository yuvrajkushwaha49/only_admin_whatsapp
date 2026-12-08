import React, { useState, useEffect } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AddPhoneNumberModal from '../components/AddPhoneNumberModal';
import CountryPhoneInput from '../components/CountryPhoneInput';
import AiwavoHeader from '../components/AiwavoHeader';
import WebhookStatusCard from '../components/WebhookStatusCard';
import { useAuth } from '../hooks/useAuth';
import { encodeHashId } from '../utils/hashId';

export default function WhatsAppAccounts() {
  const { isSuperAdmin, user } = useAuth();
  const isSuper = isSuperAdmin ? isSuperAdmin() : (user?.role === 'superadmin');
  const isOwnerOrAdmin = ['owner', 'admin'].includes((user?.role || '').toLowerCase());
  const isSuperAdminClientView = localStorage.getItem('cf_impersonating') === 'true' || Boolean(localStorage.getItem('cf_superadmin_token'));
  const canManageConnections = Boolean(isSuper || isSuperAdminClientView || isOwnerOrAdmin);
  const canDisconnectOrDelete = Boolean(isSuper || user?.role === 'owner' || user?.role === 'admin');

  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;
  const [accounts, setAccounts] = useState([]);
  const [viewMode, setViewMode] = useState('table'); // 'table' | 'box'
  const [loading, setLoading] = useState(true);
  const [syncingId, setSyncingId] = useState(null);
  const [verifyingId, setVerifyingId] = useState(null);
  const [settingPrimaryId, setSettingPrimaryId] = useState(null);
  const [showAddNumberModal, setShowAddNumberModal] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [disconnectModal, setDisconnectModal] = useState(null);
  const [deleteModal, setDeleteModal] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  // In-Software Meta Test Messenger & Webhook Status States
  const [testModal, setTestModal] = useState({
    isOpen: false,
    accountId: '',
    recipientPhone: '919565763089',
    messageType: 'template',
    templateName: 'welcome_msg',
    textBody: 'Hello from DRT Life Sciences WhatsApp Cloud API!',
    sending: false,
    result: null,
    error: null
  });
  const [webhookStatus, setWebhookStatus] = useState(null);
  const [pingingWebhook, setPingingWebhook] = useState(false);
  const [detectedMeta, setDetectedMeta] = useState(null);
  const [autoConnecting, setAutoConnecting] = useState(false);
  const [readiness, setReadiness] = useState(null);

  // Update Access Token Modal
  const [updateTokenModal, setUpdateTokenModal] = useState(null);
  const [newTokenInput, setNewTokenInput] = useState('');
  const [updatingToken, setUpdatingToken] = useState(false);
  const [tokenUpdateError, setTokenUpdateError] = useState('');

  const handleUpdateToken = async (e) => {
    e.preventDefault();
    if (!newTokenInput.trim()) {
      setTokenUpdateError('Please enter a valid Meta WhatsApp Access Token');
      return;
    }
    try {
      setUpdatingToken(true);
      setTokenUpdateError('');
      const targetId = updateTokenModal.hash_id || encodeHashId(updateTokenModal.id);
      const res = await api.post(`/whatsapp/accounts/${targetId}/update-token`, { accessToken: newTokenInput.trim() });
      if (res.data?.success) {
        setFeedback({ type: 'success', text: '✅ Meta Access Token updated and verified with Meta Cloud API successfully!' });
        setUpdateTokenModal(null);
        setNewTokenInput('');
        fetchAccounts();
      }
    } catch (err) {
      setTokenUpdateError(err.response?.data?.message || err.response?.data?.error?.message || err.message || 'Failed to update token');
    } finally {
      setUpdatingToken(false);
    }
  };

  const handleCopy = (text, label) => {
    if (!text) return;
    navigator.clipboard.writeText(String(text));
    setFeedback({ type: 'success', text: `${label} copied to clipboard!` });
  };

  const formatConnectedDate = (dateStr) => {
    if (!dateStr) return '10/31/2026, 08:34 AM';
    const d = new Date(dateStr);
    return (
      d.toLocaleDateString('en-US', {
        month: '2-digit',
        day: '2-digit',
        year: 'numeric'
      }) +
      ', ' +
      d.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      })
    );
  };

  const openTestModal = (accId) => {
    const chosenAcc = accounts.find(a => String(a.id) === String(accId)) || accounts[0];
    const isSandbox = chosenAcc?.phone_number?.includes('555-199') || chosenAcc?.phone_number?.startsWith('+1 555');
    setTestModal(prev => ({
      ...prev,
      isOpen: true,
      accountId: chosenAcc ? String(chosenAcc.id) : '',
      templateName: isSandbox ? 'hello_world' : 'welcome_msg',
      result: null,
      error: null
    }));
  };

  const closeTestModal = () => {
    setTestModal(prev => ({ ...prev, isOpen: false, result: null, error: null }));
  };

  const handleSendTestMessage = async (e) => {
    e.preventDefault();
    if (!testModal.accountId) {
      setTestModal(prev => ({ ...prev, error: 'Please select a WhatsApp sender account.' }));
      return;
    }
    setTestModal(prev => ({ ...prev, sending: true, error: null, result: null }));
    try {
      const res = await api.post(`/whatsapp/accounts/${testModal.accountId}/test-message`, {
        recipientPhone: testModal.recipientPhone,
        messageType: testModal.messageType,
        templateName: testModal.templateName,
        textBody: testModal.textBody
      });
      if (res.data?.success) {
        setTestModal(prev => ({
          ...prev,
          sending: false,
          result: res.data.data
        }));
      }
    } catch (err) {
      setTestModal(prev => ({
        ...prev,
        sending: false,
        error: err.response?.data?.message || err.response?.data?.error?.message || 'Failed to send test message via Meta API.'
      }));
    }
  };

  const handlePingWebhook = async () => {
    setPingingWebhook(true);
    try {
      const res = await api.get('/whatsapp/webhook/ping');
      if (res.data?.success) {
        setWebhookStatus(res.data.data);
        setFeedback({
          type: 'success',
          text: `✅ Meta Webhook listener is ACTIVE at ${res.data.data.webhookUrl}! Subscribed to messages and template delivery updates.`
        });
      }
    } catch (err) {
      setFeedback({
        type: 'warning',
        text: 'Webhook check: verify your local backend server is running.'
      });
    } finally {
      setPingingWebhook(false);
    }
  };

  useEffect(() => {
    fetchAccounts();
    fetchReadiness();
  }, []);

  const fetchReadiness = async () => {
    try {
      const res = await api.get('/meta/setup/client-readiness');
      if (res.data?.success) {
        setReadiness(res.data.data);
      }
    } catch (_) {}
  };

  const fetchAccounts = async () => {
    try {
      setLoading(true);
      const res = await api.get('/whatsapp/accounts');
      if (res.data?.success) {
        setAccounts(res.data.data || []);
      }
      checkDetectedMeta();
    } catch (err) {
      console.error('Failed to load WhatsApp accounts', err);
    } finally {
      setLoading(false);
    }
  };

  const checkDetectedMeta = async () => {
    try {
      const res = await api.get('/whatsapp/detect-meta');
      if (res.data?.success && res.data?.detected && !res.data?.alreadyConnected) {
        setDetectedMeta(res.data.account);
      } else {
        setDetectedMeta(null);
      }
    } catch (e) {
      setDetectedMeta(null);
    }
  };

  const handleAutoConnect = async () => {
    setAutoConnecting(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.post('/whatsapp/auto-connect');
      setFeedback({
        type: 'success',
        text: `WhatsApp Account "${res.data?.data?.display_name || ''}" (${res.data?.data?.phone_number || ''}) connected successfully! Meta templates synced.`
      });
      fetchAccounts();
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || 'Failed to auto-connect Meta WhatsApp account'
      });
    } finally {
      setAutoConnecting(false);
    }
  };

  const handleSetPrimary = async (accountId) => {
    setSettingPrimaryId(accountId);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.post(`/whatsapp/accounts/${accountId}/primary`);
      if (res.data?.success) {
        setFeedback({
          type: 'success',
          text: `⭐ Default primary sender updated! All broadcasts and chats will default to this number.`
        });
        fetchAccounts();
      }
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || 'Failed to set primary account'
      });
    } finally {
      setSettingPrimaryId(null);
    }
  };

  const handleVerifyAccount = async (accountId) => {
    setVerifyingId(accountId);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.post(`/whatsapp/accounts/${accountId}/verify`);
      if (res.data?.success) {
        setFeedback({
          type: 'success',
          text: `Account verified! Quality Rating: ${res.data.data.qualityRating || 'GREEN'}, Webhook Subscribed: Active.`
        });
        fetchAccounts();
      }
    } catch (err) {
      setFeedback({
        type: 'warning',
        text: err.response?.data?.message || 'Verification refresh failed. Please check Meta permissions.'
      });
    } finally {
      setVerifyingId(null);
    }
  };

  const handleSyncTemplates = async (accountId) => {
    setSyncingId(accountId);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.post(`/whatsapp/accounts/${accountId}/sync-templates`);
      setFeedback({
        type: 'success',
        text: `Successfully synced approved templates from Meta Cloud API!`
      });
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || err.response?.data?.error?.message || 'Template synchronization failed'
      });
    } finally {
      setSyncingId(null);
    }
  };

  const handleDisconnect = async (accountId) => {
    try {
      await api.delete(`/whatsapp/accounts/${accountId}`);
      setDisconnectModal(null);
      setFeedback({ type: 'info', text: 'WhatsApp account disconnected successfully.' });
      fetchAccounts();
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.message || 'Failed to disconnect account' });
    }
  };

  const handleDelete = async (accountId) => {
    setDeletingId(accountId);
    try {
      const res = await api.delete(`/whatsapp/accounts/${accountId}/permanent`);
      setDeleteModal(null);
      setFeedback({
        type: 'success',
        text: res.data?.message || 'WhatsApp account deleted from database successfully.'
      });
      fetchAccounts();
      checkDetectedMeta();
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || 'Failed to delete account from database'
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div>
      <AiwavoHeader
        title="WhatsApp Accounts"
        subtitle="Meta WhatsApp Cloud API v21.0 WABA & Phone Number Management"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="wa-accounts-container">
        {/* Alert / Feedback Notification */}
        {feedback.text && (
          <div className={`alert alert-${feedback.type} alert-dismissible fade show mb-4 shadow-sm`} role="alert">
            <div className="d-flex align-items-center gap-2">
              <i className={`bi ${feedback.type === 'success' ? 'bi-check-circle-fill' : 'bi-exclamation-triangle-fill'} fs-5`}></i>
              <div>{feedback.text}</div>
            </div>
            <button type="button" className="btn-close" onClick={() => setFeedback({ type: '', text: '' })}></button>
          </div>
        )}

        {/* SuperAdmin Number Allocation Warning Banner (Commented out per request) */}
        {/*
        {readiness && readiness.hasAllocatedNumbers === false && (
          <div className="alert alert-warning border border-warning-subtle shadow-sm rounded-3 p-3 mb-4 d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3" style={{ backgroundColor: '#fffbeb' }}>
            <div className="d-flex align-items-center gap-3">
              <div className="p-2 bg-warning bg-opacity-25 rounded-circle text-dark fs-4">
                <i className="bi bi-shield-lock-fill text-warning"></i>
              </div>
              <div>
                <strong className="d-block text-dark">No WhatsApp Numbers Allocated by Super Admin</strong>
                <span className="small text-secondary">
                  This business workspace has not been assigned any phone numbers in the <strong>Number Allocation & Approval Matrix</strong>. A Super Admin must allocate an approved number before you can connect.
                </span>
              </div>
            </div>
            {isSuperAdmin && (
              <Link to="/admin/numbers" className="btn btn-sm btn-warning text-dark fw-bold text-nowrap">
                <i className="bi bi-diagram-3-fill me-1"></i> Allocate Numbers in Matrix &rarr;
              </Link>
            )}
          </div>
        )}
        */}

        {/* Connected Numbers Redesign Shell matching reference screenshot */}
        <div className="wa-cn-shell mb-4">
          <div className="wa-cn-header">
            <h1 className="wa-cn-title">Connected Numbers</h1>

            <div className="d-flex align-items-center gap-2 flex-wrap">
              {canManageConnections && accounts.length === 0 && (
                <>
                  {detectedMeta && (
                    <button
                      type="button"
                      disabled={autoConnecting}
                      onClick={handleAutoConnect}
                      className="btn btn-sm btn-success fw-semibold"
                      style={{ borderRadius: '8px' }}
                    >
                      {autoConnecting ? 'Connecting...' : `Auto-Connect ${detectedMeta.displayName}`}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowAddNumberModal(true)}
                    className="btn btn-sm btn-success fw-semibold"
                    style={{ borderRadius: '8px' }}
                  >
                    <i className="bi bi-plus-circle me-1"></i>Add Number (OTP)
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={fetchAccounts}
                disabled={loading}
                className="wa-cn-refresh-btn"
              >
                <i className={`bi bi-arrow-clockwise ${loading ? 'spin' : ''}`}></i>
                <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
              </button>
            </div>
          </div>

          {loading ? (
            <div className="text-center py-5">
              <div className="spinner-border text-success" role="status"></div>
              <div className="text-muted small mt-2">Loading connected numbers...</div>
            </div>
          ) : accounts.length === 0 ? (
            <div className="text-center py-5 text-muted">
              <i className="bi bi-whatsapp fs-1 text-success opacity-50 d-block mb-2"></i>
              <h5 className="fw-bold text-dark">No Connected Numbers Found</h5>
              <p className="small mb-3">
                {canManageConnections
                  ? 'Connect your official WhatsApp Business number via OTP or Meta setup to begin sending broadcasts.'
                  : 'WhatsApp numbers for your workspace are allocated by the Platform Administrator.'}
              </p>
              {canManageConnections && (
                <button
                  type="button"
                  onClick={() => setShowAddNumberModal(true)}
                  className="btn btn-success btn-sm fw-semibold px-3 py-2"
                  style={{ borderRadius: '8px' }}
                >
                  <i className="bi bi-plus-lg me-1"></i>Add Number (OTP)
                </button>
              )}
            </div>
          ) : (
            <div className="wa-cn-grid">
              {accounts.map((acc) => {
                const isConnected = acc.connection_status === 'CONNECTED' || acc.status === 'connected';
                const quality = String(acc.quality_rating || 'GREEN').toUpperCase();
                const qualityCls = quality === 'YELLOW' ? 'yellow' : quality === 'RED' ? 'red' : '';
                const qualityDesc =
                  quality === 'YELLOW'
                    ? 'Medium quality — some recipients reported or blocked messages.'
                    : quality === 'RED'
                      ? 'Low quality — sending may be restricted by Meta until quality improves.'
                      : 'High quality — your messages are being well received by recipients.';

                return (
                  <div key={acc.id} className="wa-cn-card">
                    <div className="wa-cn-card-top">
                      <div>
                        <div className="wa-cn-phone">{acc.phone_number}</div>
                        <div className="wa-cn-name">
                          {acc.display_name || acc.verified_name || 'WhatsApp Business'}
                        </div>
                      </div>
                      <span className={`wa-cn-active-pill ${isConnected ? '' : 'disconnected'}`}>
                        <i className={`bi ${isConnected ? 'bi-check-circle' : 'bi-slash-circle'}`}></i>
                        <span>{isConnected ? 'Active' : 'Inactive'}</span>
                      </span>
                    </div>

                    <div className="wa-cn-divider"></div>

                    <div className="wa-cn-metric-block">
                      <div className="wa-cn-metric-row">
                        <span className="wa-cn-metric-label">Quality rating</span>
                        <span className={`wa-cn-quality-pill ${qualityCls}`}>{quality}</span>
                      </div>
                      <div className="wa-cn-metric-desc">{qualityDesc}</div>
                    </div>

                    <div className="wa-cn-metric-block">
                      <div className="wa-cn-metric-row">
                        <span className="wa-cn-metric-label">Messaging tier</span>
                        <span className="wa-cn-tier-val">{acc.messaging_limit_tier || 'TIER_250'}</span>
                      </div>
                      <div className="wa-cn-metric-desc">
                        How many unique customers you can start a conversation with in a rolling 24 hours. Meta raises this automatically as you keep sending good-quality traffic.
                      </div>
                    </div>

                    {/* Deregister section commented out
                    <div className="wa-cn-divider"></div>

                    <div>
                      <div className="wa-cn-deregister-note">
                        Deregistering removes this number from the WhatsApp Cloud API. Sending and template submission stop until it is registered again &mdash; this is reversible.
                      </div>
                      {canDisconnectOrDelete && (
                        <button
                          type="button"
                          className="wa-cn-deregister-btn"
                          onClick={() => setDisconnectModal(acc)}
                        >
                          <i className="bi bi-x-circle"></i>
                          <span>Deregister</span>
                        </button>
                      )}
                    </div>
                    */}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Legacy sections below hidden to keep Connected Numbers clean */}
        {false && (
        <>
        {/* Page Title & Action Bar (Matching Reference Image) */}
        <div className="wa-page-title-bar">
          <div className="wa-page-title-left">
            <div className="wa-brand-square">
              <i className="bi bi-whatsapp"></i>
            </div>
            <div>
              <h1 className="wa-title-heading">Manage Your WhatsApp Accounts</h1>
              <p className="wa-title-subheading">
                Manage all WhatsApp accounts in one place.
              </p>
            </div>
          </div>

          {canManageConnections && (
            <div className="wa-page-title-actions">
              {detectedMeta && (
                <button
                  type="button"
                  disabled={autoConnecting}
                  onClick={handleAutoConnect}
                  className="wa-action-btn-green"
                  title="1-Click Connect Configured Meta WhatsApp Account"
                >
                  {autoConnecting ? (
                    <span className="spinner-border spinner-border-sm" role="status"></span>
                  ) : (
                    <i className="bi bi-lightning-charge-fill"></i>
                  )}
                  <span>⚡ Auto-Connect {detectedMeta.displayName}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowAddNumberModal(true)}
                className="wa-action-btn-green"
                title="Add and verify a new WhatsApp number via OTP inside this software"
              >
                <i className="bi bi-plus-circle-fill"></i>
                <span>+ Add Number (OTP)</span>
              </button>
            </div>
          )}
        </div>

        {/* 4 Metric / KPI Cards (Matching Reference Image) */}
        <div className="wa-kpi-grid">
          {/* 1. Connected Accounts */}
          <div className="wa-kpi-card">
            <div className="wa-kpi-icon-circle" style={{ background: '#ecfdf5', color: '#10b981' }}>
              <i className="bi bi-telephone-fill"></i>
            </div>
            <div className="wa-kpi-info">
              <span className="wa-kpi-value">
                {accounts.filter(a => a.connection_status === 'CONNECTED' || a.status === 'connected').length || accounts.length}
              </span>
              <span className="wa-kpi-label">Connected Accounts</span>
            </div>
          </div>

          {/* 2. Active Numbers */}
          <div className="wa-kpi-card">
            <div className="wa-kpi-icon-circle" style={{ background: '#ecfdf5', color: '#10b981' }}>
              <i className="bi bi-people-fill"></i>
            </div>
            <div className="wa-kpi-info">
              <span className="wa-kpi-value">{accounts.length}</span>
              <span className="wa-kpi-label">Active Numbers</span>
            </div>
          </div>

          {/* 3. Messages Today */}
          <div className="wa-kpi-card">
            <div className="wa-kpi-icon-circle" style={{ background: '#eff6ff', color: '#3b82f6' }}>
              <i className="bi bi-send-fill"></i>
            </div>
            <div className="wa-kpi-info">
              <span className="wa-kpi-value">0</span>
              <span className="wa-kpi-label">Messages Today</span>
            </div>
          </div>

          {/* 4. Total WABAs */}
          <div className="wa-kpi-card">
            <div className="wa-kpi-icon-circle" style={{ background: '#fff7ed', color: '#f97316' }}>
              <i className="bi bi-layers-fill"></i>
            </div>
            <div className="wa-kpi-info">
              <span className="wa-kpi-value">
                {new Set(accounts.map(a => a.waba_id)).size || (accounts.length > 0 ? accounts.length : 0)}
              </span>
              <span className="wa-kpi-label">Total WABAs</span>
            </div>
          </div>
        </div>

        {/* Multi-Account Info Banner (Matching Reference Image) - Temporarily Commented Out */}
        {/*
        {accounts.length > 0 && !loading && (
          <div className="wa-info-banner">
            <div className="wa-info-icon-circle">
              <i className="bi bi-info-lg"></i>
            </div>
            <div>
              <div className="wa-info-text-title">
                <span>{accounts.length} Connected WhatsApp {accounts.length === 1 ? 'Number' : 'Numbers'}</span>
                <span className="wa-info-pill">Multi-Account Enabled</span>
              </div>
              <p className="wa-info-desc">
                You can connect multiple phone numbers under the same or different WABAs. Broadcast campaigns can round-robin send across all numbers to increase throughput.
              </p>
            </div>
          </div>
        )}
        */}

        {/* Meta Developer In-Software Control Center (Owner / Admin) - Disabled per request */}
        {false && canManageConnections && accounts.length > 0 && !loading && (
          <div className="card border-0 shadow-sm mb-4" style={{ borderRadius: '14px', background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)' }}>
            <div className="card-header bg-white border-bottom py-3 d-flex align-items-center justify-content-between flex-wrap gap-2">
              <div className="d-flex align-items-center gap-2">
                <div className="p-2 rounded-circle bg-primary-subtle text-primary">
                  <i className="bi bi-cpu-fill fs-5"></i>
                </div>
                <div>
                  <h6 className="mb-0 fw-bold">Meta Developer In-Software Control Center</h6>
                  <p className="text-muted small mb-0">Meta Developer Console ke saare zaroori kaam ab aap seedhe CampaignFlow me aasani se kar sakte hain</p>
                </div>
              </div>
              <div className="d-flex align-items-center gap-2">
                <button
                  onClick={() => openTestModal(accounts[0]?.id)}
                  className="btn btn-sm btn-primary fw-semibold d-inline-flex align-items-center gap-2 shadow-xs"
                  style={{ backgroundColor: '#1877F2', borderColor: '#1877F2' }}
                >
                  <i className="bi bi-send-fill"></i>
                  <span>Send Test Message</span>
                </button>
                <button
                  onClick={handlePingWebhook}
                  disabled={pingingWebhook}
                  className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
                  title="Verify Webhook receiver readiness"
                >
                  {pingingWebhook ? <span className="spinner-border spinner-border-sm me-1"></span> : <i className="bi bi-broadcast"></i>}
                  <span>Ping Webhook</span>
                </button>
              </div>
            </div>
            <div className="card-body p-4">
              <div className="row g-3">
                {/* Tool 1: Test Messenger */}
                <div className="col-lg-4">
                  <div className="p-3 border rounded-3 bg-white h-100 shadow-xs d-flex flex-column justify-content-between">
                    <div>
                      <div className="d-flex align-items-center gap-2 mb-2">
                        <span className="badge bg-primary-subtle text-primary">Live Cloud API</span>
                        <strong className="small">Meta Test Messenger</strong>
                      </div>
                      <p className="text-secondary small mb-3">
                        Test the official <code>hello_world</code> template or custom text message on any mobile number without opening the Meta Developer Console.
                      </p>
                    </div>
                    <button
                      onClick={() => openTestModal(accounts[0]?.id)}
                      className="btn btn-sm btn-outline-primary w-100 fw-semibold"
                    >
                      <i className="bi bi-send me-1"></i> Open Test Messenger
                    </button>
                  </div>
                </div>

                {/* Tool 2: Webhook Credentials */}
                <div className="col-lg-4">
                  <div className="p-3 border rounded-3 bg-white h-100 shadow-xs d-flex flex-column justify-content-between">
                    <div>
                      <div className="d-flex align-items-center gap-2 mb-2">
                        <span className="badge bg-info-subtle text-info">Webhook Config</span>
                        <strong className="small">Webhook Live Status</strong>
                      </div>
                      <div className="small mb-2">
                        <span className="text-muted" style={{ fontSize: '0.75rem' }}>Callback URL:</span>
                        <div className="d-flex align-items-center justify-content-between bg-light p-1 rounded font-monospace small">
                          <span className="text-truncate me-1" style={{ maxWidth: '180px', fontSize: '0.72rem' }}>
                            {window.location.origin.replace('5173', '5000')}/api/webhooks/whatsapp
                          </span>
                          <button
                            className="btn btn-xs btn-link p-0 text-secondary"
                            onClick={() => {
                              navigator.clipboard.writeText(`${window.location.origin.replace('5173', '5000')}/api/webhooks/whatsapp`);
                              setFeedback({ type: 'success', text: 'Webhook Callback URL copied to clipboard!' });
                            }}
                            title="Copy Callback URL"
                          >
                            <i className="bi bi-clipboard"></i>
                          </button>
                        </div>
                      </div>
                      <div className="small mb-2">
                        <span className="text-muted" style={{ fontSize: '0.75rem' }}>Verify Token:</span>
                        <div className="d-flex align-items-center justify-content-between bg-light p-1 rounded font-monospace small">
                          <span style={{ fontSize: '0.72rem' }}>campaignflow_secure_webhook_token_2026</span>
                          <button
                            className="btn btn-xs btn-link p-0 text-secondary"
                            onClick={() => {
                              navigator.clipboard.writeText('campaignflow_secure_webhook_token_2026');
                              setFeedback({ type: 'success', text: 'Verify Token copied to clipboard!' });
                            }}
                            title="Copy Verify Token"
                          >
                            <i className="bi bi-clipboard"></i>
                          </button>
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={handlePingWebhook}
                      disabled={pingingWebhook}
                      className="btn btn-sm btn-outline-secondary w-100"
                    >
                      <i className="bi bi-broadcast me-1"></i> Verify Webhook Health
                    </button>
                  </div>
                </div>

                {/* Tool 3: In-Software WhatsApp Operations */}
                <div className="col-lg-4">
                  <div className="p-3 border rounded-3 bg-white h-100 shadow-xs d-flex flex-column justify-content-between">
                    <div>
                      <div className="d-flex align-items-center gap-2 mb-2">
                        <span className="badge bg-success-subtle text-success">All-In-One</span>
                        <strong className="small">WhatsApp Operations Suite</strong>
                      </div>
                      <p className="text-secondary small mb-3">
                        Launch marketing broadcast campaigns, chat in real-time 2-way inbox, and sync approved Meta templates.
                      </p>
                    </div>
                    <div className="d-grid gap-1">
                      <Link to="/campaigns" className="btn btn-sm btn-outline-success text-start py-1" style={{ fontSize: '0.78rem' }}>
                        <i className="bi bi-megaphone-fill me-1 text-success"></i> Launch Broadcast Campaign
                      </Link>
                      <Link to="/inbox" className="btn btn-sm btn-outline-primary text-start py-1" style={{ fontSize: '0.78rem' }}>
                        <i className="bi bi-chat-dots-fill me-1 text-primary"></i> Two-Way Live Chat Inbox
                      </Link>
                      <Link to="/templates" className="btn btn-sm btn-outline-secondary text-start py-1" style={{ fontSize: '0.78rem' }}>
                        <i className="bi bi-file-earmark-text-fill me-1 text-secondary"></i> Sync & Create Meta Templates
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Embedded Signup Onboarding Banner (If no account connected) */}
        {accounts.length === 0 && !loading && (
          canManageConnections ? (
            <>
              {detectedMeta && (
                <div className="card border-0 shadow-sm mb-4" style={{ background: 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)', borderRadius: '14px', borderLeft: '6px solid #10b981' }}>
                  <div className="card-body p-4 p-md-5">
                    <div className="row align-items-center">
                      <div className="col-lg-8">
                        <div className="d-flex align-items-center gap-2 mb-2">
                          <span className="badge bg-success text-white px-3 py-1 fw-bold">
                            ⚡ LIVE META ACCOUNT DETECTED
                          </span>
                          <span className="badge bg-white text-success border border-success fw-semibold">
                            Quality: {detectedMeta.qualityRating || 'GREEN'} • {detectedMeta.codeVerificationStatus || 'VERIFIED'}
                          </span>
                        </div>
                        <h3 className="fw-bold text-dark mb-2">
                          Connect {detectedMeta.displayName} ({detectedMeta.phoneNumber})
                        </h3>
                        <p className="text-secondary mb-4" style={{ maxWidth: '640px' }}>
                          Your Meta WhatsApp Business account and Cloud API credentials are active (WABA ID: <code>{detectedMeta.wabaId}</code>). No manual setup required in Facebook Developer Console. Connect directly with 1 click!
                        </p>
                        <div className="d-flex flex-wrap align-items-center gap-3">
                          <button
                            type="button"
                            disabled={autoConnecting}
                            onClick={handleAutoConnect}
                            className="btn btn-success btn-lg d-inline-flex align-items-center gap-2 px-4 py-3 fw-bold shadow"
                            style={{ borderRadius: '10px' }}
                          >
                            {autoConnecting ? (
                              <>
                                <span className="spinner-border spinner-border-sm" role="status"></span>
                                <span>Connecting & Syncing Meta Account...</span>
                              </>
                            ) : (
                              <>
                                <i className="bi bi-lightning-charge-fill fs-5"></i>
                                <span>⚡ 1-Click Connect & Activate ({detectedMeta.phoneNumber})</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowAddNumberModal(true)}
                            className="btn btn-outline-success py-3 px-3 fw-semibold"
                            style={{ borderRadius: '10px' }}
                          >
                            <i className="bi bi-plus-circle me-1"></i> + Add Number (OTP)
                          </button>
                        </div>
                      </div>
                      <div className="col-lg-4 text-center mt-4 mt-lg-0">
                        <div className="p-4 bg-white rounded-circle shadow-sm d-inline-block border border-success-subtle">
                          <i className="bi bi-whatsapp text-success" style={{ fontSize: '4.5rem' }}></i>
                        </div>
                        <div className="mt-2 fw-bold text-success fs-5">{detectedMeta.phoneNumber}</div>
                        <div className="text-muted small">{detectedMeta.displayName} • Cloud API v21.0</div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {!detectedMeta && (
                <div className="card border-0 shadow-sm mb-4" style={{ background: 'linear-gradient(135deg, #f0fdf4 0%, #e0f2fe 100%)', borderRadius: '14px' }}>
                  <div className="card-body p-4 p-md-5">
                    <div className="row align-items-center">
                      <div className="col-lg-8 mb-4 mb-lg-0">
                        <span className="badge bg-success-subtle text-success border border-success-subtle mb-2 px-3 py-1 fw-bold">
                          DIRECT META CLOUD API
                        </span>
                        <h3 className="fw-bold text-dark mb-2">Connect Your WhatsApp Business Number in 2 Minutes</h3>
                        <p className="text-secondary mb-4" style={{ maxWidth: '640px' }}>
                          No Facebook login popup required. Click <strong>&ldquo;+ Add Number (OTP)&rdquo;</strong> to add a new phone number or connect an existing Meta-provided number directly via OTP verification!
                        </p>

                        {/* 4-Step Visual Onboarding Tracker */}
                        <div className="row g-2 mb-4">
                          <div className="col-6 col-md-3">
                            <div className="p-2 bg-white rounded shadow-xs text-center border">
                              <div className="fw-bold text-primary small">1. Enter Number</div>
                              <div className="text-muted" style={{ fontSize: '0.72rem' }}>Add or pick from WABA</div>
                            </div>
                          </div>
                          <div className="col-6 col-md-3">
                            <div className="p-2 bg-white rounded shadow-xs text-center border">
                              <div className="fw-bold text-primary small">2. Request OTP</div>
                              <div className="text-muted" style={{ fontSize: '0.72rem' }}>SMS or Voice Call</div>
                            </div>
                          </div>
                          <div className="col-6 col-md-3">
                            <div className="p-2 bg-white rounded shadow-xs text-center border">
                              <div className="fw-bold text-primary small">3. Verify Phone</div>
                              <div className="text-muted" style={{ fontSize: '0.72rem' }}>OTP verification</div>
                            </div>
                          </div>
                          <div className="col-6 col-md-3">
                            <div className="p-2 bg-white rounded shadow-xs text-center border">
                              <div className="fw-bold text-success small">4. Live Inbox Ready</div>
                              <div className="text-muted" style={{ fontSize: '0.72rem' }}>Instant chat & campaigns</div>
                            </div>
                          </div>
                        </div>

                        {readiness && readiness.hasAllocatedNumbers === false ? (
                          <div className="d-flex flex-wrap align-items-center gap-2">
                            <Link to="/settings" className="btn btn-outline-dark btn-lg fw-semibold" style={{ borderRadius: '10px' }}>
                              <i className="bi bi-gear-fill me-1"></i> Configure Meta App
                            </Link>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setShowAddNumberModal(true)}
                            className="btn btn-success btn-lg d-inline-flex align-items-center gap-2 px-4 py-2 fw-bold shadow-sm"
                            style={{ borderRadius: '10px' }}
                          >
                            <i className="bi bi-plus-circle-fill fs-5"></i>
                            <span>+ Add Number (OTP)</span>
                          </button>
                        )}
                      </div>

                      <div className="col-lg-4 text-center">
                        <div className="p-4 bg-white rounded-circle shadow-sm d-inline-block">
                          <i className="bi bi-whatsapp text-success" style={{ fontSize: '4.5rem' }}></i>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div
              className="card border-0 shadow-sm mb-4 text-center py-5 px-4 d-flex flex-column align-items-center justify-content-center"
              style={{
                borderRadius: '16px',
                background: '#ffffff',
                border: '1px solid #edf2f7'
              }}
            >
              <div
                className="d-flex align-items-center justify-content-center mb-3 shadow-xs"
                style={{
                  width: '68px',
                  height: '68px',
                  minWidth: '68px',
                  minHeight: '68px',
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, rgba(5, 150, 105, 0.1) 0%, rgba(13, 121, 108, 0.15) 100%)',
                  border: '1px solid rgba(5, 150, 105, 0.2)',
                  color: '#059669'
                }}
              >
                <i className="bi bi-shield-lock-fill" style={{ fontSize: '1.9rem', color: '#059669' }}></i>
              </div>
              <h4 className="fw-bold mb-2 text-dark" style={{ fontSize: '1.25rem' }}>WhatsApp Channel Managed by Administrator</h4>
              <p className="text-secondary mx-auto mb-0" style={{ maxWidth: '540px', fontSize: '0.92rem', lineHeight: '1.55' }}>
                WhatsApp accounts and phone numbers for your workspace are managed by the Platform Administrator. As soon as the Administrator allocates a number to your business, it will appear here automatically.
              </p>
            </div>
          )
        )}

        {/* Connected Accounts Header + View Switcher */}
        {accounts.length > 0 && (
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
            <h5 className="fw-bold text-dark mb-0">
              Connected Numbers ({accounts.length})
            </h5>
            <div className="btn-group btn-group-sm">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`btn ${viewMode === 'table' ? 'btn-success' : 'btn-outline-secondary'}`}
                title="Table View"
              >
                <i className="bi bi-table me-1"></i>Table
              </button>
              <button
                type="button"
                onClick={() => setViewMode('box')}
                className={`btn ${viewMode === 'box' ? 'btn-success' : 'btn-outline-secondary'}`}
                title="Box / Cards View"
              >
                <i className="bi bi-grid-3x3-gap-fill me-1"></i>Box
              </button>
            </div>
          </div>
        )}

        {/* Connected Accounts Table or Box Grid */}
        <div className="row g-4 mb-4">
          {loading ? (
            <div className="text-center py-5">
              <div className="spinner-border text-success" role="status"></div>
              <div className="text-muted small mt-2">Loading WhatsApp accounts...</div>
            </div>
          ) : accounts.length === 0 ? null : viewMode === 'table' ? (
            <div className="col-12">
              <div className="mc-card">
                <div className="table-responsive">
                  <table className="table mc-table align-middle mb-0">
                    <thead>
                      <tr>
                        <th>Account Name</th>
                        <th>Phone Number</th>
                        <th>Status</th>
                        <th>Quality &amp; Tier</th>
                        <th>Connected</th>
                        <th className="text-end">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {accounts.map((acc) => {
                        const isConnected = acc.connection_status === 'CONNECTED' || acc.status === 'connected';
                        return (
                          <tr key={acc.id}>
                            <td>
                              <div className="d-flex align-items-center gap-2">
                                <div className="wa-avatar-icon" style={{ width: '34px', height: '34px', fontSize: '0.95rem' }}>
                                  <i className="bi bi-whatsapp"></i>
                                </div>
                                <div>
                                  <div className="fw-bold text-dark">
                                    {acc.display_name || acc.verified_name || 'WhatsApp Account'}
                                  </div>
                                  {acc.is_primary ? (
                                    <span className="badge bg-success-subtle text-success border border-success-subtle" style={{ fontSize: '0.68rem' }}>
                                      <i className="bi bi-star-fill me-1"></i>Primary Default
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      className="btn btn-link p-0 text-success small text-decoration-none"
                                      style={{ fontSize: '0.72rem' }}
                                      onClick={() => handleSetPrimary(acc.id)}
                                      disabled={settingPrimaryId === acc.id}
                                    >
                                      {settingPrimaryId === acc.id ? 'Setting...' : 'Set Default'}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td>
                              <div className="d-inline-flex align-items-center gap-1 font-monospace small fw-semibold text-dark">
                                <span>{acc.phone_number}</span>
                                <button
                                  type="button"
                                  className="btn btn-link p-0 text-secondary"
                                  onClick={() => handleCopy(acc.phone_number, 'Phone number')}
                                  title="Copy Phone Number"
                                >
                                  <i className="bi bi-clipboard"></i>
                                </button>
                              </div>
                            </td>
                            <td>
                              <span className={`wa-status-pill ${isConnected ? '' : 'disconnected'}`}>
                                <span className="wa-status-dot"></span>
                                <span>{isConnected ? 'Connected' : 'Disconnected'}</span>
                              </span>
                            </td>
                            <td>
                              <div className="d-flex flex-wrap gap-1">
                                <span className="wa-badge-quality" style={{ fontSize: '0.72rem' }}>
                                  {acc.quality_rating || 'GREEN'}
                                </span>
                                <span className="wa-badge-tier" style={{ fontSize: '0.72rem' }}>
                                  {acc.messaging_limit_tier || 'TIER_250'}
                                </span>
                              </div>
                            </td>
                            <td className="small text-muted">
                              {formatConnectedDate(acc.created_at)}
                            </td>
                            <td className="text-end">
                              <div className="d-inline-flex align-items-center gap-1 flex-wrap justify-content-end">
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-secondary"
                                  style={{ borderRadius: '8px' }}
                                  onClick={() => handleVerifyAccount(acc.id)}
                                  disabled={verifyingId === acc.id}
                                  title="Verify Status"
                                >
                                  <i className="bi bi-shield-check"></i>
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-success"
                                  style={{ borderRadius: '8px' }}
                                  onClick={() => handleSyncTemplates(acc.id)}
                                  disabled={syncingId === acc.id}
                                  title="Sync Templates"
                                >
                                  <i className="bi bi-stack"></i>
                                </button>
                                <Link
                                  to="/inbox"
                                  className="btn btn-sm btn-outline-success"
                                  style={{ borderRadius: '8px' }}
                                  title="Inbox"
                                >
                                  <i className="bi bi-chat-dots"></i>
                                </Link>
                                <Link
                                  to={`/whatsapp/accounts/${acc.hash_id || encodeHashId(acc.id)}`}
                                  className="btn btn-sm btn-success fw-semibold"
                                  style={{ borderRadius: '8px' }}
                                  title="View Details"
                                >
                                  Details
                                </Link>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            accounts.map((acc) => {
              const isConnected = acc.connection_status === 'CONNECTED' || acc.status === 'connected';

              return (
                <div key={acc.id} className="col-12 col-xl-6">
                  <div className="wa-account-card">
                    {/* Top Row: Icon + Name/Badge/Phone + Status/Dots */}
                    <div className="wa-card-header-row">
                      <div className="wa-card-header-left">
                        <div className="wa-avatar-icon">
                          <i className="bi bi-whatsapp"></i>
                        </div>
                        <div>
                          <div className="wa-name-badge-row">
                            <h6 className="wa-account-name">
                              {acc.display_name || acc.verified_name || 'WhatsApp Account'}
                            </h6>
                            {acc.is_primary ? (
                              <span className="wa-primary-badge">
                                <i className="bi bi-star-fill"></i> Primary Default
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="wa-set-default-btn"
                                onClick={() => handleSetPrimary(acc.id)}
                                disabled={settingPrimaryId === acc.id}
                                title="Set as primary default sender"
                              >
                                {settingPrimaryId === acc.id ? (
                                  <span className="spinner-border spinner-border-sm" role="status"></span>
                                ) : (
                                  <i className="bi bi-star"></i>
                                )}
                                <span>Set Default</span>
                              </button>
                            )}
                          </div>
                          <div className="wa-phone-row">
                            <span>{acc.phone_number}</span>
                            <button
                              type="button"
                              className="wa-copy-btn"
                              onClick={() => handleCopy(acc.phone_number, 'Phone number')}
                              title="Copy Phone Number"
                            >
                              <i className="bi bi-clipboard"></i>
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="wa-card-header-right">
                        <span className={`wa-status-pill ${isConnected ? '' : 'disconnected'}`}>
                          <span className="wa-status-dot"></span>
                          <span>{isConnected ? 'Connected' : 'Disconnected'}</span>
                        </span>

                        <div className="dropdown">
                          <button
                            type="button"
                            className="btn btn-sm btn-link text-muted p-0"
                            data-bs-toggle="dropdown"
                            aria-expanded="false"
                            title="More options"
                          >
                            <i className="bi bi-three-dots-vertical fs-5"></i>
                          </button>
                          <ul className="dropdown-menu dropdown-menu-end shadow-sm">
                            <li>
                              <Link to={`/whatsapp/accounts/${acc.hash_id || encodeHashId(acc.id)}`} className="dropdown-item small">
                                <i className="bi bi-eye me-2 text-primary"></i> View Credentials
                              </Link>
                            </li>
                            {/* Token, Disconnect & Delete menu items commented out per request
                            <li>
                              <button
                                type="button"
                                className="dropdown-item small text-primary"
                                onClick={() => {
                                  setUpdateTokenModal(acc);
                                  setNewTokenInput('');
                                  setTokenUpdateError('');
                                }}
                              >
                                <i className="bi bi-key-fill me-2 text-warning"></i> Update Access Token
                              </button>
                            </li>
                            */}
                            {isSuper && (
                              <li>
                                <button
                                  type="button"
                                  className="dropdown-item small text-primary"
                                  onClick={() => openTestModal(acc.id)}
                                >
                                  <i className="bi bi-send me-2"></i> Send Test Message
                                </button>
                              </li>
                            )}
                            {/*
                            <li><hr className="dropdown-divider" /></li>
                            <li>
                              <button
                                type="button"
                                className="dropdown-item small text-warning"
                                onClick={() => setDisconnectModal(acc)}
                              >
                                <i className="bi bi-power me-2"></i> Disconnect
                              </button>
                            </li>
                            <li>
                              <button
                                type="button"
                                className="dropdown-item small text-danger"
                                onClick={() => setDeleteModal(acc)}
                              >
                                <i className="bi bi-trash3 me-2"></i> Delete
                              </button>
                            </li>
                            */}
                          </ul>
                        </div>
                      </div>
                    </div>

                    {/* WABA ID and Phone Number ID Boxes (Temporarily commented out per request) */}
                    {/*
                    <div className="wa-ids-grid">
                      <div className="wa-id-field">
                        <span className="wa-id-label">WABA ID</span>
                        <div className="wa-id-box">
                          <span className="wa-id-value">{acc.waba_id}</span>
                          <button
                            type="button"
                            className="wa-copy-btn"
                            onClick={() => handleCopy(acc.waba_id, 'WABA ID')}
                            title="Copy WABA ID"
                          >
                            <i className="bi bi-clipboard"></i>
                          </button>
                        </div>
                      </div>

                      <div className="wa-id-field">
                        <span className="wa-id-label">Phone Number ID</span>
                        <div className="wa-id-box">
                          <span className="wa-id-value">{acc.phone_number_id}</span>
                          <button
                            type="button"
                            className="wa-copy-btn"
                            onClick={() => handleCopy(acc.phone_number_id, 'Phone Number ID')}
                            title="Copy Phone Number ID"
                          >
                            <i className="bi bi-clipboard"></i>
                          </button>
                        </div>
                      </div>
                    </div>
                    */}

                    {/* Pills Row: Quality, Tier, Webhook */}
                    <div className="wa-badges-row">
                      <span className="wa-badge-quality">
                        <i className="bi bi-shield-check"></i> Quality: {acc.quality_rating || 'GREEN'}
                      </span>
                      <span className="wa-badge-tier">
                        <i className="bi bi-speedometer2"></i> Tier: {acc.messaging_limit_tier || 'TIER_250'}
                      </span>
                      <span className="wa-badge-webhook">
                        <i className="bi bi-link-45deg"></i> Webhook: Subscribed
                      </span>
                    </div>

                    {/* Dates & Verified Row */}
                    <div className="wa-dates-row">
                      <span>
                        <i className="bi bi-calendar3 me-1"></i> Connected: {formatConnectedDate(acc.created_at)}
                      </span>
                      <span className="text-success fw-semibold">
                        <i className="bi bi-check-circle me-1"></i> Verified: Yes
                      </span>
                    </div>

                    {/* Action Buttons: Row 1 (4 buttons) */}
                    <div className="wa-actions-row-1">
                      <button
                        type="button"
                        className="wa-btn-verify"
                        onClick={() => handleVerifyAccount(acc.id)}
                        disabled={verifyingId === acc.id}
                        title="Verify connection health check with Meta"
                      >
                        {verifyingId === acc.id ? (
                          <span className="spinner-border spinner-border-sm" role="status"></span>
                        ) : (
                          <i className="bi bi-shield-check"></i>
                        )}
                        <span>Verify Status</span>
                      </button>

                      <button
                        type="button"
                        className="wa-btn-sync"
                        onClick={() => handleSyncTemplates(acc.id)}
                        disabled={syncingId === acc.id}
                        title="Sync approved WhatsApp Templates"
                      >
                        {syncingId === acc.id ? (
                          <span className="spinner-border spinner-border-sm" role="status"></span>
                        ) : (
                          <i className="bi bi-stack"></i>
                        )}
                        <span>Sync Templates</span>
                      </button>

                      <Link to="/inbox" className="wa-btn-inbox" title="Go to WhatsApp Inbox">
                        <i className="bi bi-chat-dots"></i>
                        <span>Inbox</span>
                      </Link>

                      <Link
                        to={`/whatsapp/accounts/${acc.hash_id || encodeHashId(acc.id)}`}
                        className="wa-btn-details"
                        title="View Details & Credentials"
                      >
                        <i className="bi bi-info-circle"></i>
                        <span>Details</span>
                      </Link>

                      {/* Token button commented out per request
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-warning text-dark py-1 px-2 d-inline-flex align-items-center gap-1"
                        style={{ borderRadius: '8px', fontSize: '0.8rem', fontWeight: 600 }}
                        onClick={() => {
                          setUpdateTokenModal(acc);
                          setNewTokenInput('');
                          setTokenUpdateError('');
                        }}
                        title="Update Meta Access Token if expired or invalidated"
                      >
                        <i className="bi bi-key-fill"></i>
                        <span>Token</span>
                      </button>
                      */}
                    </div>

                    {/* Action Buttons: Row 2 (Disconnect & Delete - Commented out per request) */}
                    {/*
                    {canDisconnectOrDelete && (
                      <div className="wa-actions-row-2">
                        <button
                          type="button"
                          className="wa-btn-disconnect"
                          onClick={() => setDisconnectModal(acc)}
                          title="Disconnect WhatsApp Account"
                        >
                          <i className="bi bi-link-45deg"></i>
                          <span>Disconnect</span>
                        </button>

                        <button
                          type="button"
                          className="wa-btn-delete"
                          onClick={() => setDeleteModal(acc)}
                          title="Permanently Delete account from database"
                        >
                          <i className="bi bi-trash3"></i>
                          <span>Delete</span>
                        </button>
                      </div>
                    )}
                    */}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Live Platform Webhook Status Card */}
        <WebhookStatusCard className="mb-4" />
        </>
        )}

        {/* Disconnect Confirmation Modal */}
        {disconnectModal && (
          <div className="modal show d-block" tabIndex="-1" style={{ background: 'rgba(0,0,0,0.5)' }}>
            <div className="modal-dialog modal-dialog-centered">
              <div className="modal-content">
                <div className="modal-header">
                  <h5 className="modal-title fw-bold text-danger">
                    <i className="bi bi-exclamation-triangle-fill me-2"></i>
                    Deregister WhatsApp Number?
                  </h5>
                  <button type="button" className="btn-close" onClick={() => setDisconnectModal(null)}></button>
                </div>
                <div className="modal-body">
                  <p>
                    Are you sure you want to deregister <strong>{disconnectModal.display_name || disconnectModal.phone_number}</strong> ({disconnectModal.phone_number})?
                  </p>
                  <div className="alert alert-warning small">
                    Deregistering removes this number from active WhatsApp Cloud API sending and template submission until it is registered again &mdash; this is reversible. Existing chat history and contacts stay safe.
                  </div>
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setDisconnectModal(null)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => handleDisconnect(disconnectModal.id)}
                  >
                    Yes, Deregister Number
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Update Meta Access Token Modal */}
        {updateTokenModal && (
          <div className="modal show d-block" tabIndex="-1" style={{ background: 'rgba(0,0,0,0.55)' }}>
            <div className="modal-dialog modal-dialog-centered">
              <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '14px', overflow: 'hidden' }}>
                <div className="modal-header bg-primary text-white py-3">
                  <h5 className="modal-title fw-bold d-flex align-items-center gap-2 mb-0">
                    <i className="bi bi-key-fill"></i>
                    Update Meta Access Token
                  </h5>
                  <button type="button" className="btn-close btn-close-white" onClick={() => setUpdateTokenModal(null)}></button>
                </div>
                <form onSubmit={handleUpdateToken}>
                  <div className="modal-body p-4">
                    <p className="mb-2">
                      Update Access Token for <strong>{updateTokenModal.display_name || updateTokenModal.phone_number}</strong> ({updateTokenModal.phone_number}).
                    </p>
                    <div className="alert alert-info small mb-3">
                      <i className="bi bi-info-circle me-1"></i>
                      Paste a fresh <strong>Permanent System User Token</strong> from Meta Business Suite (or Developers Portal). We will verify the token with Meta immediately.
                    </div>

                    {tokenUpdateError && (
                      <div className="alert alert-danger small py-2 mb-3">
                        <i className="bi bi-exclamation-triangle-fill me-1"></i>
                        {tokenUpdateError}
                      </div>
                    )}

                    <div className="mb-3">
                      <label className="form-label small fw-bold">New Meta Access Token *</label>
                      <textarea
                        className="form-control font-monospace small"
                        rows="4"
                        placeholder="EAA..."
                        value={newTokenInput}
                        onChange={(e) => setNewTokenInput(e.target.value)}
                        required
                      />
                      <div className="form-text small text-muted">
                        Must start with <code>EAA...</code> and include <code>whatsapp_business_messaging</code> permissions.
                      </div>
                    </div>
                  </div>
                  <div className="modal-footer bg-light py-2">
                    <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setUpdateTokenModal(null)}>
                      Cancel
                    </button>
                    <button type="submit" className="btn btn-sm btn-primary" disabled={updatingToken || !newTokenInput.trim()}>
                      {updatingToken ? (
                        <>
                          <span className="spinner-border spinner-border-sm me-1" role="status"></span>
                          Verifying with Meta...
                        </>
                      ) : (
                        <>
                          <i className="bi bi-check2-circle me-1"></i>
                          Verify & Save Token
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* Delete Account From Database Modal */}
        {deleteModal && (
          <div className="modal show d-block" tabIndex="-1" style={{ background: 'rgba(0,0,0,0.55)' }}>
            <div className="modal-dialog modal-dialog-centered">
              <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '14px', overflow: 'hidden' }}>
                <div className="modal-header bg-danger text-white py-3">
                  <h5 className="modal-title fw-bold d-flex align-items-center gap-2 mb-0">
                    <i className="bi bi-trash3-fill"></i>
                    Delete Account from Database
                  </h5>
                  <button type="button" className="btn-close btn-close-white" onClick={() => setDeleteModal(null)}></button>
                </div>
                <div className="modal-body p-4">
                  <p className="mb-3">
                    Are you sure you want to permanently delete <strong>{deleteModal.display_name || deleteModal.phone_number}</strong> ({deleteModal.phone_number}) from the database?
                  </p>
                  <div className="p-3 rounded-3 mb-0" style={{ background: '#fef2f2', border: '1px solid #fecaca' }}>
                    <div className="d-flex gap-2">
                      <i className="bi bi-shield-exclamation text-danger fs-5 flex-shrink-0"></i>
                      <div className="small text-danger-emphasis">
                        <strong>Database Only Deletion:</strong> This action will permanently remove this account's records from our local MySQL database.
                        <div className="mt-1 text-muted" style={{ fontSize: '0.78rem' }}>
                          ✓ Your WhatsApp Business Account on Meta/Facebook will <u>not</u> be deleted and remains completely safe.
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="modal-footer bg-light py-2">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary px-3"
                    onClick={() => setDeleteModal(null)}
                    disabled={deletingId === deleteModal.id}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger px-3 fw-semibold shadow-xs"
                    disabled={deletingId === deleteModal.id}
                    onClick={() => handleDelete(deleteModal.id)}
                  >
                    {deletingId === deleteModal.id ? (
                      <>
                        <span className="spinner-border spinner-border-sm me-1" role="status"></span>
                        Deleting...
                      </>
                    ) : (
                      <>
                        <i className="bi bi-trash3-fill me-1"></i>
                        Yes, Delete from Database
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Update Meta Access Token Modal */}
        {updateTokenModal && (
          <div className="modal show d-block" tabIndex="-1" style={{ background: 'rgba(0,0,0,0.55)' }}>
            <div className="modal-dialog modal-dialog-centered">
              <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '14px', overflow: 'hidden' }}>
                <div className="modal-header bg-primary text-white py-3">
                  <h5 className="modal-title fw-bold d-flex align-items-center gap-2 mb-0">
                    <i className="bi bi-key-fill"></i>
                    Update Meta Access Token
                  </h5>
                  <button type="button" className="btn-close btn-close-white" onClick={() => setUpdateTokenModal(null)}></button>
                </div>
                <form onSubmit={handleUpdateToken}>
                  <div className="modal-body p-4">
                    <p className="mb-2">
                      Update Access Token for <strong>{updateTokenModal.display_name || updateTokenModal.phone_number}</strong> ({updateTokenModal.phone_number}).
                    </p>
                    <div className="alert alert-info small mb-3">
                      <i className="bi bi-info-circle me-1"></i>
                      Paste a fresh <strong>Permanent System User Token</strong> from Meta Business Suite (or Developers Portal). We will verify the token with Meta immediately.
                    </div>

                    {tokenUpdateError && (
                      <div className="alert alert-danger small py-2 mb-3">
                        <i className="bi bi-exclamation-triangle-fill me-1"></i>
                        {tokenUpdateError}
                      </div>
                    )}

                    <div className="mb-3">
                      <label className="form-label small fw-bold">New Meta Access Token *</label>
                      <textarea
                        className="form-control font-monospace small"
                        rows="4"
                        placeholder="EAA..."
                        value={newTokenInput}
                        onChange={(e) => setNewTokenInput(e.target.value)}
                        required
                      />
                      <div className="form-text small text-muted">
                        Must start with <code>EAA...</code> and include <code>whatsapp_business_messaging</code> permissions.
                      </div>
                    </div>
                  </div>
                  <div className="modal-footer bg-light py-2">
                    <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setUpdateTokenModal(null)}>
                      Cancel
                    </button>
                    <button type="submit" className="btn btn-sm btn-primary" disabled={updatingToken || !newTokenInput.trim()}>
                      {updatingToken ? (
                        <>
                          <span className="spinner-border spinner-border-sm me-1" role="status"></span>
                          Verifying with Meta...
                        </>
                      ) : (
                        <>
                          <i className="bi bi-check2-circle me-1"></i>
                          Verify & Save Token
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* Meta Test Messenger Modal (In-Software Meta Developer Testing Tool - SuperAdmin Only) */}
        {isSuper && testModal.isOpen && (
          <div className="modal show d-block" tabIndex="-1" style={{ background: 'rgba(15, 23, 42, 0.75)', backdropFilter: 'blur(4px)', zIndex: 1060 }}>
            <div className="modal-dialog modal-dialog-centered">
              <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '16px', overflow: 'hidden' }}>
                <div
                  className="modal-header py-3 text-white"
                  style={{ background: 'linear-gradient(135deg, #1877F2 0%, #0369a1 100%)' }}
                >
                  <div className="d-flex align-items-center gap-2">
                    <i className="bi bi-send-fill fs-5"></i>
                    <h5 className="modal-title fw-bold mb-0">Meta Test Messenger</h5>
                  </div>
                  <button type="button" className="btn-close btn-close-white" onClick={closeTestModal}></button>
                </div>

                <form onSubmit={handleSendTestMessage}>
                  <div className="modal-body p-4 bg-white">
                    <p className="text-secondary small mb-3">
                      Send a direct official Meta Cloud API test message and verify real-time delivery status without opening the Meta Developer Console.
                    </p>

                    {testModal.error && (
                      <div className="alert alert-danger p-2 small mb-3 d-flex align-items-center gap-2">
                        <i className="bi bi-exclamation-octagon-fill fs-5 flex-shrink-0"></i>
                        <div>{testModal.error}</div>
                      </div>
                    )}

                    {testModal.result && (
                      <div className="alert alert-success p-3 small mb-3 border border-success-subtle bg-success-subtle rounded-3">
                        <div className="d-flex align-items-center gap-2 mb-2 fw-bold text-success fs-6">
                          <i className="bi bi-check-circle-fill"></i> Message Sent Successfully via Meta Cloud API!
                        </div>
                        <div className="mb-1"><strong>Recipient:</strong> +{testModal.result.recipientPhone}</div>
                        <div className="mb-1"><strong>Sender:</strong> {testModal.result.account?.displayName} ({testModal.result.account?.phoneNumber})</div>
                        <div className="mb-1">
                          <strong>Meta Message ID:</strong> <code className="text-dark bg-white px-2 py-1 rounded font-monospace">{testModal.result.messageId}</code>
                        </div>
                        <div className="text-muted mt-2" style={{ fontSize: '0.74rem' }}>
                          <i className="bi bi-shield-check text-success me-1"></i> Verified by WhatsApp Cloud API v21.0
                        </div>
                      </div>
                    )}

                    {/* Sender Account */}
                    <div className="mb-3">
                      <label className="form-label small fw-bold">Sender WhatsApp Account</label>
                      <select
                        className="form-select form-select-sm"
                        value={testModal.accountId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          const sel = accounts.find(a => String(a.id) === String(nextId));
                          const isSand = sel?.phone_number?.includes('555-199') || sel?.phone_number?.startsWith('+1 555');
                          setTestModal(prev => ({
                            ...prev,
                            accountId: nextId,
                            templateName: isSand ? 'hello_world' : 'welcome_msg',
                            error: null,
                            result: null
                          }));
                        }}
                        required
                      >
                        {accounts.map(acc => (
                          <option key={acc.id} value={acc.id}>
                            {acc.display_name} ({acc.phone_number}) {acc.is_primary ? '★ Primary' : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Recipient Phone */}
                    <div className="mb-3">
                      <label className="form-label small fw-bold">
                        Recipient Mobile Number <span className="text-danger">*</span>
                      </label>
                      <CountryPhoneInput
                        value={testModal.recipientPhone}
                        onChange={(val) => setTestModal({ ...testModal, recipientPhone: val })}
                        placeholder="8601467210"
                        required
                      />
                      <div className="form-text small" style={{ fontSize: '0.74rem' }}>
                        Select country code (e.g., India +91) and enter recipient WhatsApp number.
                      </div>
                    </div>

                    {/* Message Type */}
                    <div className="mb-3">
                      <label className="form-label small fw-bold">Message Format</label>
                      <div className="d-flex flex-column gap-2 bg-light p-3 rounded border">
                        <div className="form-check">
                          <input
                            className="form-check-input"
                            type="radio"
                            name="testMsgType"
                            id="typeTemplate"
                            checked={testModal.messageType === 'template'}
                            onChange={() => setTestModal({ ...testModal, messageType: 'template' })}
                          />
                          <label className="form-check-label small" htmlFor="typeTemplate">
                            <strong>Approved WhatsApp Template (Recommended)</strong>
                            <div className="text-muted" style={{ fontSize: '0.74rem' }}>
                              Delivers to any verified destination number (for live numbers, use approved templates like <code>welcome_msg</code>).
                            </div>
                          </label>
                        </div>

                        {testModal.messageType === 'template' && (() => {
                          const currentAcc = accounts.find(a => String(a.id) === String(testModal.accountId)) || accounts[0];
                          const isCurrentSandbox = currentAcc?.phone_number?.includes('555-199') || currentAcc?.phone_number?.startsWith('+1 555');

                          return (
                            <div className="ms-4 mt-2">
                              <label className="form-label small fw-bold mb-1">Choose Approved Template</label>
                              <select
                                className="form-select form-select-sm"
                                value={testModal.templateName}
                                onChange={(e) => setTestModal({ ...testModal, templateName: e.target.value })}
                              >
                                <option value="welcome_msg">welcome_msg (Language: en, Approved for +91 Indian Numbers) ★ Recommended</option>
                                <option value="hello">hello (Language: en, Approved)</option>
                                <option value="autumn_flash_sale_v1">autumn_flash_sale_v1 (Language: en_US, Approved)</option>
                                {isCurrentSandbox && (
                                  <option value="hello_world">hello_world (Language: en_US, Meta Sandbox Test numbers only)</option>
                                )}
                              </select>

                              {!isCurrentSandbox && (
                                <div className="alert alert-info py-1 px-2 mt-2 mb-0 small" style={{ fontSize: '0.74rem' }}>
                                  <i className="bi bi-shield-check me-1 text-primary"></i>
                                  <strong>Live Indian Number Selected:</strong> Real registered numbers ({currentAcc?.phone_number || '+91 86014 67210'}) send approved WABA templates like <code>welcome_msg</code>. <em>(Sandbox-only templates like <code>hello_world</code> are restricted by Meta)</em>.
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        <div className="form-check mt-2">
                          <input
                            className="form-check-input"
                            type="radio"
                            name="testMsgType"
                            id="typeText"
                            checked={testModal.messageType === 'text'}
                            onChange={() => setTestModal({ ...testModal, messageType: 'text' })}
                          />
                          <label className="form-check-label small" htmlFor="typeText">
                            <strong>Custom Free-form Text Message</strong>
                            <div className="text-muted" style={{ fontSize: '0.74rem' }}>
                              24-hour active customer service session me text bhejne ke liye.
                            </div>
                          </label>
                        </div>
                      </div>
                    </div>

                    {testModal.messageType === 'text' && (
                      <div className="mb-3">
                        <label className="form-label small fw-bold">Custom Text Message Body</label>
                        <textarea
                          className="form-control form-control-sm"
                          rows="2"
                          value={testModal.textBody}
                          onChange={(e) => setTestModal({ ...testModal, textBody: e.target.value })}
                          placeholder="Enter message text..."
                        />
                      </div>
                    )}
                  </div>

                  <div className="modal-footer bg-light py-2">
                    <button type="button" className="btn btn-sm btn-outline-secondary" onClick={closeTestModal}>
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={testModal.sending}
                      className="btn btn-sm btn-primary fw-semibold shadow-xs"
                      style={{ backgroundColor: '#1877F2', borderColor: '#1877F2' }}
                    >
                      {testModal.sending ? (
                        <>
                          <span className="spinner-border spinner-border-sm me-1" role="status"></span>
                          Sending via Meta API...
                        </>
                      ) : (
                        <>
                          <i className="bi bi-send-fill me-1"></i> Send Test Message
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* In-Software New Phone Number + OTP Verification Modal */}
        <AddPhoneNumberModal
          isOpen={showAddNumberModal}
          onClose={() => setShowAddNumberModal(false)}
          onSuccess={(newAccount, msg) => {
            setFeedback({
              type: 'success',
              text: msg || `WhatsApp number ${newAccount?.phone_number || ''} verified and connected!`
            });
            fetchAccounts();
            checkDetectedMeta();
          }}
        />
      </div>
    </div>
  );
}
