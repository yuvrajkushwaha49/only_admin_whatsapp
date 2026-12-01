import React, { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';
import WhatsAppConnectButton from '../components/WhatsAppConnectButton';
import '../styles/dashboard.css';

export default function WhatsAppConnect() {
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;

  const [connectConfig, setConnectConfig] = useState(null);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const loadData = useCallback(async () => {
    try {
      const cfgRes = await api.get('/whatsapp/accounts/connect/start');
      if (cfgRes.data?.success) {
        setConnectConfig(cfgRes.data.data);
      }
    } catch (_) {
      // handled gracefully
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleConnectSuccess = (data) => {
    setFeedback({
      type: 'success',
      text: `WhatsApp Business Account "${data?.display_name || data?.phone_number || ''}" connected successfully!`
    });
    loadData();
  };

  const handleConnectError = (errMsg) => {
    setFeedback({
      type: 'danger',
      text: errMsg || 'Failed to complete Meta WhatsApp connection.'
    });
  };

  const isMetaConfigured = Boolean(connectConfig?.hasAppId && connectConfig?.hasConfigId);

  return (
    <div>
      <AiwavoHeader
        title="Connect"
        subtitle="Connect your WhatsApp Business Account directly via Meta Embedded Signup"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="wa-conn-viewport">
        {feedback.text && (
          <div className={`alert alert-${feedback.type} alert-dismissible fade show shadow-sm mb-3`} role="alert">
            <div className="d-flex align-items-center gap-2 small">
              <i className={`bi ${feedback.type === 'success' ? 'bi-check-circle-fill text-success' : 'bi-exclamation-triangle-fill'} fs-5`}></i>
              <span>{feedback.text}</span>
            </div>
            <button type="button" className="btn-close" onClick={() => setFeedback({ type: '', text: '' })}></button>
          </div>
        )}

        <div className="row g-4 align-items-start">
          {/* Left Column: Connect to Meta Card */}
          <div className="col-12 col-lg-8">
            <div className="wa-conn-card">
              {/* Top Underline Tab */}
              <div className="wa-conn-tabs">
                <button
                  type="button"
                  className="wa-conn-tab-btn active"
                >
                  <i className="bi bi-whatsapp"></i>
                  <span>Connect to Meta</span>
                </button>
              </div>

              {/* Body */}
              <div className="wa-conn-body">
                <div>
                  <div className="d-flex align-items-center justify-content-between gap-2 mb-3">
                    <h2 className="wa-conn-heading mb-0">Connect with Meta</h2>
                    <span className={`wa-conn-badge ${isMetaConfigured ? 'configured' : 'pending'}`}>
                      {isMetaConfigured ? 'Configured' : 'Setup Pending'}
                    </span>
                  </div>

                  <p className="wa-conn-desc">
                    Connect your WhatsApp Business Account directly through Meta. You&apos;ll sign in on Meta&apos;s side, pick or create your WhatsApp Business Account, and grant access &mdash; no manual copying of IDs or tokens required.
                  </p>

                  <div className="mt-4 d-flex flex-wrap align-items-center gap-3">
                    <WhatsAppConnectButton
                      variant="emerald"
                      buttonText="Connect your WhatsApp API"
                      onSuccess={handleConnectSuccess}
                      onError={handleConnectError}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: How Connecting Works Guide */}
          <div className="col-12 col-lg-4">
            <div className="wa-conn-guide-card">
              <div className="wa-conn-guide-header">
                <i className="bi bi-info-circle text-success"></i>
                <h2 className="wa-conn-guide-title">How connecting works</h2>
              </div>

              <p className="wa-conn-guide-text">
                Connecting happens on Meta&apos;s side. This app never asks you to copy an ID or a token &mdash; you sign in to Facebook, choose the business and number, and Meta hands the credentials back automatically.
              </p>

              <div className="wa-conn-guide-section">
                <h3>Before you start</h3>
                <p>
                  You need a Facebook account with admin access to your business, and a phone number that is not already registered on the WhatsApp consumer or Business app. If it is, delete that account first &mdash; Meta will not let the same number onto the API otherwise.
                </p>
              </div>

              <div className="wa-conn-guide-section">
                <h3>What the Meta popup asks for</h3>
                <p>
                  It walks you through picking or creating a Meta Business account and a WhatsApp Business Account, choosing the sending number, and verifying it by SMS or call. Leave the popup open until it finishes and returns you here.
                </p>
              </div>

              <div className="wa-conn-callout">
                Templates cannot be submitted to Meta for review until a valid connection exists &mdash; do this before creating your first WhatsApp template.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
