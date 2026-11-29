import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import AiwavoHeader from '../components/AiwavoHeader';
import LeadFormModal from '../components/LeadFormModal';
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

export default function LeadManager() {
  const navigate = useNavigate();
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;
  const { user, isSuperAdmin } = useAuth();
  const canDelete = Boolean((isSuperAdmin && isSuperAdmin()) || ['superadmin', 'owner', 'admin', 'marketer'].includes(user?.role));

  const [leads, setLeads] = useState([]);
  const [total, setTotal] = useState(0);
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
    const [teamList, campRes] = await Promise.all([
      fetchTeamAgents(),
      api.get('/campaigns').catch(() => null)
    ]);
    setAgents(teamList);
    if (campRes?.data?.success && Array.isArray(campRes.data.data)) {
      setCampaignNames(campRes.data.data.map((c) => c.name).filter(Boolean));
    }
  };

  const loadLeads = async () => {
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
        dateTo: dateTo || undefined
      });
      if (res.data?.success && res.data.data) {
        setLeads(res.data.data.leads || []);
        setTotal(res.data.data.total ?? (res.data.data.leads || []).length);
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
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadLeads();
    }, 220);
    return () => clearTimeout(timer);
  }, [search, statusFilter, sourceFilter, campaignFilter, assignedFilter, stateFilter, districtFilter, dateFrom, dateTo]);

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

  const districtOptions = stateFilter !== 'all'
    ? (INDIA_STATES_DISTRICTS[stateFilter] || filtersMeta.districts || [])
    : [];

  const allCampaignOptions = Array.from(new Set([...campaignNames, ...(filtersMeta.campaigns || [])])).sort();
  const allSourceOptions = Array.from(new Set([...LEAD_SOURCE_OPTIONS, ...(filtersMeta.sources || [])]));

  return (
    <div>
      <AiwavoHeader
        title="Lead Manager"
        subtitle="Manage customer leads, track follow-up journeys, and open chats directly in WhatsApp Inbox."
        onToggleSidebar={onToggleSidebar}
      />

      <div className="container-fluid px-3 px-md-4 py-4">
        {feedback && (
          <div className={`alert alert-${feedback.type} alert-dismissible fade show shadow-xs rounded-3 mb-3`} role="alert">
            <span className="small">{feedback.text}</span>
            <button type="button" className="btn-close" onClick={() => setFeedback(null)}></button>
          </div>
        )}

        <div className="card border-0 shadow-sm" style={{ borderRadius: '16px' }}>
          <div className="card-body p-3 p-md-4">
            {/* Top Header Row */}
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
              <div className="d-flex align-items-baseline gap-2">
                <h4 className="fw-bold text-dark mb-0">Lead Manager</h4>
                <span className="text-muted small">{total} {total === 1 ? 'lead' : 'leads'}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalError('');
                  setShowAddModal(true);
                }}
                className="btn text-white fw-semibold d-inline-flex align-items-center gap-2 px-3 py-2 shadow-xs"
                style={{ backgroundColor: '#22c55e', borderRadius: '10px', border: 'none' }}
              >
                <i className="bi bi-plus-lg"></i>
                <span>Add Lead</span>
              </button>
            </div>

            {/* Row 1 Filters */}
            <div className="row g-2 mb-2">
              <div className="col-12 col-md-4 col-lg-3">
                <div className="input-group input-group-sm">
                  <span className="input-group-text bg-white text-muted border-end-0">
                    <i className="bi bi-search"></i>
                  </span>
                  <input
                    type="text"
                    className="form-control border-start-0"
                    placeholder="Name, phone, email, company..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              </div>

              <div className="col-6 col-md-2">
                <select
                  className="form-select form-select-sm"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="all">All statuses</option>
                  {LEAD_STATUS_OPTIONS.map((st) => (
                    <option key={st.value} value={st.value}>{st.label}</option>
                  ))}
                </select>
              </div>

              <div className="col-6 col-md-2">
                <select
                  className="form-select form-select-sm"
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value)}
                >
                  <option value="all">All sources</option>
                  {allSourceOptions.map((src) => (
                    <option key={src} value={src}>{src}</option>
                  ))}
                </select>
              </div>

              <div className="col-6 col-md-2">
                <select
                  className="form-select form-select-sm"
                  value={campaignFilter}
                  onChange={(e) => setCampaignFilter(e.target.value)}
                >
                  <option value="all">All campaigns</option>
                  {allCampaignOptions.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div className="col-6 col-md-2 col-lg-3">
                <select
                  className="form-select form-select-sm"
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
            </div>

            {/* Row 2 Date & Location Filters */}
            <div className="row g-2 mb-4">
              <div className="col-6 col-md-3">
                <div className="input-group input-group-sm">
                  <input
                    type="date"
                    className="form-control"
                    title="Created from"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                  />
                  <span className="input-group-text text-white border-0" style={{ backgroundColor: '#22c55e' }}>
                    <i className="bi bi-calendar3"></i>
                  </span>
                </div>
              </div>

              <div className="col-6 col-md-3">
                <div className="input-group input-group-sm">
                  <input
                    type="date"
                    className="form-control"
                    title="Created to"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                  />
                  <span className="input-group-text text-white border-0" style={{ backgroundColor: '#22c55e' }}>
                    <i className="bi bi-calendar3"></i>
                  </span>
                </div>
              </div>

              <div className="col-6 col-md-3">
                <select
                  className="form-select form-select-sm"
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

              <div className="col-6 col-md-3">
                <select
                  className="form-select form-select-sm"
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
            </div>

            {/* Leads Table */}
            <div className="table-responsive">
              <table className="table align-middle table-hover mb-0" style={{ fontSize: '0.88rem' }}>
                <thead className="table-light">
                  <tr className="text-secondary small">
                    <th>Name</th>
                    <th>Phone</th>
                    <th>Email</th>
                    <th>Company</th>
                    <th>Status</th>
                    <th>Source</th>
                    <th>Campaign</th>
                    <th>Assigned To</th>
                    <th>Location</th>
                    <th>Created</th>
                    <th className="text-end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan="11" className="text-center py-5 text-muted">
                        <div className="spinner-border spinner-border-sm text-success me-2"></div>
                        Loading leads...
                      </td>
                    </tr>
                  ) : leads.length === 0 ? (
                    <tr>
                      <td colSpan="11" className="text-center py-5 text-muted">
                        <i className="bi bi-person-plus fs-2 d-block mb-2 text-success opacity-50"></i>
                        No leads found. Click <strong>+ Add Lead</strong> to add your first customer lead.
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
                              className="fw-semibold text-decoration-none"
                              style={{ color: '#16a34a' }}
                            >
                              {lead.name}
                            </Link>
                          </td>
                          <td className="text-nowrap">{formatLeadPhoneDisplay(lead.phone)}</td>
                          <td className="text-muted">{lead.email || '—'}</td>
                          <td>{lead.company_name || '—'}</td>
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
                          <td style={{ maxWidth: '150px' }}>{locationStr}</td>
                          <td className="text-muted small" style={{ maxWidth: '130px' }}>
                            {formatLeadDateTime(lead.created_at)}
                          </td>
                          <td className="text-end text-nowrap">
                            {lead.status === 'grey_lead' && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-link text-success p-1"
                                  title="Approve as New Lead"
                                  onClick={() => handleQuickStatus(lead, 'new_lead')}
                                >
                                  <i className="bi bi-check-lg"></i>
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-link text-danger p-1"
                                  title="Mark Lost"
                                  onClick={() => handleQuickStatus(lead, 'lost')}
                                >
                                  <i className="bi bi-x-lg"></i>
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              className="btn btn-sm btn-link text-success p-1"
                              title="Open WhatsApp chat in Inbox"
                              onClick={() => navigate(inboxRoute)}
                            >
                              <i className="bi bi-whatsapp"></i>
                            </button>
                            <Link
                              to={leadRoute}
                              className="btn btn-sm btn-link text-success p-1"
                              title="View Lead Details"
                            >
                              <i className="bi bi-eye"></i>
                            </Link>
                            {canDelete && (
                              <button
                                type="button"
                                className="btn btn-sm btn-link text-danger p-1"
                                title="Delete Lead"
                                onClick={() => handleDeleteLead(lead)}
                              >
                                <i className="bi bi-trash"></i>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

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
