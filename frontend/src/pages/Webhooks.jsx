import React, { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';
import WebhookStatusCard from '../components/WebhookStatusCard';
import { getSocket, initSocket } from '../services/socket';
import '../styles/dashboard.css';

function formatEventDate(val) {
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

export default function Webhooks() {
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;

  const [recentEvents, setRecentEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pinging, setPinging] = useState(false);
  const [pingMeta, setPingMeta] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const callbackUrl = `${window.location.origin}/api/webhooks/whatsapp`;

  const showToast = (type, text) => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4000);
  };

  const fetchEvents = useCallback(async (isManual = false) => {
    try {
      if (isManual) setRefreshing(true);
      const res = await api.get('/whatsapp/webhook/status');
      if (res.data?.success && res.data?.data) {
        setRecentEvents(res.data.data.recentEvents || []);
      }
      if (isManual) {
        showToast('success', 'Webhook status refreshed.');
      }
    } catch (err) {
      if (isManual) {
        showToast('danger', err.response?.data?.message || 'Failed to refresh webhook status');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchEvents();
    const socket = getSocket() || initSocket();
    const handleLiveUpdate = () => fetchEvents();
    if (socket) {
      socket.on('webhook:status_updated', handleLiveUpdate);
    }
    return () => {
      if (socket) {
        socket.off('webhook:status_updated', handleLiveUpdate);
      }
    };
  }, [fetchEvents]);

  const handlePingReceiver = async () => {
    try {
      setPinging(true);
      const res = await api.get('/whatsapp/webhook/ping');
      if (res.data?.success && res.data?.data) {
        setPingMeta(res.data.data);
        showToast('success', `Webhook receiver is active (${res.data.data.status || 'ACTIVE'}).`);
      }
    } catch (err) {
      showToast('danger', err.response?.data?.message || 'Failed to ping webhook receiver');
    } finally {
      setPinging(false);
    }
  };

  const handleCopyUrl = () => {
    navigator.clipboard.writeText(callbackUrl);
    setCopiedUrl(true);
    showToast('success', 'Webhook Callback URL copied!');
    setTimeout(() => setCopiedUrl(false), 2500);
  };

  return (
    <div>
      <AiwavoHeader
        title="Webhooks"
        subtitle="Real-time Meta Cloud API webhook health, template callbacks, and delivery event logs"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="mc-page-container" style={{ maxWidth: '1440px', margin: '0 auto' }}>
        {toastMsg && (
          <div
            className={`alert alert-${toastMsg.type} alert-dismissible fade show shadow-sm d-flex align-items-center gap-2 mb-3`}
            role="alert"
          >
            <i className={`bi ${toastMsg.type === 'success' ? 'bi-check-circle-fill text-success' : 'bi-info-circle-fill text-danger'} fs-5`}></i>
            <span className="small">{toastMsg.text}</span>
            <button type="button" className="btn-close" onClick={() => setToastMsg(null)}></button>
          </div>
        )}

        {/* Top Hero Banner */}
        <div className="mc-hero-banner">
          <div className="mc-hero-left">
            <div className="mc-hero-icon">
              <i className="bi bi-broadcast"></i>
            </div>
            <div>
              <h1 className="mc-hero-title">WhatsApp Webhooks</h1>
              <p className="mc-hero-subtitle">
                Monitor live Meta Cloud API webhook deliveries, template status callbacks, and receiver health.
              </p>
            </div>
          </div>

          <div className="cg-hero-actions">
            <button
              type="button"
              onClick={() => fetchEvents(true)}
              disabled={refreshing}
              className="cg-hero-btn-refresh"
            >
              <i className={`bi bi-arrow-clockwise ${refreshing ? 'spin' : ''}`}></i>
              <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
            </button>
            <button
              type="button"
              onClick={handlePingReceiver}
              disabled={pinging}
              className="mc-hero-btn-create"
            >
              {pinging ? (
                <span className="spinner-border spinner-border-sm" role="status"></span>
              ) : (
                <i className="bi bi-activity"></i>
              )}
              <span>{pinging ? 'Checking...' : 'Test Receiver'}</span>
            </button>
          </div>
        </div>

        {/* Live Webhook Status Card */}
        <WebhookStatusCard className="mb-4" />

        {/* Receiver Endpoint Details */}
        <div className="mc-card mb-4">
          <div className="mc-card-header mb-3">
            <h2 className="mc-card-title">Callback Endpoint Details</h2>
            <span className="badge bg-success-subtle text-success border border-success-subtle px-2 py-1">
              {pingMeta?.apiVersion || 'Meta Cloud API v21.0'}
            </span>
          </div>

          <div className="row g-3 align-items-center">
            <div className="col-12 col-lg-8">
              <label className="form-label small fw-semibold text-muted mb-1">Webhook Callback URL</label>
              <div className="input-group">
                <input
                  type="text"
                  className="form-control font-monospace small bg-light"
                  value={callbackUrl}
                  readOnly
                />
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="btn btn-outline-success fw-semibold"
                >
                  <i className={`bi ${copiedUrl ? 'bi-check2' : 'bi-clipboard'} me-1`}></i>
                  <span>{copiedUrl ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            <div className="col-12 col-lg-4">
              <label className="form-label small fw-semibold text-muted mb-1">Subscribed Webhook Fields</label>
              <div className="d-flex flex-wrap gap-2">
                {(pingMeta?.subscribedFields || ['messages', 'message_template_status_update']).map((field) => (
                  <span key={field} className="badge bg-light text-dark border px-2 py-1 font-monospace">
                    {field}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Recent Webhook Events Table */}
        <div className="mc-card">
          <div className="mc-card-header mb-3">
            <h2 className="mc-card-title">Recent Webhook Events ({recentEvents.length})</h2>
          </div>

          <div className="table-responsive">
            <table className="table mc-table align-middle mb-0">
              <thead>
                <tr>
                  <th>Received At</th>
                  <th>Event Type</th>
                  <th>Template Event</th>
                  <th>Status</th>
                  <th>HTTP</th>
                  <th>Error</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="6" className="text-center py-5 text-muted">
                      <div className="spinner-border spinner-border-sm text-success me-2" role="status"></div>
                      <span>Loading webhook events...</span>
                    </td>
                  </tr>
                ) : recentEvents.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="text-center py-5 text-muted small">
                      No webhook events logged yet. Incoming Meta callbacks will appear here automatically.
                    </td>
                  </tr>
                ) : (
                  recentEvents.map((ev) => (
                    <tr key={ev.id}>
                      <td className="small text-dark fw-medium">{formatEventDate(ev.received_at)}</td>
                      <td className="font-monospace small">{ev.event_type || 'whatsapp_business_account'}</td>
                      <td>
                        {ev.is_template_event ? (
                          <span className="badge bg-success-subtle text-success border border-success-subtle">Yes</span>
                        ) : (
                          <span className="text-muted small">—</span>
                        )}
                      </td>
                      <td>
                        <span className={`badge ${ev.status === 'error' ? 'bg-danger-subtle text-danger border border-danger-subtle' : 'bg-success-subtle text-success border border-success-subtle'}`}>
                          {ev.status || 'success'}
                        </span>
                      </td>
                      <td className="font-monospace small">{ev.http_status || 200}</td>
                      <td className="small text-danger">{ev.error_message || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
