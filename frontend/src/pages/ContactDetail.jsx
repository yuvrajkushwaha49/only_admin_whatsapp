import React, { useState, useEffect, useMemo } from 'react';
import { useParams, Link, useNavigate, useOutletContext } from 'react-router-dom';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid
} from 'recharts';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';
import CountryPhoneInput from '../components/CountryPhoneInput';
import { useAuth } from '../hooks/useAuth';
import { encodeHashId } from '../utils/hashId';
import '../styles/dashboard.css';
import '../styles/campaigns.css';

const PIE_COLORS = {
  Read: '#059669',      // Teal Emerald
  Delivered: '#25D366', // WhatsApp Green
  Sent: '#0f705f',      // Deep Teal
  Failed: '#dc2626',    // Red
  Pending: '#64748b'    // Slate Gray
};

export default function ContactDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;
  const { user, isSuperAdmin } = useAuth();
  const canDelete = Boolean((isSuperAdmin && isSuperAdmin()) || user?.role === 'superadmin' || user?.role === 'owner');

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);

  // Edit Mode state
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    status: 'active',
    tagInput: ''
  });

  // Consent Modal state
  const [showConsentModal, setShowConsentModal] = useState(false);
  const [consentAction, setConsentAction] = useState(true); // true = opt-in, false = opt-out
  const [consentReason, setConsentReason] = useState('');

  // Active Tab: 'overview' | 'campaigns' | 'consent'
  const [activeTab, setActiveTab] = useState('overview');

  useEffect(() => {
    fetchContactDetails();
  }, [id]);

  const showToast = (type, text) => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4000);
  };

  const fetchContactDetails = async () => {
    const strId = String(id || '').trim();
    if (/^\d+$/.test(strId)) {
      setLoading(false);
      setError('Direct numeric contact IDs are disabled for security. Contacts can only be accessed using verified secure links.');
      return;
    }

    try {
      setLoading(true);
      const res = await api.get(`/contacts/${id}`);
      if (res.data?.success) {
        setData(res.data.data);
        const c = res.data.data.contact;
        setFormData({
          name: c.name || '',
          email: c.email || '',
          phone: c.phone || '',
          status: c.status || 'active',
          tagInput: (c.tags || []).map(t => t.name).join(', ')
        });
        setError('');
      }
    } catch (err) {
      console.error('[ContactDetail] fetch error:', err);
      setError(err.response?.data?.message || 'Failed to load contact profile.');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateContact = async (e) => {
    e.preventDefault();
    try {
      setActionLoading(true);
      const tagsArray = formData.tagInput
        .split(',')
        .map(t => t.trim())
        .filter(Boolean);

      const res = await api.put(`/contacts/${id}`, {
        name: formData.name.trim(),
        email: formData.email.trim() || null,
        phone: formData.phone.trim(),
        status: formData.status,
        tags: tagsArray
      });

      if (res.data?.success) {
        showToast('success', 'Contact profile updated successfully!');
        setIsEditing(false);
        fetchContactDetails();
      }
    } catch (err) {
      showToast('danger', err.response?.data?.message || 'Failed to update contact.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleToggleConsent = async () => {
    try {
      setActionLoading(true);
      const res = await api.patch(`/contacts/${id}/consent`, {
        optedIn: consentAction,
        reason: consentReason.trim() || (consentAction ? 'Opt-in confirmed by staff' : 'Customer requested unsubscribe')
      });

      if (res.data?.success) {
        showToast('success', `Consent updated: ${consentAction ? 'Subscribed / Opted In' : 'Opted Out'}`);
        setShowConsentModal(false);
        setConsentReason('');
        fetchContactDetails();
      }
    } catch (err) {
      showToast('danger', err.response?.data?.message || 'Failed to update consent status.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteContact = async () => {
    if (!window.confirm(`Permanently delete ${data?.contact?.name || 'this contact'}? This cannot be undone.`)) return;
    try {
      setActionLoading(true);
      await api.delete(`/contacts/${id}`);
      showToast('success', 'Contact deleted successfully.');
      navigate('/contacts');
    } catch (err) {
      showToast('danger', err.response?.data?.message || 'Failed to delete contact.');
      setActionLoading(false);
    }
  };

  const contact = data?.contact;
  const consents = data?.consents || [];
  const campaignHistory = data?.campaignHistory || [];

  const getAvatarLetter = (name) => {
    const clean = String(name || '').trim();
    const match = clean.match(/[a-zA-Z]/);
    if (match) return match[0].toUpperCase();
    return <i className="bi bi-person-fill"></i>;
  };

  const totalBroadcasts = campaignHistory.length;
  const readCount = campaignHistory.filter(c => c.status === 'read').length;
  const deliveredOnlyCount = campaignHistory.filter(c => c.status === 'delivered').length;
  const sentOnlyCount = campaignHistory.filter(c => c.status === 'sent').length;
  const failedCount = campaignHistory.filter(c => c.status === 'failed').length;

  const pieData = useMemo(() => {
    return [
      { name: 'Read', value: readCount, color: PIE_COLORS.Read },
      { name: 'Delivered', value: deliveredOnlyCount, color: PIE_COLORS.Delivered },
      { name: 'Sent (In Transit)', value: sentOnlyCount, color: PIE_COLORS.Sent },
      { name: 'Failed', value: failedCount, color: PIE_COLORS.Failed }
    ].filter(d => d.value > 0);
  }, [readCount, deliveredOnlyCount, sentOnlyCount, failedCount]);

  const barData = useMemo(() => {
    return [
      { name: 'Dispatched', count: totalBroadcasts, fill: '#0f705f' },
      { name: 'Delivered', count: readCount + deliveredOnlyCount, fill: '#25D366' },
      { name: 'Read', count: readCount, fill: '#059669' },
      { name: 'Failed', count: failedCount, fill: '#dc2626' }
    ];
  }, [totalBroadcasts, readCount, deliveredOnlyCount, failedCount]);

  const deliveryRate = totalBroadcasts > 0
    ? Math.round(((readCount + deliveredOnlyCount) / totalBroadcasts) * 100)
    : 0;

  const readRate = (readCount + deliveredOnlyCount) > 0
    ? Math.round((readCount / (readCount + deliveredOnlyCount)) * 100)
    : 0;

  if (loading && !data) {
    return (
      <div>
        <AiwavoHeader title="Contact Profile" onToggleSidebar={onToggleSidebar} />
        <div className="mc-page-container text-center py-5">
          <div className="spinner-border text-success" role="status"></div>
          <div className="text-muted small mt-2">Loading contact profile &amp; marketing history...</div>
        </div>
      </div>
    );
  }

  if (!data && error) {
    const isDirectNumericBlocked = String(error).toLowerCase().includes('numeric');

    return (
      <div>
        <AiwavoHeader title="Contact Profile" onToggleSidebar={onToggleSidebar} />
        <div className="mc-page-container text-center py-5">
          <div className="mc-card d-inline-block text-start" style={{ maxWidth: '480px' }}>
            <div className="d-flex align-items-center gap-2 mb-2">
              <i className={`bi ${isDirectNumericBlocked ? 'bi-shield-lock-fill text-warning' : 'bi-exclamation-triangle-fill text-warning'} fs-3`}></i>
              <h5 className="mb-0 fw-bold text-dark">{isDirectNumericBlocked ? 'Direct ID Access Blocked' : 'Contact Not Found'}</h5>
            </div>
            <p className="text-muted small mb-3">
              {error || 'This contact does not exist or may have been deleted.'}
            </p>
            <Link to="/contacts" className="mc-hero-btn-create d-inline-flex">
              <i className="bi bi-arrow-left"></i>
              <span>Back to Contacts</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const inboxUrl = `/inbox?contactId=${contact?.id}&phone=${encodeURIComponent(contact?.phone || '')}&name=${encodeURIComponent(contact?.name || '')}`;

  return (
    <div>
      <AiwavoHeader
        title="Contact Profile"
        subtitle="Customer engagement metrics, campaign history, and WhatsApp consent audit trail"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="mc-page-container">
        {toastMsg && (
          <div
            className={`alert alert-${toastMsg.type} alert-dismissible fade show d-flex align-items-center gap-2 mb-3 shadow-sm`}
            role="alert"
          >
            <i className={`bi ${toastMsg.type === 'success' ? 'bi-check-circle-fill text-success' : 'bi-exclamation-triangle-fill text-danger'} fs-5`}></i>
            <span className="small">{toastMsg.text}</span>
            <button type="button" className="btn-close" onClick={() => setToastMsg(null)} aria-label="Close"></button>
          </div>
        )}

        {/* Top Hero Banner matching LeadDetail & CampaignList */}
        <div className="mc-hero-banner">
          <div className="mc-hero-left">
            <Link to="/contacts" className="mc-action-btn-green" title="Back to Audience & Contacts">
              <i className="bi bi-arrow-left"></i>
            </Link>
            <div className="mc-hero-icon fw-bold">
              {getAvatarLetter(contact?.name)}
            </div>
            <div>
              <div className="d-flex flex-wrap align-items-center gap-2">
                <h1 className="mc-hero-title">{contact?.name || contact?.phone}</h1>
                <span className={`badge rounded-2 px-2 py-1 fw-semibold ${contact?.status === 'active' ? 'bg-success-subtle text-success border border-success-subtle' : 'bg-secondary-subtle text-secondary border'}`} style={{ fontSize: '0.73rem' }}>
                  {contact?.status?.toUpperCase()}
                </span>
                <span className={`badge rounded-2 px-2 py-1 fw-semibold ${contact?.is_opted_in ? 'bg-success-subtle text-success border border-success-subtle' : 'bg-danger-subtle text-danger border border-danger-subtle'}`} style={{ fontSize: '0.73rem' }}>
                  <i className={`bi ${contact?.is_opted_in ? 'bi-check-circle-fill' : 'bi-slash-circle'} me-1`}></i>
                  {contact?.is_opted_in ? 'Opted In' : 'Opted Out'}
                </span>
              </div>
              <p className="mc-hero-subtitle">
                {contact?.phone}
                {contact?.email ? ` • ${contact.email}` : ''}
                {contact?.created_at ? ` • Member since ${new Date(contact.created_at).toLocaleDateString()}` : ''}
              </p>
            </div>
          </div>

          <div className="d-flex flex-wrap align-items-center gap-2">
            <Link
              to={inboxUrl}
              className="btn fw-semibold text-white d-inline-flex align-items-center gap-2 px-3 py-2 shadow-xs"
              style={{ backgroundColor: '#25D366', borderRadius: '10px', border: 'none', fontSize: '0.88rem' }}
              title="Open in WhatsApp Inbox & Send Template"
            >
              <i className="bi bi-whatsapp"></i>
              <span>Open WhatsApp chat</span>
            </Link>

            <button
              type="button"
              onClick={() => {
                setConsentAction(!contact?.is_opted_in);
                setShowConsentModal(true);
              }}
              className="btn bg-white fw-semibold d-inline-flex align-items-center gap-1 px-3 py-2"
              style={{ border: '1.5px solid #059669', color: '#059669', borderRadius: '10px', fontSize: '0.88rem' }}
              title="Manage Opt-in / Opt-out consent"
            >
              <i className={`bi ${contact?.is_opted_in ? 'bi-shield-x text-warning' : 'bi-shield-check text-success'}`}></i>
              <span>{contact?.is_opted_in ? 'Opt-Out' : 'Opt-In'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsEditing(!isEditing)}
              className="btn bg-white fw-semibold d-inline-flex align-items-center gap-1 px-3 py-2"
              style={{ border: '1px solid #cbd5e1', color: '#0f172a', borderRadius: '10px', fontSize: '0.88rem' }}
            >
              <i className="bi bi-pencil"></i>
              <span>{isEditing ? 'Cancel Edit' : 'Edit'}</span>
            </button>

            {canDelete && (
              <button
                type="button"
                onClick={handleDeleteContact}
                disabled={actionLoading}
                className="mc-action-btn-red"
                title="Delete this contact"
              >
                <i className="bi bi-trash"></i>
              </button>
            )}
          </div>
        </div>

        {/* 4 KPI Stat Cards matching CampaignList & LeadManager */}
        <div className="mc-stats-grid">
          <div className="mc-stat-card">
            <div className="mc-stat-icon-wrap mc-stat-icon-blue">
              <i className="bi bi-send-fill"></i>
            </div>
            <div>
              <div className="mc-stat-label">Total Broadcasts</div>
              <div className="mc-stat-value">{totalBroadcasts}</div>
            </div>
          </div>

          <div className="mc-stat-card">
            <div className="mc-stat-icon-wrap mc-stat-icon-green">
              <i className="bi bi-check2-all"></i>
            </div>
            <div>
              <div className="mc-stat-label">Delivered Rate</div>
              <div className="mc-stat-value">{deliveryRate}%</div>
            </div>
          </div>

          <div className="mc-stat-card">
            <div className="mc-stat-icon-wrap mc-stat-icon-purple">
              <i className="bi bi-eye-fill"></i>
            </div>
            <div>
              <div className="mc-stat-label">Read / Open Rate</div>
              <div className="mc-stat-value">{readRate}%</div>
            </div>
          </div>

          <div className="mc-stat-card">
            <div className="mc-stat-icon-wrap mc-stat-icon-green">
              <i className={`bi ${contact?.is_opted_in ? 'bi-shield-check' : 'bi-shield-exclamation text-danger'}`}></i>
            </div>
            <div>
              <div className="mc-stat-label">WhatsApp Consent</div>
              <div className="mc-stat-value" style={{ fontSize: '1.15rem' }}>
                {contact?.is_opted_in ? 'Opted-In' : 'Opted-Out'}
              </div>
            </div>
          </div>
        </div>

        {/* Main 2-Column Content */}
        <div className="row g-4 align-items-start">
          {/* Left Column: Profile Info Card & Engagement Snapshot */}
          <div className="col-12 col-lg-4">
            <div className="mc-card mb-4 text-center">
              <div
                className="rounded-circle d-inline-flex align-items-center justify-content-center text-white fw-bold shadow-sm mb-3"
                style={{
                  width: '78px',
                  height: '78px',
                  backgroundColor: '#059669',
                  fontSize: '1.85rem'
                }}
              >
                {getAvatarLetter(contact?.name)}
              </div>

              <h5 className="fw-bold text-dark mb-1">{contact?.name || 'Unnamed Contact'}</h5>
              <div className="text-muted small mb-3 font-monospace">
                <i className="bi bi-telephone me-1 text-success"></i>
                {contact?.phone}
              </div>

              <div className="d-flex justify-content-center flex-wrap gap-2 mb-3">
                <span className={`badge rounded-2 px-2 py-1 ${contact?.is_opted_in ? 'bg-success-subtle text-success border border-success-subtle' : 'bg-secondary-subtle text-secondary border'}`}>
                  {contact?.is_opted_in ? 'WhatsApp Consent Active' : 'Consent Withdrawn'}
                </span>
                <span className="badge bg-light text-dark border rounded-2 px-2 py-1">
                  Country: +{contact?.country_code || '91'}
                </span>
              </div>

              <div className="border-top pt-3 text-start">
                <div className="small fw-bold text-muted text-uppercase mb-2" style={{ fontSize: '0.72rem' }}>
                  Audience Tags ({contact?.tags?.length || 0})
                </div>
                <div className="d-flex flex-wrap gap-1">
                  {contact?.tags && contact.tags.length > 0 ? (
                    contact.tags.map(t => (
                      <span
                        key={t.id || t.name}
                        className="badge rounded-pill px-2 py-1"
                        style={{ backgroundColor: t.color || '#059669', color: '#fff' }}
                      >
                        {t.name}
                      </span>
                    ))
                  ) : (
                    <span className="text-muted small">No audience tags assigned</span>
                  )}
                </div>
              </div>
            </div>

            <div className="mc-card">
              <div className="mc-card-header mb-3">
                <h2 className="mc-card-title">Engagement Summary</h2>
              </div>
              <div className="d-flex justify-content-between align-items-center py-2 border-bottom">
                <span className="text-muted small">Total Broadcasts</span>
                <span className="fw-bold text-dark">{totalBroadcasts}</span>
              </div>
              <div className="d-flex justify-content-between align-items-center py-2 border-bottom">
                <span className="text-muted small">Delivered Rate</span>
                <span className="fw-bold text-success">{deliveryRate}%</span>
              </div>
              <div className="d-flex justify-content-between align-items-center py-2 border-bottom">
                <span className="text-muted small">Read / Open Rate</span>
                <span className="fw-bold" style={{ color: '#0f705f' }}>{readRate}%</span>
              </div>
              <div className="d-flex justify-content-between align-items-center pt-2">
                <span className="text-muted small">Last Activity</span>
                <span className="small fw-semibold text-dark">
                  {contact?.last_contacted_at ? new Date(contact.last_contacted_at).toLocaleDateString() : 'N/A'}
                </span>
              </div>
            </div>
          </div>

          {/* Right Column: Edit Form OR Pill Tabs */}
          <div className="col-12 col-lg-8">
            {isEditing ? (
              <div className="mc-card">
                <div className="mc-card-header mb-3">
                  <h2 className="mc-card-title">Edit Contact Profile</h2>
                  <button
                    type="button"
                    className="btn-close"
                    onClick={() => setIsEditing(false)}
                    aria-label="Close"
                  ></button>
                </div>
                <form onSubmit={handleUpdateContact}>
                  <div className="row g-3">
                    <div className="col-md-6">
                      <label className="form-label small fw-bold">Full Name</label>
                      <input
                        type="text"
                        className="form-control"
                        value={formData.name}
                        onChange={e => setFormData({ ...formData, name: e.target.value })}
                        required
                      />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-bold">Phone Number (with Country Code)</label>
                      <CountryPhoneInput
                        includePlus
                        value={formData.phone}
                        onChange={(val) => setFormData({ ...formData, phone: val })}
                        placeholder="9876543210"
                        required
                      />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-bold">Email Address</label>
                      <input
                        type="email"
                        className="form-control"
                        value={formData.email}
                        onChange={e => setFormData({ ...formData, email: e.target.value })}
                        placeholder="Optional"
                      />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-bold">Status</label>
                      <select
                        className="form-select"
                        value={formData.status}
                        onChange={e => setFormData({ ...formData, status: e.target.value })}
                      >
                        <option value="active">Active</option>
                        <option value="unsubscribed">Unsubscribed</option>
                        <option value="bounced">Bounced / Inactive</option>
                      </select>
                    </div>
                    <div className="col-12">
                      <label className="form-label small fw-bold">Tags (comma separated)</label>
                      <input
                        type="text"
                        className="form-control"
                        value={formData.tagInput}
                        onChange={e => setFormData({ ...formData, tagInput: e.target.value })}
                        placeholder="e.g. VIP, Wholesale, Lead"
                      />
                      <div className="form-text small">
                        Assign segmentation tags to target this customer in marketing campaigns.
                      </div>
                    </div>
                  </div>

                  <div className="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
                    <button
                      type="button"
                      className="btn btn-outline-secondary px-3"
                      style={{ borderRadius: '10px' }}
                      onClick={() => setIsEditing(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={actionLoading}
                      className="mc-hero-btn-create"
                    >
                      <i className="bi bi-check-lg"></i>
                      <span>{actionLoading ? 'Saving...' : 'Save Profile'}</span>
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <div>
                {/* Modern Pill Tab Switcher */}
                <div className="resend-mode-container bg-white border mb-4">
                  <button
                    type="button"
                    className={`resend-mode-tab ${activeTab === 'overview' ? 'active' : ''}`}
                    onClick={() => setActiveTab('overview')}
                  >
                    <i className="bi bi-person-lines-fill text-success"></i>
                    <span>CRM Overview</span>
                  </button>
                  <button
                    type="button"
                    className={`resend-mode-tab ${activeTab === 'campaigns' ? 'active' : ''}`}
                    onClick={() => setActiveTab('campaigns')}
                  >
                    <i className="bi bi-send-check text-success"></i>
                    <span>Campaigns ({campaignHistory.length})</span>
                  </button>
                  <button
                    type="button"
                    className={`resend-mode-tab ${activeTab === 'consent' ? 'active' : ''}`}
                    onClick={() => setActiveTab('consent')}
                  >
                    <i className="bi bi-shield-lock text-success"></i>
                    <span>Consent Trail ({consents.length})</span>
                  </button>
                </div>

                {/* TAB 1: Overview + Charts */}
                {activeTab === 'overview' && (
                  <div>
                    <div className="row g-3 mb-4">
                      <div className="col-12 col-md-6">
                        <div className="mc-card h-100 mb-0">
                          <div className="mc-card-header mb-3">
                            <h2 className="mc-card-title" style={{ fontSize: '1rem' }}>
                              <i className="bi bi-pie-chart-fill text-success me-2"></i>
                              Delivery Breakdown
                            </h2>
                          </div>
                          {pieData.length > 0 ? (
                            <div style={{ width: '100%', height: 225 }}>
                              <ResponsiveContainer>
                                <PieChart>
                                  <Pie
                                    data={pieData}
                                    cx="50%"
                                    cy="48%"
                                    innerRadius={52}
                                    outerRadius={78}
                                    paddingAngle={4}
                                    dataKey="value"
                                  >
                                    {pieData.map((entry, index) => (
                                      <Cell key={`contact-pie-${index}`} fill={entry.color} />
                                    ))}
                                  </Pie>
                                  <Tooltip />
                                  <Legend verticalAlign="bottom" height={34} iconSize={10} />
                                </PieChart>
                              </ResponsiveContainer>
                            </div>
                          ) : (
                            <div className="text-center py-4 text-muted small">
                              <i className="bi bi-pie-chart fs-3 d-block mb-1 text-secondary"></i>
                              No campaign delivery data available yet
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="col-12 col-md-6">
                        <div className="mc-card h-100 mb-0">
                          <div className="mc-card-header mb-3">
                            <h2 className="mc-card-title" style={{ fontSize: '1rem' }}>
                              <i className="bi bi-bar-chart-fill text-success me-2"></i>
                              Engagement Funnel
                            </h2>
                          </div>
                          {totalBroadcasts > 0 ? (
                            <div style={{ width: '100%', height: 225 }}>
                              <ResponsiveContainer>
                                <BarChart data={barData} margin={{ top: 15, right: 15, left: -20, bottom: 0 }}>
                                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                                  <Tooltip
                                    contentStyle={{ backgroundColor: '#ffffff', borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '0.8rem', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.07)' }}
                                  />
                                  <Bar dataKey="count" radius={[5, 5, 0, 0]}>
                                    {barData.map((entry, index) => (
                                      <Cell key={`bar-cell-${index}`} fill={entry.fill} />
                                    ))}
                                  </Bar>
                                </BarChart>
                              </ResponsiveContainer>
                            </div>
                          ) : (
                            <div className="text-center py-4 text-muted small">
                              <i className="bi bi-bar-chart fs-3 d-block mb-1 text-secondary"></i>
                              No broadcast interactions recorded yet
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="mc-card mb-0">
                      <div className="mc-card-header mb-3">
                        <h2 className="mc-card-title">Customer Profile Information</h2>
                      </div>
                      <div className="row g-3 small">
                        <div className="col-sm-6">
                          <div className="text-muted">Full Name</div>
                          <div className="fw-bold text-dark mt-1 fs-6">{contact?.name || 'N/A'}</div>
                        </div>
                        <div className="col-sm-6">
                          <div className="text-muted">WhatsApp Phone</div>
                          <div className="fw-bold mt-1 fs-6 font-monospace" style={{ color: '#059669' }}>
                            {contact?.phone}
                          </div>
                        </div>
                        <div className="col-sm-6">
                          <div className="text-muted">Email Address</div>
                          <div className="fw-semibold text-dark mt-1">
                            {contact?.email || <span className="text-muted fst-italic">Not provided</span>}
                          </div>
                        </div>
                        <div className="col-sm-6">
                          <div className="text-muted">Opt-In Status &amp; Consent</div>
                          <div className="fw-semibold mt-1">
                            {contact?.is_opted_in ? (
                              <span className="text-success d-inline-flex align-items-center gap-1">
                                <i className="bi bi-check-circle-fill"></i> Opted-In (Promotional &amp; Utility)
                              </span>
                            ) : (
                              <span className="text-danger d-inline-flex align-items-center gap-1">
                                <i className="bi bi-slash-circle"></i> Unsubscribed / Opted-Out
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="col-sm-6">
                          <div className="text-muted">Created At</div>
                          <div className="fw-semibold text-dark mt-1">
                            {contact?.created_at ? new Date(contact.created_at).toLocaleString() : 'N/A'}
                          </div>
                        </div>
                        <div className="col-sm-6">
                          <div className="text-muted">Last Updated</div>
                          <div className="fw-semibold text-dark mt-1">
                            {contact?.updated_at ? new Date(contact.updated_at).toLocaleString() : 'N/A'}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: Campaign Broadcast History */}
                {activeTab === 'campaigns' && (
                  <div className="mc-card mb-0">
                    <div className="mc-card-header">
                      <h2 className="mc-card-title">Broadcast Campaigns Received</h2>
                      <span className="small text-muted">{campaignHistory.length} broadcasts sent</span>
                    </div>
                    <div className="table-responsive">
                      <table className="mc-table">
                        <thead>
                          <tr>
                            <th>Campaign Name</th>
                            <th>Status</th>
                            <th>Sent At</th>
                            <th>Delivered At</th>
                            <th>Read At</th>
                            <th>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {campaignHistory.length === 0 ? (
                            <tr>
                              <td colSpan="6" className="text-center py-5 text-muted">
                                This contact has not received any broadcast campaigns yet.
                              </td>
                            </tr>
                          ) : (
                            campaignHistory.map(ch => (
                              <tr key={ch.id}>
                                <td className="fw-bold text-dark">{ch.campaign_name || 'Campaign'}</td>
                                <td>
                                  <span className="badge bg-success-subtle text-success border border-success-subtle">
                                    {ch.status?.toUpperCase()}
                                  </span>
                                </td>
                                <td className="mc-date-cell">
                                  {ch.sent_at ? new Date(ch.sent_at).toLocaleTimeString() : '—'}
                                </td>
                                <td className="small fw-semibold text-success">
                                  {ch.delivered_at ? new Date(ch.delivered_at).toLocaleTimeString() : '—'}
                                </td>
                                <td className="small fw-semibold" style={{ color: '#0f705f' }}>
                                  {ch.read_at ? new Date(ch.read_at).toLocaleTimeString() : '—'}
                                </td>
                                <td>
                                  <Link
                                    to={`/campaigns/${ch.campaign_hash_id || encodeHashId(ch.campaign_id)}`}
                                    className="mc-action-btn-blue"
                                    title="View Campaign Details"
                                  >
                                    <i className="bi bi-box-arrow-up-right"></i>
                                  </Link>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* TAB 3: Consent Audit Trail */}
                {activeTab === 'consent' && (
                  <div className="mc-card mb-0">
                    <div className="mc-card-header">
                      <h2 className="mc-card-title">Consent Compliance Audit Trail</h2>
                      <span className="badge bg-success-subtle text-success border border-success-subtle">
                        Meta GDPR &amp; TCPA
                      </span>
                    </div>
                    <div className="table-responsive">
                      <table className="mc-table">
                        <thead>
                          <tr>
                            <th>Consent Status</th>
                            <th>Source</th>
                            <th>Proof / Notes</th>
                            <th>Logged At</th>
                          </tr>
                        </thead>
                        <tbody>
                          {consents.length === 0 ? (
                            <tr>
                              <td colSpan="4" className="text-center py-5 text-muted">
                                No explicit consent logs recorded. Contact was added via default import.
                              </td>
                            </tr>
                          ) : (
                            consents.map(cc => (
                              <tr key={cc.id}>
                                <td>
                                  <span className={`badge ${cc.consent_status === 'opted_in' ? 'bg-success text-white' : 'bg-danger text-white'}`}>
                                    {cc.consent_status === 'opted_in' ? 'OPTED IN' : 'OPTED OUT'}
                                  </span>
                                </td>
                                <td className="small text-muted">{cc.consent_source || 'dashboard'}</td>
                                <td className="small text-dark">{cc.proof_notes || '—'}</td>
                                <td className="mc-date-cell">
                                  {cc.created_at ? new Date(cc.created_at).toLocaleString() : '—'}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Consent Modal */}
      {showConsentModal && (
        <div className="resend-modal-backdrop" onClick={() => setShowConsentModal(false)}>
          <div className="resend-modal-card" style={{ maxWidth: '500px' }} onClick={e => e.stopPropagation()}>
            <div className="resend-modal-header">
              <div className="d-flex align-items-center gap-3">
                <div className="resend-modal-header-icon">
                  <i className={`bi ${consentAction ? 'bi-shield-check' : 'bi-shield-x text-danger'}`}></i>
                </div>
                <div>
                  <h5 className="resend-modal-title">
                    {consentAction ? 'Opt-In Contact to Marketing' : 'Opt-Out & Unsubscribe Contact'}
                  </h5>
                  <p className="resend-modal-sub">Recorded in WhatsApp consent compliance audit trail</p>
                </div>
              </div>
              <button
                type="button"
                className="resend-modal-close-btn"
                onClick={() => setShowConsentModal(false)}
              >
                <i className="bi bi-x-lg"></i>
              </button>
            </div>
            <div className="resend-modal-body">
              <p className="text-muted small">
                {consentAction
                  ? 'Confirming opt-in ensures this contact can receive scheduled marketing and promotional broadcasts via WhatsApp Cloud API.'
                  : 'Opting out will immediately exclude this contact from all future broadcast campaigns to maintain WhatsApp compliance and number quality rating.'}
              </p>
              <div className="mb-3">
                <label className="form-label small fw-bold">Audit / Proof Reason</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. Requested via WhatsApp chat, website form, or in-store consent"
                  value={consentReason}
                  onChange={e => setConsentReason(e.target.value)}
                />
              </div>
              <div className="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
                <button
                  type="button"
                  className="btn btn-outline-secondary px-3"
                  style={{ borderRadius: '10px' }}
                  onClick={() => setShowConsentModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={handleToggleConsent}
                  className={`btn fw-semibold px-3 text-white ${consentAction ? '' : 'btn-danger'}`}
                  style={{
                    borderRadius: '10px',
                    ...(consentAction ? { backgroundColor: '#059669', borderColor: '#059669' } : {})
                  }}
                >
                  {actionLoading ? 'Updating...' : (consentAction ? 'Confirm Opt-In' : 'Confirm Opt-Out')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
