import React, { useState, useEffect, useMemo } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';
import { encodeHashId } from '../utils/hashId';
import '../styles/dashboard.css';

export default function CampaignReports() {
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;

  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toastMsg, setToastMsg] = useState(null);
  const [page, setPage] = useState(1);
  const perPage = 12;

  const showToast = (type, text) => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4000);
  };

  useEffect(() => {
    fetchCampaignReports();
    const interval = setInterval(() => {
      fetchCampaignReports(true);
    }, 10000);
    return () => clearInterval(interval);
  }, []);

  const fetchCampaignReports = async (isBackground = false) => {
    try {
      if (!isBackground) setLoading(true);
      const res = await api.get('/campaigns');
      if (res.data?.success && Array.isArray(res.data.data)) {
        setCampaigns(res.data.data);
      }
    } catch (err) {
      console.error('[CampaignReports] Error fetching broadcasts:', err);
      if (!isBackground) {
        showToast('danger', 'Failed to fetch broadcast reports.');
      }
    } finally {
      if (!isBackground) setLoading(false);
    }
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
    if (s === 'scheduled') {
      return <span className="cnt-v2-pill is-amber">scheduled</span>;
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

  const formatMetricWithPct = (count, total) => {
    const c = Number(count || 0);
    const t = Number(total || 0);
    const pct = t > 0 ? Math.round((c / t) * 100) : 0;
    return `${c.toLocaleString()} (${pct}%)`;
  };

  const totalPages = Math.max(1, Math.ceil(campaigns.length / perPage));
  const safePage = Math.min(page, totalPages);
  const paginatedCampaigns = useMemo(() => {
    const start = (safePage - 1) * perPage;
    return campaigns.slice(start, start + perPage);
  }, [campaigns, safePage]);

  const startItem = campaigns.length === 0 ? 0 : (safePage - 1) * perPage + 1;
  const endItem = Math.min(safePage * perPage, campaigns.length);

  return (
    <div>
      <AiwavoHeader
        title="Broadcast"
        subtitle="Track delivery, read, and failure counts across broadcasts"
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
                  toastMsg.type === 'success' ? 'bi-check-circle-fill' : 'bi-info-circle-fill'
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

        <div className="cnt-v2-card">
          <div className="cnt-v2-header mb-3">
            <h1 className="cnt-v2-title">Broadcast</h1>
          </div>

          <div className="table-responsive">
            <table className="table cnt-v2-table align-middle mb-0">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Status</th>
                  <th>Total</th>
                  <th>Sent</th>
                  <th>Delivered</th>
                  <th>Read</th>
                  <th>Failed</th>
                  <th className="text-end"></th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="8" className="text-center py-5 text-muted">
                      <div className="spinner-border spinner-border-sm text-success me-2" role="status" />
                      <span>Loading broadcasts...</span>
                    </td>
                  </tr>
                ) : paginatedCampaigns.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="text-center py-5 text-muted small">
                      No broadcasts found yet.{' '}
                      <Link to="/campaigns/new" className="text-success fw-semibold text-decoration-none">
                        Create your first campaign
                      </Link>
                    </td>
                  </tr>
                ) : (
                  paginatedCampaigns.map((c) => {
                    const hashId = c.hash_id || encodeHashId(c.id);
                    const total = Number(c.total_recipients ?? c.sent_count ?? 0);
                    const sent = Number(c.sent_count || 0);
                    const delivered = Number(c.delivered_count || 0);
                    const read = Number(c.read_count || 0);
                    const failed = Number(c.failed_count || 0);

                    return (
                      <tr key={c.id}>
                        <td>
                          <Link to={`/campaigns/${hashId}`} className="cnt-v2-name-link">
                            {c.name}
                          </Link>
                        </td>

                        <td>{renderStatusPill(c.status)}</td>

                        <td className="cnt-v2-phone-cell">{total.toLocaleString()}</td>

                        <td className="cnt-v2-phone-cell">
                          {formatMetricWithPct(sent, total)}
                        </td>

                        <td className="cnt-v2-phone-cell">
                          {formatMetricWithPct(delivered, total)}
                        </td>

                        <td className="cnt-v2-phone-cell">
                          {formatMetricWithPct(read, total)}
                        </td>

                        <td className="cnt-v2-phone-cell">
                          {formatMetricWithPct(failed, total)}
                        </td>

                        <td className="text-end">
                          <Link
                            to={`/campaigns/${hashId}`}
                            className="d-inline-flex align-items-center gap-1 text-decoration-none fw-medium"
                            style={{ color: '#16a34a', fontSize: '0.86rem' }}
                          >
                            <i className="bi bi-eye"></i>
                            <span>View</span>
                          </Link>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {campaigns.length > perPage && (
            <div className="cnt-v2-pagination-wrap">
              <div className="small text-muted">
                Showing <strong>{startItem}</strong> to <strong>{endItem}</strong> of{' '}
                <strong>{campaigns.length}</strong>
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
    </div>
  );
}
