import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import AiwavoHeader from '../components/AiwavoHeader';
import LeadFormModal from '../components/LeadFormModal';
import leadsService, {
  buildInboxUrlForLead,
  buildWhatsAppWebUrl,
  fetchTeamAgents,
  formatLeadDateTime,
  formatLeadPhoneDisplay
} from '../services/leads.service';
import { LEAD_STATUS_OPTIONS, getLeadStatusMeta } from '../data/indiaStatesDistricts';
import { useAuth } from '../hooks/useAuth';
import '../styles/dashboard.css';
import '../styles/campaigns.css';

export default function LeadDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;
  const { user, isSuperAdmin } = useAuth();
  const normalizedRole = String(user?.role || '').toLowerCase();
  const isMemberOnly = normalizedRole === 'agent' || normalizedRole === 'marketer';
  const canDelete = Boolean((isSuperAdmin && isSuperAdmin()) || ['superadmin', 'owner', 'admin', 'marketer'].includes(normalizedRole));

  const [lead, setLead] = useState(null);
  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Edit Lead Modal
  const [showEditModal, setShowEditModal] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');

  // Follow-up Modal
  const [showFollowUpModal, setShowFollowUpModal] = useState(false);
  const [followUpNote, setFollowUpNote] = useState('');
  const [followUpNextAt, setFollowUpNextAt] = useState('');
  const [followUpStatus, setFollowUpStatus] = useState('');
  const [savingFollowUp, setSavingFollowUp] = useState(false);

  const loadData = async () => {
    try {
      setLoading(true);
      const [leadRes, teamList] = await Promise.all([
        leadsService.get(id),
        fetchTeamAgents()
      ]);
      setAgents(teamList);
      if (leadRes.data?.success) {
        setLead(leadRes.data.data);
      }
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.error?.message || err.message || 'Lead not found.'
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [id]);

  const handleStatusOrOwnerChange = async (patch) => {
    if (!lead || updatingStatus) return;
    try {
      setUpdatingStatus(true);
      const res = await leadsService.update(lead.hash_id || lead.id, patch);
      if (res.data?.success) {
        setLead(res.data.data);
        if (patch.assigned_to !== undefined) {
          setFeedback({
            type: 'success',
            text: patch.assigned_to
              ? 'Lead assigned and synced to member WhatsApp Inbox.'
              : 'Lead marked as Unassigned.'
          });
        }
      }
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.error?.message || 'Failed to update lead.'
      });
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleEditSubmit = async (payload) => {
    try {
      setSavingEdit(true);
      setEditError('');
      const res = await leadsService.update(lead.hash_id || lead.id, payload);
      if (res.data?.success) {
        setLead(res.data.data);
        setShowEditModal(false);
        setFeedback({ type: 'success', text: 'Lead details updated.' });
      }
    } catch (err) {
      setEditError(err.response?.data?.error?.message || err.message || 'Failed to update lead.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleFollowUpSubmit = async (e) => {
    e.preventDefault();
    try {
      setSavingFollowUp(true);
      const res = await leadsService.addFollowUp(lead.hash_id || lead.id, {
        note: followUpNote,
        next_follow_up_at: followUpNextAt || null,
        status: followUpStatus || null
      });
      if (res.data?.success) {
        setLead(res.data.data);
        setShowFollowUpModal(false);
        setFollowUpNote('');
        setFollowUpNextAt('');
        setFollowUpStatus('');
        setFeedback({ type: 'success', text: 'Follow-up added to Journey.' });
      }
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.error?.message || err.message || 'Failed to save follow-up.'
      });
    } finally {
      setSavingFollowUp(false);
    }
  };

  const handleDelete = async () => {
    if (!lead || !window.confirm(`Delete lead "${lead.name}" permanently?`)) return;
    try {
      await leadsService.remove(lead.hash_id || lead.id);
      navigate('/leads');
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.error?.message || 'Failed to delete lead.'
      });
    }
  };

  if (loading) {
    return (
      <div>
        <AiwavoHeader title="Lead Details" onToggleSidebar={onToggleSidebar} />
        <div className="mc-page-container text-center py-5 text-muted">
          <div className="spinner-border text-success mb-2"></div>
          <div>Loading lead profile...</div>
        </div>
      </div>
    );
  }

  if (!lead) {
    return (
      <div>
        <AiwavoHeader title="Lead Details" onToggleSidebar={onToggleSidebar} />
        <div className="mc-page-container text-center py-5">
          <div className="alert alert-danger d-inline-block">Lead not found.</div>
          <div className="mt-3">
            <Link to="/leads" className="mc-hero-btn-create d-inline-flex">
              <i className="bi bi-arrow-left"></i>
              <span>Back to Lead Manager</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const statusMeta = getLeadStatusMeta(lead.status);
  const activities = Array.isArray(lead.activities) ? lead.activities : [];
  const inboxUrl = buildInboxUrlForLead(lead);
  const whatsappWebUrl = buildWhatsAppWebUrl(lead.phone);
  const locationSummary = [lead.district, lead.state].filter(Boolean).join(', ');

  return (
    <div>
      <AiwavoHeader
        title="Lead Manager"
        subtitle="Customer lead profile, status & owner, and follow-up journey"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="mc-page-container">
        {feedback && (
          <div className={`alert alert-${feedback.type} alert-dismissible fade show d-flex align-items-center gap-2 mb-3 shadow-sm`} role="alert">
            <i className={`bi ${feedback.type === 'success' ? 'bi-check-circle-fill text-success' : 'bi-exclamation-triangle-fill text-danger'} fs-5`}></i>
            <span className="small">{feedback.text}</span>
            <button type="button" className="btn-close" onClick={() => setFeedback(null)} aria-label="Close"></button>
          </div>
        )}

        {/* Hero Banner matching Campaigns / Templates */}
        <div className="mc-hero-banner">
          <div className="mc-hero-left">
            <Link to="/leads" className="mc-action-btn-green" title="Back to Lead Manager">
              <i className="bi bi-arrow-left"></i>
            </Link>
            <div className="mc-hero-icon">
              <i className="bi bi-person-badge-fill"></i>
            </div>
            <div>
              <div className="d-flex flex-wrap align-items-center gap-2">
                <h1 className="mc-hero-title">{lead.name}</h1>
                <span
                  className="badge rounded-2 px-2 py-1 fw-semibold"
                  style={{ backgroundColor: statusMeta.bg, color: statusMeta.color, fontSize: '0.75rem' }}
                >
                  {statusMeta.label}
                </span>
              </div>
              <p className="mc-hero-subtitle">
                {formatLeadPhoneDisplay(lead.phone)}
                {lead.company_name ? ` • ${lead.company_name}` : ''}
                {locationSummary ? ` • ${locationSummary}` : ''}
              </p>
            </div>
          </div>

          <div className="d-flex flex-wrap align-items-center gap-2">
            <a
              href={whatsappWebUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn fw-semibold text-white d-inline-flex align-items-center gap-2 px-3 py-2 shadow-xs"
              style={{ backgroundColor: '#25D366', borderRadius: '10px', border: 'none', fontSize: '0.88rem' }}
            >
              <i className="bi bi-whatsapp"></i>
              <span>Open WhatsApp chat</span>
            </a>
            <button
              type="button"
              onClick={() => {
                setFollowUpStatus(lead.status || '');
                setShowFollowUpModal(true);
              }}
              className="btn bg-white fw-semibold d-inline-flex align-items-center gap-1 px-3 py-2"
              style={{ border: '1.5px solid #059669', color: '#059669', borderRadius: '10px', fontSize: '0.88rem' }}
            >
              <i className="bi bi-plus-lg"></i>
              <span>Add Follow-up</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditError('');
                setShowEditModal(true);
              }}
              className="btn bg-white fw-semibold d-inline-flex align-items-center gap-1 px-3 py-2"
              style={{ border: '1px solid #cbd5e1', color: '#0f172a', borderRadius: '10px', fontSize: '0.88rem' }}
            >
              <i className="bi bi-pencil"></i>
              <span>Edit</span>
            </button>
            {canDelete && (
              <button
                type="button"
                onClick={handleDelete}
                className="mc-action-btn-red"
                title="Delete Lead"
              >
                <i className="bi bi-trash"></i>
              </button>
            )}
          </div>
        </div>

        <div className="row g-4 align-items-start">
          {/* Left Column: Lead Info + Status & Owner */}
          <div className="col-12 col-lg-5">
            <div className="mc-card mb-4">
              <div className="mc-card-header mb-3">
                <h2 className="mc-card-title">Lead Info</h2>
              </div>
              <div className="row g-3 small">
                <div className="col-6">
                  <div className="text-muted">Phone</div>
                  <div className="fw-semibold text-dark mt-1">{formatLeadPhoneDisplay(lead.phone)}</div>
                </div>
                <div className="col-6">
                  <div className="text-muted">Email</div>
                  <div className="fw-semibold text-dark mt-1 text-break">{lead.email || '—'}</div>
                </div>
                <div className="col-6">
                  <div className="text-muted">State</div>
                  <div className="fw-semibold text-dark mt-1">{lead.state || '—'}</div>
                </div>
                <div className="col-6">
                  <div className="text-muted">District</div>
                  <div className="fw-semibold text-dark mt-1">{lead.district || '—'}</div>
                </div>
                <div className="col-6">
                  <div className="text-muted">Company</div>
                  <div className="fw-semibold text-dark mt-1">{lead.company_name || '—'}</div>
                </div>
                <div className="col-6">
                  <div className="text-muted">DL Number</div>
                  <div className="fw-semibold text-dark mt-1">{lead.dl_number || '—'}</div>
                </div>
                <div className="col-6">
                  <div className="text-muted">GST Number</div>
                  <div className="fw-semibold text-dark mt-1 font-monospace">{lead.gst_number || '—'}</div>
                </div>
                <div className="col-6">
                  <div className="text-muted">Source</div>
                  <div className="fw-semibold text-dark mt-1">{lead.source || '—'}</div>
                </div>
                <div className="col-6">
                  <div className="text-muted">Campaigns</div>
                  <div className="fw-semibold text-dark mt-1">{lead.campaign_name || '—'}</div>
                </div>
                <div className="col-6">
                  <div className="text-muted">Added by</div>
                  <div className="fw-semibold text-dark mt-1">{lead.added_by || '—'}</div>
                </div>
                <div className="col-6">
                  <div className="text-muted">Created</div>
                  <div className="fw-semibold text-dark mt-1">{formatLeadDateTime(lead.created_at)}</div>
                </div>
                <div className="col-6">
                  <div className="text-muted">Next follow-up</div>
                  <div className="fw-semibold text-dark mt-1">{formatLeadDateTime(lead.next_follow_up_at)}</div>
                </div>
              </div>

              <div className="mt-4 pt-3 border-top">
                <Link
                  to={inboxUrl}
                  className="fw-bold text-decoration-none d-inline-flex align-items-center gap-2 small"
                  style={{ color: '#059669' }}
                >
                  <i className="bi bi-whatsapp fs-6" style={{ color: '#25D366' }}></i>
                  <span>Open inbox chat</span>
                </Link>
              </div>
            </div>

            {/* Status & Owner */}
            <div className="mc-card">
              <div className="mc-card-header mb-3">
                <h2 className="mc-card-title">Status &amp; Owner</h2>
              </div>
              <div className="mb-3">
                <label className="form-label small fw-bold text-muted mb-1">Status</label>
                <select
                  className="form-select"
                  value={lead.status || 'new_lead'}
                  disabled={updatingStatus}
                  onChange={(e) => handleStatusOrOwnerChange({ status: e.target.value })}
                >
                  {LEAD_STATUS_OPTIONS.map((st) => (
                    <option key={st.value} value={st.value}>{st.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="form-label small fw-bold text-muted mb-1">Assigned To</label>
                <select
                  className="form-select"
                  value={lead.assigned_to ? String(lead.assigned_to) : ''}
                  disabled={updatingStatus || isMemberOnly}
                  onChange={(e) =>
                    handleStatusOrOwnerChange({
                      assigned_to: e.target.value ? Number(e.target.value) : null
                    })
                  }
                >
                  <option value="">Unassigned</option>
                  {agents.map((ag) => (
                    <option key={ag.id} value={ag.id}>{ag.name || ag.email}</option>
                  ))}
                </select>
                {isMemberOnly && (
                  <div className="form-text small text-muted mt-1">
                    Only Workspace Owner or Team Lead can change assignment.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Journey Timeline */}
          <div className="col-12 col-lg-7">
            <div className="mc-card">
              <div className="mc-card-header mb-4">
                <h2 className="mc-card-title">Journey</h2>
                <span className="badge bg-success-subtle text-success border border-success-subtle">
                  {activities.length} {activities.length === 1 ? 'Event' : 'Events'}
                </span>
              </div>

              {activities.length === 0 ? (
                <div className="text-muted small py-3">No journey events recorded yet.</div>
              ) : (
                <div className="position-relative ps-2">
                  {activities.map((act, idx) => {
                    const isCreated = act.activity_type === 'created';
                    const isLast = idx === activities.length - 1;
                    return (
                      <div key={act.id || idx} className="d-flex gap-3 pb-4 position-relative">
                        {!isLast && (
                          <div
                            style={{
                              position: 'absolute',
                              left: '15px',
                              top: '34px',
                              bottom: '0',
                              width: '2px',
                              backgroundColor: '#e2e8f0'
                            }}
                          ></div>
                        )}
                        <div
                          className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0 text-white"
                          style={{
                            width: '32px',
                            height: '32px',
                            backgroundColor: '#059669',
                            zIndex: 1
                          }}
                        >
                          <i className={`bi ${isCreated ? 'bi-plus-lg' : act.activity_type === 'follow_up' ? 'bi-calendar-check' : 'bi-circle'}`}></i>
                        </div>
                        <div>
                          <div className="fw-bold text-dark small">{act.title}</div>
                          <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                            {act.actor_name || 'System'} · {formatLeadDateTime(act.created_at)}
                          </div>
                          {act.description && (
                            <div className="text-secondary small mt-1">{act.description}</div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Add Follow-up Modal */}
      {showFollowUpModal && (
        <div className="resend-modal-backdrop" onClick={() => setShowFollowUpModal(false)}>
          <div className="resend-modal-card" style={{ maxWidth: '520px' }} onClick={(e) => e.stopPropagation()}>
            <div className="resend-modal-header">
              <div className="d-flex align-items-center gap-3">
                <div className="resend-modal-header-icon">
                  <i className="bi bi-calendar-plus-fill"></i>
                </div>
                <div>
                  <h5 className="resend-modal-title">Add Follow-up</h5>
                  <p className="resend-modal-sub">Record call notes &amp; schedule the next follow-up</p>
                </div>
              </div>
              <button type="button" className="resend-modal-close-btn" onClick={() => setShowFollowUpModal(false)}>
                <i className="bi bi-x-lg"></i>
              </button>
            </div>
            <form onSubmit={handleFollowUpSubmit}>
              <div className="resend-modal-body">
                <div className="mb-3">
                  <label className="form-label small fw-bold">Follow-up Notes</label>
                  <textarea
                    rows="3"
                    className="form-control"
                    placeholder="Call outcome, client requirement, or next action..."
                    value={followUpNote}
                    onChange={(e) => setFollowUpNote(e.target.value)}
                    required
                  ></textarea>
                </div>
                <div className="row g-3">
                  <div className="col-12 col-sm-6">
                    <label className="form-label small fw-bold">Next Follow-up Date &amp; Time</label>
                    <input
                      type="datetime-local"
                      className="form-control"
                      value={followUpNextAt}
                      onChange={(e) => setFollowUpNextAt(e.target.value)}
                    />
                  </div>
                  <div className="col-12 col-sm-6">
                    <label className="form-label small fw-bold">Update Status</label>
                    <select
                      className="form-select"
                      value={followUpStatus}
                      onChange={(e) => setFollowUpStatus(e.target.value)}
                    >
                      {LEAD_STATUS_OPTIONS.map((st) => (
                        <option key={st.value} value={st.value}>{st.label}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
                  <button
                    type="button"
                    className="btn btn-outline-secondary px-3"
                    style={{ borderRadius: '10px' }}
                    onClick={() => setShowFollowUpModal(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingFollowUp}
                    className="mc-hero-btn-create"
                  >
                    {savingFollowUp ? 'Saving...' : 'Save Follow-up'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Lead Modal */}
      <LeadFormModal
        isOpen={showEditModal}
        mode="edit"
        initialLead={lead}
        agents={agents}
        canAssign={!isMemberOnly}
        saving={savingEdit}
        error={editError}
        onClose={() => setShowEditModal(false)}
        onSubmit={handleEditSubmit}
      />
    </div>
  );
}
