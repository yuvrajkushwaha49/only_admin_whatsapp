import React, { useState, useEffect, useMemo } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import * as XLSX from 'xlsx';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';
import { useAuth } from '../hooks/useAuth';
import { encodeHashId } from '../utils/hashId';
import '../styles/dashboard.css';

export default function MessageReports() {
  const { user, isSuperAdmin } = useAuth();
  const canExport = Boolean(
    (isSuperAdmin && isSuperAdmin()) || ['superadmin', 'owner'].includes(String(user?.role || '').toLowerCase())
  );
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;

  const [loading, setLoading] = useState(true);
  const [toastMsg, setToastMsg] = useState(null);

  // KPIs & Data
  const [campaigns, setCampaigns] = useState([]);
  const [totalContacts, setTotalContacts] = useState(0);
  const [messageRows, setMessageRows] = useState([]);

  // Filters & Sorting
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [responseFilter, setResponseFilter] = useState('all');
  const [answeredFilter, setAnsweredFilter] = useState('all');
  const [timeFilter, setTimeFilter] = useState('all');
  const [sortBy, setSortBy] = useState('sent_at');
  const [sortDir, setSortDir] = useState('desc');
  const [page, setPage] = useState(1);
  const perPage = 15;

  const showToast = (type, text) => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4000);
  };

  useEffect(() => {
    fetchAllMessageData();
  }, []);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, statusFilter, responseFilter, answeredFilter, timeFilter]);

  const normalizePhone10 = (phone) => {
    const digits = String(phone || '').replace(/\D/g, '');
    return digits.length >= 10 ? digits.slice(-10) : digits;
  };

  const formatDisplayPhone = (phone) => {
    return String(phone || '').replace(/^\+?91(?=\d{10}$)/, '');
  };

  const fetchAllMessageData = async () => {
    try {
      setLoading(true);
      const [campRes, contactsRes, msgRes] = await Promise.allSettled([
        api.get('/campaigns'),
        api.get('/contacts?limit=1'),
        api.get('/analytics/messages', { params: { timeRange: 'All Time' } })
      ]);

      const campList =
        campRes.status === 'fulfilled' && campRes.value.data?.success
          ? campRes.value.data.data || []
          : [];
      setCampaigns(campList);

      if (contactsRes.status === 'fulfilled') {
        const cData = contactsRes.value.data;
        const count =
          cData?.pagination?.total ??
          cData?.total ??
          (Array.isArray(cData?.contacts) ? cData.contacts.length : 0);
        setTotalContacts(Number(count) || 0);
      }

      // Build inbound replies lookup by last-10-digit phone number
      const analyticsMsgs =
        msgRes.status === 'fulfilled' && msgRes.value.data?.success
          ? msgRes.value.data.data?.messages || []
          : [];

      const inboundByPhone = {};
      analyticsMsgs.forEach((m) => {
        if ((m.direction || '').toUpperCase() === 'INBOUND' && m.message_body) {
          const key = normalizePhone10(m.customer_phone);
          if (!key) return;
          if (!inboundByPhone[key]) inboundByPhone[key] = [];
          inboundByPhone[key].push({
            text: String(m.message_body).trim(),
            ts: m.created_at ? new Date(m.created_at).getTime() : 0
          });
        }
      });
      Object.values(inboundByPhone).forEach((arr) => arr.sort((a, b) => a.ts - b.ts));

      // Fetch recipient-level logs for top recent campaigns (frontend-only aggregation)
      const recentCampaigns = campList.slice(0, 25);
      const detailResults = [];
      for (let i = 0; i < recentCampaigns.length; i += 5) {
        const chunk = recentCampaigns.slice(i, i + 5);
        const chunkSettled = await Promise.allSettled(
          chunk.map((c) => api.get(`/campaigns/${c.hash_id || encodeHashId(c.id)}`))
        );
        detailResults.push(...chunkSettled);
      }

      const assembledRows = [];
      detailResults.forEach((res) => {
        if (res.status !== 'fulfilled' || !res.value.data?.success) return;
        const camp = res.value.data.data?.campaign;
        const recipients = res.value.data.data?.recipients || [];
        if (!camp) return;

        recipients.forEach((r) => {
          const phoneKey = normalizePhone10(r.phone);
          const sentTs = r.sent_at
            ? new Date(r.sent_at).getTime()
            : r.created_at
            ? new Date(r.created_at).getTime()
            : 0;

          // Find matching inbound quick-reply / response sent after this campaign message
          let matchedResponse = r.response_text || r.button_reply || r.reply_text || '';
          if (!matchedResponse && phoneKey && inboundByPhone[phoneKey]) {
            const reply = inboundByPhone[phoneKey].find(
              (item) => item.ts >= sentTs && item.ts <= sentTs + 7 * 86400000
            );
            if (reply) matchedResponse = reply.text;
          }

          assembledRows.push({
            id: `${camp.id}_${r.id}`,
            campaignHashId: camp.hash_id || encodeHashId(camp.id),
            recipientName: r.contact_name || '—',
            phone: formatDisplayPhone(r.phone) || '—',
            rawPhone: r.phone || '',
            campaignName: camp.name || '—',
            templateName: camp.template_name || '—',
            status: (r.status || 'pending').toLowerCase(),
            responseText: matchedResponse,
            metaMessageId: r.provider_message_id || '—',
            sentAt: r.sent_at || r.created_at || null,
            deliveredAt: r.delivered_at || null,
            readAt: r.read_at || null,
            failure: r.error_message || r.skip_reason || ''
          });
        });
      });

      // Fallback if no campaign recipient records exist yet
      if (assembledRows.length === 0 && analyticsMsgs.length > 0) {
        analyticsMsgs.forEach((m) => {
          if ((m.direction || '').toUpperCase() === 'OUTBOUND') {
            assembledRows.push({
              id: `msg_${m.id}`,
              campaignHashId: null,
              recipientName: m.contact_name || '—',
              phone: formatDisplayPhone(m.customer_phone) || '—',
              rawPhone: m.customer_phone || '',
              campaignName: 'Direct / Inbox',
              templateName: m.message_type || 'text',
              status: (m.message_status || 'sent').toLowerCase(),
              responseText: '',
              metaMessageId: m.meta_message_id || '—',
              sentAt: m.created_at || null,
              deliveredAt: null,
              readAt: null,
              failure: ''
            });
          }
        });
      }

      setMessageRows(assembledRows);
    } catch (err) {
      console.error('[MessageReports] Failed to load message report:', err);
      showToast('danger', 'Failed to load message report.');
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

  const handleSort = (col) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'status' ? 'asc' : 'desc');
    }
  };

  // Distinct responses for "Any Response" dropdown
  const distinctResponses = useMemo(() => {
    const set = new Set();
    messageRows.forEach((r) => {
      if (r.responseText) set.add(r.responseText);
    });
    return Array.from(set).sort();
  }, [messageRows]);

  const filteredAndSorted = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startOfMonth = new Date(startOfToday.getFullYear(), startOfToday.getMonth(), 1);

    const filtered = messageRows.filter((row) => {
      if (q) {
        const matchName = (row.recipientName || '').toLowerCase().includes(q);
        const matchPhone = (row.phone || '').toLowerCase().includes(q);
        const matchCampaign = (row.campaignName || '').toLowerCase().includes(q);
        if (!matchName && !matchPhone && !matchCampaign) return false;
      }

      if (statusFilter !== 'all' && row.status !== statusFilter.toLowerCase()) {
        return false;
      }

      if (responseFilter !== 'all' && row.responseText !== responseFilter) {
        return false;
      }

      if (answeredFilter === 'answered' && !row.responseText) return false;
      if (answeredFilter === 'not_answered' && Boolean(row.responseText)) return false;

      if (timeFilter !== 'all' && row.sentAt) {
        const ts = new Date(row.sentAt).getTime();
        if (!isNaN(ts)) {
          if (timeFilter === 'today' && ts < startOfToday.getTime()) return false;
          if (timeFilter === '7d' && ts < now - 7 * 86400000) return false;
          if (timeFilter === '30d' && ts < now - 30 * 86400000) return false;
          if (timeFilter === 'month' && ts < startOfMonth.getTime()) return false;
        }
      }

      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      let va;
      let vb;
      if (sortBy === 'status') {
        va = a.status;
        vb = b.status;
      } else if (sortBy === 'delivered_at') {
        va = a.deliveredAt ? new Date(a.deliveredAt).getTime() : 0;
        vb = b.deliveredAt ? new Date(b.deliveredAt).getTime() : 0;
      } else if (sortBy === 'read_at') {
        va = a.readAt ? new Date(a.readAt).getTime() : 0;
        vb = b.readAt ? new Date(b.readAt).getTime() : 0;
      } else {
        va = a.sentAt ? new Date(a.sentAt).getTime() : 0;
        vb = b.sentAt ? new Date(b.sentAt).getTime() : 0;
      }
      if (va < vb) return sortDir === 'asc' ? -1 : 1;
      if (va > vb) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });

    return sorted;
  }, [
    messageRows,
    searchTerm,
    statusFilter,
    responseFilter,
    answeredFilter,
    timeFilter,
    sortBy,
    sortDir
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / perPage));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * perPage;
    return filteredAndSorted.slice(start, start + perPage);
  }, [filteredAndSorted, safePage]);

  const startItem = filteredAndSorted.length === 0 ? 0 : (safePage - 1) * perPage + 1;
  const endItem = Math.min(safePage * perPage, filteredAndSorted.length);

  // Aggregate KPI totals matching Campaign Report top bar
  const kpiSummary = useMemo(() => {
    const totalCampaigns = campaigns.length;
    const messagesSent = campaigns.reduce((s, c) => s + Number(c.sent_count || 0), 0);
    const delivered = campaigns.reduce((s, c) => s + Number(c.delivered_count || 0), 0);
    const read = campaigns.reduce((s, c) => s + Number(c.read_count || 0), 0);
    const failed = campaigns.reduce((s, c) => s + Number(c.failed_count || 0), 0);
    return { totalCampaigns, messagesSent, delivered, read, failed };
  }, [campaigns]);

  const buildExportRows = () =>
    filteredAndSorted.map((r) => ({
      Recipient: r.recipientName,
      Number: r.phone,
      Campaign: r.campaignName,
      Template: r.templateName,
      Status: r.status,
      Response: r.responseText || '—',
      'Meta Message ID': r.metaMessageId,
      'Sent At': formatDateTime(r.sentAt),
      'Delivered At': formatDateTime(r.deliveredAt),
      'Read At': formatDateTime(r.readAt),
      Failure: r.failure || '—'
    }));

  const handleExportCsv = () => {
    if (!canExport) return;
    const rows = buildExportRows();
    if (rows.length === 0) {
      showToast('warning', 'No message records to export.');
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
    link.download = `message_report_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
    showToast('success', 'Message report exported as CSV.');
  };

  const handleExportExcel = () => {
    if (!canExport) return;
    const rows = buildExportRows();
    if (rows.length === 0) {
      showToast('warning', 'No message records to export.');
      return;
    }
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Message Report');
    XLSX.writeFile(wb, `message_report_${new Date().toISOString().slice(0, 10)}.xlsx`);
    showToast('success', 'Message report exported as Excel.');
  };

  const renderStatusPill = (status) => {
    const s = (status || 'pending').toLowerCase();
    if (s === 'read' || s === 'delivered') {
      return <span className="cnt-v2-pill is-green">{s}</span>;
    }
    if (s === 'sent') {
      return (
        <span className="cnt-v2-pill" style={{ background: '#0ea5e9' }}>
          {s}
        </span>
      );
    }
    if (s === 'failed') {
      return (
        <span className="cnt-v2-pill" style={{ background: '#ef4444' }}>
          {s}
        </span>
      );
    }
    if (s === 'skipped') {
      return <span className="cnt-v2-pill is-amber">{s}</span>;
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
      value: kpiSummary.totalCampaigns,
      icon: 'bi-megaphone',
      borderColor: '#8b5cf6',
      bgColor: '#f5f3ff',
      iconBg: '#ede9fe',
      iconColor: '#7c3aed'
    },
    {
      label: 'Messages Sent',
      value: kpiSummary.messagesSent,
      icon: 'bi-send',
      borderColor: '#6366f1',
      bgColor: '#eef2ff',
      iconBg: '#e0e7ff',
      iconColor: '#4f46e5'
    },
    {
      label: 'Delivered',
      value: kpiSummary.delivered,
      icon: 'bi-check-circle',
      borderColor: '#1cc861',
      bgColor: '#f0fdf4',
      iconBg: '#dcfce7',
      iconColor: '#16a34a'
    },
    {
      label: 'Read',
      value: kpiSummary.read,
      icon: 'bi-eye',
      borderColor: '#3b82f6',
      bgColor: '#eff6ff',
      iconBg: '#dbeafe',
      iconColor: '#2563eb'
    },
    {
      label: 'Failed',
      value: kpiSummary.failed,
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
        title="Message Report"
        subtitle="Recipient message delivery, response tracking, and Meta message IDs"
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

        {/* Main Message Report Card */}
        <div className="cnt-v2-card">
          <div className="cnt-v2-header mb-3">
            <h1 className="cnt-v2-title">Message Report</h1>

            {canExport && (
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
            )}
          </div>

          {/* 5 Inline Filter Controls */}
          <div className="cnt-v2-filter-row">
            <div className="cnt-v2-search-box">
              <i className="bi bi-search text-muted"></i>
              <input
                type="text"
                placeholder="Search recipient name or number"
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
              <option value="read">Read</option>
              <option value="delivered">Delivered</option>
              <option value="sent">Sent</option>
              <option value="failed">Failed</option>
              <option value="pending">Pending</option>
              <option value="skipped">Skipped</option>
            </select>

            <select
              className="cnt-v2-select"
              value={responseFilter}
              onChange={(e) => setResponseFilter(e.target.value)}
              aria-label="Filter by response"
            >
              <option value="all">Any Response</option>
              {distinctResponses.map((resp) => (
                <option key={resp} value={resp}>
                  {resp}
                </option>
              ))}
            </select>

            <select
              className="cnt-v2-select"
              value={answeredFilter}
              onChange={(e) => setAnsweredFilter(e.target.value)}
              aria-label="Filter by answered or not"
            >
              <option value="all">Answered or not</option>
              <option value="answered">Answered</option>
              <option value="not_answered">Not Answered</option>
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

          {/* Sortable Message Report Table */}
          <div className="table-responsive">
            <table className="table cnt-v2-table align-middle mb-0">
              <thead>
                <tr>
                  <th>Recipient</th>
                  <th>Number</th>
                  <th>Campaign</th>
                  <th>Template</th>
                  <th
                    role="button"
                    onClick={() => handleSort('status')}
                    style={{ cursor: 'pointer' }}
                  >
                    <span className="d-inline-flex align-items-center">
                      Status {renderSortIcon('status')}
                    </span>
                  </th>
                  <th>Response</th>
                  <th>Meta Message ID</th>
                  <th
                    role="button"
                    onClick={() => handleSort('sent_at')}
                    style={{ cursor: 'pointer' }}
                  >
                    <span className="d-inline-flex align-items-center">
                      Sent At {renderSortIcon('sent_at')}
                    </span>
                  </th>
                  <th
                    role="button"
                    onClick={() => handleSort('delivered_at')}
                    style={{ cursor: 'pointer' }}
                  >
                    <span className="d-inline-flex align-items-center">
                      Delivered At {renderSortIcon('delivered_at')}
                    </span>
                  </th>
                  <th
                    role="button"
                    onClick={() => handleSort('read_at')}
                    style={{ cursor: 'pointer' }}
                  >
                    <span className="d-inline-flex align-items-center">
                      Read At {renderSortIcon('read_at')}
                    </span>
                  </th>
                  <th>Failure</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="11" className="text-center py-5 text-muted">
                      <div className="spinner-border spinner-border-sm text-success me-2" role="status" />
                      <span>Loading message report...</span>
                    </td>
                  </tr>
                ) : paginatedRows.length === 0 ? (
                  <tr>
                    <td colSpan="11" className="text-center py-5 text-muted small">
                      No messages found matching your filters.
                    </td>
                  </tr>
                ) : (
                  paginatedRows.map((row) => (
                    <tr key={row.id}>
                      <td className="text-body">{row.recipientName}</td>

                      <td className="cnt-v2-phone-cell">{row.phone}</td>

                      <td>
                        {row.campaignHashId ? (
                          <Link
                            to={`/campaigns/${row.campaignHashId}`}
                            className="cnt-v2-name-link"
                          >
                            {row.campaignName}
                          </Link>
                        ) : (
                          row.campaignName
                        )}
                      </td>

                      <td className="text-body">{row.templateName}</td>

                      <td>{renderStatusPill(row.status)}</td>

                      <td>
                        {row.responseText ? (
                          <span className="cnt-v2-pill is-green">
                            {row.responseText}
                          </span>
                        ) : (
                          <span className="text-muted">&mdash;</span>
                        )}
                      </td>

                      <td
                        className="text-body font-monospace"
                        style={{
                          fontSize: '0.78rem',
                          maxWidth: '280px',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis'
                        }}
                        title={row.metaMessageId}
                      >
                        {row.metaMessageId}
                      </td>

                      <td
                        className="cnt-v2-date-cell"
                        style={{ whiteSpace: 'normal', minWidth: '115px' }}
                      >
                        {formatDateTime(row.sentAt)}
                      </td>

                      <td
                        className="cnt-v2-date-cell"
                        style={{ whiteSpace: 'normal', minWidth: '115px' }}
                      >
                        {formatDateTime(row.deliveredAt)}
                      </td>

                      <td
                        className="cnt-v2-date-cell"
                        style={{ whiteSpace: 'normal', minWidth: '115px' }}
                      >
                        {formatDateTime(row.readAt)}
                      </td>

                      <td
                        className={row.failure ? 'text-danger small' : 'text-muted'}
                        style={{ maxWidth: '220px' }}
                      >
                        {row.failure || '—'}
                      </td>
                    </tr>
                  ))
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
