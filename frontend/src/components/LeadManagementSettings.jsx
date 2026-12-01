import React, { useEffect, useState } from 'react';
import leadsService from '../services/leads.service';
import { LEAD_SOURCE_OPTIONS, LEAD_STATUS_OPTIONS } from '../data/indiaStatesDistricts';
import '../styles/dashboard.css';

export default function LeadManagementSettings({ onBack, onDataChanged }) {
  const [activeTab, setActiveTab] = useState('keywords'); // 'statuses' | 'sources' | 'keywords'
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);

  const [keywords, setKeywords] = useState([]);
  const [defaultStatus, setDefaultStatus] = useState('grey_lead');
  const [customMeta, setCustomMeta] = useState([]);

  // Add / Edit Keyword Modal
  const [keywordModalOpen, setKeywordModalOpen] = useState(false);
  const [editingKeyword, setEditingKeyword] = useState(null);
  const [kwInput, setKwInput] = useState('');
  const [kwOrder, setKwOrder] = useState('0');
  const [savingKw, setSavingKw] = useState(false);

  // Add Custom Status / Source Modal
  const [metaModalType, setMetaModalType] = useState(null); // 'status' | 'source' | null
  const [metaLabel, setMetaLabel] = useState('');
  const [metaOrder, setMetaOrder] = useState('0');
  const [savingMeta, setSavingMeta] = useState(false);

  const showFeedback = (type, text) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback((curr) => (curr?.text === text ? null : curr)), 4000);
  };

  const loadSettingsData = async () => {
    try {
      setLoading(true);
      const [kwRes, metaRes] = await Promise.all([
        leadsService.listCaptureKeywords(),
        leadsService.listMeta()
      ]);

      if (kwRes.data?.success && kwRes.data.data) {
        setKeywords(kwRes.data.data.keywords || []);
        setDefaultStatus(kwRes.data.data.settings?.defaultStatus || 'grey_lead');
      }
      if (metaRes.data?.success && Array.isArray(metaRes.data.data)) {
        setCustomMeta(metaRes.data.data);
      }
    } catch (err) {
      showFeedback('danger', err.response?.data?.error?.message || 'Failed to load Lead Management settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettingsData();
  }, []);

  const handleDefaultStatusChange = async (nextStatus) => {
    try {
      setDefaultStatus(nextStatus);
      await leadsService.updateCaptureSettings({ defaultStatus: nextStatus });
      showFeedback('success', 'Default auto-capture status updated.');
      onDataChanged?.();
    } catch (err) {
      showFeedback('danger', 'Failed to update default capture status.');
    }
  };

  const openAddKeyword = () => {
    setEditingKeyword(null);
    setKwInput('');
    const nextOrd =
      keywords.length > 0 ? Math.max(...keywords.map((k) => Number(k.sort_order || 0))) + 1 : 0;
    setKwOrder(String(nextOrd));
    setKeywordModalOpen(true);
  };

  const openEditKeyword = (kw) => {
    setEditingKeyword(kw);
    setKwInput(kw.keyword || '');
    setKwOrder(String(kw.sort_order ?? 0));
    setKeywordModalOpen(true);
  };

  const handleSaveKeyword = async (e) => {
    e.preventDefault();
    const clean = kwInput.trim();
    if (!clean) return;

    try {
      setSavingKw(true);
      if (editingKeyword) {
        await leadsService.updateCaptureKeyword(editingKeyword.id, {
          keyword: clean,
          sort_order: Number(kwOrder) || 0
        });
        showFeedback('success', `Keyword "${clean}" updated.`);
      } else {
        await leadsService.createCaptureKeyword({
          keyword: clean,
          sort_order: Number(kwOrder) || 0
        });
        showFeedback('success', `Keyword "${clean}" added to auto-capture.`);
      }
      setKeywordModalOpen(false);
      loadSettingsData();
    } catch (err) {
      showFeedback(
        'danger',
        err.response?.data?.error?.message || err.response?.data?.message || 'Failed to save keyword.'
      );
    } finally {
      setSavingKw(false);
    }
  };

  const handleDeleteKeyword = async (kw) => {
    if (!window.confirm(`Delete capture keyword "${kw.keyword}"?`)) return;
    try {
      await leadsService.deleteCaptureKeyword(kw.id);
      showFeedback('success', `Keyword "${kw.keyword}" deleted.`);
      loadSettingsData();
    } catch (err) {
      showFeedback('danger', 'Failed to delete keyword.');
    }
  };

  const openAddMetaModal = (type) => {
    setMetaModalType(type);
    setMetaLabel('');
    setMetaOrder('0');
  };

  const handleSaveMeta = async (e) => {
    e.preventDefault();
    if (!metaLabel.trim() || !metaModalType) return;
    try {
      setSavingMeta(true);
      await leadsService.createMeta({
        metaType: metaModalType,
        label: metaLabel.trim(),
        sort_order: Number(metaOrder) || 0
      });
      setMetaModalType(null);
      showFeedback('success', `${metaModalType === 'status' ? 'Status' : 'Source'} added.`);
      loadSettingsData();
      onDataChanged?.();
    } catch (err) {
      showFeedback(
        'danger',
        err.response?.data?.error?.message || 'Failed to add item.'
      );
    } finally {
      setSavingMeta(false);
    }
  };

  const handleDeleteMeta = async (item) => {
    if (!window.confirm(`Delete "${item.label}"?`)) return;
    try {
      await leadsService.deleteMeta(item.id);
      showFeedback('success', `Deleted "${item.label}".`);
      loadSettingsData();
      onDataChanged?.();
    } catch (err) {
      showFeedback('danger', 'Failed to delete item.');
    }
  };

  const allStatuses = [
    ...LEAD_STATUS_OPTIONS.map((s, idx) => ({
      id: `builtin_${s.value}`,
      label: s.label,
      value: s.value,
      sort_order: idx,
      isCustom: false
    })),
    ...customMeta
      .filter((m) => m.meta_type === 'status')
      .map((m) => ({
        id: m.id,
        label: m.label,
        value: m.meta_value,
        sort_order: m.sort_order ?? 0,
        isCustom: true
      }))
  ];

  const allSources = [
    ...LEAD_SOURCE_OPTIONS.map((src, idx) => ({
      id: `builtin_${src}`,
      label: src,
      value: src,
      sort_order: idx,
      isCustom: false
    })),
    ...customMeta
      .filter((m) => m.meta_type === 'source')
      .map((m) => ({
        id: m.id,
        label: m.label,
        value: m.meta_value,
        sort_order: m.sort_order ?? 0,
        isCustom: true
      }))
  ];

  const activeDefaultLabel =
    allStatuses.find((s) => s.value === defaultStatus)?.label || 'Grey Lead';

  return (
    <div className="cnt-v2-card">
      {feedback && (
        <div
          className={`alert alert-${feedback.type} alert-dismissible fade show d-flex align-items-center gap-2 mb-3`}
          role="alert"
        >
          <i
            className={`bi ${
              feedback.type === 'success'
                ? 'bi-check-circle-fill text-success'
                : 'bi-exclamation-triangle-fill text-danger'
            }`}
          />
          <span className="small">{feedback.text}</span>
          <button
            type="button"
            className="btn-close"
            onClick={() => setFeedback(null)}
            aria-label="Close"
          />
        </div>
      )}

      {/* Header matching screenshot */}
      <div className="d-flex flex-wrap align-items-start justify-content-between gap-3 mb-3">
        <div>
          <div className="d-flex align-items-center gap-2">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
                style={{ borderRadius: '8px' }}
              >
                <i className="bi bi-arrow-left"></i>
                <span>Back to Leads</span>
              </button>
            )}
            <h1 className="cnt-v2-title">Lead Management</h1>
          </div>
          <p className="text-muted small mb-0 mt-1">
            Configure lead statuses, sources, and WhatsApp capture keywords. Replies or button clicks matching a keyword auto-add to Manage Customer Leads.
          </p>
        </div>

        <div style={{ minWidth: '210px' }}>
          <select
            className="form-select form-select-sm"
            value={defaultStatus}
            onChange={(e) => handleDefaultStatusChange(e.target.value)}
            aria-label="Default captured lead status"
            style={{
              borderRadius: '8px',
              border: '1px solid #d1d5db',
              padding: '0.45rem 0.75rem',
              fontSize: '0.86rem'
            }}
          >
            {allStatuses.map((st) => (
              <option key={st.value} value={st.value}>
                Capture as: {st.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Tabs: Statuses | Sources | Capture Keywords */}
      <div className="d-flex align-items-center gap-4 border-bottom mb-3">
        {[
          { key: 'statuses', label: 'Statuses' },
          { key: 'sources', label: 'Sources' },
          { key: 'keywords', label: 'Capture Keywords' }
        ].map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className="btn btn-link text-decoration-none px-1 pb-2 fw-semibold"
              style={{
                color: isActive ? '#16a34a' : '#475569',
                borderBottom: isActive ? '2px solid #16a34a' : '2px solid transparent',
                borderRadius: 0,
                fontSize: '0.9rem'
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 3: Capture Keywords */}
      {activeTab === 'keywords' && (
        <div>
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
            <p className="text-muted small mb-0" style={{ maxWidth: '620px' }}>
              A free-text WhatsApp reply or template button click containing one of these words or phrases (whole words, any case) captures the sender as a{' '}
              <strong>{activeDefaultLabel}</strong> in Manage Customer Leads.
            </p>

            <button
              type="button"
              onClick={openAddKeyword}
              className="cnt-v2-add-btn"
            >
              <i className="bi bi-plus-lg"></i>
              <span>Add Keyword</span>
            </button>
          </div>

          <div className="table-responsive">
            <table className="table cnt-v2-table align-middle mb-0">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Order</th>
                  <th className="text-end" style={{ width: '110px' }}></th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="3" className="text-center py-4 text-muted">
                      <div className="spinner-border spinner-border-sm text-success me-2" role="status" />
                      <span>Loading capture keywords...</span>
                    </td>
                  </tr>
                ) : keywords.length === 0 ? (
                  <tr>
                    <td colSpan="3" className="text-center py-4 text-muted small">
                      No capture keywords added yet. Click <strong>+ Add Keyword</strong> to create one.
                    </td>
                  </tr>
                ) : (
                  keywords.map((kw) => (
                    <tr key={kw.id}>
                      <td className="text-body">{kw.keyword}</td>
                      <td className="cnt-v2-phone-cell">{kw.sort_order ?? 0}</td>
                      <td className="text-end">
                        <div className="cnt-v2-actions justify-content-end">
                          <button
                            type="button"
                            onClick={() => openEditKeyword(kw)}
                            className="cnt-v2-icon-btn is-green"
                            title="Edit Keyword"
                          >
                            <i className="bi bi-pencil"></i>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteKeyword(kw)}
                            className="cnt-v2-icon-btn is-red"
                            title="Delete Keyword"
                          >
                            <i className="bi bi-trash3"></i>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 1: Statuses */}
      {activeTab === 'statuses' && (
        <div>
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
            <p className="text-muted small mb-0">
              Lead lifecycle stages available in Manage Customer Leads.
            </p>
            <button
              type="button"
              onClick={() => openAddMetaModal('status')}
              className="cnt-v2-add-btn"
            >
              <i className="bi bi-plus-lg"></i>
              <span>Add Status</span>
            </button>
          </div>

          <div className="table-responsive">
            <table className="table cnt-v2-table align-middle mb-0">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Order</th>
                  <th className="text-end" style={{ width: '110px' }}></th>
                </tr>
              </thead>
              <tbody>
                {allStatuses.map((st) => (
                  <tr key={st.id}>
                    <td className="text-body">{st.label}</td>
                    <td className="cnt-v2-phone-cell">{st.sort_order}</td>
                    <td className="text-end">
                      {st.isCustom ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteMeta(st)}
                          className="cnt-v2-icon-btn is-red"
                          title="Delete Custom Status"
                        >
                          <i className="bi bi-trash3"></i>
                        </button>
                      ) : (
                        <span className="badge bg-light text-muted border fw-normal">Default</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Sources */}
      {activeTab === 'sources' && (
        <div>
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
            <p className="text-muted small mb-0">
              Lead acquisition sources tracked across broadcasts, WhatsApp chats, and manual entries.
            </p>
            <button
              type="button"
              onClick={() => openAddMetaModal('source')}
              className="cnt-v2-add-btn"
            >
              <i className="bi bi-plus-lg"></i>
              <span>Add Source</span>
            </button>
          </div>

          <div className="table-responsive">
            <table className="table cnt-v2-table align-middle mb-0">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Order</th>
                  <th className="text-end" style={{ width: '110px' }}></th>
                </tr>
              </thead>
              <tbody>
                {allSources.map((src) => (
                  <tr key={src.id}>
                    <td className="text-body">{src.label}</td>
                    <td className="cnt-v2-phone-cell">{src.sort_order}</td>
                    <td className="text-end">
                      {src.isCustom ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteMeta(src)}
                          className="cnt-v2-icon-btn is-red"
                          title="Delete Custom Source"
                        >
                          <i className="bi bi-trash3"></i>
                        </button>
                      ) : (
                        <span className="badge bg-light text-muted border fw-normal">Default</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Keyword Modal */}
      {keywordModalOpen && (
        <div
          className="modal show d-block"
          tabIndex="-1"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)', zIndex: 1080 }}
        >
          <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '420px' }}>
            <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '14px' }}>
              <div className="modal-header border-bottom px-4 pt-3 pb-2">
                <h5 className="modal-title fw-bold text-dark">
                  {editingKeyword ? 'Edit Keyword' : 'Add Capture Keyword'}
                </h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setKeywordModalOpen(false)}
                />
              </div>
              <form onSubmit={handleSaveKeyword}>
                <div className="modal-body p-4">
                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-dark">
                      Keyword or Phrase *
                    </label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. interested, price, send brochure"
                      value={kwInput}
                      onChange={(e) => setKwInput(e.target.value)}
                      required
                      autoFocus
                    />
                    <div className="form-text small">
                      Matches whole words/phrases (case-insensitive) in WhatsApp chat replies or button clicks.
                    </div>
                  </div>
                  <div className="mb-0">
                    <label className="form-label small fw-semibold text-dark">Order</label>
                    <input
                      type="number"
                      className="form-control"
                      value={kwOrder}
                      onChange={(e) => setKwOrder(e.target.value)}
                    />
                  </div>
                </div>
                <div className="modal-footer border-top bg-light px-4 py-3">
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm px-3"
                    onClick={() => setKeywordModalOpen(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingKw}
                    className="btn btn-sm px-4 fw-semibold text-white"
                    style={{ backgroundColor: '#1cc861', borderColor: '#1cc861' }}
                  >
                    {savingKw ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Add Custom Status / Source Modal */}
      {metaModalType && (
        <div
          className="modal show d-block"
          tabIndex="-1"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)', zIndex: 1080 }}
        >
          <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '400px' }}>
            <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '14px' }}>
              <div className="modal-header border-bottom px-4 pt-3 pb-2">
                <h5 className="modal-title fw-bold text-dark">
                  {metaModalType === 'status' ? 'Add Lead Status' : 'Add Lead Source'}
                </h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setMetaModalType(null)}
                />
              </div>
              <form onSubmit={handleSaveMeta}>
                <div className="modal-body p-4">
                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-dark">Name *</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder={metaModalType === 'status' ? 'e.g. Hot Lead' : 'e.g. WhatsApp Ads'}
                      value={metaLabel}
                      onChange={(e) => setMetaLabel(e.target.value)}
                      required
                      autoFocus
                    />
                  </div>
                  <div className="mb-0">
                    <label className="form-label small fw-semibold text-dark">Order</label>
                    <input
                      type="number"
                      className="form-control"
                      value={metaOrder}
                      onChange={(e) => setMetaOrder(e.target.value)}
                    />
                  </div>
                </div>
                <div className="modal-footer border-top bg-light px-4 py-3">
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm px-3"
                    onClick={() => setMetaModalType(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingMeta}
                    className="btn btn-sm px-4 fw-semibold text-white"
                    style={{ backgroundColor: '#1cc861', borderColor: '#1cc861' }}
                  >
                    {savingMeta ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
