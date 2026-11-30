import React, { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { getSocket, initSocket } from '../services/socket';

function formatWebhookDate(val) {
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

export default function WebhookStatusCard({ className = '' }) {
  const [statusData, setStatusData] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchWebhookStatus = useCallback(async () => {
    try {
      const res = await api.get('/whatsapp/webhook/status');
      if (res.data?.success && res.data?.data) {
        setStatusData(res.data.data);
      }
    } catch (_) {
      // keep previous state on transient network error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWebhookStatus();

    const socket = getSocket() || initSocket();
    const handleLiveUpdate = () => {
      fetchWebhookStatus();
    };
    if (socket) {
      socket.on('webhook:status_updated', handleLiveUpdate);
    }

    const pollTimer = setInterval(fetchWebhookStatus, 60000);
    return () => {
      clearInterval(pollTimer);
      if (socket) {
        socket.off('webhook:status_updated', handleLiveUpdate);
      }
    };
  }, [fetchWebhookStatus]);

  const isActive = statusData ? Boolean(statusData.active) : true;
  const lastReceived = formatWebhookDate(statusData?.lastWebhookReceived);
  const statusLabel = statusData?.status || (loading ? '...' : 'ready');
  const httpStatusLabel = statusData?.httpStatus ?? (loading ? '...' : 200);
  const eventTypeLabel = statusData?.lastEventType || (loading ? '...' : '—');
  const errorLabel = statusData?.lastError || '—';
  const lastTemplateLabel = formatWebhookDate(statusData?.lastTemplateEvent);

  return (
    <div className={`wh-status-card ${className}`}>
      <div className="wh-status-header">
        <h2 className="wh-status-title">Webhook Status</h2>
      </div>

      <div className="wh-status-indicator">
        <span className={`wh-status-dot ${isActive ? 'active' : 'error'}`}></span>
        <span className="wh-status-indicator-text">
          {loading && !statusData ? 'Checking...' : (isActive ? 'Active' : 'Issue Detected')}
        </span>
      </div>

      <div className="wh-status-rows">
        <div className="wh-status-row">
          <strong className="wh-status-key">Last Webhook Received:</strong>{' '}
          <span className="wh-status-val">{lastReceived}</span>
        </div>

        <div className="wh-status-row">
          <strong className="wh-status-key">Status:</strong>{' '}
          <span className={`wh-status-val ${statusLabel === 'error' ? 'text-danger fw-semibold' : ''}`}>
            {statusLabel}
          </span>
        </div>

        <div className="wh-status-row">
          <strong className="wh-status-key">HTTP Status:</strong>{' '}
          <span className="wh-status-val">{httpStatusLabel}</span>
        </div>

        <div className="wh-status-row">
          <strong className="wh-status-key">Last Event Type:</strong>{' '}
          <span className="wh-status-val">{eventTypeLabel}</span>
        </div>

        <div className="wh-status-row">
          <strong className="wh-status-key">Last Error:</strong>{' '}
          <span className={`wh-status-val ${statusData?.lastError ? 'text-danger' : ''}`}>
            {errorLabel}
          </span>
        </div>

        <div className="wh-status-row">
          <strong className="wh-status-key">Last Event For Your Templates:</strong>{' '}
          <span className="wh-status-val">{lastTemplateLabel}</span>
        </div>
      </div>

      <p className="wh-status-footnote">
        This reflects the platform&apos;s shared webhook receiver &mdash; Meta allows only one callback URL, so this status is not exclusive to your company.
      </p>
    </div>
  );
}
