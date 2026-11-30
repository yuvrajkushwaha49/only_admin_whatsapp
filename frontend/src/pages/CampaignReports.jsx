import React, { useState, useEffect, useMemo } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import * as XLSX from 'xlsx';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';
import { useAuth } from '../hooks/useAuth';
import { encodeHashId } from '../utils/hashId';
import '../styles/dashboard.css';

export default function CampaignReports() {
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;
  const { user } = useAuth();

  const [campaigns, setCampaigns] = useState([]);
  const [accountsMap, setAccountsMap] = useState({});
  const [usersMap, setUsersMap] = useState({});
  const [totalContacts, setTotalContacts] = useState(0);
  const [loading, setLoading] = useState(true);
  const [toastMsg, setToastMsg] = useState(null);

  // Filters & Sorting
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [responseFilter, setResponseFilter] = useState('all');
  const [timeFilter, setTimeFilter] = useState('all');
  const [sortBy, setSortBy] = useState('created_at');
  const [sortDir, setSortDir] = useState('desc');
  const [page, setPage] = useState(1);
  const perPage = 15;

  const showToast = (type, text) => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4000);
  };

  useEffect(() => {
    fetchReportData();
  }, []);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, statusFilter, responseFilter, timeFilter]);

  const fetchReportData = async () => {
    try {
      setLoading(true);
      const [campRes, accRes, contactsRes, teamRes] = await Promise.allSettled([
        api.get('/campaigns'),
        api.get('/whatsapp/accounts'),
        api.get('/contacts?limit=1'),
        api.get('/team')
      ]);

      if (campRes.status === 'fulfilled' && campRes.value.data?.success) {
        setCampaigns(campRes.value.data.data || []);
      }

      if (accRes.status === 'fulfilled' && accRes.value.data?.success) {
        const map = {};
        (accRes.value.data.data || []).forEach((acc) => {
          map[Number(acc.id)] = acc;
        });
        setAccountsMap(map);
      }

      if (contactsRes.status === 'fulfilled') {
        const cData = contactsRes.value.data;
        const count =
          cData?.pagination?.total ??
          cData?.total ??
          (Array.isArray(cData?.contacts) ? cData.contacts.length : 0);
        setTotalContacts(Number(count) || 0);
      }

      if (teamRes.status === 'fulfilled') {
        const members = teamRes.value.data?.data || teamRes.value.data?.users || [];
        if (Array.isArray(members)) {
          const uMap = {};
          members.forEach((m) => {
            if (m?.id) uMap[Number(m.id)] = m.name || m.email;
          });
          setUsersMap(uMap);
        }
      }
    } catch (err) {
      console.error('[CampaignReports] Failed to load data:', err);
      showToast('danger', 'Failed to fetch campaign report.');
    } finally {
      setLoading(false);
    }
  };

  const formatDateTime = (dateString) => {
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

  const getWhatsAppNumber = (c) => {
    const acc = accountsMap[Number(c.whatsapp_account_id)];
    const raw = acc?.phone_number || c.account_phone || c.account_name || '';
    if (!raw) return '—';
    return String(raw).replace(/^\+/, '');
  };

  const getCreatedBy = (c) => {
    if (c.created_by && usersMap[Number(c.created_by)]) {
      return usersMap[Number(c.created_by)];
    }
    if (c.created_by_name) return c.created_by_name;
    return user?.business_name || user?.name || c.account_name || '—';
  };

  const handleSort = (col) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'name' || col === 'status' ? 'asc' : 'desc');
    }
  };

  const filteredAndSorted = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startOfMonth = new Date(startOfToday.getFullYear(), startOfToday.getMonth(), 1);

    const filtered = campaigns.filter((c) => {
      if (q) {
        const nameMatch = (c.name || '').toLowerCase().includes(q);
        const tplMatch = (c.template_name || '').toLowerCase().includes(q);
        if (!nameMatch && !tplMatch) return false;
      }

      if (
        statusFilter !== 'all' &&
        (c.status || '').toLowerCase() !== statusFilter.toLowerCase()
      ) {
        return false;
      }

      const delivered = Number(c.delivered_count || 0);
      const read = Number(c.read_count || 0);
      const failed = Number(c.failed_count || 0);
      if (responseFilter === 'delivered' && delivered <= 0) return false;
      if (responseFilter === 'read' && read <= 0) return false;
      if (responseFilter === 'failed' && failed <= 0) return false;
      if (responseFilter === 'no_read' && read > 0) return false;

      if (timeFilter !== 'all' && c.created_at) {
        const createdMs = new Date(c.created_at).getTime();
        if (!isNaN(createdMs)) {
          if (timeFilter === 'today' && createdMs < startOfToday.getTime()) return false;
          if (timeFilter === '7d' && createdMs < now - 7 * 86400000) return false;
          if (timeFilter === '30d' && createdMs < now - 30 * 86400000) return false;
          if (timeFilter === 'month' && createdMs < startOfMonth.getTime()) return false;
        }
      }

      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      let va;
      let vb;
      if (sortBy === 'name') {
        va = (a.name || '').toLowerCase();
        vb = (b.name || '').toLowerCase();
      } else if (sortBy === 'status') {
        va = (a.status || '').toLowerCase();
        vb = (b.status || '').toLowerCase();
      } else if (sortBy === 'total_recipients') {
        va = Number(a.total_recipients ?? a.sent_count ?? 0);
        vb = Number(b.total_recipients ?? b.sent_count ?? 0);
      } else if (sortBy === 'scheduled_at') {
        va = a.scheduled_at ? new Date(a.scheduled_at).getTime() : 0;
        vb = b.scheduled_at ? new Date(b.scheduled_at).getTime() : 0;
      } else {
        va = a.created_at ? new Date(a.created_at).getTime() : 0;
        vb = b.created_at ? new Date(b.created_at).getTime() : 0;
      }

      if (va < vb) return sortDir === 'asc' ? -1 : 1;
      if (va > vb) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });

    return sorted;
  }, [campaigns, searchTerm, statusFilter, responseFilter, timeFilter, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / perPage));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * perPage;
    return filteredAndSorted.slice(start, start + perPage);
  }, [filteredAndSorted, safePage]);

  const startItem = filteredAndSorted.length === 0 ? 0 : (safePage - 1) * perPage + 1;
  const endItem = Math.min(safePage * perPage, filteredAndSorted.length);

  // Aggregate KPI totals
  const summary = useMemo(() => {
    const totalCampaigns = filteredAndSorted.length;
    const messagesSent = filteredAndSorted.reduce((s, c) => s + Number(c.sent_count || 0), 0);
    const delivered = filteredAndSorted.reduce((s, c) => s + Number(c.delivered_count || 0), 0);
    const read = filteredAndSorted.reduce((s, c) => s + Number(c.read_count || 0), 0);
    const failed = filteredAndSorted.reduce((s, c) => s + Number(c.failed_count || 0), 0);
    return { totalCampaigns, messagesSent, delivered, read, failed };
  }, [filteredAndSorted]);

  const buildExportRows = () =>
    filteredAndSorted.map((c) => ({
      'Campaign Name': c.name || '',
      Template: c.template_name || '—',
      'WhatsApp Number': getWhatsAppNumber(c),
      'Created By': getCreatedBy(c),
      Created: formatDateTime(c.created_at),
      Scheduled: formatDateTime(c.scheduled_at),
      Status: (c.status || 'draft').toLowerCase(),
      Total: Number(c.total_recipients ?? c.sent_count ?? 0),
      Sent: Number(c.sent_count || 0),
      Delivered: Number(c.delivered_count || 0),
      Read: Number(c.read_count || 0),
      Failed: Number(c.failed_count || 0)
    }));

  const handleExportCsv = () => {
    const rows = buildExportRows();
    if (rows.length === 0) {
      showToast('warning', 'No campaign rows to export.');
      return;
    }
    const headers = Object.keys(rows[0]);
    const escapeCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [
      headers.map(escapeCell).join(','),
      ...rows.map((r) => headers.map((h) => escapeCell(r[h])).join(','))
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `campaign_report_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
    showToast('success', 'Campaign report exported as CSV.');
  };

  const handleExportExcel = () => {
    const rows = buildExportRows();
    if (rows.length === 0) {
      showToast('warning', 'No campaign rows to export.');
      return;
    }
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Campaign Report');
    XLSX.writeFile(wb, `campaign_report_${new Date().toISOString().slice(0, 10)}.xlsx`);
    showToast('success', 'Campaign report exported as Excel.');
  };

  const renderStatusPill = (status) => {
    const s = (status || 'draft').toLowerCase();
    if (s === 'completed') return <span className="cnt-v2-pill is-green">completed</span>;
    if (s === 'running' || s === 'processing') {
      return (
        <span className="cnt-v2-pill" style={{ background: '#0ea5e9' }}>
          {s}
        </span>
      );
    }
    if (s === 'scheduled') return <span className="cnt-v2-pill is-amber">scheduled</span>;
    if (s === 'failed' || s === 'cancelled') {
      return (
        <span className="cnt-v2-pill" style={{ background: '#ef4444' }}>
          {s}
        </span>
      );
    }
    return <span className="cnt-v2-pill is-slate">{s}</span>;
  };

  const renderSortIcon = (col) => {
    if (sortBy !== col) {
      return <i className="bi bi-arrow-down-up text-muted ms-1" style={{ fontSize: '0.72rem' }}></i>;
    }
    return (
      <i
        className={`bi ${sortDir === 'asc' ? 'bi-sort-up' : 'bi-sort-down'} ms-1`}
        style={{ color: '#16a34a', fontSize: '0.78rem' }}
      ></i>
    );
  };

  const kpiCards = [
    {
      label: 'Total Campaigns',
      value: summary.totalCampaigns,
      icon: 'bi-megaphone',
      borderColor: '#8b5cf6',
      bgColor: '#f5f3ff',
      iconBg: '#ede9fe',
      iconColor: '#7c3aed'
    },
    {
      label: 'Messages Sent',
      value: summary.messagesSent,
      icon: 'bi-send',
      borderColor: '#6366f1',
      bgColor: '#eef2ff',
      iconBg: '#e0e7ff',
      iconColor: '#4f46e5'
    },
    {
      label: 'Delivered',
      value: summary.delivered,
      icon: 'bi-check-circle',
      borderColor: '#1cc861',
      bgColor: '#f0fdf4',
      iconBg: '#dcfce7',
      iconColor: '#16a34a'
    },
    {
      label: 'Read',
      value: summary.read,
      icon: 'bi-eye',
      borderColor: '#3b82f6',
      bgColor: '#eff6ff',
      iconBg: '#dbeafe',
      iconColor: '#2563eb'
    },
    {
      label: 'Failed',
      value: summary.failed,
      icon: 'bi-x-circle',
      borderColor: '#ef4444',
      bgColor: '#fef2f2',
      iconBg: '#fee2e2',
      iconColor: '#dc2626'
    },
    {
      label: 'Total Contacts',
      value: totalContacts,
      icon: 'bi-people',
      borderColor: '#06b6d4',
      bgColor: '#f0fdfa',
      iconBg: '#cffafe',
      iconColor: '#0891b2'
    }
  ];

  return (
    <div>
      <AiwavoHeader
        title="Campaign Report"
        subtitle="Campaign delivery metrics, sender details, and exports"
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

        {/* Top 6 KPI Stat Cards */}
        <div className="row g-3 mb-3">
          {kpiCards.map((card) => (
            <div key={card.label} className="col-6 col-md-4 col-xl-2">
              <div
                className="d-flex align-items-center gap-3 p-3 h-100"
                style={{
                  backgroundColor: card.bgColor,
                  border: `1px solid ${card.borderColor}26`,
                  borderLeft: `3px solid ${card.borderColor}`,
                  borderRadius: '12px'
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
                  <i className={`bi ${card.icon}`}></i>
                </div>
                <div className="min-w-0 lh-sm">
                  <div
                    className="fw-bold"
                    style={{ fontSize: '1.2rem', color: '#111827' }}
                  >
                    {Number(card.value || 0).toLocaleString()}
                  </div>
                  <div
                    className="text-muted text-truncate"
                    style={{ fontSize: '0.78rem' }}
                    title={card.label}
                  >
                    {card.label}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Main Campaign Report Card */}
        <div className="cnt-v2-card">
          <div className="cnt-v2-header mb-3">
            <h1 className="cnt-v2-title">Campaign Report</h1>

            <div className="d-flex align-items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleExportCsv}
                className="btn btn-sm bg-white d-inline-flex align-items-center gap-2 fw-medium"
                style={{
                  border: '1px solid #86efac',
                  color: '#16a34a',
                  borderRadius: '8px',
                  padding: '0.45rem 0.9rem',
                  fontSize: '0.84rem'
                }}
              >
                <i className="bi bi-download"></i>
                <span>Export CSV</span>
              </button>

              <button
                type="button"
                onClick={handleExportExcel}
                className="btn btn-sm bg-white d-inline-flex align-items-center gap-2 fw-medium"
                style={{
                  border: '1px solid #86efac',
                  color: '#16a34a',
                  borderRadius: '8px',
                  padding: '0.45rem 0.9rem',
                  fontSize: '0.84rem'
                }}
              >
                <i className="bi bi-file-earmark-excel"></i>
                <span>Export Excel</span>
              </button>
            </div>
          </div>

          {/* 4 Inline Filter Controls */}
          <div className="cnt-v2-filter-row">
            <div className="cnt-v2-search-box">
              <i className="bi bi-search text-muted"></i>
              <input
                type="text"
                placeholder="Search campaign name"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>

            <select
              className="cnt-v2-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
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

            <select
              className="cnt-v2-select"
              value={responseFilter}
              onChange={(e) => setResponseFilter(e.target.value)}
              aria-label="Filter by response"
            >
              <option value="all">Any Response</option>
              <option value="delivered">Has Delivered</option>
              <option value="read">Has Read</option>
              <option value="failed">Has Failed</option>
              <option value="no_read">Not Read Yet</option>
            </select>

            <select
              className="cnt-v2-select"
              value={timeFilter}
              onChange={(e) => setTimeFilter(e.target.value)}
              aria-label="Filter by time range"
            >
              <option value="all">All Time</option>
              <option value="today">Today</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
              <option value="month">This Month</option>
            </select>
          </div>

          {/* Sortable Campaign Report Table */}
          <div className="table-responsive">
            <table className="table cnt-v2-table align-middle mb-0">
              <thead>
                <tr>
                  <th
                    role="button"
                    onClick={() => handleSort('name')}
                    style={
                      sortBy === 'name'
                        ? { backgroundColor: '#dcfce7', color: '#15803d' }
                        : { cursor: 'pointer' }
                    }
                  >
                    <span className="d-inline-flex align-items-center">
                      Campaign Name {renderSortIcon('name')}
                    </span>
                  </th>
                  <th>Template</th>
                  <th>WhatsApp Number</th>
                  <th>Created By</th>
                  <th
                    role="button"
                    onClick={() => handleSort('created_at')}
                    style={
                      sortBy === 'created_at'
                        ? { backgroundColor: '#dcfce7', color: '#15803d', cursor: 'pointer' }
                        : { cursor: 'pointer' }
                    }
                  >
                    <span className="d-inline-flex align-items-center">
                      Created {renderSortIcon('created_at')}
                    </span>
                  </th>
                  <th
                    role="button"
                    onClick={() => handleSort('scheduled_at')}
                    style={
                      sortBy === 'scheduled_at'
                        ? { backgroundColor: '#dcfce7', color: '#15803d', cursor: 'pointer' }
                        : { cursor: 'pointer' }
                    }
                  >
                    <span className="d-inline-flex align-items-center">
                      Scheduled {renderSortIcon('scheduled_at')}
                    </span>
                  </th>
                  <th
                    role="button"
                    onClick={() => handleSort('status')}
                    style={
                      sortBy === 'status'
                        ? { backgroundColor: '#dcfce7', color: '#15803d', cursor: 'pointer' }
                        : { cursor: 'pointer' }
                    }
                  >
                    <span className="d-inline-flex align-items-center">
                      Status {renderSortIcon('status')}
                    </span>
                  </th>
                  <th
                    role="button"
                    onClick={() => handleSort('total_recipients')}
                    style={
                      sortBy === 'total_recipients'
                        ? { backgroundColor: '#dcfce7', color: '#15803d', cursor: 'pointer' }
                        : { cursor: 'pointer' }
                    }
                  >
                    <span className="d-inline-flex align-items-center">
                      Total {renderSortIcon('total_recipients')}
                    </span>
                  </th>
                  <th>Sent</th>
                  <th>Delivered</th>
                  <th>Read</th>
                  <th>Failed</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="12" className="text-center py-5 text-muted">
                      <div className="spinner-border spinner-border-sm text-success me-2" role="status" />
                      <span>Loading campaign report...</span>
                    </td>
                  </tr>
                ) : paginatedRows.length === 0 ? (
                  <tr>
                    <td colSpan="12" className="text-center py-5 text-muted small">
                      No campaigns found matching your filters.
                    </td>
                  </tr>
                ) : (
                  paginatedRows.map((c) => {
                    const hashId = c.hash_id || encodeHashId(c.id);
                    const total = Number(c.total_recipients ?? c.sent_count ?? 0);
                    return (
                      <tr key={c.id}>
                        <td>
                          <Link
                            to={`/campaigns/${hashId}`}
                            className="text-decoration-none fw-medium"
                            style={{ color: '#16a34a' }}
                          >
                            {c.name}
                          </Link>
                        </td>

                        <td className="text-body">{c.template_name || '—'}</td>

                        <td className="cnt-v2-phone-cell">{getWhatsAppNumber(c)}</td>

                        <td className="text-body">{getCreatedBy(c)}</td>

                        <td className="cnt-v2-date-cell" style={{ whiteSpace: 'normal', minWidth: '115px' }}>
                          {formatDateTime(c.created_at)}
                        </td>

                        <td className="cnt-v2-date-cell">
                          {formatDateTime(c.scheduled_at)}
                        </td>

                        <td>{renderStatusPill(c.status)}</td>

                        <td className="cnt-v2-phone-cell">{total}</td>

                        <td className="cnt-v2-phone-cell">{Number(c.sent_count || 0)}</td>

                        <td className="cnt-v2-phone-cell">{Number(c.delivered_count || 0)}</td>

                        <td className="cnt-v2-phone-cell">{Number(c.read_count || 0)}</td>

                        <td className="cnt-v2-phone-cell">{Number(c.failed_count || 0)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {filteredAndSorted.length > perPage && (
            <div className="cnt-v2-pagination-wrap">
              <div className="small text-muted">
                Showing <strong>{startItem}</strong> to <strong>{endItem}</strong> of{' '}
                <strong>{filteredAndSorted.length}</strong>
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
