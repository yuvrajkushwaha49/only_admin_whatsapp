import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import AiwavoHeader from '../components/AiwavoHeader';
import LeadFormModal from '../components/LeadFormModal';
import LeadManagementSettings from '../components/LeadManagementSettings';
import { initSocket } from '../services/socket';
import leadsService, {
  buildInboxUrlForLead,
  fetchTeamAgents,
  formatLeadDateTime,
  formatLeadPhoneDisplay
} from '../services/leads.service';
import {
  INDIA_STATES_DISTRICTS,
  INDIA_STATE_NAMES,
  LEAD_SOURCE_OPTIONS,
  LEAD_STATUS_OPTIONS,
  getLeadStatusMeta
} from '../data/indiaStatesDistricts';
import api from '../services/api';
import { useAuth } from '../hooks/useAuth';
import '../styles/dashboard.css';
import '../styles/campaigns.css';

export default function LeadManager() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;
  const { user, isSuperAdmin } = useAuth();
  const canDelete = Boolean((isSuperAdmin && isSuperAdmin()) || ['superadmin', 'owner', 'admin', 'marketer'].includes(user?.role));

  const [activeView, setActiveView] = useState(
    searchParams.get('tab') === 'keywords' || searchParams.get('tab') === 'settings' ? 'settings' : 'leads'
  );
  const [customMeta, setCustomMeta] = useState([]);

  const [leads, setLeads] = useState([]);
  const [total, setTotal] = useState(0);
  const [leadStats, setLeadStats] = useState({ total: 0, newOrCallback: 0, qualifiedOrConverted: 0, assigned: 0 });
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);

  // Filter states
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [campaignFilter, setCampaignFilter] = useState('all');
  const [assignedFilter, setAssignedFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [stateFilter, setStateFilter] = useState('all');
  const [districtFilter, setDistrictFilter] = useState('all');

  // Filter dropdown metadata
  const [agents, setAgents] = useState([]);
  const [campaignNames, setCampaignNames] = useState([]);
  const [filtersMeta, setFiltersMeta] = useState({ campaigns: [], states: [], districts: [], sources: [] });

  // Add Lead modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [savingLead, setSavingLead] = useState(false);
  const [modalError, setModalError] = useState('');

  const loadMetadata = async () => {
    const [teamList, campRes, metaRes] = await Promise.all([
      fetchTeamAgents(),
      api.get('/campaigns').catch(() => null),
      leadsService.listMeta().catch(() => null)
    ]);
    setAgents(teamList);
    if (campRes?.data?.success && Array.isArray(campRes.data.data)) {
      setCampaignNames(campRes.data.data.map((c) => c.name).filter(Boolean));
    }
    if (metaRes?.data?.success && Array.isArray(metaRes.data.data)) {
      setCustomMeta(metaRes.data.data);
    }
  };

  const loadLeads = async (targetPage = page) => {
    try {
      setLoading(true);
      const res = await leadsService.list({
        search: search.trim() || undefined,
        status: statusFilter,
        source: sourceFilter,
        campaign: campaignFilter,
        assignedTo: assignedFilter,
        state: stateFilter,
        district: districtFilter,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        page: targetPage,
        limit
      });
      if (res.data?.success && res.data.data) {
        const list = res.data.data.leads || [];
        const p = res.data.data.pagination || {};
        setLeads(list);
        setTotal(res.data.data.total ?? list.length);
        setPagination({
          total: p.total ?? res.data.data.total ?? list.length,
          page: p.page ?? targetPage,
          limit: p.limit ?? limit,
          totalPages: p.totalPages ?? 1
        });
        if (res.data.data.stats) {
          setLeadStats(res.data.data.stats);
        }
        if (res.data.data.filtersMeta) {
          setFiltersMeta(res.data.data.filtersMeta);
        }
      }
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.error?.message || err.message || 'Failed to load leads.'
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMetadata();

    const socket = initSocket();
    const handleLeadAutoCapture = (payload) => {
      loadLeads(1);
      if (payload?.matchedKeyword && payload?.lead?.name) {
        setFeedback({
          type: 'success',
          text: `New reply captured (${payload.trigger === 'button' ? 'button' : 'keyword'} "${payload.matchedKeyword}"): ${payload.lead.name} added to Customer Leads.`
        });
      }
    };
    if (socket) {
      socket.on('leads:updated', handleLeadAutoCapture);
    }
    return () => {
      if (socket) {
        socket.off('leads:updated', handleLeadAutoCapture);
      }
    };
  }, []);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, sourceFilter, campaignFilter, assignedFilter, stateFilter, districtFilter, dateFrom, dateTo, limit]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadLeads(page);
    }, 220);
    return () => clearTimeout(timer);
  }, [search, statusFilter, sourceFilter, campaignFilter, assignedFilter, stateFilter, districtFilter, dateFrom, dateTo, page, limit]);

  const handleCreateLead = async (payload) => {
    try {
      setSavingLead(true);
      setModalError('');
      const res = await leadsService.create(payload);
      if (res.data?.success) {
        setShowAddModal(false);
        setFeedback({ type: 'success', text: `Lead "${payload.name}" added successfully and synced as a customer contact.` });
        loadLeads();
      }
    } catch (err) {
      setModalError(err.response?.data?.error?.message || err.message || 'Failed to add lead.');
    } finally {
      setSavingLead(false);
    }
  };

  const handleQuickStatus = async (lead, nextStatus) => {
    try {
      await leadsService.update(lead.hash_id || lead.id, { status: nextStatus });
      loadLeads();
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.error?.message || 'Failed to update lead status.' });
    }
  };

  const handleDeleteLead = async (lead) => {
    if (!window.confirm(`Delete lead "${lead.name}"?`)) return;
    try {
      await leadsService.remove(lead.hash_id || lead.id);
      setFeedback({ type: 'success', text: `Lead "${lead.name}" deleted.` });
      loadLeads();
    } catch (err) {
      setFeedback({ type: 'danger', text: err.response?.data?.error?.message || 'Failed to delete lead.' });
    }
  };

  const hasActiveFilters = Boolean(
    search.trim() ||
    statusFilter !== 'all' ||
    sourceFilter !== 'all' ||
    campaignFilter !== 'all' ||
    assignedFilter !== 'all' ||
    dateFrom ||
    dateTo ||
    stateFilter !== 'all' ||
    districtFilter !== 'all'
  );

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setSourceFilter('all');
    setCampaignFilter('all');
    setAssignedFilter('all');
    setDateFrom('');
    setDateTo('');
    setStateFilter('all');
    setDistrictFilter('all');
  };

  const newOrCallbackCount = leadStats.newOrCallback ?? leads.filter((l) => ['new_lead', 'grey_lead', 'callback_requested', 'followup'].includes(l.status)).length;
  const qualifiedOrConvertedCount = leadStats.qualifiedOrConverted ?? leads.filter((l) => ['qualified', 'converted'].includes(l.status)).length;
  const assignedCount = leadStats.assigned ?? leads.filter((l) => Boolean(l.assigned_to)).length;
  const totalLeadsStat = leadStats.total ?? total;

  const districtOptions = stateFilter !== 'all'
    ? (INDIA_STATES_DISTRICTS[stateFilter] || filtersMeta.districts || [])
    : [];

  const allCampaignOptions = Array.from(new Set([...campaignNames, ...(filtersMeta.campaigns || [])])).sort();
  const customStatusOptions = customMeta
    .filter((m) => m.meta_type === 'status')
    .map((m) => ({ value: m.meta_value, label: m.label }));
  const allStatusOptions = [...LEAD_STATUS_OPTIONS, ...customStatusOptions];
  const customSourceLabels = customMeta
    .filter((m) => m.meta_type === 'source')
    .map((m) => m.label);
  const allSourceOptions = Array.from(new Set([...LEAD_SOURCE_OPTIONS, ...customSourceLabels, ...(filtersMeta.sources || [])]));

  const switchView = (viewName) => {
    setActiveView(viewName);
    if (viewName === 'settings') {
      setSearchParams({ tab: 'keywords' }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  return (
    <div>
      <AiwavoHeader
        title="Lead Manager"
        subtitle="Manage customer leads, follow-up journeys, and jump directly into WhatsApp Inbox"
        onToggleSidebar={onToggleSidebar}
      />

      {activeView === 'settings' ? (
        <div className="cg2-viewport">
          <LeadManagementSettings
            onBack={() => switchView('leads')}
            onDataChanged={() => {
              loadMetadata();
              loadLeads();
            }}
          />
        </div>
      ) : (
      <div className="mc-page-container">
        {feedback && (
          <div className={`alert alert-${feedback.type} alert-dismissible fade show d-flex align-items-center gap-2 mb-3 shadow-sm`} role="alert">
            <i className={`bi ${feedback.type === 'success' ? 'bi-check-circle-fill text-success' : 'bi-exclamation-triangle-fill text-danger'} fs-5`}></i>
            <span className="small">{feedback.text}</span>
            <button type="button" className="btn-close" onClick={() => setFeedback(null)} aria-label="Close"></button>
          </div>
        )}

        {/* Top Hero Banner matching Campaigns & Templates */}
        <div className="mc-hero-banner">
          <div className="mc-hero-left">
            <div className="mc-hero-icon">
              <i className="bi bi-person-vcard-fill"></i>
            </div>
            <div>
              <h1 className="mc-hero-title">Manage Customer Leads</h1>
              <p className="mc-hero-subtitle">
                Capture leads with location &amp; business details, track follow-ups, and chat directly in Inbox.
              </p>
            </div>
          </div>
          <div className="d-flex align-items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => switchView('settings')}
              className="btn btn-light d-inline-flex align-items-center gap-2 fw-semibold"
              style={{
                borderRadius: '10px',
                border: '1px solid rgba(255,255,255,0.45)',
                padding: '0.58rem 1rem',
                fontSize: '0.88rem',
                color: '#065f46'
              }}
            >
              <i className="bi bi-key"></i>
              <span>Capture Keywords</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setModalError('');
                setShowAddModal(true);
              }}
              className="mc-hero-btn-create"
            >
              <i className="bi bi-plus-lg"></i>
              <span>Add Lead</span>
            </button>
          </div>
        </div>

        {/* 4 Stats Cards Grid matching Campaigns */}
        <div className="mc-stats-grid">
          <div className="mc-stat-card">
            <div className="mc-stat-icon-wrap mc-stat-icon-green">
              <i className="bi bi-people-fill"></i>
            </div>
            <div>
              <div className="mc-stat-label">Total Leads</div>
              <div className="mc-stat-value">{totalLeadsStat}</div>
            </div>
          </div>

          <div className="mc-stat-card">
            <div className="mc-stat-icon-wrap mc-stat-icon-blue">
              <i className="bi bi-telephone-inbound-fill"></i>
            </div>
            <div>
              <div className="mc-stat-label">New &amp; Callback</div>
              <div className="mc-stat-value">{newOrCallbackCount}</div>
            </div>
          </div>

          <div className="mc-stat-card">
            <div className="mc-stat-icon-wrap mc-stat-icon-green">
              <i className="bi bi-check-circle-fill"></i>
            </div>
            <div>
              <div className="mc-stat-label">Qualified &amp; Converted</div>
              <div className="mc-stat-value">{qualifiedOrConvertedCount}</div>
            </div>
          </div>

          <div className="mc-stat-card">
            <div className="mc-stat-icon-wrap mc-stat-icon-purple">
              <i className="bi bi-person-check-fill"></i>
            </div>
            <div>
              <div className="mc-stat-label">Assigned Leads</div>
              <div className="mc-stat-value">{assignedCount}</div>
            </div>
          </div>
        </div>

        {/* All Leads Main Card */}
        <div className="mc-card">
          <div className="mc-card-header">
            <div className="d-flex align-items-center gap-2">
              <h2 className="mc-card-title">All Leads ({total})</h2>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="btn btn-sm btn-outline-secondary py-0 px-2"
                  style={{ fontSize: '0.75rem', borderRadius: '8px' }}
                >
                  <i className="bi bi-arrow-counterclockwise me-1"></i>Reset Filters
                </button>
              )}
            </div>

            <div className="mc-controls">
              <div className="mc-search-box">
                <i className="bi bi-search mc-search-icon"></i>
                <input
                  type="text"
                  className="mc-search-input"
                  placeholder="Search name, phone, email, company..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Filter Selects Bar */}
          <div className="row g-2 mb-4">
            <div className="col-6 col-md-3 col-lg">
              <select
                className="form-select form-select-sm"
                style={{ borderRadius: '10px', borderColor: '#E5EAF2', padding: '0.5rem 0.75rem' }}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All statuses</option>
                {allStatusOptions.map((st) => (
                  <option key={st.value} value={st.value}>{st.label}</option>
                ))}
              </select>
            </div>

            <div className="col-6 col-md-3 col-lg">
              <select
                className="form-select form-select-sm"
                style={{ borderRadius: '10px', borderColor: '#E5EAF2', padding: '0.5rem 0.75rem' }}
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
              >
                <option value="all">All sources</option>
                {allSourceOptions.map((src) => (
                  <option key={src} value={src}>{src}</option>
                ))}
              </select>
            </div>

            <div className="col-6 col-md-3 col-lg">
              <select
                className="form-select form-select-sm"
                style={{ borderRadius: '10px', borderColor: '#E5EAF2', padding: '0.5rem 0.75rem' }}
                value={campaignFilter}
                onChange={(e) => setCampaignFilter(e.target.value)}
              >
                <option value="all">All campaigns</option>
                {allCampaignOptions.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="col-6 col-md-3 col-lg">
              <select
                className="form-select form-select-sm"
                style={{ borderRadius: '10px', borderColor: '#E5EAF2', padding: '0.5rem 0.75rem' }}
                value={assignedFilter}
                onChange={(e) => setAssignedFilter(e.target.value)}
              >
                <option value="all">All agents</option>
                <option value="unassigned">Unassigned</option>
                {agents.map((ag) => (
                  <option key={ag.id} value={ag.id}>{ag.name || ag.email}</option>
                ))}
              </select>
            </div>

            <div className="col-6 col-md-3 col-lg">
              <select
                className="form-select form-select-sm"
                style={{ borderRadius: '10px', borderColor: '#E5EAF2', padding: '0.5rem 0.75rem' }}
                value={stateFilter}
                onChange={(e) => {
                  setStateFilter(e.target.value);
                  setDistrictFilter('all');
                }}
              >
                <option value="all">All states</option>
                {INDIA_STATE_NAMES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>

            <div className="col-6 col-md-3 col-lg">
              <select
                className="form-select form-select-sm"
                style={{ borderRadius: '10px', borderColor: '#E5EAF2', padding: '0.5rem 0.75rem' }}
                value={districtFilter}
                onChange={(e) => setDistrictFilter(e.target.value)}
                disabled={stateFilter === 'all'}
              >
                <option value="all">All districts</option>
                {districtOptions.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>

            <div className="col-6 col-md-3 col-lg">
              <div className="input-group input-group-sm">
                <input
                  type="date"
                  className="form-control"
                  style={{ borderRadius: '10px 0 0 10px', borderColor: '#E5EAF2', padding: '0.5rem 0.65rem' }}
                  title="Created from"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                />
                <span className="input-group-text text-white border-0" style={{ backgroundColor: '#059669', borderRadius: '0 10px 10px 0' }}>
                  <i className="bi bi-calendar3"></i>
                </span>
              </div>
            </div>

            <div className="col-6 col-md-3 col-lg">
              <div className="input-group input-group-sm">
                <input
                  type="date"
                  className="form-control"
                  style={{ borderRadius: '10px 0 0 10px', borderColor: '#E5EAF2', padding: '0.5rem 0.65rem' }}
                  title="Created to"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                />
                <span className="input-group-text text-white border-0" style={{ backgroundColor: '#059669', borderRadius: '0 10px 10px 0' }}>
                  <i className="bi bi-calendar3"></i>
                </span>
              </div>
            </div>
          </div>

          <div className="table-responsive">
            <table className="mc-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Phone</th>
                  <th>Company</th>
                  <th>Status</th>
                  <th>Source</th>
                  <th>Campaign</th>
                  <th>Assigned To</th>
                  <th>Location</th>
                  <th>Created</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="10" className="text-center py-5">
                      <div className="spinner-border text-success" role="status"></div>
                      <div className="text-muted small mt-2">Loading customer leads...</div>
                    </td>
                  </tr>
                ) : leads.length === 0 ? (
                  <tr>
                    <td colSpan="10" className="text-center py-5 text-muted">
                      <i className="bi bi-person-vcard fs-1 text-secondary d-block mb-2"></i>
                      <h5>No Leads Found</h5>
                      <p className="small mb-3">Add customer leads and open WhatsApp conversations straight from here.</p>
                      <button
                        type="button"
                        onClick={() => {
                          setModalError('');
                          setShowAddModal(true);
                        }}
                        className="mc-hero-btn-create d-inline-flex"
                      >
                        <i className="bi bi-plus-lg"></i>
                        <span>Add Lead</span>
                      </button>
                    </td>
                  </tr>
                ) : (
                  leads.map((lead) => {
                    const statusMeta = getLeadStatusMeta(lead.status);
                    const locationStr = [lead.district, lead.state].filter(Boolean).join(', ') || '—';
                    const leadRoute = `/leads/${lead.hash_id || lead.id}`;
                    const inboxRoute = buildInboxUrlForLead(lead);

                    return (
                      <tr key={lead.id}>
                        <td>
                          <Link
                            to={leadRoute}
                            className="mc-camp-name text-decoration-none"
                            style={{ color: '#059669' }}
                          >
                            {lead.name}
                          </Link>
                        </td>
                        <td className="text-nowrap fw-semibold text-dark">{formatLeadPhoneDisplay(lead.phone)}</td>
                        <td className="text-dark">{lead.company_name || '—'}</td>
                        <td>
                          <span
                            className="badge rounded-2 px-2 py-1 fw-semibold"
                            style={{
                              backgroundColor: statusMeta.bg,
                              color: statusMeta.color,
                              fontSize: '0.73rem'
                            }}
                          >
                            {statusMeta.label}
                          </span>
                        </td>
                        <td>{lead.source || '—'}</td>
                        <td className="text-muted">{lead.campaign_name || '—'}</td>
                        <td className="text-muted">{lead.assigned_to_name || 'Unassigned'}</td>
                        <td className="text-muted" style={{ maxWidth: '150px' }}>{locationStr}</td>
                        <td className="mc-date-cell" style={{ maxWidth: '130px' }}>
                          {formatLeadDateTime(lead.created_at)}
                        </td>
                        <td>
                          <div className="mc-actions-group">
                            {lead.status === 'grey_lead' && (
                              <>
                                <button
                                  type="button"
                                  className="mc-action-btn-green"
                                  title="Approve as New Lead"
                                  onClick={() => handleQuickStatus(lead, 'new_lead')}
                                >
                                  <i className="bi bi-check-lg"></i>
                                </button>
                                <button
                                  type="button"
                                  className="mc-action-btn-red"
                                  title="Mark Lost"
                                  onClick={() => handleQuickStatus(lead, 'lost')}
                                >
                                  <i className="bi bi-x-lg"></i>
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              className="mc-action-btn-green"
                              title="Open WhatsApp Chat in Inbox"
                              onClick={() => navigate(inboxRoute)}
                            >
                              <i className="bi bi-whatsapp"></i>
                            </button>
                            <Link
                              to={leadRoute}
                              className="mc-action-btn-blue"
                              title="View Lead Details"
                            >
                              <i className="bi bi-eye"></i>
                            </Link>
                            {canDelete && (
                              <button
                                type="button"
                                className="mc-action-btn-red"
                                title="Delete Lead"
                                onClick={() => handleDeleteLead(lead)}
                              >
                                <i className="bi bi-trash"></i>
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

          {/* Pagination Controls */}
          {total > 0 && (
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 pt-3 mt-3 border-top">
              <div className="d-flex align-items-center gap-2 small text-muted">
                <span>
                  Showing {((pagination.page - 1) * pagination.limit) + 1}–{Math.min(pagination.page * pagination.limit, total)} of {total} leads
                </span>
                <select
                  className="form-select form-select-sm"
                  style={{ width: 'auto', borderRadius: '8px' }}
                  value={limit}
                  onChange={(e) => setLimit(Number(e.target.value))}
                >
                  <option value={10}>10 / page</option>
                  <option value={20}>20 / page</option>
                  <option value={50}>50 / page</option>
                  <option value={100}>100 / page</option>
                </select>
              </div>

              <div className="d-flex align-items-center gap-1">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  style={{ borderRadius: '8px' }}
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <i className="bi bi-chevron-left"></i> Prev
                </button>
                {Array.from({ length: pagination.totalPages }, (_, i) => i + 1)
                  .filter((pNum) =>
                    pNum === 1 ||
                    pNum === pagination.totalPages ||
                    Math.abs(pNum - pagination.page) <= 1
                  )
                  .map((pNum, idx, arr) => (
                    <React.Fragment key={pNum}>
                      {idx > 0 && arr[idx - 1] !== pNum - 1 && (
                        <span className="px-1 text-muted small">...</span>
                      )}
                      <button
                        type="button"
                        onClick={() => setPage(pNum)}
                        className={`btn btn-sm ${
                          pNum === pagination.page ? 'btn-success text-white' : 'btn-outline-secondary'
                        }`}
                        style={{
                          minWidth: '34px',
                          borderRadius: '8px',
                          ...(pNum === pagination.page ? { backgroundColor: '#059669', borderColor: '#059669' } : {})
                        }}
                      >
                        {pNum}
                      </button>
                    </React.Fragment>
                  ))}
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  style={{ borderRadius: '8px' }}
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                >
                  Next <i className="bi bi-chevron-right"></i>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      )}

      <LeadFormModal
        isOpen={showAddModal}
        mode="create"
        agents={agents}
        saving={savingLead}
        error={modalError}
        onClose={() => setShowAddModal(false)}
        onSubmit={handleCreateLead}
      />
    </div>
  );
}
