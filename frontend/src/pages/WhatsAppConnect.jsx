import React, { useState, useEffect, useCallback } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';
import WhatsAppConnectButton from '../components/WhatsAppConnectButton';
import '../styles/dashboard.css';

export default function WhatsAppConnect() {
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;

  const [activeTab, setActiveTab] = useState('connect'); // 'connect' | 'test'
  const [connectConfig, setConnectConfig] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [loading, setLoading] = useState(true);

  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Test Connection state
  const [testingConn, setTestingConn] = useState(false);
  const [testResult, setTestResult] = useState(null);

  // 6-digit PIN Registration state
  const [pinValue, setPinValue] = useState('');
  const [registeringPin, setRegisteringPin] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [cfgRes, accRes] = await Promise.allSettled([
        api.get('/whatsapp/accounts/connect/start'),
        api.get('/whatsapp/accounts')
      ]);

      if (cfgRes.status === 'fulfilled' && cfgRes.value.data?.success) {
        setConnectConfig(cfgRes.value.data.data);
      }
      if (accRes.status === 'fulfilled' && accRes.value.data?.success) {
        const list = accRes.value.data.data || [];
        setAccounts(list);
        if (list.length > 0 && !selectedAccountId) {
          const primary = list.find((a) => a.is_primary) || list[0];
          setSelectedAccountId(String(primary.id));
        }
      }
    } catch (_) {
      // handled per promise
    } finally {
      setLoading(false);
    }
  }, [selectedAccountId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleConnectSuccess = (data) => {
    setFeedback({
      type: 'success',
      text: `WhatsApp Business Account "${data?.display_name || data?.phone_number || ''}" connected successfully! Switch to "Test Your Connection" to verify or register your 6-digit PIN.`
    });
    loadData();
  };

  const handleConnectError = (errMsg) => {
    setFeedback({
      type: 'danger',
      text: errMsg || 'Failed to complete Meta WhatsApp connection.'
    });
  };

  const selectedAccount = accounts.find((a) => String(a.id) === String(selectedAccountId)) || accounts[0] || null;

  const handleTestConnection = async () => {
    if (!selectedAccount) return;
    try {
      setTestingConn(true);
      setFeedback({ type: '', text: '' });
      const res = await api.post(`/whatsapp/accounts/${selectedAccount.id}/verify`);
      if (res.data?.success) {
        setTestResult(res.data.data);
        setFeedback({
          type: 'success',
          text: `Connection verified with Meta for ${res.data.data?.account?.phone_number || selectedAccount.phone_number}.`
        });
        loadData();
      }
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || err.response?.data?.error?.message || 'Failed to verify connection with Meta.'
      });
    } finally {
      setTestingConn(false);
    }
  };

  const handleRegisterPin = async (e) => {
    e.preventDefault();
    if (!selectedAccount) return;
    if (!/^\d{6}$/.test(pinValue.trim())) {
      setFeedback({ type: 'warning', text: 'Please enter a valid 6-digit numeric PIN.' });
      return;
    }

    try {
      setRegisteringPin(true);
      setFeedback({ type: '', text: '' });
      const res = await api.post(`/whatsapp/accounts/${selectedAccount.id}/register-pin`, {
        pin: pinValue.trim()
      });
      if (res.data?.success) {
        setPinValue('');
        setFeedback({
          type: 'success',
          text: res.data.message || 'Phone number registered with Meta successfully!'
        });
      }
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || err.response?.data?.error?.message || 'Failed to register phone number PIN with Meta.'
      });
    } finally {
      setRegisteringPin(false);
    }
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
          {/* Left Column: Connect Tabs Card */}
          <div className="col-12 col-lg-8">
            <div className="wa-conn-card">
              {/* Top Underline Tabs */}
              <div className="wa-conn-tabs">
                <button
                  type="button"
                  className={`wa-conn-tab-btn ${activeTab === 'connect' ? 'active' : ''}`}
                  onClick={() => setActiveTab('connect')}
                >
                  <i className="bi bi-whatsapp"></i>
                  <span>Connect to Meta</span>
                </button>
                <button
                  type="button"
                  className={`wa-conn-tab-btn ${activeTab === 'test' ? 'active' : ''}`}
                  onClick={() => setActiveTab('test')}
                >
                  <i className="bi bi-lightning-charge"></i>
                  <span>Test Your Connection</span>
                </button>
              </div>

              {/* Tab Body */}
              <div className="wa-conn-body">
                {activeTab === 'connect' ? (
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

                      {/*
                      {accounts.length > 0 && (
                        <Link
                          to="/whatsapp"
                          className="btn btn-outline-secondary fw-semibold"
                          style={{ borderRadius: '8px', padding: '10px 16px', fontSize: '0.88rem' }}
                        >
                          <i className="bi bi-telephone me-1"></i>
                          View Connected Numbers ({accounts.length})
                        </Link>
                      )}
                      */}
                    </div>
                  </div>
                ) : (
                  <div>
                    <h2 className="wa-conn-heading mb-2">Test Your Connection</h2>
                    <p className="wa-conn-desc mb-4">
                      Verify that this platform can reach Meta Cloud API and optionally register your connected number with a 6-digit PIN so it is ready to send messages.
                    </p>

                    {loading ? (
                      <div className="text-center py-4 text-muted">
                        <div className="spinner-border spinner-border-sm text-success me-2"></div>
                        <span className="small">Loading connected WhatsApp accounts...</span>
                      </div>
                    ) : accounts.length === 0 ? (
                      <div className="p-4 rounded-3 bg-light border text-center">
                        <i className="bi bi-whatsapp fs-2 text-success opacity-75 d-block mb-2"></i>
                        <div className="fw-semibold text-dark mb-1">No Connected WhatsApp Number Yet</div>
                        <p className="text-muted small mb-3">
                          Connect a WhatsApp Business Account in the &ldquo;Connect to Meta&rdquo; tab first, then return here to test your connection and register your 6-digit PIN.
                        </p>
                        <button
                          type="button"
                          onClick={() => setActiveTab('connect')}
                          className="btn btn-sm btn-success fw-semibold px-3"
                          style={{ background: '#1cc861', borderColor: '#1cc861', borderRadius: '8px' }}
                        >
                          Go to Connect to Meta
                        </button>
                      </div>
                    ) : (
                      <>
                        {/* Select Number + Test Connection Button */}
                        <div className="p-3 rounded-3 border bg-light mb-4">
                          <label className="form-label small fw-bold text-dark mb-2">
                            Select Connected Number
                          </label>
                          <div className="d-flex flex-wrap align-items-center gap-2">
                            <select
                              className="form-select"
                              style={{ maxWidth: '340px', borderRadius: '9px' }}
                              value={selectedAccount?.id || ''}
                              onChange={(e) => {
                                setSelectedAccountId(e.target.value);
                                setTestResult(null);
                              }}
                            >
                              {accounts.map((acc) => (
                                <option key={acc.id} value={acc.id}>
                                  {acc.phone_number} — {acc.display_name || acc.verified_name || 'WhatsApp Business'}
                                </option>
                              ))}
                            </select>

                            <button
                              type="button"
                              onClick={handleTestConnection}
                              disabled={testingConn}
                              className="btn fw-semibold text-white"
                              style={{ background: '#1cc861', borderColor: '#1cc861', borderRadius: '9px', padding: '0.5rem 1.1rem' }}
                            >
                              {testingConn ? (
                                <>
                                  <span className="spinner-border spinner-border-sm me-2"></span>
                                  <span>Testing...</span>
                                </>
                              ) : (
                                <>
                                  <i className="bi bi-lightning-charge me-1"></i>
                                  <span>Test Connection</span>
                                </>
                              )}
                            </button>
                          </div>

                          {testResult && (
                            <div className="mt-3 p-3 bg-white rounded-3 border border-success-subtle">
                              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                                <span className="fw-bold text-success small">
                                  <i className="bi bi-check-circle-fill me-1"></i>
                                  Meta Cloud API Reachable
                                </span>
                                <span className="badge bg-success-subtle text-success border border-success-subtle">
                                  Quality: {testResult.qualityRating || testResult.account?.quality_rating || 'GREEN'}
                                </span>
                              </div>
                              <div className="row g-2 small">
                                <div className="col-sm-6">
                                  <span className="text-muted">Display Phone Number:</span>{' '}
                                  <strong className="text-dark">
                                    {testResult.account?.phone_number || selectedAccount?.phone_number}
                                  </strong>
                                </div>
                                <div className="col-sm-6">
                                  <span className="text-muted">Verified Business Name:</span>{' '}
                                  <strong className="text-dark">
                                    {testResult.account?.verified_name || testResult.account?.display_name || selectedAccount?.display_name || 'Verified'}
                                  </strong>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Register Number with 6-Digit PIN */}
                        <div className="p-3 rounded-3 border bg-white">
                          <h6 className="fw-bold text-dark mb-1">Register Number with 6-Digit PIN</h6>
                          <p className="text-muted small mb-3">
                            Meta requires a number to be registered with a 6-digit two-step verification PIN before sending messages.
                          </p>
                          <form onSubmit={handleRegisterPin} className="d-flex flex-wrap align-items-center gap-2">
                            <input
                              type="password"
                              inputMode="numeric"
                              maxLength={6}
                              pattern="\d{6}"
                              className="form-control font-monospace"
                              style={{ maxWidth: '200px', borderRadius: '9px' }}
                              placeholder="Enter 6-digit PIN"
                              value={pinValue}
                              onChange={(e) => setPinValue(e.target.value.replace(/\D/g, '').slice(0, 6))}
                              required
                            />
                            <button
                              type="submit"
                              disabled={registeringPin || pinValue.length !== 6}
                              className="btn btn-outline-success fw-semibold"
                              style={{ borderRadius: '9px' }}
                            >
                              {registeringPin ? 'Registering...' : 'Register Number PIN'}
                            </button>
                          </form>
                        </div>
                      </>
                    )}
                  </div>
                )}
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

              <div className="wa-conn-guide-section">
                <h3>Register the number afterwards</h3>
                <p>
                  Meta requires a number to be registered with a 6-digit PIN before it can send anything, even once connected. Do that in the &ldquo;Test Your Connection&rdquo; tab &mdash; it appears there as soon as a connection exists.
                </p>
              </div>

              <div className="wa-conn-guide-section">
                <h3>Check it worked</h3>
                <p>
                  Use Test Your Connection to confirm this platform can reach Meta. A successful test shows the display phone number and the verified business name Meta has on file.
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
