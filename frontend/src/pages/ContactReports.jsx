import React, { useState, useEffect, useMemo } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import * as XLSX from 'xlsx';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';
import { useAuth } from '../hooks/useAuth';
import { encodeHashId } from '../utils/hashId';
import '../styles/dashboard.css';

export default function ContactReports() {
  const { user, isSuperAdmin } = useAuth();
  const canExport = Boolean(
    (isSuperAdmin && isSuperAdmin()) || ['superadmin', 'owner'].includes(String(user?.role || '').toLowerCase())
  );
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;

  const [loading, setLoading] = useState(true);
  const [toastMsg, setToastMsg] = useState(null);

  // Loaded Datasets
  const [contacts, setContacts] = useState([]);
  const [stats, setStats] = useState({ total: 0, optedIn: 0, unsubscribed: 0, suppressed: 0 });
  const [groups, setGroups] = useState([]);
  const [campaignUsageByContact, setCampaignUsageByContact] = useState({});
  const [leadStatusByPhone, setLeadStatusByPhone] = useState({});
  const [responseByPhone, setResponseByPhone] = useState({});

  // Filters & Sorting
  const [searchTerm, setSearchTerm] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  const [contactFilter, setContactFilter] = useState('all');
  const [leadStatusFilter, setLeadStatusFilter] = useState('all');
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
    fetchAllReportData();
  }, []);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, groupFilter, contactFilter, leadStatusFilter, responseFilter, timeFilter]);

  const normalizePhone10 = (phone) => {
    const digits = String(phone || '').replace(/\D/g, '');
    return digits.length >= 10 ? digits.slice(-10) : digits;
  };

  const formatDisplayPhone = (phone) => {
    return String(phone || '').replace(/^\+?91(?=\d{10}$)/, '');
  };

  const fetchAllReportData = async () => {
    try {
      setLoading(true);
      const [contactsRes, groupsRes, campaignsRes, leadsRes, msgRes] = await Promise.allSettled([
        api.get('/contacts', { params: { limit: 500 } }),
        api.get('/contact-groups'),
        api.get('/campaigns'),
        api.get('/leads', { params: { limit: 500 } }),
        api.get('/analytics/messages', { params: { timeRange: 'All Time' } })
      ]);

      if (contactsRes.status === 'fulfilled' && contactsRes.value.data?.success) {
        setContacts(contactsRes.value.data.contacts || []);
        if (contactsRes.value.data.stats) {
          setStats(contactsRes.value.data.stats);
        }
      }

      if (groupsRes.status === 'fulfilled' && groupsRes.value.data?.success) {
        setGroups(groupsRes.value.data.data || []);
      }

      // Lead status map by contact_id & phone
      if (leadsRes.status === 'fulfilled' && leadsRes.value.data?.success) {
        const rawLeads = leadsRes.value.data.data?.leads || leadsRes.value.data.data || [];
        if (Array.isArray(rawLeads)) {
          const lMap = {};
          rawLeads.forEach((l) => {
            const st = l.status || l.stage;
            if (!st) return;
            if (l.contact_id) lMap[`id_${l.contact_id}`] = st;
            const pKey = normalizePhone10(l.phone || l.contact_phone);
            if (pKey) lMap[`ph_${pKey}`] = st;
          });
          setLeadStatusByPhone(lMap);
        }
      }

      // Inbound responses map by last-10-digits phone
      if (msgRes.status === 'fulfilled' && msgRes.value.data?.success) {
        const msgs = msgRes.value.data.data?.messages || [];
        const rMap = {};
        msgs.forEach((m) => {
          if ((m.direction || '').toUpperCase() === 'INBOUND' && m.message_body) {
            const pKey = normalizePhone10(m.customer_phone);
            if (pKey && !rMap[pKey]) {
              rMap[pKey] = String(m.message_body).trim();
            }
          }
        });
        setResponseByPhone(rMap);
      }

      // Aggregate per-contact Total Campaigns & Last Broadcast across recent campaigns
      if (campaignsRes.status === 'fulfilled' && campaignsRes.value.data?.success) {
        const campList = (campaignsRes.value.data.data || []).slice(0, 25);
        const detailResults = [];
        for (let i = 0; i < campList.length; i += 5) {
          const chunk = campList.slice(i, i + 5);
          const settled = await Promise.allSettled(
            chunk.map((c) => api.get(`/campaigns/${c.hash_id || encodeHashId(c.id)}`))
          );
          detailResults.push(...settled);
        }

        const usageMap = {};
        detailResults.forEach((res) => {
          if (res.status !== 'fulfilled' || !res.value.data?.success) return;
          const camp = res.value.data.data?.campaign;
          const recipients = res.value.data.data?.recipients || [];
          recipients.forEach((r) => {
            const cKey = r.contact_id ? `id_${r.contact_id}` : null;
            const pKey = normalizePhone10(r.phone) ? `ph_${normalizePhone10(r.phone)}` : null;
            const tsStr = r.sent_at || r.created_at || camp?.started_at || camp?.created_at;
            const tsVal = tsStr ? new Date(tsStr).getTime() : 0;

            [cKey, pKey].filter(Boolean).forEach((k) => {
              if (!usageMap[k]) {
                usageMap[k] = { campaignIds: new Set(), lastBroadcastAt: null, lastTs: 0 };
              }
              if (camp?.id) usageMap[k].campaignIds.add(camp.id);
              if (tsVal > usageMap[k].lastTs) {
                usageMap[k].lastTs = tsVal;
                usageMap[k].lastBroadcastAt = tsStr;
              }
            });
          });
        });

        setCampaignUsageByContact(usageMap);
      }
    } catch (err) {
      console.error('[ContactReports] Error loading contact report:', err);
      showToast('danger', 'Failed to load contact report.');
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

  const groupNameMap = useMemo(() => {
    const map = {};
    groups.forEach((g) => {
      map[Number(g.id)] = g.name;
    });
    return map;
  }, [groups]);

  const enrichedContacts = useMemo(() => {
    return contacts.map((c) => {
      const pKey = normalizePhone10(c.phone);
      const usage = campaignUsageByContact[`id_${c.id}`] || campaignUsageByContact[`ph_${pKey}`];
      const contactGroupIds = Array.isArray(c.groupIds) ? c.groupIds.map(Number) : [];
      const groupNames = contactGroupIds.map((gid) => groupNameMap[gid]).filter(Boolean);
      const leadStatus =
        c.lead_status ||
        leadStatusByPhone[`id_${c.id}`] ||
        leadStatusByPhone[`ph_${pKey}`] ||
        '';
      const responseText = pKey ? responseByPhone[pKey] || '' : '';
      const isOptedIn = Boolean(c.is_opted_in) && c.status !== 'unsubscribed' && c.status !== 'suppressed';
      const isInvalid = c.status === 'invalid' || c.status === 'bounced';

      return {
        ...c,
        displayPhone: formatDisplayPhone(c.phone),
        groupIdsNum: contactGroupIds,
        groupNames,
        groupDisplay: groupNames.join(', '),
        totalCampaigns: usage ? usage.campaignIds.size : 0,
        lastBroadcastAt: usage?.lastBroadcastAt || null,
        leadStatus,
        responseText,
        isOptedIn,
        isInvalid
      };
    });
  }, [contacts, campaignUsageByContact, groupNameMap, leadStatusByPhone, responseByPhone]);

  const distinctLeadStatuses = useMemo(() => {
    const set = new Set();
    enrichedContacts.forEach((c) => {
      if (c.leadStatus) set.add(c.leadStatus);
    });
    return Array.from(set).sort();
  }, [enrichedContacts]);

  const distinctResponses = useMemo(() => {
    const set = new Set();
    enrichedContacts.forEach((c) => {
      if (c.responseText) set.add(c.responseText);
    });
    return Array.from(set).sort();
  }, [enrichedContacts]);

  const handleSort = (col) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'name' ? 'asc' : 'desc');
    }
  };

  const filteredAndSorted = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startOfMonth = new Date(startOfToday.getFullYear(), startOfToday.getMonth(), 1);

    const filtered = enrichedContacts.filter((c) => {
      if (q) {
        const matchName = (c.name || '').toLowerCase().includes(q);
        const matchPhone =
          (c.phone || '').toLowerCase().includes(q) ||
          (c.displayPhone || '').toLowerCase().includes(q);
        if (!matchName && !matchPhone) return false;
      }

      if (groupFilter !== 'all' && !c.groupIdsNum.includes(Number(groupFilter))) {
        return false;
      }

      if (contactFilter === 'active' && (c.status !== 'active' && !c.isOptedIn)) return false;
      if (contactFilter === 'opted_in' && !c.isOptedIn) return false;
      if (contactFilter === 'opted_out' && c.isOptedIn) return false;
      if (contactFilter === 'invalid' && !c.isInvalid) return false;

      if (
        leadStatusFilter !== 'all' &&
        (c.leadStatus || '').toLowerCase() !== leadStatusFilter.toLowerCase()
      ) {
        return false;
      }

      if (responseFilter !== 'all' && c.responseText !== responseFilter) {
        return false;
      }

      if (timeFilter !== 'all' && c.created_at) {
        const ts = new Date(c.created_at).getTime();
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
      if (sortBy === 'name') {
        const va = (a.name || a.displayPhone || '').toLowerCase();
        const vb = (b.name || b.displayPhone || '').toLowerCase();
        if (va < vb) return sortDir === 'asc' ? -1 : 1;
        if (va > vb) return sortDir === 'asc' ? 1 : -1;
        return 0;
      }
      const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
      const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
      if (ta < tb) return sortDir === 'asc' ? -1 : 1;
      if (ta > tb) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });

    return sorted;
  }, [
    enrichedContacts,
    searchTerm,
    groupFilter,
    contactFilter,
    leadStatusFilter,
    responseFilter,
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

  // Top 5 KPI counts
  const totalContactsCount = stats.total || contacts.length;
  const activeContactsCount =
    stats.optedIn || enrichedContacts.filter((c) => c.status === 'active' || c.isOptedIn).length;
  const invalidContactsCount = enrichedContacts.filter((c) => c.isInvalid).length;
  const optedOutCount =
    stats.unsubscribed || enrichedContacts.filter((c) => !c.isOptedIn).length;
  const contactGroupsCount = groups.length;

  const buildExportRows = () =>
    filteredAndSorted.map((c) => ({
      'Contact Name': c.name || c.displayPhone || '—',
      'Phone Number': c.displayPhone || '—',
      Group: c.groupDisplay || '—',
      'Imported On': formatDateTime(c.created_at),
      'Total Campaigns': c.totalCampaigns,
      'Last Broadcast': formatDateTime(c.lastBroadcastAt),
      'Lead Status': c.leadStatus || '—',
      'Opt-In Status': c.isOptedIn ? 'Opted In' : 'Opted Out'
    }));

  const handleExportCsv = () => {
    if (!canExport) return;
    const rows = buildExportRows();
    if (rows.length === 0) {
      showToast('warning', 'No contact rows to export.');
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
    link.download = `contact_report_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
    showToast('success', 'Contact report exported as CSV.');
  };

  const handleExportExcel = () => {
    if (!canExport) return;
    const rows = buildExportRows();
    if (rows.length === 0) {
      showToast('warning', 'No contact rows to export.');
      return;
    }
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Contact Report');
    XLSX.writeFile(wb, `contact_report_${new Date().toISOString().slice(0, 10)}.xlsx`);
    showToast('success', 'Contact report exported as Excel.');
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
      label: 'Total Contacts',
      value: totalContactsCount,
      icon: 'bi-people',
      borderColor: '#06b6d4',
      bgColor: '#f0fdfa',
      iconBg: '#cffafe',
      iconColor: '#0891b2'
    },
    {
      label: 'Active Contacts',
      value: activeContactsCount,
      icon: 'bi-check-circle',
      borderColor: '#1cc861',
      bgColor: '#f0fdf4',
      iconBg: '#dcfce7',
      iconColor: '#16a34a'
    },
    {
      label: 'Invalid Contacts',
      value: invalidContactsCount,
      icon: 'bi-exclamation-triangle',
      borderColor: '#ef4444',
      bgColor: '#fef2f2',
      iconBg: '#fee2e2',
      iconColor: '#dc2626'
    },
    {
      label: 'Opted Out',
      value: optedOutCount,
      icon: 'bi-slash-circle',
      borderColor: '#f97316',
      bgColor: '#fff7ed',
      iconBg: '#ffedd5',
      iconColor: '#ea580c'
    },
    {
      label: 'Contact Groups',
      value: contactGroupsCount,
      icon: 'bi-tag',
      borderColor: '#8b5cf6',
      bgColor: '#f5f3ff',
      iconBg: '#ede9fe',
      iconColor: '#7c3aed'
    }
  ];

  return (
    <div>
      <AiwavoHeader
        title="Contact Report"
        subtitle="Audience health, group membership, campaign touchpoints, and consent status"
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

        {/* Top 5 KPI Cards */}
        <div className="row row-cols-2 row-cols-md-3 row-cols-xl-5 g-3 mb-3">
          {kpiCards.map((card) => (
            <div key={card.label} className="col">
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

        {/* Main Contact Report Card */}
        <div className="cnt-v2-card">
          <div className="cnt-v2-header mb-3">
            <h1 className="cnt-v2-title">Contact Report</h1>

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

          {/* 6 Filter Controls */}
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
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              aria-label="Filter by group"
            >
              <option value="all">All Groups</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>

            <select
              className="cnt-v2-select"
              value={contactFilter}
              onChange={(e) => setContactFilter(e.target.value)}
              aria-label="Filter contacts"
            >
              <option value="all">All Contacts</option>
              <option value="active">Active Contacts</option>
              <option value="opted_in">Opted In</option>
              <option value="opted_out">Opted Out</option>
              <option value="invalid">Invalid Contacts</option>
            </select>

            <select
              className="cnt-v2-select"
              value={leadStatusFilter}
              onChange={(e) => setLeadStatusFilter(e.target.value)}
              aria-label="Filter by lead status"
            >
              <option value="all">Any Lead Status</option>
              {distinctLeadStatuses.map((ls) => (
                <option key={ls} value={ls}>
                  {ls}
                </option>
              ))}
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

          {/* Sortable Contact Report Table */}
          <div className="table-responsive">
            <table className="table cnt-v2-table align-middle mb-0">
              <thead>
                <tr>
                  <th
                    role="button"
                    onClick={() => handleSort('name')}
                    style={{ cursor: 'pointer' }}
                  >
                    <span className="d-inline-flex align-items-center">
                      Contact Name {renderSortIcon('name')}
                    </span>
                  </th>
                  <th>Phone Number</th>
                  <th>Group</th>
                  <th
                    role="button"
                    onClick={() => handleSort('created_at')}
                    style={{ cursor: 'pointer' }}
                  >
                    <span className="d-inline-flex align-items-center">
                      Imported On {renderSortIcon('created_at')}
                    </span>
                  </th>
                  <th>Total Campaigns</th>
                  <th>Last Broadcast</th>
                  <th>Lead Status</th>
                  <th>Opt-In Status</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="8" className="text-center py-5 text-muted">
                      <div className="spinner-border spinner-border-sm text-success me-2" role="status" />
                      <span>Loading contact report...</span>
                    </td>
                  </tr>
                ) : paginatedRows.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="text-center py-5 text-muted small">
                      No contacts found matching your filters.
                    </td>
                  </tr>
                ) : (
                  paginatedRows.map((c) => {
                    const hashId = c.hash_id || encodeHashId(c.id);
                    return (
                      <tr key={c.id}>
                        <td>
                          <Link
                            to={`/contacts/${hashId}`}
                            className="cnt-v2-name-link"
                          >
                            {c.name || c.displayPhone || '—'}
                          </Link>
                        </td>

                        <td className="cnt-v2-phone-cell">{c.displayPhone || '—'}</td>

                        <td className="text-body" style={{ maxWidth: '160px' }}>
                          {c.groupDisplay || '—'}
                        </td>

                        <td
                          className="cnt-v2-date-cell"
                          style={{ whiteSpace: 'normal', minWidth: '115px' }}
                        >
                          {formatDateTime(c.created_at)}
                        </td>

                        <td className="cnt-v2-phone-cell">{c.totalCampaigns}</td>

                        <td
                          className="cnt-v2-date-cell"
                          style={{ whiteSpace: 'normal', minWidth: '115px' }}
                        >
                          {formatDateTime(c.lastBroadcastAt)}
                        </td>

                        <td>
                          {c.leadStatus ? (
                            <span className="cnt-v2-pill is-slate">{c.leadStatus}</span>
                          ) : (
                            <span className="text-muted">&mdash;</span>
                          )}
                        </td>

                        <td>
                          <span
                            className={`cnt-v2-pill ${c.isOptedIn ? 'is-green' : 'is-amber'}`}
                          >
                            {c.isOptedIn ? 'Opted In' : 'Opted Out'}
                          </span>
                        </td>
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
