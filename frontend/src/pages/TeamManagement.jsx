import React, { useState, useEffect, useMemo } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';
import ConfirmActionModal from '../components/ConfirmActionModal';
import { useAuth } from '../hooks/useAuth';
import '../styles/dashboard.css';

export default function TeamManagement() {
  const { user } = useAuth();
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;
  const [searchParams] = useSearchParams();
  const rawRole = searchParams.get('role'); // 'lead', 'agent', or 'all'
  const activeRoleView = rawRole === 'lead' ? 'lead' : rawRole === 'all' ? 'all' : 'agent';

  const isLeadView = activeRoleView === 'lead';
  const isAgentView = activeRoleView === 'agent';

  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [toastMsg, setToastMsg] = useState(null);
  const [page, setPage] = useState(1);
  const perPage = 10;

  // Add / Invite Modal
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [inviteData, setInviteData] = useState({
    name: '',
    email: '',
    role: isLeadView ? 'admin' : 'agent',
    password: 'TempPassword123!'
  });

  // Edit Member Modal
  const [editingMember, setEditingMember] = useState(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRole, setEditRole] = useState('agent');
  const [editPassword, setEditPassword] = useState('');
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [updatingRole, setUpdatingRole] = useState(false);

  // Change Password Modal
  const [passwordTarget, setPasswordTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  // Confirm Pause / Activate / Delete Modal
  const [confirmAction, setConfirmAction] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  const showToast = (type, text) => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4000);
  };

  useEffect(() => {
    fetchMembers();
  }, []);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, statusFilter, activeRoleView]);

  useEffect(() => {
    setShowInviteModal(false);
    setEditingMember(null);
    setPasswordTarget(null);
    setConfirmAction(null);
  }, [activeRoleView]);

  const fetchMembers = async () => {
    try {
      setLoading(true);
      const res = await api.get('/users');
      if (res.data?.success) {
        setMembers(res.data.data || []);
      }
    } catch (err) {
      console.error('Failed to load team members:', err);
      showToast('danger', 'Failed to load team members.');
    } finally {
      setLoading(false);
    }
  };

  const openInviteModal = () => {
    setInviteData({
      name: '',
      email: '',
      role: isLeadView ? 'admin' : 'agent',
      password: 'TempPassword123!'
    });
    setShowInviteModal(true);
  };

  const handleInvite = async (e) => {
    e.preventDefault();
    const enforcedRole = isLeadView
      ? 'admin'
      : isAgentView
        ? 'agent'
        : inviteData.role;

    try {
      setSubmitting(true);
      await api.post('/users/invite', { ...inviteData, role: enforcedRole });
      setShowInviteModal(false);
      showToast('success', isLeadView ? 'Team lead added successfully.' : 'Team member added successfully.');
      fetchMembers();
    } catch (err) {
      showToast(
        'danger',
        err.response?.data?.error?.message || err.response?.data?.message || 'Failed to add member.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (m) => {
    setEditingMember(m);
    setEditName(m.name || '');
    setEditEmail(m.email || '');
    setEditRole((m.role || 'agent').toLowerCase());
    setEditPassword('');
    setShowEditPassword(false);
  };

  const handleUpdateMember = async (e) => {
    e.preventDefault();
    if (!editingMember) return;
    if (editPassword && editPassword.length < 6) {
      showToast('danger', 'New password must be at least 6 characters.');
      return;
    }
    try {
      setUpdatingRole(true);
      const isSelfEdit = Number(editingMember.id) === Number(user?.id);
      const payload = {
        name: editName.trim(),
        email: editEmail.trim(),
        role: isSelfEdit ? undefined : editRole
      };
      if (editPassword) {
        payload.password = editPassword;
      }
      await api.patch(`/users/${editingMember.id}`, payload);
      setEditingMember(null);
      setEditPassword('');
      showToast('success', 'Member details updated successfully.');
      fetchMembers();
    } catch (err) {
      showToast(
        'danger',
        err.response?.data?.error?.message || err.response?.data?.message || 'Failed to update member.'
      );
    } finally {
      setUpdatingRole(false);
    }
  };

  const openPasswordModal = (m) => {
    setPasswordTarget(m);
    setNewPassword('');
    setConfirmNewPassword('');
    setShowNewPassword(false);
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!passwordTarget) return;
    if (newPassword.length < 6) {
      showToast('danger', 'Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      showToast('danger', 'Passwords do not match.');
      return;
    }
    try {
      setChangingPassword(true);
      await api.patch(`/users/${passwordTarget.id}/password`, { password: newPassword });
      showToast('success', `Password updated for ${passwordTarget.name || passwordTarget.email}.`);
      setPasswordTarget(null);
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err) {
      showToast(
        'danger',
        err.response?.data?.error?.message || err.response?.data?.message || 'Failed to change password.'
      );
    } finally {
      setChangingPassword(false);
    }
  };

  const openConfirmModal = (type, member) => {
    setConfirmAction({ type, member });
  };

  const handleConfirmAction = async () => {
    if (!confirmAction?.member) return;
    const { type, member } = confirmAction;
    try {
      setActionLoading(true);
      if (type === 'pause') {
        await api.patch(`/users/${member.id}/status`, { status: 'suspended' });
        showToast('success', `${member.name || member.email} paused.`);
      } else if (type === 'activate') {
        await api.patch(`/users/${member.id}/status`, { status: 'active' });
        showToast('success', `${member.name || member.email} activated.`);
      } else if (type === 'delete') {
        await api.delete(`/users/${member.id}`);
        showToast('success', 'Member removed from workspace.');
      }
      setConfirmAction(null);
      fetchMembers();
    } catch (err) {
      showToast(
        'danger',
        err.response?.data?.error?.message || err.response?.data?.message || 'Action failed.'
      );
    } finally {
      setActionLoading(false);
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

  const filteredMembers = useMemo(() => {
    const roleFiltered = members.filter((m) => {
      const r = (m.role || '').toLowerCase();
      if (isLeadView) return r === 'admin' || r === 'owner' || r === 'superadmin';
      if (isAgentView) return r === 'agent' || r === 'marketer' || r === 'member';
      return true;
    });

    const q = searchQuery.trim().toLowerCase();
    return roleFiltered.filter((m) => {
      if (q) {
        const matchName = (m.name || '').toLowerCase().includes(q);
        const matchEmail = (m.email || '').toLowerCase().includes(q);
        if (!matchName && !matchEmail) return false;
      }
      if (statusFilter !== 'all') {
        const st = (m.status || 'active').toLowerCase();
        if (st !== statusFilter.toLowerCase()) return false;
      }
      return true;
    });
  }, [members, isLeadView, isAgentView, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredMembers.length / perPage));
  const safePage = Math.min(page, totalPages);
  const paginatedMembers = useMemo(() => {
    const start = (safePage - 1) * perPage;
    return filteredMembers.slice(start, start + perPage);
  }, [filteredMembers, safePage]);

  const cardTitle = isLeadView ? 'Team Leads' : isAgentView ? 'Members' : 'Team Members';
  const headerSubtitle = isLeadView
    ? 'Manage workspace team leads and administrators'
    : 'Manage workspace members and permissions';

  const canModify = (user?.role || '').toLowerCase() === 'owner' || (user?.role || '').toLowerCase() === 'superadmin' || (user?.role || '').toLowerCase() === 'admin';

  return (
    <div>
      <AiwavoHeader
        title={cardTitle}
        subtitle={headerSubtitle}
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
                className={`bi ${toastMsg.type === 'success'
                    ? 'bi-check-circle-fill'
                    : 'bi-exclamation-triangle-fill'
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
          {/* Header Row */}
          <div className="cnt-v2-header mb-3">
            <h1 className="cnt-v2-title">{cardTitle}</h1>

            <button
              type="button"
              onClick={openInviteModal}
              className="cnt-v2-add-btn"
            >
              <i className="bi bi-plus-lg"></i>
              <span>Add</span>
            </button>
          </div>

          {/* Search & Status Filter Bar */}
          <div className="cnt-v2-filter-row">
            <div className="cnt-v2-search-box">
              <i className="bi bi-search text-muted"></i>
              <input
                type="text"
                placeholder="Search name or email"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <select
              className="cnt-v2-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="suspended">Suspended</option>
              <option value="invited">Invited</option>
            </select>
          </div>

          {/* Clean Members Table */}
          <div className="table-responsive">
            <table className="table cnt-v2-table align-middle mb-0">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Status</th>
                  <th>Email Verification</th>
                  <th>Created</th>
                  <th className="text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="6" className="text-center py-5 text-muted">
                      <div className="spinner-border spinner-border-sm text-success me-2" role="status" />
                      <span>Loading {cardTitle.toLowerCase()}...</span>
                    </td>
                  </tr>
                ) : paginatedMembers.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="text-center py-5 text-muted small">
                      No {cardTitle.toLowerCase()} found.
                    </td>
                  </tr>
                ) : (
                  paginatedMembers.map((m) => {
                    const statusRaw = (m.status || 'active').toLowerCase();
                    const isActive = statusRaw === 'active';
                    const isVerified =
                      m.is_email_verified === undefined
                        ? true
                        : Boolean(Number(m.is_email_verified));
                    const actorRole = (user?.role || '').toLowerCase();
                    const targetRole = (m.role || '').toLowerCase();
                    const isOwner = targetRole === 'owner' || targetRole === 'superadmin';
                    const isSelf = Number(m.id) === Number(user?.id);
                    const canEditRow =
                      canModify &&
                      targetRole !== 'superadmin' &&
                      (actorRole === 'superadmin' || actorRole === 'owner' || !isOwner);
                    const canPauseOrDeleteRow = canModify && !isOwner && !isSelf;

                    return (
                      <tr key={m.id}>
                        <td className="text-body fw-normal">{m.name || '—'}</td>

                        <td className="text-body">{m.email || '—'}</td>

                        <td>
                          <span
                            className={`cnt-v2-pill ${isActive ? 'is-green' : 'is-amber'}`}
                          >
                            {isActive
                              ? 'Active'
                              : statusRaw.charAt(0).toUpperCase() + statusRaw.slice(1)}
                          </span>
                        </td>

                        <td>
                          <span
                            className={`cnt-v2-pill ${isVerified ? 'is-green' : 'is-amber'}`}
                          >
                            {isVerified ? 'Verified' : 'Pending'}
                          </span>
                        </td>

                        <td className="cnt-v2-date-cell">
                          {formatDateTime(m.created_at)}
                        </td>

                        <td>
                          <div className="cnt-v2-actions">
                            {canModify ? (
                              <>
                                <button
                                  type="button"
                                  disabled={!canEditRow}
                                  onClick={() => openEditModal(m)}
                                  className="cnt-v2-icon-btn is-green"
                                  style={!canEditRow ? { opacity: 0.4, cursor: 'not-allowed' } : undefined}
                                  title={
                                    !canEditRow
                                      ? 'Only Workspace Owner can edit Owner account'
                                      : isLeadView
                                        ? 'Edit Team Lead'
                                        : 'Edit Member'
                                  }
                                >
                                  <i className="bi bi-pencil"></i>
                                </button>

                                {isLeadView && (
                                  <button
                                    type="button"
                                    disabled={!canEditRow}
                                    onClick={() => openPasswordModal(m)}
                                    className="cnt-v2-icon-btn is-blue"
                                    style={!canEditRow ? { opacity: 0.4, cursor: 'not-allowed' } : undefined}
                                    title={
                                      !canEditRow
                                        ? 'Only Workspace Owner can change Owner password'
                                        : 'Change Password'
                                    }
                                  >
                                    <i className="bi bi-key"></i>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  disabled={!canPauseOrDeleteRow}
                                  onClick={() => openConfirmModal(isActive ? 'pause' : 'activate', m)}
                                  className={`cnt-v2-icon-btn ${isActive ? 'is-orange' : 'is-green'}`}
                                  style={!canPauseOrDeleteRow ? { opacity: 0.4, cursor: 'not-allowed' } : undefined}
                                  title={
                                    isOwner
                                      ? 'Workspace Owner cannot be paused'
                                      : isSelf
                                        ? 'Cannot pause your own account'
                                        : isActive
                                          ? 'Pause Account'
                                          : 'Activate Account'
                                  }
                                >
                                  {isActive ? (
                                    <svg
                                      width="16"
                                      height="16"
                                      viewBox="0 0 16 16"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="1.6"
                                      strokeLinecap="round"
                                      aria-hidden="true"
                                    >
                                      <line x1="5.5" y1="2.5" x2="5.5" y2="13.5" />
                                      <line x1="10.5" y1="2.5" x2="10.5" y2="13.5" />
                                    </svg>
                                  ) : (
                                    <i className="bi bi-play-fill"></i>
                                  )}
                                </button>

                                <button
                                  type="button"
                                  disabled={!canPauseOrDeleteRow}
                                  onClick={() => openConfirmModal('delete', m)}
                                  className="cnt-v2-icon-btn is-red"
                                  style={!canPauseOrDeleteRow ? { opacity: 0.4, cursor: 'not-allowed' } : undefined}
                                  title={
                                    isOwner
                                      ? 'Workspace Owner cannot be removed'
                                      : isSelf
                                        ? 'Cannot remove your own account'
                                        : isLeadView
                                          ? 'Delete Team Lead'
                                          : 'Delete Member'
                                  }
                                >
                                  <i className="bi bi-trash3"></i>
                                </button>
                              </>
                            ) : (
                              <span className="text-muted small">—</span>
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

          {/* Centered Pagination matching screenshot */}
          {!loading && filteredMembers.length > 0 && (
            <div className="d-flex justify-content-center align-items-center gap-1 pt-3 mt-2">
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
          )}
        </div>
      </div>

      {/* Add Member Modal */}
      {showInviteModal && (
        <div
          className="modal show d-block"
          tabIndex="-1"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)', zIndex: 1080 }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '14px' }}>
              <div className="modal-header border-bottom px-4 pt-3 pb-2">
                <h5 className="modal-title fw-bold text-dark">
                  {isLeadView ? 'Add Team Lead' : 'Add Member'}
                </h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setShowInviteModal(false)}
                />
              </div>
              <form onSubmit={handleInvite}>
                <div className="modal-body p-4">
                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-dark">Full Name</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. Priya Sharma"
                      value={inviteData.name}
                      onChange={(e) => setInviteData({ ...inviteData, name: e.target.value })}
                      required
                    />
                  </div>

                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-dark">Work Email</label>
                    <input
                      type="email"
                      className="form-control"
                      placeholder="priya@company.com"
                      value={inviteData.email}
                      onChange={(e) => setInviteData({ ...inviteData, email: e.target.value })}
                      required
                    />
                  </div>

                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-dark">Role</label>
                    {isLeadView ? (
                      <input
                        type="text"
                        className="form-control bg-light"
                        value="Admin / Team Lead (admin)"
                        readOnly
                        disabled
                      />
                    ) : isAgentView ? (
                      <input
                        type="text"
                        className="form-control bg-light"
                        value="Member (agent)"
                        readOnly
                        disabled
                      />
                    ) : (
                      <select
                        className="form-select"
                        value={inviteData.role}
                        onChange={(e) => setInviteData({ ...inviteData, role: e.target.value })}
                      >
                        <option value="admin">Admin / Team Lead</option>
                        <option value="agent">Agent / Member</option>
                      </select>
                    )}
                  </div>

                  <div className="mb-0">
                    <label className="form-label small fw-semibold text-dark">
                      Temporary Password
                    </label>
                    <input
                      type="text"
                      className="form-control font-monospace"
                      value={inviteData.password}
                      onChange={(e) => setInviteData({ ...inviteData, password: e.target.value })}
                      required
                    />
                  </div>
                </div>

                <div className="modal-footer border-top bg-light px-4 py-3">
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm px-3"
                    onClick={() => setShowInviteModal(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn btn-sm px-4 fw-semibold text-white"
                    style={{ backgroundColor: '#1cc861', borderColor: '#1cc861' }}
                  >
                    {submitting ? 'Adding...' : 'Add'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Edit Member Modal */}
      {editingMember && (
        <div
          className="modal show d-block"
          tabIndex="-1"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)', zIndex: 1080 }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '14px' }}>
              <div className="modal-header border-bottom px-4 pt-3 pb-2">
                <h5 className="modal-title fw-bold text-dark">
                  Edit {editingMember.name || editingMember.email}
                </h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setEditingMember(null)}
                />
              </div>
              <form onSubmit={handleUpdateMember}>
                <div className="modal-body p-4">
                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-dark">Full Name</label>
                    <input
                      type="text"
                      className="form-control"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-dark">Work Email</label>
                    <input
                      type="email"
                      className="form-control"
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      required
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-dark">Role</label>
                    {Number(editingMember.id) === Number(user?.id) &&
                    (editingMember.role || '').toLowerCase() === 'owner' ? (
                      <input
                        type="text"
                        className="form-control bg-light"
                        value="Workspace Owner"
                        readOnly
                        disabled
                      />
                    ) : (
                      <select
                        className="form-select"
                        value={editRole}
                        onChange={(e) => setEditRole(e.target.value)}
                        disabled={Number(editingMember.id) === Number(user?.id)}
                      >
                        {['owner', 'superadmin'].includes((user?.role || '').toLowerCase()) && (
                          <option value="owner">Workspace Owner</option>
                        )}
                        <option value="admin">Admin / Team Lead</option>
                        <option value="agent">Agent / Member</option>
                        {editRole === 'marketer' && <option value="marketer">Marketer</option>}
                      </select>
                    )}
                  </div>
                  <div className="mb-0">
                    <label className="form-label small fw-semibold text-dark">
                      New Password <span className="text-muted fw-normal">(Optional)</span>
                    </label>
                    <div className="input-group">
                      <input
                        type={showEditPassword ? 'text' : 'password'}
                        className="form-control"
                        placeholder="Leave blank to keep existing password"
                        value={editPassword}
                        onChange={(e) => setEditPassword(e.target.value)}
                        minLength={6}
                        autoComplete="new-password"
                      />
                      <button
                        type="button"
                        className="btn btn-outline-secondary"
                        onClick={() => setShowEditPassword((v) => !v)}
                        title={showEditPassword ? 'Hide password' : 'Show password'}
                      >
                        <i className={`bi ${showEditPassword ? 'bi-eye-slash' : 'bi-eye'}`}></i>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="modal-footer border-top bg-light px-4 py-3">
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm px-3"
                    onClick={() => setEditingMember(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={updatingRole}
                    className="btn btn-sm px-4 fw-semibold text-white"
                    style={{ backgroundColor: '#1cc861', borderColor: '#1cc861' }}
                  >
                    {updatingRole ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Change Password Modal */}
      {passwordTarget && (
        <div
          className="modal show d-block"
          tabIndex="-1"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)', zIndex: 1085 }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '14px' }}>
              <div className="modal-header border-bottom px-4 pt-3 pb-2">
                <h5 className="modal-title fw-bold text-dark">
                  Change Password — {passwordTarget.name || passwordTarget.email}
                </h5>
                <button
                  type="button"
                  className="btn-close"
                  disabled={changingPassword}
                  onClick={() => setPasswordTarget(null)}
                />
              </div>
              <form onSubmit={handleChangePassword}>
                <div className="modal-body p-4">
                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-dark">Account Email</label>
                    <input
                      type="text"
                      className="form-control bg-light"
                      value={passwordTarget.email || ''}
                      disabled
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-dark">New Password</label>
                    <div className="input-group">
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        className="form-control"
                        placeholder="Minimum 6 characters"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        minLength={6}
                        required
                        autoComplete="new-password"
                      />
                      <button
                        type="button"
                        className="btn btn-outline-secondary"
                        onClick={() => setShowNewPassword((v) => !v)}
                        title={showNewPassword ? 'Hide password' : 'Show password'}
                      >
                        <i className={`bi ${showNewPassword ? 'bi-eye-slash' : 'bi-eye'}`}></i>
                      </button>
                    </div>
                  </div>
                  <div className="mb-0">
                    <label className="form-label small fw-semibold text-dark">Confirm Password</label>
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      className="form-control"
                      placeholder="Re-enter new password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      minLength={6}
                      required
                      autoComplete="new-password"
                    />
                  </div>
                </div>

                <div className="modal-footer border-top bg-light px-4 py-3">
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm px-3"
                    disabled={changingPassword}
                    onClick={() => setPasswordTarget(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={changingPassword}
                    className="btn btn-sm px-4 fw-semibold text-white"
                    style={{ backgroundColor: '#1cc861', borderColor: '#1cc861' }}
                  >
                    {changingPassword ? 'Updating...' : 'Update Password'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Pause / Activate / Delete Modal */}
      <ConfirmActionModal
        show={Boolean(confirmAction)}
        loading={actionLoading}
        variant={
          confirmAction?.type === 'delete'
            ? 'danger'
            : confirmAction?.type === 'pause'
              ? 'warning'
              : 'success'
        }
        iconClass={
          confirmAction?.type === 'delete'
            ? 'bi-trash3-fill'
            : confirmAction?.type === 'pause'
              ? 'bi-pause-circle-fill'
              : 'bi-play-circle-fill'
        }
        title={
          confirmAction?.type === 'delete'
            ? isLeadView
              ? 'Remove Team Lead?'
              : 'Remove Member?'
            : confirmAction?.type === 'pause'
              ? 'Pause Account Access?'
              : 'Activate Account Access?'
        }
        message={
          confirmAction?.type === 'delete'
            ? 'Are you sure you want to remove this user from your workspace? This action cannot be undone.'
            : confirmAction?.type === 'pause'
              ? 'Pausing this account will temporarily suspend dashboard login and API access until reactivated.'
              : 'Reactivating this account will immediately restore dashboard login and workspace access.'
        }
        details={
          confirmAction?.member
            ? [
              { label: 'Name', value: confirmAction.member.name || '—' },
              { label: 'Email', value: confirmAction.member.email || '—' },
              {
                label: 'Role',
                value:
                  (confirmAction.member.role || '').toLowerCase() === 'admin'
                    ? 'Team Lead'
                    : (confirmAction.member.role || 'member').toUpperCase()
              }
            ]
            : []
        }
        confirmText={
          confirmAction?.type === 'delete'
            ? 'Remove'
            : confirmAction?.type === 'pause'
              ? 'Pause Account'
              : 'Activate'
        }
        onConfirm={handleConfirmAction}
        onCancel={() => {
          if (!actionLoading) setConfirmAction(null);
        }}
      />
    </div>
  );
}
