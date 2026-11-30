import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import '../styles/dashboard.css';

function formatHealthDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (isNaN(d.getTime())) return '—';
  const day = d.toLocaleDateString('en-GB', { day: '2-digit' });
  const month = d.toLocaleDateString('en-US', { month: 'short' });
  const year = d.getFullYear();
  const time = d
    .toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
    .toUpperCase();
  return `${day} ${month}, ${year}, ${time}`;
}

export default function WhatsAppHealth() {
  const [accounts, setAccounts] = useState([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const loadHealth = useCallback(async (accountId = '', forceRefresh = false) => {
    try {
      if (forceRefresh) setRefreshing(true);
      else setLoading(true);

      const accRes = await api.get('/whatsapp/accounts');
      const accList = accRes.data?.success ? (accRes.data.data || []) : [];
      setAccounts(accList);

      let targetId = accountId || selectedAccountId;
      if (!targetId && accList.length > 0) {
        const primary = accList.find((a) => a.is_primary) || accList[0];
        targetId = String(primary.id);
        setSelectedAccountId(targetId);
      }

      const res = forceRefresh
        ? await api.post('/whatsapp/health/refresh', { accountId: targetId || undefined })
        : await api.get(`/whatsapp/health${targetId ? `?accountId=${encodeURIComponent(targetId)}` : ''}`);

      if (res.data?.success) {
        setHealth(res.data.data);
        if (forceRefresh) {
          setFeedback({ type: 'success', text: 'WhatsApp Health refreshed from Meta.' });
        }
      }
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || err.response?.data?.error?.message || 'Failed to load WhatsApp Health.'
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedAccountId]);

  useEffect(() => {
    loadHealth();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAccountChange = async (e) => {
    const nextId = e.target.value;
    setSelectedAccountId(nextId);
    setFeedback({ type: '', text: '' });
    await loadHealth(nextId, false);
  };

  const conn = health?.connection || {};
  const qual = health?.qualityRating || {};
  const allowance = health?.sendingAllowance || {};
  const tier = health?.messagingTier || {};
  const webhook = health?.webhookHealth || {};
  const tplSummary = health?.templateSummary || { counts: {}, total: 0 };
  const recentErrors = health?.recentErrors || [];

  const qualCode = String(qual.rating || 'UNKNOWN').toUpperCase();
  const qualClass =
    qualCode === 'GREEN'
      ? 'is-green'
      : qualCode === 'YELLOW'
        ? 'is-amber'
        : qualCode === 'RED'
          ? 'is-red'
          : 'is-slate';

  const tplEntries = Object.entries(tplSummary.counts || {}).filter(([, count]) => Number(count) > 0);

  return (
    <div className="wa-conn-viewport">
      {/* Top Header Card */}
      <div className="wa-profile-header-card mb-4">
        <div>
          <h1 className="wa-profile-page-title">WhatsApp Health</h1>
          <div className="wa-profile-sync-meta">
            Last checked: {formatHealthDate(health?.lastCheckedAt)}
          </div>
        </div>

        <div className="d-flex flex-wrap align-items-center gap-2">
          {accounts.length > 1 && (
            <select
              className="form-select form-select-sm"
              style={{ width: 'auto', minWidth: '210px', borderRadius: '8px' }}
              value={selectedAccountId}
              onChange={handleAccountChange}
              aria-label="Select WhatsApp Number"
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.phone_number} — {acc.display_name || 'WhatsApp'}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            className="wa-health-refresh-btn"
            onClick={() => loadHealth(selectedAccountId, true)}
            disabled={refreshing || loading}
          >
            <i className={`bi bi-arrow-clockwise ${refreshing ? 'wa-spin' : ''}`}></i>
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {feedback.text && (
        <div className={`alert alert-${feedback.type} alert-dismissible fade show shadow-sm mb-3`} role="alert">
          <div className="d-flex align-items-center gap-2 small">
            <i className={`bi ${feedback.type === 'success' ? 'bi-check-circle-fill text-success' : 'bi-exclamation-triangle-fill'} fs-5`}></i>
            <span>{feedback.text}</span>
          </div>
          <button type="button" className="btn-close" onClick={() => setFeedback({ type: '', text: '' })}></button>
        </div>
      )}

      {loading ? (
        <div className="wa-profile-card text-center py-5 text-muted">
          <div className="spinner-border text-success mb-2" role="status"></div>
          <div className="small">Checking WhatsApp Cloud API health...</div>
        </div>
      ) : (
        <>
          {/* Row 1: Connection Status & Quality Rating */}
          <div className="row g-4 mb-4">
            <div className="col-12 col-md-6 col-lg-4">
              <div className={`wa-health-accent-card ${conn.connected ? 'border-green' : 'border-red'} h-100`}>
                <div className="wa-health-card-head">
                  <i className="bi bi-link-45deg"></i>
                  <span>Connection Status</span>
                </div>
                <div className="mb-3">
                  <span className={`wa-health-pill ${conn.connected ? 'is-green' : 'is-red'}`}>
                    {String(conn.status || 'disconnected').toLowerCase()}
                  </span>
                </div>
                <p className="wa-health-desc mb-0">
                  {conn.description}
                </p>
                {!health?.hasAccount && (
                  <div className="mt-3">
                    <Link to="/connect" className="btn btn-sm btn-success fw-semibold" style={{ background: '#1cc861', borderColor: '#1cc861' }}>
                      Connect WhatsApp
                    </Link>
                  </div>
                )}
              </div>
            </div>

            <div className="col-12 col-md-6 col-lg-4">
              <div className={`wa-health-accent-card ${qualCode === 'GREEN' ? 'border-green' : qualCode === 'YELLOW' ? 'border-amber' : qualCode === 'RED' ? 'border-red' : 'border-slate'} h-100`}>
                <div className="wa-health-card-head">
                  <i className="bi bi-star"></i>
                  <span>Quality Rating</span>
                </div>
                <div className="mb-3">
                  <span className={`wa-health-pill ${qualClass}`}>
                    {qualCode}
                  </span>
                </div>
                <p className="wa-health-desc mb-0">
                  {qual.description}
                </p>
              </div>
            </div>
          </div>

          {/* Row 2: Sending Allowance */}
          <div className="wa-profile-card mb-4">
            <div className="d-flex align-items-center justify-content-between flex-wrap gap-3 mb-2">
              <div>
                <h2 className="wa-health-section-title mb-0">Sending allowance</h2>
                <div className="wa-health-sub">
                  Your business portfolio&apos;s limit, reported by Meta
                </div>
              </div>

              <div className="wa-health-allowance-stats">
                <span>
                  <strong className="wa-health-allowance-num">
                    {allowance.dailyLimit === null ? 'Unlimited' : Number(allowance.dailyLimit || 0).toLocaleString()}
                  </strong>{' '}
                  {allowance.dailyLimit !== null && <span className="text-muted">per day</span>}
                </span>
                <span className="text-muted">
                  {Number(allowance.usedLast24h || 0).toLocaleString()} used in the last 24h
                </span>
                {allowance.remaining !== null && (
                  <span className="wa-health-remaining">
                    {Number(allowance.remaining || 0).toLocaleString()} remaining
                  </span>
                )}
                <i
                  className="bi bi-info-circle text-success"
                  title="Rolling 24-hour unique customer limit shared across your Meta business portfolio"
                  style={{ cursor: 'help' }}
                ></i>
              </div>
            </div>

            <p className="wa-health-desc mb-0">
              The limit counts unique people messaged outside a customer service window, over a moving 24 hours, and is shared by every number in your business portfolio. Used and remaining are counted from messages sent through this platform &mdash; Meta publishes no remaining-quota API, so anything sent from other tools on the same portfolio is not included here.
            </p>
          </div>

          {/* Row 3: Messaging Tier & Webhook Health */}
          <div className="row g-4 mb-4">
            <div className="col-12 col-lg-4">
              <div className="wa-health-accent-card border-green h-100 d-flex flex-column justify-content-between">
                <div>
                  <div className="wa-health-card-head mb-2">
                    <i className="bi bi-graph-up"></i>
                    <span>Messaging Tier</span>
                  </div>
                  <div className="wa-health-tier-val mb-4">
                    <span>{tier.tier || 'TIER_250'}</span>
                    <i
                      className="bi bi-info-circle text-success ms-2"
                      title="Current daily messaging tier reported by Meta"
                      style={{ fontSize: '0.9rem', cursor: 'help' }}
                    ></i>
                  </div>
                </div>
                <p className="wa-health-desc mb-0">
                  {tier.description}
                </p>
              </div>
            </div>

            <div className="col-12 col-lg-5">
              <div className="wa-profile-card h-100">
                <h2 className="wa-health-section-title mb-2">Webhook Health</h2>

                <div className="d-flex align-items-center gap-2 mb-3">
                  <span className={`wh-status-dot ${webhook.active ? 'active' : 'error'}`}></span>
                  <span className="small fw-medium text-dark">
                    {webhook.active ? 'Active' : 'Issue Detected'}
                  </span>
                </div>

                <div className="wa-health-wh-rows mb-3">
                  <div className="wa-health-wh-row">
                    <span className="wa-health-wh-key">Last event</span>
                    <span className="wa-health-wh-val">{webhook.lastEventType || 'whatsapp_business_account'}</span>
                  </div>
                  <div className="wa-health-wh-row">
                    <span className="wa-health-wh-key">Received</span>
                    <span className="wa-health-wh-val">{formatHealthDate(webhook.lastWebhookReceived)}</span>
                  </div>
                  <div className="wa-health-wh-row">
                    <span className="wa-health-wh-key">Last event for your templates</span>
                    <span className="wa-health-wh-val">{formatHealthDate(webhook.lastTemplateEvent)}</span>
                  </div>
                </div>

                <p className="wa-health-desc mb-0">
                  Webhooks are how Meta tells this platform about delivery receipts and template approvals. No recent activity is normal on a quiet account, but it does mean statuses here may be out of date.
                </p>
              </div>
            </div>
          </div>

          {/* Row 4: Template Summary */}
          <div className="row g-4 mb-4">
            <div className="col-12 col-lg-6">
              <div className="wa-profile-card">
                <h2 className="wa-health-section-title mb-3">Template Summary</h2>

                <div className="d-flex flex-wrap gap-2 mb-3">
                  {tplEntries.length > 0 ? (
                    tplEntries.map(([statusKey, count]) => {
                      const cls =
                        statusKey === 'approved'
                          ? 'is-green'
                          : statusKey === 'pending'
                            ? 'is-amber'
                            : statusKey === 'rejected' || statusKey === 'pending_deletion'
                              ? 'is-red'
                              : 'is-slate';
                      return (
                        <span key={statusKey} className={`wa-health-pill ${cls}`}>
                          {statusKey}: {count}
                        </span>
                      );
                    })
                  ) : (
                    <span className="wa-health-pill is-slate">approved: 0</span>
                  )}
                </div>

                <p className="wa-health-desc mb-0">
                  Where your templates currently sit in Meta&apos;s review process. Only approved templates can be used to start a conversation.
                </p>
              </div>
            </div>
          </div>

          {/* Row 5: Recent Errors */}
          <div className="wa-profile-card">
            <div className="d-flex align-items-center gap-2 mb-3">
              <i className="bi bi-exclamation-triangle text-danger"></i>
              <h2 className="wa-health-section-title mb-0">Recent Errors</h2>
            </div>

            {recentErrors.length === 0 ? (
              <div className="small text-muted py-2">
                No recent WhatsApp errors recorded.
              </div>
            ) : (
              <div className="wa-health-errors-list">
                {recentErrors.map((errItem) => (
                  <div key={errItem.id} className="wa-health-error-item">
                    <div className="wa-health-error-code">{errItem.code || 'whatsapp_error'}</div>
                    <div className="wa-health-error-msg">{errItem.message}</div>
                    <div className="wa-health-error-time">{formatHealthDate(errItem.occurredAt)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
