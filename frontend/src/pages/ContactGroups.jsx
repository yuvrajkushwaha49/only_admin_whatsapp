import React, { useState, useEffect, useMemo } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import api from '../services/api';
import AiwavoHeader from '../components/AiwavoHeader';
import { useAuth } from '../hooks/useAuth';
import { encodeHashId } from '../utils/hashId';
import '../styles/dashboard.css';

export default function ContactGroups() {
  const { user, isSuperAdmin } = useAuth();
  const roleLower = (user?.role || '').toLowerCase();
  const canDelete = Boolean((isSuperAdmin && isSuperAdmin()) || ['superadmin', 'owner', 'admin'].includes(roleLower));
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;

  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toastMsg, setToastMsg] = useState(null);

  // Quick-add input bar at top
  const [newGroupName, setNewGroupName] = useState('');
  const [creating, setCreating] = useState(false);

  // Main table pagination
  const [groupPage, setGroupPage] = useState(1);
  const groupsPerPage = 10;

  // Edit group modal
  const [editingGroup, setEditingGroup] = useState(null);
  const [editName, setEditName] = useState('');
  const [saving, setSaving] = useState(false);

  // Delete Confirm Modal
  const [deletingGroup, setDeletingGroup] = useState(null);

  // Manage Group Members Modal
  const [activeGroupDetail, setActiveGroupDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [isManageExpanded, setIsManageExpanded] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState([]);
  const [memberPage, setMemberPage] = useState(1);
  const [memberPageSize, setMemberPageSize] = useState(25);
  const [removingBulk, setRemovingBulk] = useState(false);

  // Add Contacts Sub-Modal inside Manage flow
  const [showAddMembersModal, setShowAddMembersModal] = useState(false);
  const [availableContacts, setAvailableContacts] = useState([]);
  const [contactSearch, setContactSearch] = useState('');
  const [selectedContactIds, setSelectedContactIds] = useState([]);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [addingMembers, setAddingMembers] = useState(false);

  useEffect(() => {
    fetchGroups();
  }, []);

  const showToast = (type, text) => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4000);
  };

  const fetchGroups = async () => {
    try {
      setLoading(true);
      const res = await api.get('/contact-groups');
      if (res.data?.success) {
        setGroups(res.data.data || []);
      }
    } catch (err) {
      console.error('Failed to load contact groups:', err);
      showToast('danger', err.response?.data?.message || 'Failed to load contact groups');
    } finally {
      setLoading(false);
    }
  };

  // Create group directly from inline bar
  const handleQuickAddGroup = async (e) => {
    e.preventDefault();
    const trimmed = newGroupName.trim();
    if (!trimmed) return;

    try {
      setCreating(true);
      const res = await api.post('/contact-groups', { name: trimmed });
      if (res.data?.success) {
        setNewGroupName('');
        setGroupPage(1);
        showToast('success', `Group "${trimmed}" created successfully!`);
        fetchGroups();
      }
    } catch (err) {
      showToast('danger', err.response?.data?.message || 'Failed to create contact group');
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (group) => {
    setEditingGroup(group);
    setEditName(group.name || '');
  };

  const handleUpdateGroup = async (e) => {
    e.preventDefault();
    const trimmed = editName.trim();
    if (!editingGroup || !trimmed) return;

    try {
      setSaving(true);
      const res = await api.put(`/contact-groups/${editingGroup.id}`, { name: trimmed });
      if (res.data?.success) {
        showToast('success', 'Contact group updated successfully!');
        if (activeGroupDetail?.group?.id === editingGroup.id) {
          setActiveGroupDetail(prev => prev ? { ...prev, group: { ...prev.group, name: trimmed } } : null);
        }
        setEditingGroup(null);
        fetchGroups();
      }
    } catch (err) {
      showToast('danger', err.response?.data?.message || 'Failed to update group');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteGroup = async () => {
    if (!deletingGroup) return;
    try {
      setSaving(true);
      const res = await api.delete(`/contact-groups/${deletingGroup.id}`);
      if (res.data?.success) {
        showToast('success', `Group "${deletingGroup.name}" deleted successfully.`);
        if (activeGroupDetail?.group?.id === deletingGroup.id) {
          setActiveGroupDetail(null);
        }
        setDeletingGroup(null);
        fetchGroups();
      }
    } catch (err) {
      showToast('danger', err.response?.data?.message || 'Failed to delete group');
    } finally {
      setSaving(false);
    }
  };

  const openGroupDetail = async (groupId) => {
    try {
      setLoadingDetail(true);
      setMemberSearch('');
      setSelectedMemberIds([]);
      setMemberPage(1);
      setIsManageExpanded(false);
      setActiveGroupDetail({ group: { id: groupId, name: '' }, members: [] });

      const res = await api.get(`/contact-groups/${groupId}`);
      if (res.data?.success) {
        setActiveGroupDetail(res.data.data);
      }
    } catch (err) {
      setActiveGroupDetail(null);
      showToast('danger', 'Failed to load group members');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleBulkRemoveMembers = async () => {
    if (!activeGroupDetail?.group?.id || selectedMemberIds.length === 0) return;
    if (!window.confirm(`Remove ${selectedMemberIds.length} selected contact(s) from "${activeGroupDetail.group.name}"?`)) return;

    try {
      setRemovingBulk(true);
      const res = await api.post(`/contact-groups/${activeGroupDetail.group.id}/members/remove`, {
        contactIds: selectedMemberIds
      });
      if (res.data?.success) {
        showToast('success', `${selectedMemberIds.length} contact(s) removed from group.`);
        setSelectedMemberIds([]);
        setActiveGroupDetail(res.data.data);
        fetchGroups();
      }
    } catch (err) {
      showToast('danger', err.response?.data?.message || 'Failed to remove selected members');
    } finally {
      setRemovingBulk(false);
    }
  };

  const openAddMembersModal = async () => {
    if (!activeGroupDetail?.group) return;
    try {
      setLoadingContacts(true);
      setContactSearch('');
      setSelectedContactIds([]);
      setShowAddMembersModal(true);
      const res = await api.get('/contacts?limit=500');
      if (res.data?.success) {
        const currentMemberIds = (activeGroupDetail.members || []).map(m => m.id);
        const unassigned = (res.data.contacts || []).filter(c => !currentMemberIds.includes(c.id));
        setAvailableContacts(unassigned);
      }
    } catch (err) {
      showToast('danger', 'Failed to load contacts list');
    } finally {
      setLoadingContacts(false);
    }
  };

  const handleAddMembersSubmit = async () => {
    if (!selectedContactIds.length || !activeGroupDetail?.group) return;
    try {
      setAddingMembers(true);
      const res = await api.post(`/contact-groups/${activeGroupDetail.group.id}/members`, {
        contactIds: selectedContactIds
      });
      if (res.data?.success) {
        showToast('success', `${selectedContactIds.length} contact(s) added to group!`);
        setShowAddMembersModal(false);
        setActiveGroupDetail(res.data.data);
        fetchGroups();
      }
    } catch (err) {
      showToast('danger', err.response?.data?.message || 'Failed to add contacts');
    } finally {
      setAddingMembers(false);
    }
  };

  // Paginated groups
  const totalGroupPages = Math.max(1, Math.ceil(groups.length / groupsPerPage));
  const safeGroupPage = Math.min(groupPage, totalGroupPages);
  const paginatedGroups = useMemo(() => {
    const start = (safeGroupPage - 1) * groupsPerPage;
    return groups.slice(start, start + groupsPerPage);
  }, [groups, safeGroupPage]);

  // Filtered & paginated modal members
  const allMembers = activeGroupDetail?.members || [];
  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return allMembers;
    return allMembers.filter(m =>
      (m.name && m.name.toLowerCase().includes(q)) ||
      (m.phone && String(m.phone).toLowerCase().includes(q)) ||
      (m.other_groups && m.other_groups.toLowerCase().includes(q))
    );
  }, [allMembers, memberSearch]);

  const totalMemberPages = Math.max(1, Math.ceil(filteredMembers.length / memberPageSize));
  const safeMemberPage = Math.min(memberPage, totalMemberPages);
  const paginatedMembers = useMemo(() => {
    const start = (safeMemberPage - 1) * memberPageSize;
    return filteredMembers.slice(start, start + memberPageSize);
  }, [filteredMembers, safeMemberPage, memberPageSize]);

  const allVisibleMembersSelected =
    paginatedMembers.length > 0 &&
    paginatedMembers.every(m => selectedMemberIds.includes(m.id));

  const toggleSelectAllVisibleMembers = () => {
    const visibleIds = paginatedMembers.map(m => m.id);
    if (allVisibleMembersSelected) {
      setSelectedMemberIds(prev => prev.filter(id => !visibleIds.includes(id)));
    } else {
      setSelectedMemberIds(prev => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  // Filtered available contacts for + Add contacts modal
  const filteredAvailableContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    if (!q) return availableContacts;
    return availableContacts.filter(c =>
      (c.name && c.name.toLowerCase().includes(q)) ||
      (c.phone && String(c.phone).toLowerCase().includes(q))
    );
  }, [availableContacts, contactSearch]);

  const renderPageNumbers = (currentPage, totalPages, onPageChange) => {
    const pages = [];
    for (let i = 1; i <= totalPages; i++) {
      pages.push(i);
    }
    return (
      <>
        <button
          type="button"
          className="cg2-page-btn"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(1)}
          title="First page"
        >
          &laquo;
        </button>
        <button
          type="button"
          className="cg2-page-btn"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          title="Previous page"
        >
          &lsaquo;
        </button>

        {pages.map(p => (
          <button
            key={p}
            type="button"
            className={`cg2-page-btn ${p === currentPage ? 'active' : ''}`}
            onClick={() => onPageChange(p)}
          >
            {p}
          </button>
        ))}

        <button
          type="button"
          className="cg2-page-btn"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          title="Next page"
        >
          &rsaquo;
        </button>
        <button
          type="button"
          className="cg2-page-btn"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(totalPages)}
          title="Last page"
        >
          &raquo;
        </button>
      </>
    );
  };

  return (
    <div>
      <AiwavoHeader
        title="Contact Groups"
        subtitle="Organize contacts into targeted groups for bulk WhatsApp broadcasts"
        onToggleSidebar={onToggleSidebar}
      />

      <div className="cg2-viewport">
        {toastMsg && (
          <div
            className={`alert alert-${toastMsg.type} alert-dismissible fade show shadow-sm d-flex align-items-center gap-2 mb-3`}
            role="alert"
          >
            <i className={`bi ${toastMsg.type === 'success' ? 'bi-check-circle-fill text-success' : 'bi-info-circle-fill text-danger'} fs-5`}></i>
            <span className="small">{toastMsg.text}</span>
            <button type="button" className="btn-close" onClick={() => setToastMsg(null)}></button>
          </div>
        )}

        {/* Main 2-Column Layout Matching Reference Screenshot */}
        <div className="row g-4 align-items-start">
          {/* Left Column: Contact Groups Card */}
          <div className="col-12 col-lg-8">
            <div className="cg2-card">
              <h1 className="cg2-title">Contact Groups</h1>

              {/* Inline Create Bar */}
              <form onSubmit={handleQuickAddGroup} className="cg2-create-bar">
                <input
                  type="text"
                  className="cg2-create-input"
                  placeholder="New group name"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  disabled={creating}
                />
                <button
                  type="submit"
                  className="cg2-btn-green"
                  disabled={creating || !newGroupName.trim()}
                >
                  {creating ? (
                    <span className="spinner-border spinner-border-sm" role="status"></span>
                  ) : (
                    <i className="bi bi-plus-lg"></i>
                  )}
                  <span>Add</span>
                </button>
              </form>

              {/* Groups Table */}
              <div className="table-responsive">
                <table className="cg2-table">
                  <thead>
                    <tr>
                      <th style={{ width: '65%' }}>Name</th>
                      <th style={{ width: '15%' }}>Contacts</th>
                      <th style={{ width: '20%' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan="3" className="text-center py-5 text-muted">
                          <div className="spinner-border spinner-border-sm text-success me-2" role="status"></div>
                          <span>Loading contact groups...</span>
                        </td>
                      </tr>
                    ) : groups.length === 0 ? (
                      <tr>
                        <td colSpan="3" className="text-center py-5 text-muted">
                          No contact groups yet. Enter a group name above and click <strong>+ Add</strong>.
                        </td>
                      </tr>
                    ) : (
                      paginatedGroups.map((group) => (
                        <tr key={group.id}>
                          <td>
                            <span className="cg2-group-name-text">{group.name}</span>
                          </td>
                          <td>{group.member_count || 0}</td>
                          <td>
                            <div className="cg2-actions-cell">
                              <button
                                type="button"
                                onClick={() => openGroupDetail(group.id)}
                                className="cg2-icon-btn cg2-icon-green"
                                title="Manage group members"
                              >
                                <i className="bi bi-people"></i>
                              </button>

                              <button
                                type="button"
                                onClick={() => openEditModal(group)}
                                className="cg2-icon-btn cg2-icon-green"
                                title="Edit group"
                              >
                                <i className="bi bi-pencil"></i>
                              </button>

                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => setDeletingGroup(group)}
                                  className="cg2-icon-btn cg2-icon-red"
                                  title="Delete group"
                                >
                                  <i className="bi bi-trash3"></i>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Centered Pagination */}
              {!loading && groups.length > 0 && (
                <div className="cg2-pagination-bar">
                  {renderPageNumbers(safeGroupPage, totalGroupPages, setGroupPage)}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: What are groups for? Guide */}
          <div className="col-12 col-lg-4">
            <div className="wa-conn-guide-card">
              <div className="wa-conn-guide-header">
                <i className="bi bi-info-circle text-success"></i>
                <h2 className="wa-conn-guide-title">What are groups for?</h2>
              </div>

              <p className="wa-conn-guide-text">
                A group is the single folder a contact lives in. Each contact belongs to at most one group, which makes groups the natural way to split your audience into segments you send to separately.
              </p>

              <div className="wa-conn-guide-section">
                <h3>One group per contact</h3>
                <p>
                  Assigning a contact to a group replaces whatever group it was in before. If you need a contact to belong to several overlapping sets at once, use tags instead.
                </p>
              </div>

              <div className="wa-conn-guide-section">
                <h3>Where groups are used</h3>
                <p>
                  Pick a group when building a campaign to send only to that audience. Groups also filter the contact list, the CSV export and your contact reports.
                </p>
              </div>

              <div className="wa-conn-guide-section">
                <h3>Deleting is safe</h3>
                <p>
                  Deleting a group never deletes contacts. Everyone in it simply becomes ungrouped and stays in your contact list, so you can reassign them later.
                </p>
              </div>

              <div className="wa-conn-guide-section">
                <h3>Renaming</h3>
                <p>
                  A rename applies everywhere the group is used, immediately. Names must be unique within your company and can be up to 100 characters.
                </p>
              </div>

              <div className="wa-conn-callout">
                Groups answer &ldquo;who is this contact?&rdquo; &mdash; one bucket each. Tags answer &ldquo;what else do we know about them?&rdquo; &mdash; as many as you like.
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Manage "<Group Name>" Modal matching Reference Screenshot 2 */}
      {activeGroupDetail && (
        <div
          className="cg2-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !showAddMembersModal) {
              setActiveGroupDetail(null);
            }
          }}
        >
          <div className={`cg2-modal-card ${isManageExpanded ? 'expanded' : ''}`}>
            {/* Header */}
            <div className="cg2-modal-header">
              <h2 className="cg2-modal-title">
                Manage &ldquo;{activeGroupDetail.group?.name || 'Group'}&rdquo;
              </h2>
              <div className="cg2-modal-header-actions">
                <button
                  type="button"
                  className="cg2-modal-icon-btn"
                  onClick={() => setIsManageExpanded(prev => !prev)}
                  title={isManageExpanded ? 'Restore size' : 'Expand modal'}
                >
                  <i className={`bi ${isManageExpanded ? 'bi-fullscreen-exit' : 'bi-fullscreen'}`}></i>
                </button>
                <button
                  type="button"
                  className="cg2-modal-icon-btn"
                  onClick={() => setActiveGroupDetail(null)}
                  title="Close"
                >
                  <i className="bi bi-x-lg"></i>
                </button>
              </div>
            </div>

            {/* Toolbar */}
            <div className="cg2-modal-toolbar">
              <div className="d-flex align-items-center gap-2 flex-wrap flex-grow-1">
                <div className="cg2-modal-search-wrap">
                  <i className="bi bi-search cg2-modal-search-icon"></i>
                  <input
                    type="text"
                    className="cg2-modal-search-input"
                    placeholder="Search in this group"
                    value={memberSearch}
                    onChange={(e) => {
                      setMemberSearch(e.target.value);
                      setMemberPage(1);
                    }}
                  />
                </div>

                {selectedMemberIds.length > 0 && (
                  <button
                    type="button"
                    disabled={removingBulk}
                    onClick={handleBulkRemoveMembers}
                    className="btn btn-sm btn-outline-danger fw-semibold"
                    style={{ borderRadius: '9px', height: '38px' }}
                  >
                    <i className="bi bi-trash3 me-1"></i>
                    <span>{removingBulk ? 'Removing...' : `Remove (${selectedMemberIds.length})`}</span>
                  </button>
                )}
              </div>

              <div className="d-flex align-items-center gap-3">
                <span className="text-muted small fw-medium">
                  {filteredMembers.length} {filteredMembers.length === 1 ? 'member' : 'members'}
                </span>
                <button
                  type="button"
                  onClick={openAddMembersModal}
                  className="cg2-btn-green"
                  style={{ height: '38px', padding: '0 1rem', fontSize: '0.86rem' }}
                >
                  <i className="bi bi-plus-lg"></i>
                  <span>Add contacts</span>
                </button>
              </div>
            </div>

            {/* Members Table */}
            <div className="cg2-modal-body">
              <div className="table-responsive">
                <table className="cg2-table">
                  <thead>
                    <tr>
                      <th style={{ width: '44px' }}>
                        <input
                          type="checkbox"
                          className="cg2-checkbox"
                          checked={allVisibleMembersSelected}
                          onChange={toggleSelectAllVisibleMembers}
                          aria-label="Select all visible members"
                        />
                      </th>
                      <th style={{ width: '32%' }}>Name</th>
                      <th style={{ width: '30%' }}>Phone</th>
                      <th>Other groups</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loadingDetail ? (
                      <tr>
                        <td colSpan="4" className="text-center py-5 text-muted">
                          <div className="spinner-border spinner-border-sm text-success me-2" role="status"></div>
                          <span>Loading members...</span>
                        </td>
                      </tr>
                    ) : paginatedMembers.length === 0 ? (
                      <tr>
                        <td colSpan="4" className="text-center py-5 text-muted">
                          {allMembers.length === 0
                            ? 'No members in this group yet. Click "+ Add contacts" above to add members.'
                            : 'No members match your search.'}
                        </td>
                      </tr>
                    ) : (
                      paginatedMembers.map((member) => {
                        const checked = selectedMemberIds.includes(member.id);
                        return (
                          <tr key={member.id}>
                            <td>
                              <input
                                type="checkbox"
                                className="cg2-checkbox"
                                checked={checked}
                                onChange={() => {
                                  setSelectedMemberIds(prev =>
                                    prev.includes(member.id)
                                      ? prev.filter(x => x !== member.id)
                                      : [...prev, member.id]
                                  );
                                }}
                                aria-label={`Select ${member.name || member.phone}`}
                              />
                            </td>
                            <td>
                              <Link
                                to={`/contacts/${member.hash_id || encodeHashId(member.id)}`}
                                className="text-decoration-none fw-medium text-dark"
                              >
                                {member.name || 'Customer'}
                              </Link>
                            </td>
                            <td>{member.phone}</td>
                            <td className="text-muted">
                              {member.other_groups && member.other_groups.trim()
                                ? member.other_groups
                                : '—'}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Footer Pagination & Page Size */}
            <div className="cg2-modal-footer">
              <div className="d-flex align-items-center justify-content-center flex-wrap gap-1">
                {renderPageNumbers(safeMemberPage, totalMemberPages, setMemberPage)}
                <select
                  className="cg2-page-size-select"
                  value={memberPageSize}
                  onChange={(e) => {
                    setMemberPageSize(Number(e.target.value));
                    setMemberPage(1);
                  }}
                  aria-label="Members per page"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Group Name Modal */}
      {editingGroup && (
        <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)', zIndex: 1070 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow" style={{ borderRadius: '14px' }}>
              <form onSubmit={handleUpdateGroup}>
                <div className="modal-header border-bottom-0 pb-1">
                  <h5 className="modal-title fw-bold">Edit Contact Group</h5>
                  <button
                    type="button"
                    className="btn-close"
                    onClick={() => setEditingGroup(null)}
                  ></button>
                </div>
                <div className="modal-body pt-2">
                  <label className="form-label small fw-semibold text-dark">Group Name *</label>
                  <input
                    type="text"
                    className="cg2-create-input w-100"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    required
                    autoFocus
                  />
                </div>
                <div className="modal-footer border-top-0 pt-1">
                  <button
                    type="button"
                    className="btn btn-light fw-semibold"
                    style={{ borderRadius: '9px' }}
                    onClick={() => setEditingGroup(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving || !editName.trim()}
                    className="cg2-btn-green"
                    style={{ height: '38px' }}
                  >
                    <span>{saving ? 'Saving...' : 'Save Changes'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingGroup && (
        <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)', zIndex: 1070 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow" style={{ borderRadius: '14px' }}>
              <div className="modal-header border-bottom-0">
                <h5 className="modal-title fw-bold text-danger">Delete Contact Group</h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setDeletingGroup(null)}
                ></button>
              </div>
              <div className="modal-body pt-0">
                <p className="text-muted mb-2">
                  Are you sure you want to delete the group <strong>&ldquo;{deletingGroup.name}&rdquo;</strong>?
                </p>
                <div className="small text-danger">
                  <i className="bi bi-exclamation-triangle-fill me-1"></i>
                  The group itself will be removed. Contacts belonging to this group will <strong>not</strong> be deleted from your database.
                </div>
              </div>
              <div className="modal-footer border-top-0">
                <button
                  type="button"
                  className="btn btn-light fw-semibold"
                  style={{ borderRadius: '9px' }}
                  onClick={() => setDeletingGroup(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleDeleteGroup}
                  className="btn btn-danger fw-semibold"
                  style={{ borderRadius: '9px' }}
                >
                  {saving ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Contacts to Group Modal */}
      {showAddMembersModal && (
        <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(15, 23, 42, 0.5)', zIndex: 1080 }}>
          <div className="modal-dialog modal-dialog-centered modal-lg">
            <div className="modal-content border-0 shadow" style={{ borderRadius: '14px' }}>
              <div className="modal-header">
                <h5 className="modal-title fw-bold">
                  Add contacts to &ldquo;{activeGroupDetail?.group?.name}&rdquo;
                </h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setShowAddMembersModal(false)}
                ></button>
              </div>
              <div className="modal-body">
                {loadingContacts ? (
                  <div className="text-center py-4">
                    <div className="spinner-border text-success" role="status"></div>
                    <div className="text-muted small mt-2">Loading available contacts...</div>
                  </div>
                ) : availableContacts.length === 0 ? (
                  <div className="text-center py-4 text-muted">
                    All contacts in your workspace are already in this group or no contacts exist.
                  </div>
                ) : (
                  <div>
                    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                      <div className="cg2-modal-search-wrap" style={{ maxWidth: '300px' }}>
                        <i className="bi bi-search cg2-modal-search-icon"></i>
                        <input
                          type="text"
                          className="cg2-modal-search-input"
                          placeholder="Search contacts..."
                          value={contactSearch}
                          onChange={(e) => setContactSearch(e.target.value)}
                        />
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-link text-success fw-semibold text-decoration-none"
                        onClick={() => {
                          const allIds = filteredAvailableContacts.map(c => c.id);
                          const allChecked = allIds.length > 0 && allIds.every(id => selectedContactIds.includes(id));
                          if (allChecked) {
                            setSelectedContactIds(prev => prev.filter(id => !allIds.includes(id)));
                          } else {
                            setSelectedContactIds(prev => Array.from(new Set([...prev, ...allIds])));
                          }
                        }}
                      >
                        {filteredAvailableContacts.length > 0 && filteredAvailableContacts.every(c => selectedContactIds.includes(c.id))
                          ? 'Deselect All'
                          : 'Select All'}
                      </button>
                    </div>

                    <div style={{ maxHeight: '340px', overflowY: 'auto' }} className="border rounded-3">
                      <table className="cg2-table">
                        <thead>
                          <tr>
                            <th style={{ width: '44px' }}></th>
                            <th>Name</th>
                            <th>Phone</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredAvailableContacts.length === 0 ? (
                            <tr>
                              <td colSpan="4" className="text-center py-4 text-muted small">
                                No matching contacts found.
                              </td>
                            </tr>
                          ) : (
                            filteredAvailableContacts.map(c => (
                              <tr
                                key={c.id}
                                style={{ cursor: 'pointer' }}
                                onClick={() => {
                                  setSelectedContactIds(prev =>
                                    prev.includes(c.id) ? prev.filter(x => x !== c.id) : [...prev, c.id]
                                  );
                                }}
                              >
                                <td>
                                  <input
                                    type="checkbox"
                                    className="cg2-checkbox"
                                    checked={selectedContactIds.includes(c.id)}
                                    onChange={() => {}}
                                  />
                                </td>
                                <td className="fw-medium text-dark">{c.name || 'Customer'}</td>
                                <td>{c.phone}</td>
                                <td>
                                  <span className={`badge ${c.is_opted_in ? 'bg-success-subtle text-success' : 'bg-secondary-subtle text-secondary'}`}>
                                    {c.is_opted_in ? 'Opted In' : 'Opted Out'}
                                  </span>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-light fw-semibold"
                  style={{ borderRadius: '9px' }}
                  onClick={() => setShowAddMembersModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={addingMembers || selectedContactIds.length === 0}
                  onClick={handleAddMembersSubmit}
                  className="cg2-btn-green"
                  style={{ height: '38px' }}
                >
                  <i className="bi bi-check-lg"></i>
                  <span>{addingMembers ? 'Adding...' : `Add Selected (${selectedContactIds.length})`}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
