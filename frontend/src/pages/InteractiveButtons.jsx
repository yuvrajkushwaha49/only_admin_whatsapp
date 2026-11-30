import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../hooks/useAuth';
import interactiveButtonsService from '../services/interactiveButtons.service';
import CountryPhoneInput from '../components/CountryPhoneInput';
import '../styles/interactiveButtons.css';
import '../styles/dashboard.css';

const QUICK_EMOJIS = ['👍', '👎', '✅', '❌', '📞', '🔗', '⭐', '😃'];

export default function InteractiveButtons() {
  const { user, business, isSuperAdmin } = useAuth();

  // Role validation: Super Admin, Owner, Admin only
  const userRole = (user?.role || '').toLowerCase();
  const isSuper = typeof isSuperAdmin === 'function' ? isSuperAdmin() : Boolean(isSuperAdmin);
  const hasAccess = isSuper || ['superadmin', 'super_admin', 'owner', 'admin'].includes(userRole);

  const [buttons, setButtons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 10;
  const [showAnalyticsModal, setShowAnalyticsModal] = useState(false);

  // Modal State matching user reference screenshot
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [name, setName] = useState('feedback_btn');
  const [componentType, setComponentType] = useState('Feedback');
  const [delivery, setDelivery] = useState('Buttons');
  const [messageText, setMessageText] = useState('Are you interested in this property?');
  const [buttonsList, setButtonsList] = useState([
    {
      id: 'helpful',
      label: '👍 Helpful',
      when_chosen: 'Record feedback',
      target: '',
      auto_reply: 'Thanks for your interest.'
    },
    {
      id: 'not_helpful',
      label: '👎 Not Helpful',
      when_chosen: 'Record feedback',
      target: '',
      auto_reply: 'Thanks {{name}}! An agent will contact you shortly.'
    }
  ]);
  const [askFollowUp, setAskFollowUp] = useState(false);
  const [followUpText, setFollowUpText] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);

  const showToast = (text, type = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 3500);
  };

  const loadButtons = async () => {
    if (!hasAccess) return;
    try {
      setLoading(true);
      const res = await interactiveButtonsService.getButtons();
      if (res.success && res.data) {
        setButtons(res.data.buttons || []);
      }
    } catch (err) {
      console.error('Failed to load interactive buttons:', err);
      showToast(err.response?.data?.error?.message || 'Error loading buttons', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadButtons();
  }, []);

  const totalPages = Math.max(1, Math.ceil(buttons.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedButtons = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return buttons.slice(start, start + PAGE_SIZE);
  }, [buttons, safePage]);

  const totalTaps = useMemo(
    () => buttons.reduce((sum, b) => sum + Number(b.click_count || 0), 0),
    [buttons]
  );

  const handleOpenCreateModal = () => {
    setEditingId(null);
    setName('feedback_btn');
    setComponentType('Feedback');
    setDelivery('Buttons');
    setMessageText('Are you interested in this property?');
    setButtonsList([
      {
        id: 'helpful',
        label: '👍 Helpful',
        when_chosen: 'Record feedback',
        target: '',
        auto_reply: 'Thanks for your interest.'
      },
      {
        id: 'not_helpful',
        label: '👎 Not Helpful',
        when_chosen: 'Record feedback',
        target: '',
        auto_reply: 'Thanks {{name}}! An agent will contact you shortly.'
      }
    ]);
    setAskFollowUp(false);
    setFollowUpText('');
    setFormError('');
    setShowModal(true);
  };

  const handleOpenEditModal = (item, e) => {
    e.stopPropagation();
    setEditingId(item.id);
    setName(item.title || item.name || 'feedback_btn');
    setComponentType(item.component_type || 'Feedback');
    setDelivery(item.delivery_type === 'keyword_list' ? 'Keyword list' : 'Buttons');
    setMessageText(item.message_text || 'Are you interested in this property?');

    const loadedBtns = Array.isArray(item.buttons_data) && item.buttons_data.length > 0
      ? item.buttons_data
      : (item.button_text ? [{ id: item.value || 'btn_1', label: item.button_text, when_chosen: 'Record feedback', target: item.value || '', auto_reply: '' }] : []);

    setButtonsList(loadedBtns.length > 0 ? loadedBtns : [
      { id: 'btn_1', label: 'Option 1', when_chosen: 'Record feedback', target: '', auto_reply: '' }
    ]);
    setAskFollowUp(Boolean(item.follow_up_enabled));
    setFollowUpText(item.follow_up_text || '');
    setFormError('');
    setShowModal(true);
  };

  const handleAddButton = () => {
    if (buttonsList.length >= 3) {
      showToast('WhatsApp allows a maximum of 3 interactive buttons.', 'error');
      return;
    }
    const nextIdx = buttonsList.length + 1;
    setButtonsList([
      ...buttonsList,
      {
        id: `option_${nextIdx}`,
        label: `Option ${nextIdx}`,
        when_chosen: 'Record feedback',
        target: '',
        auto_reply: ''
      }
    ]);
  };

  const handleRemoveButton = (idx) => {
    if (buttonsList.length <= 1) {
      showToast('A button set must have at least one button.', 'error');
      return;
    }
    const updated = buttonsList.filter((_, i) => i !== idx);
    setButtonsList(updated);
  };

  const handleMoveButton = (idx, direction) => {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= buttonsList.length) return;
    const updated = [...buttonsList];
    const temp = updated[idx];
    updated[idx] = updated[targetIdx];
    updated[targetIdx] = temp;
    setButtonsList(updated);
  };

  const handleUpdateButtonField = (idx, field, value) => {
    const updated = [...buttonsList];
    updated[idx] = { ...updated[idx], [field]: value };
    // Auto-generate button id from label if not manually customized
    if (field === 'label' && (!updated[idx].id || updated[idx].id.startsWith('btn_') || updated[idx].id.startsWith('option_'))) {
      const cleanSlug = value.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/[-\s]+/g, '_');
      if (cleanSlug) updated[idx].id = cleanSlug;
    }
    setButtonsList(updated);
  };

  const handleAppendEmoji = (btnIdx, emoji) => {
    const currentLabel = buttonsList[btnIdx]?.label || '';
    if (currentLabel.length + emoji.length <= 20) {
      handleUpdateButtonField(btnIdx, 'label', `${emoji} ${currentLabel}`.trim());
    } else {
      handleUpdateButtonField(btnIdx, 'label', `${emoji}`);
    }
  };

  const handleDuplicateButtonSet = async (btn, e) => {
    if (e) e.stopPropagation();
    const cardButtons = Array.isArray(btn.buttons_data) && btn.buttons_data.length > 0
      ? btn.buttons_data
      : (btn.button_text ? [{ id: btn.value || 'btn_1', label: btn.button_text, when_chosen: 'Record feedback', auto_reply: '' }] : []);

    try {
      const cloneName = `${btn.title || btn.name || 'button_set'}_copy`;
      await interactiveButtonsService.createButton({
        name: cloneName,
        title: cloneName,
        component_type: btn.component_type || 'Feedback',
        delivery_type: btn.delivery_type || 'buttons',
        message_text: btn.message_text || '',
        buttons_data: cardButtons,
        follow_up_enabled: btn.follow_up_enabled ? 1 : 0,
        follow_up_text: btn.follow_up_text || '',
        button_type: btn.button_type || 'QUICK_REPLY',
        button_text: cardButtons[0]?.label || 'Button',
        value: cardButtons[0]?.target || cardButtons[0]?.id || 'btn_1'
      });
      showToast('Button set duplicated!');
      await loadButtons();
    } catch (err) {
      showToast(err.response?.data?.error?.message || 'Failed to duplicate button set', 'error');
    }
  };

  const handleSaveButtonSet = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!name.trim()) {
      setFormError('Name is required');
      return;
    }

    if (buttonsList.length === 0) {
      setFormError('Please add at least one button');
      return;
    }

    for (let i = 0; i < buttonsList.length; i++) {
      const b = buttonsList[i];
      if (!b.label?.trim()) {
        setFormError(`Button ${i + 1} Label is required`);
        return;
      }
      if (b.label.length > 20) {
        setFormError(`Button ${i + 1} Label exceeds 20 characters`);
        return;
      }
      if (!b.id?.trim()) {
        setFormError(`Button ${i + 1} Button ID is required`);
        return;
      }
    }

    const payload = {
      name: name.trim(),
      title: name.trim(),
      component_type: componentType,
      delivery_type: delivery === 'Buttons' ? 'buttons' : 'keyword_list',
      message_text: messageText,
      buttons_data: buttonsList,
      follow_up_enabled: askFollowUp ? 1 : 0,
      follow_up_text: followUpText,
      button_type: componentType === 'Call to action' ? 'URL' : 'QUICK_REPLY',
      button_text: buttonsList[0]?.label || 'Button',
      value: buttonsList[0]?.target || buttonsList[0]?.id || 'btn_1'
    };

    try {
      setSubmitting(true);
      if (editingId) {
        await interactiveButtonsService.updateButton(editingId, payload);
        showToast('Button set updated successfully');
      } else {
        await interactiveButtonsService.createButton(payload);
        showToast('Button set created successfully');
      }
      setShowModal(false);
      await loadButtons();
    } catch (err) {
      setFormError(err.response?.data?.error?.message || err.message || 'Failed to save button set');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteButtonSet = async (btn, e) => {
    e.stopPropagation();
    if (!window.confirm(`Are you sure you want to delete the button set "${btn.title}"?`)) {
      return;
    }
    try {
      await interactiveButtonsService.deleteButton(btn.id);
      showToast('Button set deleted');
      await loadButtons();
    } catch (err) {
      showToast(err.response?.data?.error?.message || 'Failed to delete button set', 'error');
    }
  };

  if (!hasAccess) {
    return (
      <div className="ib-page-container">
        <div className="alert alert-danger d-flex align-items-center gap-3 p-4 rounded-3 shadow-sm" role="alert">
          <i className="bi bi-shield-lock-fill fs-2 text-danger"></i>
          <div>
            <h5 className="mb-1 fw-bold">Access Restricted</h5>
            <p className="mb-0 text-secondary">
              Interactive Buttons management is exclusively available to <strong>Super Admin</strong>, <strong>Owner</strong>, and <strong>Admin</strong> roles.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="ib-page-container">
      {/* Toast Alert */}
      {toastMessage && (
        <div style={{
          position: 'fixed',
          top: '20px',
          right: '20px',
          zIndex: 9999,
          background: toastMessage.type === 'error' ? '#ef4444' : '#10b981',
          color: '#ffffff',
          padding: '0.75rem 1.25rem',
          borderRadius: '8px',
          boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          fontWeight: 600,
          fontSize: '0.88rem'
        }}>
          <i className={`bi ${toastMessage.type === 'error' ? 'bi-exclamation-circle' : 'bi-check-circle-fill'}`}></i>
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Main 2-Column Layout Matching Reference Design */}
      <div className="row g-4 align-items-start">
        {/* Left Column: Interactive Buttons Table Card */}
        <div className="col-12 col-lg-8">
          <div className="ib-v2-card">
            {/* Top Card Header */}
            <div className="ib-v2-card-header">
              <h1 className="ib-v2-title">Interactive Buttons</h1>
              <div className="d-flex align-items-center gap-2 flex-wrap">
                <button
                  type="button"
                  className="ib-v2-analytics-btn"
                  onClick={() => setShowAnalyticsModal(true)}
                >
                  <i className="bi bi-bar-chart-line"></i>
                  <span>Analytics</span>
                </button>
                <button
                  type="button"
                  className="ib-v2-new-btn"
                  onClick={handleOpenCreateModal}
                >
                  <i className="bi bi-plus-lg"></i>
                  <span>New button set</span>
                </button>
              </div>
            </div>

            {/* Table */}
            {loading ? (
              <div className="text-center py-5 text-muted">
                <div className="spinner-border spinner-border-sm text-success me-2" role="status"></div>
                <span className="small">Loading interactive button sets...</span>
              </div>
            ) : buttons.length === 0 ? (
              <div className="text-center py-5 px-3">
                <i className="bi bi-grid fs-2 text-muted d-block mb-2 opacity-50"></i>
                <div className="fw-semibold text-dark mb-1">No button sets yet</div>
                <p className="text-muted small mb-3">
                  Create your first interactive button set to capture taps and automate lead updates.
                </p>
                <button type="button" className="ib-v2-new-btn" onClick={handleOpenCreateModal}>
                  <i className="bi bi-plus-lg"></i>
                  <span>New button set</span>
                </button>
              </div>
            ) : (
              <>
                <div className="table-responsive">
                  <table className="table ib-v2-table align-middle mb-0">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Type</th>
                        <th>Delivery</th>
                        <th>Options</th>
                        <th>Taps</th>
                        <th className="text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedButtons.map((btn) => {
                        const cardButtons = Array.isArray(btn.buttons_data) && btn.buttons_data.length > 0
                          ? btn.buttons_data
                          : (btn.button_text ? [{ id: btn.value, label: btn.button_text }] : []);

                        const typeLabel = btn.component_type || (btn.button_type === 'URL' ? 'Call to action' : 'Quick Reply');
                        const isFeedback = typeLabel.toLowerCase() === 'feedback';
                        const isDeliveryKeyword = btn.delivery_type === 'keyword_list';
                        const deliveryLabel = isDeliveryKeyword ? 'Keyword list' : 'Buttons';

                        return (
                          <tr key={btn.id}>
                            <td className="ib-v2-name-cell">{btn.title || btn.name}</td>
                            <td>
                              <span className={`ib-v2-pill ${isFeedback ? 'is-green' : 'is-sky'}`}>
                                {typeLabel}
                              </span>
                            </td>
                            <td>
                              <span className={`ib-v2-pill ${isDeliveryKeyword ? 'is-slate' : 'is-sky'}`}>
                                {deliveryLabel}
                              </span>
                            </td>
                            <td className="ib-v2-num-cell">{cardButtons.length}</td>
                            <td className="ib-v2-num-cell">{Number(btn.click_count || 0)}</td>
                            <td>
                              <div className="ib-v2-actions">
                                <button
                                  type="button"
                                  className="ib-v2-icon-btn is-green"
                                  onClick={(e) => handleOpenEditModal(btn, e)}
                                  title="Edit"
                                >
                                  <i className="bi bi-pencil"></i>
                                </button>
                                <button
                                  type="button"
                                  className="ib-v2-icon-btn is-green"
                                  onClick={(e) => handleDuplicateButtonSet(btn, e)}
                                  title="Duplicate"
                                >
                                  <i className="bi bi-files"></i>
                                </button>
                                <button
                                  type="button"
                                  className="ib-v2-icon-btn is-red"
                                  onClick={(e) => handleDeleteButtonSet(btn, e)}
                                  title="Delete"
                                >
                                  <i className="bi bi-trash"></i>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Centered Minimal Pagination */}
                <div className="ib-v2-pagination">
                  <button
                    type="button"
                    className="ib-v2-page-btn"
                    onClick={() => setCurrentPage(1)}
                    disabled={safePage === 1}
                    aria-label="First page"
                  >
                    &laquo;
                  </button>
                  <button
                    type="button"
                    className="ib-v2-page-btn"
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={safePage === 1}
                    aria-label="Previous page"
                  >
                    &lsaquo;
                  </button>
                  {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
                    <button
                      key={pageNum}
                      type="button"
                      className={`ib-v2-page-btn ${safePage === pageNum ? 'active' : ''}`}
                      onClick={() => setCurrentPage(pageNum)}
                    >
                      {pageNum}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="ib-v2-page-btn"
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={safePage === totalPages}
                    aria-label="Next page"
                  >
                    &rsaquo;
                  </button>
                  <button
                    type="button"
                    className="ib-v2-page-btn"
                    onClick={() => setCurrentPage(totalPages)}
                    disabled={safePage === totalPages}
                    aria-label="Last page"
                  >
                    &raquo;
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Right Column: How Interactive Buttons Work Guide */}
        <div className="col-12 col-lg-4">
          <div className="wa-conn-guide-card">
            <div className="wa-conn-guide-header">
              <i className="bi bi-info-circle text-success"></i>
              <h2 className="wa-conn-guide-title">How interactive buttons work</h2>
            </div>

            <p className="wa-conn-guide-text">
              Buttons let a customer answer with a tap instead of typing. Every tap is recorded against the contact and can update their lead status, tag them, or assign the conversation.
            </p>

            <div className="wa-conn-guide-section">
              <h3>Where they can be used</h3>
              <p>
                Inside the 24-hour window you can send buttons straight from the inbox. To reach contacts outside that window the buttons must be attached to a template and approved by Meta first.
              </p>
            </div>

            <div className="wa-conn-guide-section">
              <h3>Three buttons maximum</h3>
              <p>
                WhatsApp allows at most 3 reply buttons per message, and each label is capped at 20 characters. The form stops you before Meta would reject the send.
              </p>
            </div>

            <div className="wa-conn-guide-section">
              <h3>CTA links are separate</h3>
              <p>
                A link button is a different kind of WhatsApp message and cannot sit alongside reply buttons. Create a separate set for it &mdash; clicks are counted through a tracking redirect.
              </p>
            </div>

            <div className="wa-conn-guide-section">
              <h3>IDs, not labels</h3>
              <p>
                Each button keeps a stable ID so reporting survives a rename. Editing a set never rewrites the record of taps that already happened.
              </p>
            </div>

            <div className="wa-conn-callout">
              Attaching a set to a template that Meta has already approved requires submitting a new template &mdash; approved templates cannot be edited.
            </div>
          </div>
        </div>
      </div>

      {/* Analytics Modal */}
      {showAnalyticsModal && (
        <div className="ib-modal-overlay" onClick={() => setShowAnalyticsModal(false)}>
          <div className="ib-modal-box" style={{ maxWidth: '640px' }} onClick={(e) => e.stopPropagation()}>
            <div className="ib-modal-header">
              <h2>Interactive Buttons Analytics</h2>
              <button type="button" className="ib-modal-close" onClick={() => setShowAnalyticsModal(false)}>
                ✕
              </button>
            </div>
            <div className="p-4">
              <div className="row g-3 mb-4">
                <div className="col-6">
                  <div className="p-3 rounded-3 border bg-light">
                    <div className="small text-muted">Total Button Sets</div>
                    <div className="fs-4 fw-bold text-dark">{buttons.length}</div>
                  </div>
                </div>
                <div className="col-6">
                  <div className="p-3 rounded-3 border bg-light">
                    <div className="small text-muted">Total Recorded Taps</div>
                    <div className="fs-4 fw-bold text-success">{totalTaps}</div>
                  </div>
                </div>
              </div>

              <div className="table-responsive">
                <table className="table table-sm align-middle mb-0">
                  <thead>
                    <tr className="text-muted small">
                      <th>Button Set</th>
                      <th>Type</th>
                      <th className="text-end">Options</th>
                      <th className="text-end">Taps</th>
                    </tr>
                  </thead>
                  <tbody>
                    {buttons.map((b) => {
                      const opts = Array.isArray(b.buttons_data) ? b.buttons_data.length : 1;
                      return (
                        <tr key={b.id}>
                          <td className="fw-medium">{b.title || b.name}</td>
                          <td className="small text-muted">{b.component_type || 'Quick Reply'}</td>
                          <td className="text-end">{opts}</td>
                          <td className="text-end fw-semibold text-success">{Number(b.click_count || 0)}</td>
                        </tr>
                      );
                    })}
                    {buttons.length === 0 && (
                      <tr>
                        <td colSpan="4" className="text-center text-muted py-3 small">
                          No button analytics recorded yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="ib-modal-footer">
              <button type="button" className="ib-btn-save-green" onClick={() => setShowAnalyticsModal(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          5. Pixel-Perfect Modal Matching Reference Image
          ========================================================= */}
      {showModal && (
        <div className="ib-modal-overlay" onClick={() => setShowModal(false)}>
          <div className="ib-modal-box" onClick={(e) => e.stopPropagation()}>
            {/* Modal Header */}
            <div className="ib-modal-header">
              <h2>{editingId ? 'Edit button set' : 'Create button set'}</h2>
              <button className="ib-modal-close" onClick={() => setShowModal(false)}>
                ✕
              </button>
            </div>

            {/* Modal Body: Split 2-Column Grid */}
            <form onSubmit={handleSaveButtonSet}>
              <div className="ib-modal-body-split">
                {/* Left Side: Form Controls */}
                <div>
                  {formError && (
                    <div className="alert alert-danger py-2 small mb-3">
                      <i className="bi bi-exclamation-triangle-fill me-2"></i>
                      {formError}
                    </div>
                  )}

                  {/* 1. Name */}
                  <div className="ib-field-group">
                    <label className="ib-field-label">Name *</label>
                    <input
                      type="text"
                      className="ib-input"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="feedback_btn"
                      required
                    />
                    <div className="ib-field-help">
                      Internal only — customers never see this.
                    </div>
                  </div>

                  {/* 2. Component type */}
                  <div className="ib-field-group">
                    <label className="ib-field-label">Component type</label>
                    <select
                      className="ib-input"
                      value={componentType}
                      onChange={(e) => setComponentType(e.target.value)}
                    >
                      <option value="Feedback">Feedback</option>
                      <option value="Call to action">Call to action</option>
                      <option value="Custom interactive">Custom interactive</option>
                      <option value="Quick reply">Quick reply</option>
                      <option value="List menu">List menu</option>
                    </select>
                    <div className="ib-field-help">
                      {componentType === 'Feedback'
                        ? 'Exactly two options — one positive, one negative — with an optional follow-up question.'
                        : 'Interactive buttons for fast customer engagement and click-throughs.'}
                    </div>
                  </div>

                  {/* 3. Delivery */}
                  <div className="ib-field-group">
                    <label className="ib-field-label">Delivery</label>
                    <div className="ib-delivery-toggle">
                      <button
                        type="button"
                        className={`ib-delivery-btn ${delivery === 'Buttons' ? 'active' : ''}`}
                        onClick={() => setDelivery('Buttons')}
                      >
                        Buttons
                      </button>
                      <button
                        type="button"
                        className={`ib-delivery-btn ${delivery === 'Keyword list' ? 'active' : ''}`}
                        onClick={() => setDelivery('Keyword list')}
                      >
                        Keyword list
                      </button>
                    </div>
                    <div className="ib-field-help">
                      Tappable buttons. WhatsApp allows 3 at most, and only inside the 24-hour window unless carried by an approved template.
                    </div>
                    <div className="ib-field-note">
                      <strong>ⓘ WhatsApp leaves buttons tappable even after they are used.</strong> Only a recipient's <strong>first answer per message</strong> counts — later taps still show in the inbox but change nothing.
                    </div>
                  </div>

                  {/* 4. Message text */}
                  <div className="ib-field-group">
                    <label className="ib-field-label">Message text</label>
                    <textarea
                      className="ib-input"
                      rows={3}
                      value={messageText}
                      onChange={(e) => setMessageText(e.target.value)}
                      placeholder="Are you interested in this property?"
                    />
                  </div>

                  {/* 5. Buttons Section */}
                  <div className="ib-buttons-section-header">
                    <h3>Buttons</h3>
                    <button
                      type="button"
                      className="ib-add-btn-pill"
                      onClick={handleAddButton}
                      disabled={buttonsList.length >= 3}
                    >
                      + Add button
                    </button>
                  </div>

                  {/* Render each button box */}
                  {buttonsList.map((btn, idx) => (
                    <div key={idx} className="ib-button-box">
                      <div className="ib-button-box-header">
                        <span className="ib-button-box-title">Button {idx + 1}</span>
                        <div className="ib-button-box-controls">
                          <button
                            type="button"
                            className="ib-icon-btn"
                            onClick={() => handleMoveButton(idx, -1)}
                            disabled={idx === 0}
                            title="Move Up"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="ib-icon-btn"
                            onClick={() => handleMoveButton(idx, 1)}
                            disabled={idx === buttonsList.length - 1}
                            title="Move Down"
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            className="ib-icon-btn delete"
                            onClick={() => handleRemoveButton(idx)}
                            disabled={buttonsList.length <= 1}
                            title="Delete Button"
                          >
                            <i className="bi bi-trash"></i>
                          </button>
                        </div>
                      </div>

                      <div className="ib-btn-two-col">
                        {/* Label Column */}
                        <div>
                          <label className="ib-field-label">Label *</label>
                          <input
                            type="text"
                            className="ib-input"
                            maxLength={20}
                            value={btn.label}
                            onChange={(e) => handleUpdateButtonField(idx, 'label', e.target.value)}
                            placeholder="Helpful"
                            required
                          />
                          {/* Quick Emoji Bar */}
                          <div className="ib-emoji-bar">
                            {QUICK_EMOJIS.map((em) => (
                              <button
                                key={em}
                                type="button"
                                className="ib-emoji-chip"
                                onClick={() => handleAppendEmoji(idx, em)}
                                title={`Add ${em}`}
                              >
                                {em}
                              </button>
                            ))}
                          </div>
                          <div className="ib-char-indicator">
                            {btn.label?.length || 0}/20
                          </div>
                          <div className="ib-field-help" style={{ fontSize: '0.74rem' }}>
                            An emoji on its own is a valid label — it shows as an icon.
                          </div>
                        </div>

                        {/* Button ID Column */}
                        <div>
                          <label className="ib-field-label">Button ID</label>
                          <input
                            type="text"
                            className="ib-input"
                            value={btn.id}
                            onChange={(e) => handleUpdateButtonField(idx, 'id', e.target.value)}
                            placeholder="helpful"
                            required
                          />
                          <div className="ib-field-help" style={{ marginTop: '0.65rem' }}>
                            Tracking key. Stays stable when the label changes.
                          </div>
                        </div>
                      </div>

                      {/* When Chosen */}
                      <div className="ib-field-group">
                        <label className="ib-field-label">When chosen</label>
                        <select
                          className="ib-input"
                          value={btn.when_chosen || 'Record feedback'}
                          onChange={(e) => handleUpdateButtonField(idx, 'when_chosen', e.target.value)}
                        >
                          <option value="Record feedback">Record feedback</option>
                          <option value="Open URL">Open URL</option>
                          <option value="Call phone number">Call phone number</option>
                          <option value="Send auto-reply">Send auto-reply</option>
                        </select>
                      </div>

                      {btn.when_chosen === 'Open URL' && (
                        <div className="ib-field-group">
                          <label className="ib-field-label">Destination URL</label>
                          <input
                            type="text"
                            className="ib-input"
                            value={btn.target || ''}
                            onChange={(e) => handleUpdateButtonField(idx, 'target', e.target.value)}
                            placeholder="https://example.com/promo"
                            required
                          />
                        </div>
                      )}

                      {btn.when_chosen === 'Call phone number' && (
                        <div className="ib-field-group">
                          <label className="ib-field-label">Phone Number (E.164)</label>
                          <CountryPhoneInput
                            includePlus
                            showWhatsAppIcon={false}
                            placeholder="9876543210"
                            value={btn.target || ''}
                            onChange={(val) => handleUpdateButtonField(idx, 'target', val)}
                            required
                          />
                        </div>
                      )}

                      {/* Auto-reply */}
                      <div className="ib-field-group mb-0">
                        <label className="ib-field-label">Auto-reply (optional)</label>
                        <textarea
                          className="ib-input"
                          rows={2}
                          value={btn.auto_reply || ''}
                          onChange={(e) => handleUpdateButtonField(idx, 'auto_reply', e.target.value)}
                          placeholder="Thanks for your interest."
                        />
                        <div className="ib-field-help">
                          Sent the moment this option is chosen, in addition to the action above. Use <code>{`{{name}}`}</code> for the contact's name. Leave empty to send nothing.
                        </div>
                      </div>
                    </div>
                  ))}

                  {/* 6. Follow-up Toggle */}
                  <div className="ib-followup-row">
                    <label className="ib-switch">
                      <input
                        type="checkbox"
                        checked={askFollowUp}
                        onChange={(e) => setAskFollowUp(e.target.checked)}
                      />
                      <span className="ib-slider"></span>
                    </label>
                    <span className="ib-switch-label">
                      Ask a follow-up after negative feedback
                    </span>
                  </div>

                  {askFollowUp && (
                    <div className="mt-3">
                      <input
                        type="text"
                        className="ib-input"
                        placeholder="e.g. Could you tell us how we can improve?"
                        value={followUpText}
                        onChange={(e) => setFollowUpText(e.target.value)}
                      />
                    </div>
                  )}
                </div>

                {/* Right Side: Sticky Live Preview */}
                <div className="ib-preview-panel">
                  <div className="ib-preview-heading">Preview</div>
                  <div className="ib-preview-card">
                    {/* Message Bubble */}
                    <div className="ib-preview-bubble">
                      {messageText || 'Your message text appears here.'}
                    </div>

                    {/* Preview Buttons */}
                    <div className="ib-preview-buttons-list">
                      {buttonsList.map((btn, idx) => (
                        <div key={idx} className="ib-preview-btn-pill">
                          <span>{btn.label || `Button ${idx + 1}`}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="ib-modal-footer">
                <button
                  type="button"
                  className="ib-btn-cancel-text"
                  onClick={() => setShowModal(false)}
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="ib-btn-save-green"
                  disabled={submitting}
                >
                  <i className="bi bi-check-lg"></i>
                  <span>{submitting ? 'Saving...' : 'Save'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
