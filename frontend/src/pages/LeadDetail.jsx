import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import AiwavoHeader from '../components/AiwavoHeader';
import LeadFormModal from '../components/LeadFormModal';
import leadsService, {
  buildInboxUrlForLead,
  fetchTeamAgents,
  formatLeadDateTime,
  formatLeadPhoneDisplay
} from '../services/leads.service';
import { LEAD_STATUS_OPTIONS, getLeadStatusMeta } from '../data/indiaStatesDistricts';
import { useAuth } from '../hooks/useAuth';

export default function LeadDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;
  const { user, isSuperAdmin } = useAuth();
  const canDelete = Boolean((isSuperAdmin && isSuperAdmin()) || ['superadmin', 'owner', 'admin', 'marketer'].includes(user?.role));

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
        <div className="container-fluid px-4 py-5 text-center text-muted">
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
        <div className="container-fluid px-4 py-5 text-center">
          <div className="alert alert-danger d-inline-block">Lead not found.</div>
          <div className="mt-3">
            <Link to="/leads" className="btn btn-outline-success btn-sm">
              <i className="bi bi-arrow-left me-1"></i> Back to Lead Manager
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const statusMeta = getLeadStatusMeta(lead.status);
  const activities = Array.isArray(lead.activities) ? lead.activities : [];
  const inboxUrl = buildInboxUrlForLead(lead);

  return (
    <div>
      <AiwavoHeader
        title="Lead Manager"
        subtitle="View customer lead details, follow-up journey, and jump straight into WhatsApp Inbox."
        onToggleSidebar={onToggleSidebar}
      />

      <div className="container-fluid px-3 px-md-4 py-4">
        {feedback && (
          <div className={`alert alert-${feedback.type} alert-dismissible fade show shadow-xs rounded-3 mb-3`} role="alert">
            <span className="small">{feedback.text}</span>
            <button type="button" className="btn-close" onClick={() => setFeedback(null)}></button>
          </div>
        )}

        {/* Header Strip matching Image 3 */}
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
          <div className="d-flex align-items-center gap-3">
            <Link to="/leads" className="btn btn-sm btn-link text-success p-0 fs-5 text-decoration-none" title="Back to Lead Manager">
              <i className="bi bi-arrow-left"></i>
            </Link>
            <h4 className="fw-bold text-dark mb-0">{lead.name}</h4>
            <span
              className="badge rounded-2 px-2 py-1 fw-semibold"
              style={{ backgroundColor: statusMeta.bg, color: statusMeta.color, fontSize: '0.75rem' }}
            >
              {statusMeta.label}
            </span>
          </div>

          <div className="d-flex flex-wrap align-items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setFollowUpStatus(lead.status || '');
                setShowFollowUpModal(true);
              }}
              className="btn btn-sm bg-white fw-semibold px-3 py-2 d-inline-flex align-items-center gap-1"
              style={{ border: '1px solid #bbf7d0', color: '#16a34a', borderRadius: '8px' }}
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
              className="btn btn-sm bg-white fw-semibold px-3 py-2 d-inline-flex align-items-center gap-1"
              style={{ border: '1px solid #bbf7d0', color: '#16a34a', borderRadius: '8px' }}
            >
              <i className="bi bi-pencil"></i>
              <span>Edit</span>
            </button>
            {canDelete && (
              <button
                type="button"
                onClick={handleDelete}
                className="btn btn-sm btn-link text-danger text-decoration-none fw-semibold px-2 py-2 d-inline-flex align-items-center gap-1"
              >
                <i className="bi bi-trash"></i>
                <span>Delete</span>
              </button>
            )}
          </div>
        </div>

        <div className="row g-4 align-items-start">
          {/* Left Column: Lead Info + Status & Owner */}
          <div className="col-12 col-lg-5">
            <div className="card border-0 shadow-sm mb-4" style={{ borderRadius: '16px' }}>
              <div className="card-body p-4">
                <h6 className="fw-bold text-dark mb-3">Lead Info</h6>
                <div className="row g-3 small">
                  <div className="col-6">
                    <div className="text-muted">Phone</div>
                    <div className="fw-medium text-dark mt-1">{formatLeadPhoneDisplay(lead.phone)}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">Email</div>
                    <div className="fw-medium text-dark mt-1 text-break">{lead.email || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">State</div>
                    <div className="fw-medium text-dark mt-1">{lead.state || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">District</div>
                    <div className="fw-medium text-dark mt-1">{lead.district || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">Company</div>
                    <div className="fw-medium text-dark mt-1">{lead.company_name || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">DL Number</div>
                    <div className="fw-medium text-dark mt-1">{lead.dl_number || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">GST Number</div>
                    <div className="fw-medium text-dark mt-1">{lead.gst_number || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">Source</div>
                    <div className="fw-medium text-dark mt-1">{lead.source || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">Campaigns</div>
                    <div className="fw-medium text-dark mt-1">{lead.campaign_name || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">Added by</div>
                    <div className="fw-medium text-dark mt-1">{lead.added_by || '—'}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">Created</div>
                    <div className="fw-medium text-dark mt-1">{formatLeadDateTime(lead.created_at)}</div>
                  </div>
                  <div className="col-6">
                    <div className="text-muted">Next follow-up</div>
                    <div className="fw-medium text-dark mt-1">{formatLeadDateTime(lead.next_follow_up_at)}</div>
                  </div>
                </div>

                <div className="mt-4 pt-2 border-top">
                  <Link
                    to={inboxUrl}
                    className="fw-semibold text-decoration-none d-inline-flex align-items-center gap-2 small"
                    style={{ color: '#16a34a' }}
                  >
                    <i className="bi bi-whatsapp fs-6"></i>
                    <span>Open WhatsApp chat</span>
                  </Link>
                </div>
              </div>
            </div>

            {/* Status & Owner */}
            <div className="card border-0 shadow-sm" style={{ borderRadius: '16px' }}>
              <div className="card-body p-4">
                <h6 className="fw-bold text-dark mb-3">Status &amp; Owner</h6>
                <div className="mb-3">
                  <label className="form-label small text-muted mb-1">Status</label>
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
                  <label className="form-label small text-muted mb-1">Assigned To</label>
                  <select
                    className="form-select"
                    value={lead.assigned_to ? String(lead.assigned_to) : ''}
                    disabled={updatingStatus}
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
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Journey Timeline */}
          <div className="col-12 col-lg-7">
            <div className="card border-0 shadow-sm" style={{ borderRadius: '16px' }}>
              <div className="card-body p-4">
                <h6 className="fw-bold text-dark mb-4">Journey</h6>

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
                              backgroundColor: '#22c55e',
                              zIndex: 1
                            }}
                          >
                            <i className={`bi ${isCreated ? 'bi-plus-lg' : act.activity_type === 'follow_up' ? 'bi-calendar-check' : 'bi-circle'}`}></i>
                          </div>
                          <div>
                            <div className="fw-semibold text-dark small">{act.title}</div>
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
      </div>

      {/* Add Follow-up Modal */}
      {showFollowUpModal && (
        <div className="modal show d-block" tabIndex="-1" style={{ backgroundColor: 'rgba(15, 23, 42, 0.5)', zIndex: 1065 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '16px' }}>
              <div className="modal-header border-bottom px-4 py-3">
                <h6 className="modal-title fw-bold text-dark mb-0">Add Follow-up</h6>
                <button type="button" className="btn-close" onClick={() => setShowFollowUpModal(false)}></button>
              </div>
              <form onSubmit={handleFollowUpSubmit}>
                <div className="modal-body p-4">
                  <div className="mb-3">
                    <label className="form-label small fw-semibold">Follow-up Notes</label>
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
                      <label className="form-label small fw-semibold">Next Follow-up Date &amp; Time</label>
                      <input
                        type="datetime-local"
                        className="form-control"
                        value={followUpNextAt}
                        onChange={(e) => setFollowUpNextAt(e.target.value)}
                      />
                    </div>
                    <div className="col-12 col-sm-6">
                      <label className="form-label small fw-semibold">Update Status</label>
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
                </div>
                <div className="modal-footer bg-light px-4 py-2 d-flex justify-content-end gap-2">
                  <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setShowFollowUpModal(false)}>
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingFollowUp}
                    className="btn btn-sm text-white fw-semibold px-3"
                    style={{ backgroundColor: '#22c55e', border: 'none' }}
                  >
                    {savingFollowUp ? 'Saving...' : 'Save Follow-up'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Edit Lead Modal */}
      <LeadFormModal
        isOpen={showEditModal}
        mode="edit"
        initialLead={lead}
        agents={agents}
        saving={savingEdit}
        error={editError}
        onClose={() => setShowEditModal(false)}
        onSubmit={handleEditSubmit}
      />
    </div>
  );
}
