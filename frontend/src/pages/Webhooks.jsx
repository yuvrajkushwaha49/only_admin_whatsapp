import React, { useState, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';
import WebhookStatusCard from '../components/WebhookStatusCard';
import '../styles/dashboard.css';

export default function Webhooks() {
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;

  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [pinging, setPinging] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);

  const showToast = (type, text) => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4000);
  };

  const handleRefreshStatus = useCallback(async () => {
    try {
      setRefreshing(true);
      await api.get('/whatsapp/webhook/status');
      setRefreshKey((k) => k + 1);
      showToast('success', 'Webhook status refreshed.');
    } catch (err) {
      showToast('danger', err.response?.data?.message || 'Failed to refresh webhook status');
    } finally {
      setRefreshing(false);
    }
  }, []);

  const handlePingReceiver = async () => {
    try {
      setPinging(true);
      const res = await api.get('/whatsapp/webhook/ping');
      if (res.data?.success && res.data?.data) {
        setRefreshKey((k) => k + 1);
        showToast('success', `Webhook receiver is active (${res.data.data.status || 'ACTIVE'}).`);
      }
    } catch (err) {
      showToast('danger', err.response?.data?.message || 'Failed to ping webhook receiver');
    } finally {
      setPinging(false);
    }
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
              onClick={handleRefreshStatus}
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
        <WebhookStatusCard key={refreshKey} className="mb-4" />
      </div>
    </div>
  );
}
