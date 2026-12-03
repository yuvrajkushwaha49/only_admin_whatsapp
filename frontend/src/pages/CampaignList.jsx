import React, { useState, useEffect, useMemo } from 'react';
import { Link, useOutletContext, useLocation, Navigate } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';
import ConfirmActionModal from '../components/ConfirmActionModal';
import { useAuth } from '../hooks/useAuth';
import { encodeHashId } from '../utils/hashId';
import '../styles/dashboard.css';

export default function CampaignList() {
  const location = useLocation();
  if (location.search.includes('view=reports')) {
    return <Navigate to="/campaign-reports" replace />;
  }

  const { user, isSuperAdmin } = useAuth();
  const roleLower = (user?.role || '').toLowerCase();
  const canDelete = Boolean(
    (isSuperAdmin && isSuperAdmin()) ||
    ['superadmin', 'owner', 'admin'].includes(roleLower)
  );
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;

  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [toastMsg, setToastMsg] = useState(() => location.state?.toast || null);
  const [shootingId, setShootingId] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [page, setPage] = useState(1);
  const perPage = 10;

  const showToast = (type, text) => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4000);
  };

  useEffect(() => {
    if (location.state?.toast) {
      const t = setTimeout(() => setToastMsg(null), 4000);
      window.history.replaceState({}, document.title);
      return () => clearTimeout(t);
    }
  }, [location.state]);

  useEffect(() => {
    fetchCampaigns();
    const interval = setInterval(() => {
      fetchCampaigns(true);
    }, 10000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, statusFilter]);

  const fetchCampaigns = async (isBackground = false) => {
    try {
      if (!isBackground) setLoading(true);
      const res = await api.get('/campaigns');
      if (res.data?.success) setCampaigns(res.data.data || []);
    } catch (err) {
      console.error('Failed to load campaigns', err);
    } finally {
      if (!isBackground) setLoading(false);
    }
  };

  const handleShoot = (camp) => {
    setConfirmDialog({ type: 'shoot', camp });
  };

  const handleDeleteOrCancel = (camp) => {
    const campStatus = (camp.status || 'draft').toLowerCase();
    const isRunning = ['running', 'processing'].includes(campStatus);
    setConfirmDialog({ type: isRunning ? 'cancel' : 'delete', camp });
  };

  const handleConfirmModalAction = async () => {
    if (!confirmDialog?.camp) return;
    const { type, camp } = confirmDialog;
    const targetId = camp.hash_id || encodeHashId(camp.id);
    try {
      setConfirmBusy(true);
      if (type === 'shoot') {
        setShootingId(targetId);
        const res = await api.post(`/campaigns/${targetId}/start`);
        showToast('success', res.data?.message || `Campaign "${camp.name}" started!`);
      } else if (type === 'cancel') {
        await api.post(`/campaigns/${targetId}/cancel`);
        showToast('success', `Campaign "${camp.name}" cancelled.`);
      } else {
        await api.delete(`/campaigns/${targetId}`);
        showToast('success', `Campaign "${camp.name}" deleted.`);
      }
      setConfirmDialog(null);
      await fetchCampaigns();
    } catch (err) {
      showToast(
        'danger',
        err.response?.data?.error?.message ||
          err.response?.data?.message ||
          (type === 'shoot' ? 'Failed to shoot campaign.' : 'Failed to update campaign.')
      );
    } finally {
      setConfirmBusy(false);
      setShootingId(null);
    }
  };

  const formatScheduled = (dateString) => {
    if (!dateString) return '—';
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  };

  const renderStatusPill = (status) => {
    const s = (status || 'draft').toLowerCase();
    if (s === 'completed') {
      return <span className="cnt-v2-pill is-green">completed</span>;
    }
    if (s === 'running' || s === 'processing') {
      return (
        <span className="cnt-v2-pill" style={{ background: '#0ea5e9' }}>
          {s}
        </span>
      );
    }
    if (s === 'draft') {
      return (
        <span className="cnt-v2-pill" style={{ background: '#0284c7' }}>
          draft
        </span>
      );
    }
    if (s === 'scheduled') {
      return <span className="cnt-v2-pill is-amber">scheduled</span>;
    }
    if (s === 'cancelled' || s === 'failed') {
      return (
        <span className="cnt-v2-pill" style={{ background: '#ef4444' }}>
          {s}
        </span>
      );
    }
    return <span className="cnt-v2-pill is-slate">{s}</span>;
  };

  const filteredCampaigns = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return campaigns.filter((c) => {
      const matchesSearch =
        !q ||
        (c.name || '').toLowerCase().includes(q) ||
        (c.template_name || '').toLowerCase().includes(q);
      const matchesStatus =
        statusFilter === 'all' ||
        (c.status && c.status.toLowerCase() === statusFilter.toLowerCase());
      return matchesSearch && matchesStatus;
    });
  }, [campaigns, searchTerm, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredCampaigns.length / perPage));
  const safePage = Math.min(page, totalPages);
  const paginatedCampaigns = useMemo(() => {
    const start = (safePage - 1) * perPage;
    return filteredCampaigns.slice(start, start + perPage);
  }, [filteredCampaigns, safePage]);

  const startItem = filteredCampaigns.length === 0 ? 0 : (safePage - 1) * perPage + 1;
  const endItem = Math.min(safePage * perPage, filteredCampaigns.length);

  return (
    <div>
      <AiwavoHeader
        title="Marketing Campaigns"
        subtitle="Create broadcast campaigns, deliver your messages, and track results"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="cg2-viewport">
        {toastMsg && (
          <div
            className={`alert alert-${toastMsg.type} alert-dismissible fade show d-flex align-items-center gap-2 mb-3 shadow-sm`}
            role="alert"
          >
            <i
              className={`bi ${
                toastMsg.type === 'success'
                  ? 'bi-check-circle-fill text-success'
                  : 'bi-exclamation-triangle-fill text-danger'
              } fs-5`}
            />
            <div>{toastMsg.text}</div>
            <button
              type="button"
              className="btn-close"
              onClick={() => setToastMsg(null)}
              aria-label="Close"
            />
          </div>
        )}

        <div className="cnt-v2-card">
          {/* Header Row */}
          <div className="cnt-v2-header">
            <h1 className="cnt-v2-title">Campaigns</h1>

            <Link to="/campaigns/new" className="cnt-v2-add-btn">
              <i className="bi bi-plus-lg"></i>
              <span>New Campaign</span>
            </Link>
          </div>

          {/* Search & Status Filter Bar */}
          <div className="cnt-v2-filter-row">
            <div className="cnt-v2-search-box">
              <i className="bi bi-search text-muted"></i>
              <input
                type="text"
                placeholder="Search name"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>

            <select
              className="cnt-v2-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by campaign status"
            >
              <option value="all">All Statuses</option>
              <option value="completed">Completed</option>
              <option value="running">Running</option>
              <option value="scheduled">Scheduled</option>
              <option value="paused">Paused</option>
              <option value="draft">Draft</option>
              <option value="cancelled">Cancelled</option>
              <option value="failed">Failed</option>
            </select>
          </div>

          {/* Clean Campaigns Table */}
          <div className="table-responsive">
            <table className="table cnt-v2-table align-middle mb-0">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Template</th>
                  <th>Status</th>
                  <th>Progress</th>
                  <th>Scheduled</th>
                  <th className="text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="6" className="text-center py-5 text-muted">
                      <div className="spinner-border spinner-border-sm text-success me-2" role="status" />
                      <span>Loading campaigns...</span>
                    </td>
                  </tr>
                ) : paginatedCampaigns.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="text-center py-5 text-muted small">
                      No campaigns found. Click <strong>+ New Campaign</strong> to create one.
                    </td>
                  </tr>
                ) : (
                  paginatedCampaigns.map((camp) => {
                    const campHash = camp.hash_id || encodeHashId(camp.id);
                    const campStatus = (camp.status || 'draft').toLowerCase();
                    const isDraftOrScheduled = ['draft', 'scheduled'].includes(campStatus);
                    const isShootable = ['draft', 'scheduled', 'paused'].includes(campStatus);
                    const isRunning = ['running', 'processing'].includes(campStatus);
                    const total = Number(camp.total_recipients) || 0;
                    const sent = Math.max(
                      Number(camp.sent_count) || 0,
                      Number(camp.delivered_count) || 0
                    );

                    return (
                      <tr key={camp.id}>
                        <td>
                          <Link to={`/campaigns/${campHash}`} className="cnt-v2-name-link">
                            {camp.name}
                          </Link>
                        </td>

                        <td className="text-body">
                          {camp.template_name || '—'}
                        </td>

                        <td>{renderStatusPill(camp.status)}</td>

                        <td className="cnt-v2-phone-cell">
                          {campStatus === 'draft' && sent === 0 ? '—' : `${sent}/${total}`}
                        </td>

                        <td className="cnt-v2-date-cell">
                          {formatScheduled(camp.scheduled_at)}
                        </td>

                        <td>
                          <div className="cnt-v2-actions">
                            {isDraftOrScheduled && (
                              <Link
                                to={`/campaigns/new?edit=${campHash}`}
                                className="cnt-v2-icon-btn is-green"
                                title="Edit Campaign"
                              >
                                <i className="bi bi-pencil"></i>
                              </Link>
                            )}

                            {isShootable && (
                              <button
                                type="button"
                                onClick={() => handleShoot(camp)}
                                disabled={shootingId === campHash}
                                className="cnt-v2-icon-btn is-green"
                                title="Shoot / Run Campaign"
                              >
                                {shootingId === campHash ? (
                                  <span className="spinner-border spinner-border-sm" role="status" />
                                ) : (
                                  <i className="bi bi-send"></i>
                                )}
                              </button>
                            )}

                            <Link
                              to={`/campaigns/${campHash}`}
                              className="cnt-v2-icon-btn is-green"
                              title="View Campaign Analytics"
                            >
                              <i className="bi bi-bar-chart"></i>
                            </Link>

                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDeleteOrCancel(camp)}
                                className="cnt-v2-icon-btn is-red"
                                title={isRunning ? 'Cancel Campaign' : 'Delete Campaign'}
                              >
                                <i className="bi bi-trash3"></i>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer (shown when more than 1 page) */}
          {filteredCampaigns.length > perPage && (
            <div className="cnt-v2-pagination-wrap">
              <div className="small text-muted">
                Showing <strong>{startItem}</strong> to <strong>{endItem}</strong> of{' '}
                <strong>{filteredCampaigns.length}</strong>
              </div>
              <div className="d-flex align-items-center gap-1">
                <button
                  type="button"
                  className="cg2-page-btn"
                  disabled={safePage <= 1}
                  onClick={() => setPage(1)}
                  aria-label="First page"
                >
                  &laquo;
                </button>
                <button
                  type="button"
                  className="cg2-page-btn"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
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
                      onClick={() => setPage(p)}
                    >
                      {p}
                    </button>
                  ))}
                <button
                  type="button"
                  className="cg2-page-btn"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Next page"
                >
                  &rsaquo;
                </button>
                <button
                  type="button"
                  className="cg2-page-btn"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage(totalPages)}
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
        show={Boolean(confirmDialog)}
        title={
          confirmDialog?.type === 'shoot'
            ? 'Shoot Campaign Now'
            : confirmDialog?.type === 'cancel'
              ? 'Cancel Running Campaign'
              : 'Delete Campaign'
        }
        message={
          confirmDialog?.type === 'shoot'
            ? `Are you sure you want to shoot & broadcast "${confirmDialog?.camp?.name}" now? Messages will be queued immediately to all selected recipients.`
            : confirmDialog?.type === 'cancel'
              ? `Cancel running campaign "${confirmDialog?.camp?.name}"? Unsent recipients will be stopped immediately.`
              : `Are you sure you want to delete "${confirmDialog?.camp?.name}"? This action cannot be undone.`
        }
        details={
          confirmDialog?.camp
            ? [
                { label: 'Campaign', value: confirmDialog.camp.name },
                { label: 'Template', value: confirmDialog.camp.template_name || '—' },
                { label: 'Recipients', value: `${Number(confirmDialog.camp.total_recipients || 0)}` }
              ]
            : []
        }
        confirmText={
          confirmDialog?.type === 'shoot'
            ? 'Shoot Now'
            : confirmDialog?.type === 'cancel'
              ? 'Stop Campaign'
              : 'Delete'
        }
        variant={confirmDialog?.type === 'shoot' ? 'success' : 'danger'}
        iconClass={confirmDialog?.type === 'shoot' ? 'bi-send-fill' : 'bi-trash3-fill'}
        loading={confirmBusy}
        onConfirm={handleConfirmModalAction}
        onCancel={() => {
          if (!confirmBusy) setConfirmDialog(null);
        }}
      />
    </div>
  );
}
