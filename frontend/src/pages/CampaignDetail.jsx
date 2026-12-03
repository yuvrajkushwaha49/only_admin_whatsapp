import React, { useState, useEffect, useMemo } from 'react';
import { useParams, Link, useOutletContext } from 'react-router-dom';
import api from '../services/api';
import { initSocket } from '../services/socket';
import AiwavoHeader from '../components/AiwavoHeader';
import ConfirmActionModal from '../components/ConfirmActionModal';
import { useAuth } from '../hooks/useAuth';
import '../styles/dashboard.css';

export default function CampaignDetail() {
  const { id } = useParams();
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;
  const { user, isSuperAdmin } = useAuth();
  const roleLower = (user?.role || '').toLowerCase();
  const canManage = Boolean(
    (isSuperAdmin && isSuperAdmin()) ||
    ['superadmin', 'owner', 'admin', 'marketer'].includes(roleLower)
  );

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);

  // Recipient table search, filter & pagination
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 15;

  const showToast = (type, text) => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4000);
  };

  useEffect(() => {
    fetchCampaignDetails();
    const interval = setInterval(() => {
      fetchCampaignDetails(true);
    }, 5000);

    const socket = initSocket();
    const handleStatusUpdate = () => {
      fetchCampaignDetails(true);
    };
    if (socket) {
      socket.on('campaign:status_update', handleStatusUpdate);
    }

    return () => {
      clearInterval(interval);
      if (socket) {
        socket.off('campaign:status_update', handleStatusUpdate);
      }
    };
  }, [id]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter]);

  const fetchCampaignDetails = async (isBackground = false) => {
    const strId = String(id || '').trim();
    if (/^\d+$/.test(strId)) {
      if (!isBackground) setLoading(false);
      setError('Direct numeric campaign IDs are disabled for security. Campaigns can only be accessed using verified secure links.');
      return;
    }

    try {
      if (!isBackground) setLoading(true);
      const res = await api.get(`/campaigns/${id}`);
      if (res.data?.success) {
        setData(res.data.data);
        setError('');
      }
    } catch (err) {
      console.error('[CampaignDetail] fetch error:', err);
      if (!isBackground) {
        setError(err.response?.data?.message || 'Failed to fetch broadcast progress');
      }
    } finally {
      if (!isBackground) setLoading(false);
    }
  };

  const handleStartCampaign = () => {
    setConfirmAction('start');
  };

  const handlePauseCampaign = async () => {
    try {
      setActionLoading(true);
      const res = await api.post(`/campaigns/${id}/pause`);
      if (res.data?.success) {
        showToast('warning', 'Broadcast paused.');
        fetchCampaignDetails();
      }
    } catch (err) {
      showToast('danger', err.response?.data?.error?.message || err.response?.data?.message || 'Failed to pause broadcast.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancelCampaign = () => {
    setConfirmAction('cancel');
  };

  const handleConfirmCampaignAction = async () => {
    if (!confirmAction) return;
    try {
      setActionLoading(true);
      if (confirmAction === 'start') {
        const res = await api.post(`/campaigns/${id}/start`);
        if (res.data?.success) {
          showToast('success', res.data.message || 'Broadcast started.');
          setConfirmAction(null);
          fetchCampaignDetails();
        }
      } else if (confirmAction === 'cancel') {
        const res = await api.post(`/campaigns/${id}/cancel`);
        if (res.data?.success) {
          showToast('info', 'Broadcast cancelled.');
          setConfirmAction(null);
          fetchCampaignDetails();
        }
      }
    } catch (err) {
      showToast(
        'danger',
        err.response?.data?.error?.message ||
          err.response?.data?.message ||
          (confirmAction === 'start' ? 'Failed to start broadcast.' : 'Failed to cancel broadcast.')
      );
    } finally {
      setActionLoading(false);
    }
  };

  const formatTimestamp = (dateString) => {
    if (!dateString) return '—';
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  };

  const renderStatusPill = (status) => {
    const s = (status || 'draft').toLowerCase();
    if (s === 'completed' || s === 'read' || s === 'delivered') {
      return <span className="cnt-v2-pill is-green">{s}</span>;
    }
    if (s === 'running' || s === 'processing' || s === 'sent') {
      return (
        <span className="cnt-v2-pill" style={{ background: '#0ea5e9' }}>
          {s}
        </span>
      );
    }
    if (s === 'scheduled' || s === 'skipped') {
      return <span className="cnt-v2-pill is-amber">{s}</span>;
    }
    if (s === 'failed' || s === 'cancelled') {
      return (
        <span className="cnt-v2-pill" style={{ background: '#ef4444' }}>
          {s}
        </span>
      );
    }
    return <span className="cnt-v2-pill is-slate">{s}</span>;
  };

  const campaign = data?.campaign;
  const rawRecipients = data?.recipients || [];

  const metrics = useMemo(() => {
    const total = Number(campaign?.total_recipients ?? rawRecipients.length ?? 0);
    const sent = Number(campaign?.sent_count ?? 0);
    const delivered = Number(campaign?.delivered_count ?? 0);
    const read = Number(campaign?.read_count ?? 0);
    const failed = Number(
      campaign?.failed_count ?? rawRecipients.filter((r) => r.status === 'failed').length ?? 0
    );
    const optedOut = rawRecipients.filter(
      (r) =>
        r.status === 'skipped' ||
        (r.skip_reason || '').toLowerCase().includes('opt') ||
        (r.error_message || '').toLowerCase().includes('opt')
    ).length;

    const attempted = Math.max(sent, delivered, read, failed);
    const neverSent = Math.max(0, total - attempted - optedOut);

    const statusLower = (campaign?.status || '').toLowerCase();
    const progressPct =
      total === 0
        ? 0
        : statusLower === 'completed'
        ? 100
        : Math.min(100, Math.round(((attempted + optedOut) / total) * 100));

    const pct = (val) => (total > 0 ? `${Math.round((val / total) * 100)}%` : '0%');

    return {
      total,
      neverSent,
      sent,
      delivered,
      read,
      failed,
      optedOut,
      progressPct,
      pct
    };
  }, [campaign, rawRecipients]);

  const filteredRecipients = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rawRecipients.filter((r) => {
      const cleanPhone = String(r.phone || '').replace(/^\+?91(?=\d{10}$)/, '').toLowerCase();
      const matchesSearch =
        !q ||
        (r.contact_name || '').toLowerCase().includes(q) ||
        (r.phone || '').toLowerCase().includes(q) ||
        cleanPhone.includes(q);

      const s = (r.status || '').toLowerCase();
      const isOptedOut =
        s === 'skipped' ||
        (r.skip_reason || '').toLowerCase().includes('opt') ||
        (r.error_message || '').toLowerCase().includes('opt');

      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'opted_out' && isOptedOut) ||
        s === statusFilter.toLowerCase();

      return matchesSearch && matchesStatus;
    });
  }, [rawRecipients, searchTerm, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredRecipients.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedRecipients = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredRecipients.slice(start, start + pageSize);
  }, [filteredRecipients, safePage]);

  const startItem = filteredRecipients.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endItem = Math.min(safePage * pageSize, filteredRecipients.length);

  if (loading && !data) {
    return (
      <div>
        <AiwavoHeader title="Broadcast Progress" onToggleSidebar={onToggleSidebar} />
        <div className="cg2-viewport">
          <div className="cnt-v2-card text-center py-5">
            <div className="spinner-border text-success" role="status" />
            <div className="small text-muted mt-2">Loading broadcast progress...</div>
          </div>
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div>
        <AiwavoHeader title="Broadcast Progress" onToggleSidebar={onToggleSidebar} />
        <div className="cg2-viewport">
          <div className="cnt-v2-card text-center py-5">
            <i className="bi bi-exclamation-triangle-fill text-warning fs-2 mb-2 d-block" />
            <h5 className="fw-bold text-dark mb-2">Unable to load broadcast</h5>
            <p className="text-muted small mb-3">{error}</p>
            <div className="d-flex justify-content-center gap-2">
              <Link to="/campaign-reports" className="btn btn-sm btn-outline-secondary">
                Back to Broadcasts
              </Link>
              <Link to="/campaigns" className="btn btn-sm btn-success">
                All Campaigns
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const statCards = [
    {
      label: 'Total',
      value: metrics.total,
      pct: metrics.total > 0 ? '100%' : '0%',
      icon: 'bi-people',
      borderColor: '#06b6d4',
      bgColor: '#f0fdfa',
      iconBg: '#cffafe',
      iconColor: '#0891b2'
    },
    {
      label: 'Never sent',
      value: metrics.neverSent,
      pct: metrics.pct(metrics.neverSent),
      icon: 'bi-clock',
      borderColor: '#f59e0b',
      bgColor: '#fff7ed',
      iconBg: '#ffedd5',
      iconColor: '#ea580c'
    },
    {
      label: 'Sent',
      value: metrics.sent,
      pct: metrics.pct(metrics.sent),
      icon: 'bi-send',
      borderColor: '#6366f1',
      bgColor: '#f5f3ff',
      iconBg: '#e0e7ff',
      iconColor: '#4f46e5'
    },
    {
      label: 'Delivered',
      value: metrics.delivered,
      pct: metrics.pct(metrics.delivered),
      icon: 'bi-check-circle',
      borderColor: '#1cc861',
      bgColor: '#f0fdf4',
      iconBg: '#dcfce7',
      iconColor: '#16a34a'
    },
    {
      label: 'Read',
      value: metrics.read,
      pct: metrics.pct(metrics.read),
      icon: 'bi-eye',
      borderColor: '#3b82f6',
      bgColor: '#eff6ff',
      iconBg: '#dbeafe',
      iconColor: '#2563eb'
    },
    {
      label: 'Failed',
      value: metrics.failed,
      pct: metrics.pct(metrics.failed),
      icon: 'bi-x-circle',
      borderColor: '#ef4444',
      bgColor: '#fef2f2',
      iconBg: '#fee2e2',
      iconColor: '#dc2626'
    },
    {
      label: 'Opted Out',
      value: metrics.optedOut,
      pct: metrics.pct(metrics.optedOut),
      icon: 'bi-slash-circle',
      borderColor: '#f97316',
      bgColor: '#fff7ed',
      iconBg: '#ffedd5',
      iconColor: '#ea580c'
    }
  ];

  const campStatus = (campaign?.status || '').toLowerCase();

  return (
    <div>
      <AiwavoHeader
        title={campaign?.name || 'Broadcast Progress'}
        subtitle={
          campaign?.template_name
            ? `Template: ${campaign.template_name}${campaign.account_name ? ` · ${campaign.account_name}` : ''}`
            : 'Live broadcast delivery and recipient progress'
        }
        onToggleSidebar={onToggleSidebar}
      />

      <div className="cg2-viewport">
        {toastMsg && (
          <div
            className={`alert alert-${toastMsg.type} alert-dismissible fade show shadow-sm position-fixed top-0 end-0 m-3`}
            role="alert"
            style={{ maxWidth: '420px', zIndex: 1080 }}
          >
            <div className="d-flex align-items-center gap-2">
              <i
                className={`bi ${
                  toastMsg.type === 'success'
                    ? 'bi-check-circle-fill'
                    : toastMsg.type === 'warning'
                    ? 'bi-exclamation-triangle-fill'
                    : 'bi-info-circle-fill'
                }`}
              />
              <span>{toastMsg.text}</span>
            </div>
            <button
              type="button"
              className="btn-close"
              onClick={() => setToastMsg(null)}
              aria-label="Close"
            />
          </div>
        )}

        {/* Top Card: Broadcast Progress */}
        <div className="cnt-v2-card mb-3">
          <div className="cnt-v2-header mb-3">
            <h1 className="cnt-v2-title">Broadcast Progress</h1>

            <div className="d-flex align-items-center gap-2 flex-wrap">
              {canManage && (campStatus === 'draft' || campStatus === 'paused') && (
                <button
                  type="button"
                  onClick={handleStartCampaign}
                  disabled={actionLoading}
                  className="btn btn-sm btn-success px-3"
                  style={{ borderRadius: '8px', fontWeight: 600 }}
                >
                  <i className="bi bi-play-fill me-1"></i>
                  {campStatus === 'paused' ? 'Resume' : 'Start'}
                </button>
              )}

              {canManage && campStatus === 'running' && (
                <button
                  type="button"
                  onClick={handlePauseCampaign}
                  disabled={actionLoading}
                  className="btn btn-sm btn-outline-warning px-3"
                  style={{ borderRadius: '8px', fontWeight: 600 }}
                >
                  <i className="bi bi-pause-fill me-1"></i>
                  Pause
                </button>
              )}

              {canManage && (campStatus === 'running' || campStatus === 'scheduled' || campStatus === 'paused') && (
                <button
                  type="button"
                  onClick={handleCancelCampaign}
                  disabled={actionLoading}
                  className="btn btn-sm btn-outline-danger px-3"
                  style={{ borderRadius: '8px', fontWeight: 600 }}
                >
                  Cancel
                </button>
              )}

              {renderStatusPill(campaign?.status)}
            </div>
          </div>

          {/* Full-width Progress Bar */}
          <div
            className="w-100 overflow-hidden mb-3"
            style={{
              height: '22px',
              borderRadius: '999px',
              backgroundColor: '#e2e8f0',
              position: 'relative'
            }}
          >
            <div
              className="d-flex align-items-center justify-content-center text-white fw-semibold"
              style={{
                width: `${metrics.progressPct}%`,
                height: '100%',
                backgroundColor: '#1cc861',
                fontSize: '0.78rem',
                transition: 'width 0.35s ease',
                minWidth: metrics.progressPct > 0 ? '36px' : '0px'
              }}
            >
              {metrics.progressPct > 0 ? `${metrics.progressPct}%` : ''}
            </div>
            {metrics.progressPct === 0 && (
              <span
                className="position-absolute top-50 start-50 translate-middle fw-semibold text-muted"
                style={{ fontSize: '0.76rem' }}
              >
                0%
              </span>
            )}
          </div>

          {/* 7 Pastel Metric Cards Grid */}
          <div className="row g-3">
            {statCards.map((card) => (
              <div key={card.label} className="col-12 col-sm-6 col-lg-3">
                <div
                  className="d-flex align-items-center gap-3 p-3 h-100"
                  style={{
                    backgroundColor: card.bgColor,
                    border: `1px solid ${card.borderColor}26`,
                    borderLeft: `3px solid ${card.borderColor}`,
                    borderRadius: '10px'
                  }}
                >
                  <div
                    className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
                    style={{
                      width: '38px',
                      height: '38px',
                      backgroundColor: card.iconBg,
                      color: card.iconColor
                    }}
                  >
                    <i className={`bi ${card.icon} fs-6`}></i>
                  </div>
                  <div className="lh-sm">
                    <div
                      className="fw-bold"
                      style={{ fontSize: '1.25rem', color: '#111827' }}
                    >
                      {Number(card.value || 0).toLocaleString()}
                    </div>
                    <div className="text-muted" style={{ fontSize: '0.8rem' }}>
                      {card.label}
                    </div>
                    <div className="text-muted" style={{ fontSize: '0.74rem' }}>
                      {card.pct}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Started & Completed Timestamp Footer */}
          <div className="text-muted mt-3" style={{ fontSize: '0.8rem' }}>
            Started: {formatTimestamp(campaign?.started_at || campaign?.created_at)}
            {' · '}
            Completed: {formatTimestamp(campaign?.completed_at)}
          </div>
        </div>

        {/* Bottom Card: Recipients */}
        <div className="cnt-v2-card">
          <div className="cnt-v2-header mb-3">
            <h2 className="cnt-v2-title">Recipients</h2>
          </div>

          <div className="cnt-v2-filter-row">
            <div className="cnt-v2-search-box">
              <i className="bi bi-search text-muted"></i>
              <input
                type="text"
                placeholder="Search name or phone"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>

            <select
              className="cnt-v2-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter recipients by status"
            >
              <option value="all">All Statuses</option>
              <option value="read">Read</option>
              <option value="delivered">Delivered</option>
              <option value="sent">Sent</option>
              <option value="failed">Failed</option>
              <option value="pending">Pending</option>
              <option value="opted_out">Opted Out</option>
            </select>
          </div>

          <div className="table-responsive">
            <table className="table cnt-v2-table align-middle mb-0">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Phone</th>
                  <th>Status</th>
                  <th>Opted Out</th>
                  <th>Error</th>
                  <th>Last Updated</th>
                </tr>
              </thead>
              <tbody>
                {paginatedRecipients.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="text-center py-5 text-muted small">
                      No recipients found matching your filters.
                    </td>
                  </tr>
                ) : (
                  paginatedRecipients.map((r) => {
                    const cleanPhone = String(r.phone || '').replace(/^\+?91(?=\d{10}$)/, '');
                    const isOptedOut =
                      (r.status || '').toLowerCase() === 'skipped' ||
                      (r.skip_reason || '').toLowerCase().includes('opt') ||
                      (r.error_message || '').toLowerCase().includes('opt');
                    const errorText = r.error_message || r.skip_reason || '';
                    const lastUpdated =
                      r.read_at ||
                      r.delivered_at ||
                      r.sent_at ||
                      r.failed_at ||
                      r.updated_at ||
                      r.created_at;

                    return (
                      <tr key={r.id}>
                        <td className="text-body fw-normal">
                          {r.contact_name || '—'}
                        </td>

                        <td className="cnt-v2-phone-cell">
                          {cleanPhone || '—'}
                        </td>

                        <td>{renderStatusPill(r.status || 'pending')}</td>

                        <td className="text-muted">
                          {isOptedOut ? (
                            <span className="cnt-v2-pill is-amber">Yes</span>
                          ) : (
                            '—'
                          )}
                        </td>

                        <td
                          className={errorText ? 'text-danger small' : 'text-muted'}
                          style={{ maxWidth: '260px' }}
                        >
                          {errorText || '—'}
                        </td>

                        <td className="cnt-v2-date-cell">
                          {formatTimestamp(lastUpdated)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {filteredRecipients.length > pageSize && (
            <div className="cnt-v2-pagination-wrap">
              <div className="small text-muted">
                Showing <strong>{startItem}</strong> to <strong>{endItem}</strong> of{' '}
                <strong>{filteredRecipients.length}</strong>
              </div>
              <div className="d-flex align-items-center gap-1">
                <button
                  type="button"
                  className="cg2-page-btn"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage(1)}
                  aria-label="First page"
                >
                  &laquo;
                </button>
                <button
                  type="button"
                  className="cg2-page-btn"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                >
                  &lsaquo;
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1)
                  .slice(Math.max(0, safePage - 3), safePage + 2)
                  .map((p) => (
                    <button
                      key={p}
                      type="button"
                      className={`cg2-page-btn ${p === safePage ? 'active' : ''}`}
                      onClick={() => setCurrentPage(p)}
                    >
                      {p}
                    </button>
                  ))}
                <button
                  type="button"
                  className="cg2-page-btn"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Next page"
                >
                  &rsaquo;
                </button>
                <button
                  type="button"
                  className="cg2-page-btn"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage(totalPages)}
                  aria-label="Last page"
                >
                  &raquo;
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmActionModal
        show={Boolean(confirmAction)}
        title={confirmAction === 'start' ? 'Start Broadcast Now' : 'Cancel Broadcast'}
        message={
          confirmAction === 'start'
            ? `Start broadcasting "${campaign?.name || 'this campaign'}" to all pending recipients now?`
            : `Cancel "${campaign?.name || 'this campaign'}"? Unsent recipients will be stopped immediately.`
        }
        details={
          campaign
            ? [
                { label: 'Campaign', value: campaign.name },
                { label: 'Template', value: campaign.template_name || '—' },
                { label: 'Total Recipients', value: `${Number(campaign.total_recipients || 0)}` }
              ]
            : []
        }
        confirmText={confirmAction === 'start' ? 'Start Broadcast' : 'Cancel Broadcast'}
        variant={confirmAction === 'start' ? 'success' : 'danger'}
        iconClass={confirmAction === 'start' ? 'bi-send-fill' : 'bi-x-circle-fill'}
        loading={actionLoading}
        onConfirm={handleConfirmCampaignAction}
        onCancel={() => {
          if (!actionLoading) setConfirmAction(null);
        }}
      />
    </div>
  );
}
