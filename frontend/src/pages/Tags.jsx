import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import tagsService from '../services/tags.service';
import { useAuth } from '../hooks/useAuth';
import { encodeHashId } from '../utils/hashId';
import '../styles/dashboard.css';

const PRESET_COLORS = [
  '#059669', // Emerald Teal
  '#7c3aed', // Purple
  '#0d6efd', // Blue
  '#198754', // Green
  '#fd7e14', // Orange
  '#d63384', // Pink
  '#20c997', // Teal
  '#ffc107', // Yellow
  '#0dcaf0'  // Cyan
];

export default function Tags() {
  const { user, isSuperAdmin } = useAuth();
  const roleLower = (user?.role || '').toLowerCase();
  const canDelete = Boolean((isSuperAdmin && isSuperAdmin()) || ['superadmin', 'owner', 'admin'].includes(roleLower));

  const [tags, setTags] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toastMsg, setToastMsg] = useState(null);

  // Quick-add input bar at top
  const [newTagName, setNewTagName] = useState('');
  const [creating, setCreating] = useState(false);

  // Pagination
  const [tagPage, setTagPage] = useState(1);
  const tagsPerPage = 10;

  // Edit Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingTag, setEditingTag] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    color: '#059669'
  });
  const [saving, setSaving] = useState(false);

  // Delete Confirm Modal State
  const [deletingTag, setDeletingTag] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    fetchTags();
  }, []);

  const showToast = (type, text) => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4000);
  };

  const fetchTags = async () => {
    try {
      setLoading(true);
      const res = await tagsService.getTags();
      if (res.success) {
        setTags(res.data || []);
      }
    } catch (err) {
      console.error('Failed to load contact tags:', err);
      showToast('danger', err.response?.data?.message || 'Failed to load contact tags');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickAddTag = async (e) => {
    e.preventDefault();
    const trimmed = newTagName.trim();
    if (!trimmed) return;

    try {
      setCreating(true);
      const res = await tagsService.createTag({ name: trimmed, color: '#059669' });
      if (res.success) {
        setNewTagName('');
        setTagPage(1);
        showToast('success', `Tag "${trimmed}" created successfully!`);
        fetchTags();
      }
    } catch (err) {
      showToast('danger', err.response?.data?.message || 'Failed to create tag');
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (tag) => {
    setEditingTag(tag);
    setFormData({
      name: tag.name,
      color: tag.color || '#059669'
    });
    setShowModal(true);
  };

  const handleSaveTag = async (e) => {
    e.preventDefault();
    const trimmed = formData.name.trim();
    if (!trimmed || !editingTag) return;

    try {
      setSaving(true);
      const res = await tagsService.updateTag(editingTag.id, { ...formData, name: trimmed });
      if (res.success) {
        showToast('success', 'Contact tag updated successfully!');
        setShowModal(false);
        fetchTags();
      }
    } catch (err) {
      showToast('danger', err.response?.data?.message || 'Failed to update tag');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTag = async () => {
    if (!deletingTag) return;
    try {
      setDeleting(true);
      const res = await tagsService.deleteTag(deletingTag.id);
      if (res.success) {
        showToast('success', 'Contact tag deleted.');
        setDeletingTag(null);
        fetchTags();
      }
    } catch (err) {
      showToast('danger', err.response?.data?.message || 'Failed to delete tag');
    } finally {
      setDeleting(false);
    }
  };

  // Paginated tags
  const totalTagPages = Math.max(1, Math.ceil(tags.length / tagsPerPage));
  const safeTagPage = Math.min(tagPage, totalTagPages);
  const paginatedTags = useMemo(() => {
    const start = (safeTagPage - 1) * tagsPerPage;
    return tags.slice(start, start + tagsPerPage);
  }, [tags, safeTagPage]);

  const renderPageNumbers = () => {
    const pages = [];
    for (let i = 1; i <= totalTagPages; i++) {
      pages.push(i);
    }
    return (
      <>
        <button
          type="button"
          className="cg2-page-btn"
          disabled={safeTagPage <= 1}
          onClick={() => setTagPage(1)}
          title="First page"
        >
          &laquo;
        </button>
        <button
          type="button"
          className="cg2-page-btn"
          disabled={safeTagPage <= 1}
          onClick={() => setTagPage((p) => Math.max(1, p - 1))}
          title="Previous page"
        >
          &lsaquo;
        </button>

        {pages.map((p) => (
          <button
            key={p}
            type="button"
            className={`cg2-page-btn ${p === safeTagPage ? 'active' : ''}`}
            onClick={() => setTagPage(p)}
          >
            {p}
          </button>
        ))}

        <button
          type="button"
          className="cg2-page-btn"
          disabled={safeTagPage >= totalTagPages}
          onClick={() => setTagPage((p) => Math.min(totalTagPages, p + 1))}
          title="Next page"
        >
          &rsaquo;
        </button>
        <button
          type="button"
          className="cg2-page-btn"
          disabled={safeTagPage >= totalTagPages}
          onClick={() => setTagPage(totalTagPages)}
          title="Last page"
        >
          &raquo;
        </button>
      </>
    );
  };

  return (
    <div className="cg2-viewport">
      {/* Toast Alert */}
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
        {/* Left Column: Tags Card */}
        <div className="col-12 col-lg-8">
          <div className="cg2-card">
            <h1 className="cg2-title">Tags</h1>

            {/* Inline Create Bar */}
            <form onSubmit={handleQuickAddTag} className="cg2-create-bar">
              <input
                type="text"
                className="cg2-create-input"
                placeholder="New tag name"
                maxLength={100}
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                disabled={creating}
              />
              <button
                type="submit"
                className="cg2-btn-green"
                disabled={creating || !newTagName.trim()}
              >
                {creating ? (
                  <span className="spinner-border spinner-border-sm" role="status"></span>
                ) : (
                  <i className="bi bi-plus-lg"></i>
                )}
                <span>Add</span>
              </button>
            </form>

            {/* Tags Table */}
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
                        <span>Loading contact tags...</span>
                      </td>
                    </tr>
                  ) : tags.length === 0 ? (
                    <tr>
                      <td colSpan="3" className="text-center py-5 text-muted">
                        No contact tags yet. Enter a tag name above and click <strong>+ Add</strong>.
                      </td>
                    </tr>
                  ) : (
                    paginatedTags.map((tag) => (
                      <tr key={tag.id}>
                        <td>
                          <Link
                            to={`/tags/${tag.hash_id || encodeHashId(tag.id)}`}
                            className="cg2-group-name-text text-decoration-none"
                          >
                            {tag.name}
                          </Link>
                        </td>
                        <td>{tag.contact_count || 0}</td>
                        <td>
                          <div className="cg2-actions-cell">
                            <button
                              type="button"
                              onClick={() => openEditModal(tag)}
                              className="cg2-icon-btn cg2-icon-green"
                              title="Edit tag"
                            >
                              <i className="bi bi-pencil"></i>
                            </button>

                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeletingTag(tag)}
                                className="cg2-icon-btn cg2-icon-red"
                                title="Delete tag"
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
            {!loading && tags.length > 0 && (
              <div className="cg2-pagination-bar">
                {renderPageNumbers()}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: What are tags for? Guide */}
        <div className="col-12 col-lg-4">
          <div className="wa-conn-guide-card">
            <div className="wa-conn-guide-header">
              <i className="bi bi-info-circle text-success"></i>
              <h2 className="wa-conn-guide-title">What are tags for?</h2>
            </div>

            <p className="wa-conn-guide-text">
              A tag is a label you can stick on a contact, and one contact can carry as many as you like. That is the difference from a group, where each contact gets exactly one.
            </p>

            <div className="wa-conn-guide-section">
              <h3>Many tags per contact</h3>
              <p>
                Because tags stack, they describe things a single folder cannot: where a contact came from, what they are interested in, whether they replied to a past campaign.
              </p>
            </div>

            <div className="wa-conn-guide-section">
              <h3>Where tags are used</h3>
              <p>
                Filter the contact list by tag to find a slice of your audience, and narrow the CSV export to a single tag when you only need part of your list.
              </p>
            </div>

            <div className="wa-conn-guide-section">
              <h3>Deleting is safe</h3>
              <p>
                Deleting a tag removes that label from every contact carrying it. No contacts are deleted &mdash; only the label disappears.
              </p>
            </div>

            <div className="wa-conn-guide-section">
              <h3>Renaming</h3>
              <p>
                A rename updates the tag on every contact at once. Names must be unique within your company and can be up to 100 characters.
              </p>
            </div>

            <div className="wa-conn-callout">
              A good rule of thumb: if a contact could ever need two of them at the same time, it should be a tag rather than a group.
            </div>
          </div>
        </div>
      </div>

      {/* Edit Tag Modal */}
      {showModal && (
        <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow" style={{ borderRadius: '14px' }}>
              <form onSubmit={handleSaveTag}>
                <div className="modal-header">
                  <h5 className="modal-title fw-bold">Edit Contact Tag</h5>
                  <button
                    type="button"
                    className="btn-close"
                    onClick={() => setShowModal(false)}
                  ></button>
                </div>
                <div className="modal-body">
                  <div className="mb-3">
                    <label className="form-label small fw-semibold">Tag Name *</label>
                    <input
                      type="text"
                      className="form-control"
                      maxLength={100}
                      placeholder="e.g. VIP Customer, Lead, Warm Prospect"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      required
                      autoFocus
                    />
                  </div>

                  <div className="mb-3">
                    <label className="form-label small fw-semibold">Tag Color</label>
                    <div className="d-flex align-items-center gap-2 flex-wrap mb-2">
                      {PRESET_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          className="rounded-circle border-0 d-inline-block"
                          style={{
                            width: '28px',
                            height: '28px',
                            backgroundColor: c,
                            outline: formData.color.toLowerCase() === c.toLowerCase() ? '3px solid #000' : 'none',
                            outlineOffset: '2px',
                            cursor: 'pointer'
                          }}
                          onClick={() => setFormData({ ...formData, color: c })}
                        ></button>
                      ))}
                    </div>

                    <div className="d-flex align-items-center gap-2 mt-2">
                      <input
                        type="color"
                        className="form-control form-control-color"
                        value={formData.color}
                        onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                        title="Pick custom hex color"
                      />
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        style={{ maxWidth: '110px' }}
                        value={formData.color}
                        onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                      />
                    </div>
                  </div>
                </div>
                <div className="modal-footer">
                  <button
                    type="button"
                    className="btn btn-outline-secondary"
                    onClick={() => setShowModal(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="btn btn-success d-flex align-items-center gap-1 text-white"
                    style={{ backgroundColor: '#1cc861', borderColor: '#1cc861' }}
                  >
                    <i className="bi bi-save"></i>
                    <span>{saving ? 'Saving...' : 'Update Tag'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Delete Tag Confirm Modal */}
      {deletingTag && (
        <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow" style={{ borderRadius: '14px' }}>
              <div className="modal-header">
                <h5 className="modal-title fw-bold text-danger">Delete Contact Tag</h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setDeletingTag(null)}
                ></button>
              </div>
              <div className="modal-body">
                <p className="text-muted mb-2">
                  Are you sure you want to delete the tag <strong>&ldquo;{deletingTag.name}&rdquo;</strong>?
                </p>
                <div className="small text-danger">
                  <i className="bi bi-exclamation-triangle-fill me-1"></i>
                  Deleting a tag removes that label from every contact carrying it. Contacts will <strong>not</strong> be deleted.
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  onClick={() => setDeletingTag(null)}
                  disabled={deleting}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={handleDeleteTag}
                  disabled={deleting}
                >
                  {deleting ? 'Deleting...' : 'Delete Tag'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
