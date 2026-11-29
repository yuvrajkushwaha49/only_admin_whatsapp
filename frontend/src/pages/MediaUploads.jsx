import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import AiwavoHeader from '../components/AiwavoHeader';
import api from '../services/api';
import { useAuth } from '../hooks/useAuth';
import {
  formatMediaSize,
  resolveMediaPreviewUrl,
  uploadMediaInChunks,
  validateMediaFile
} from '../utils/mediaUpload';
import '../styles/dashboard.css';
import '../styles/campaigns.css';

function formatUploadedAt(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
}

export default function MediaUploads() {
  const outletContext = useOutletContext();
  const onToggleSidebar = outletContext?.onToggleSidebar;
  const { user, isSuperAdmin } = useAuth();
  const canManage = Boolean(
    (isSuperAdmin && isSuperAdmin()) || ['superadmin', 'owner', 'admin', 'marketer'].includes(user?.role)
  );

  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [formatFilter, setFormatFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'table'
  const [feedback, setFeedback] = useState(null);
  const [copiedName, setCopiedName] = useState('');

  // Upload state
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadingLabel, setUploadingLabel] = useState('');
  const fileInputRef = useRef(null);

  // Preview Lightbox Modal
  const [previewFile, setPreviewFile] = useState(null);

  // Rename Modal
  const [renameTarget, setRenameTarget] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);

  const fetchFiles = async () => {
    try {
      setLoading(true);
      const res = await api.get('/whatsapp/templates/media');
      if (res.data?.success && Array.isArray(res.data.data)) {
        setFiles(res.data.data);
      }
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.error?.message || err.message || 'Failed to load uploaded media files.'
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFiles();
  }, []);

  const stats = useMemo(() => {
    const images = files.filter((f) => f.format === 'IMAGE').length;
    const videos = files.filter((f) => f.format === 'VIDEO').length;
    const docs = files.filter((f) => f.format === 'DOCUMENT').length;
    return { total: files.length, images, videos, docs };
  }, [files]);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return files.filter((f) => {
      if (formatFilter !== 'ALL' && f.format !== formatFilter) return false;
      if (q && !f.filename.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [files, formatFilter, searchQuery]);

  const handleUploadPick = async (e) => {
    const selectedList = Array.from(e.target.files || []);
    if (selectedList.length === 0) return;

    setFeedback(null);
    setUploading(true);
    let successCount = 0;

    try {
      for (let i = 0; i < selectedList.length; i++) {
        const file = selectedList[i];
        const validation = validateMediaFile(file);
        if (!validation.valid) {
          setFeedback({ type: 'danger', text: `${file.name}: ${validation.error}` });
          continue;
        }
        setUploadingLabel(`Uploading ${file.name} (${i + 1}/${selectedList.length})`);
        setUploadProgress(0);
        await uploadMediaInChunks(file, {
          onProgress: setUploadProgress
        });
        successCount++;
      }

      if (successCount > 0) {
        setFeedback({
          type: 'success',
          text: `Uploaded ${successCount} ${successCount === 1 ? 'file' : 'files'} to server successfully!`
        });
        fetchFiles();
      }
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.error?.message || err.message || 'Failed to upload file.'
      });
    } finally {
      setUploading(false);
      setUploadProgress(0);
      setUploadingLabel('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCopyUrl = (file) => {
    const fullUrl = `${window.location.origin}${resolveMediaPreviewUrl(file.url)}`;
    navigator.clipboard?.writeText(fullUrl);
    setCopiedName(file.filename);
    setTimeout(() => setCopiedName(''), 2000);
  };

  const handleOpenRename = (file) => {
    const dotIdx = file.filename.lastIndexOf('.');
    setRenameTarget(file);
    setRenameValue(dotIdx > 0 ? file.filename.slice(0, dotIdx) : file.filename);
  };

  const handleRenameSubmit = async (e) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim() || renaming) return;
    try {
      setRenaming(true);
      const res = await api.patch(
        `/whatsapp/templates/media/${encodeURIComponent(renameTarget.filename)}`,
        { newName: renameValue.trim() }
      );
      if (res.data?.success) {
        setFeedback({ type: 'success', text: res.data.message || 'File renamed successfully.' });
        setRenameTarget(null);
        fetchFiles();
      }
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.error?.message || err.message || 'Failed to rename file.'
      });
    } finally {
      setRenaming(false);
    }
  };

  const handleDeleteFile = async (file) => {
    if (!window.confirm(`Delete "${file.filename}" permanently from the server?`)) return;
    try {
      const res = await api.delete(`/whatsapp/templates/media/${encodeURIComponent(file.filename)}`);
      if (res.data?.success) {
        setFeedback({ type: 'success', text: `Deleted "${file.filename}" from server.` });
        if (previewFile?.filename === file.filename) setPreviewFile(null);
        fetchFiles();
      }
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.error?.message || err.message || 'Failed to delete file.'
      });
    }
  };

  return (
    <div>
      <AiwavoHeader
        title="Media Uploads"
        subtitle="Upload, preview, rename, and manage photos, videos, and PDFs stored on your server"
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

        {/* Hidden File Input */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="d-none"
          accept=".jpg,.jpeg,.png,.mp4,.pdf"
          onChange={handleUploadPick}
        />

        {/* Hero Banner */}
        <div className="mc-hero-banner">
          <div className="mc-hero-left">
            <div className="mc-hero-icon">
              <i className="bi bi-images"></i>
            </div>
            <div>
              <h1 className="mc-hero-title">Uploaded Media Library</h1>
              <p className="mc-hero-subtitle">
                Store photos, videos, and PDFs on the server and reuse them when sending WhatsApp templates &amp; campaigns.
              </p>
            </div>
          </div>
          {canManage && (
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="mc-hero-btn-create"
            >
              {uploading ? (
                <>
                  <span className="spinner-border spinner-border-sm"></span>
                  <span>{uploadingLabel || `Uploading ${uploadProgress}%...`}</span>
                </>
              ) : (
                <>
                  <i className="bi bi-cloud-arrow-up-fill"></i>
                  <span>Upload Media</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* 4 Stats Cards Grid (clickable filters) */}
        <div className="mc-stats-grid">
          <div
            className="mc-stat-card"
            style={{ cursor: 'pointer', borderColor: formatFilter === 'ALL' ? '#059669' : undefined }}
            onClick={() => setFormatFilter('ALL')}
          >
            <div className="mc-stat-icon-wrap mc-stat-icon-green">
              <i className="bi bi-folder2-open"></i>
            </div>
            <div>
              <div className="mc-stat-label">All Stored Files</div>
              <div className="mc-stat-value">{stats.total}</div>
            </div>
          </div>

          <div
            className="mc-stat-card"
            style={{ cursor: 'pointer', borderColor: formatFilter === 'IMAGE' ? '#059669' : undefined }}
            onClick={() => setFormatFilter('IMAGE')}
          >
            <div className="mc-stat-icon-wrap mc-stat-icon-blue">
              <i className="bi bi-image-fill"></i>
            </div>
            <div>
              <div className="mc-stat-label">Photos (JPG / PNG)</div>
              <div className="mc-stat-value">{stats.images}</div>
            </div>
          </div>

          <div
            className="mc-stat-card"
            style={{ cursor: 'pointer', borderColor: formatFilter === 'VIDEO' ? '#059669' : undefined }}
            onClick={() => setFormatFilter('VIDEO')}
          >
            <div className="mc-stat-icon-wrap mc-stat-icon-purple">
              <i className="bi bi-play-btn-fill"></i>
            </div>
            <div>
              <div className="mc-stat-label">Videos (MP4)</div>
              <div className="mc-stat-value">{stats.videos}</div>
            </div>
          </div>

          <div
            className="mc-stat-card"
            style={{ cursor: 'pointer', borderColor: formatFilter === 'DOCUMENT' ? '#059669' : undefined }}
            onClick={() => setFormatFilter('DOCUMENT')}
          >
            <div className="mc-stat-icon-wrap" style={{ background: '#fee2e2', color: '#dc2626' }}>
              <i className="bi bi-file-earmark-pdf-fill"></i>
            </div>
            <div>
              <div className="mc-stat-label">Documents (PDF)</div>
              <div className="mc-stat-value">{stats.docs}</div>
            </div>
          </div>
        </div>

        {/* Main Card */}
        <div className="mc-card">
          <div className="mc-card-header">
            <div className="d-flex flex-wrap align-items-center gap-2">
              <h2 className="mc-card-title">Stored Files ({filteredFiles.length})</h2>
              <div className="btn-group btn-group-sm ms-2">
                {[
                  { key: 'ALL', label: 'All' },
                  { key: 'IMAGE', label: 'Photos' },
                  { key: 'VIDEO', label: 'Videos' },
                  { key: 'DOCUMENT', label: 'PDFs' }
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFormatFilter(tab.key)}
                    className={`btn btn-xs px-2 py-1 ${formatFilter === tab.key ? 'btn-success' : 'btn-outline-secondary'}`}
                    style={{ fontSize: '0.78rem' }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mc-controls">
              <div className="mc-search-box">
                <i className="bi bi-search mc-search-icon"></i>
                <input
                  type="text"
                  className="mc-search-input"
                  placeholder="Search filename..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <div className="btn-group btn-group-sm">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`btn ${viewMode === 'grid' ? 'btn-success' : 'btn-outline-secondary'}`}
                  title="Grid View"
                >
                  <i className="bi bi-grid-3x3-gap-fill"></i>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`btn ${viewMode === 'table' ? 'btn-success' : 'btn-outline-secondary'}`}
                  title="List View"
                >
                  <i className="bi bi-list-ul"></i>
                </button>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="text-center py-5">
              <div className="spinner-border text-success" role="status"></div>
              <div className="text-muted small mt-2">Loading server media files...</div>
            </div>
          ) : filteredFiles.length === 0 ? (
            <div className="text-center py-5 text-muted">
              <i className="bi bi-cloud-arrow-up fs-1 text-secondary d-block mb-2"></i>
              <h5>No Media Files Found</h5>
              <p className="small mb-3">
                Upload JPG/PNG photos (up to 5 MB), MP4 videos (up to 16 MB), or PDF documents (up to 100 MB).
              </p>
              {canManage && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mc-hero-btn-create d-inline-flex"
                >
                  <i className="bi bi-cloud-arrow-up-fill"></i>
                  <span>Upload Media</span>
                </button>
              )}
            </div>
          ) : viewMode === 'grid' ? (
            <div className="row g-3">
              {filteredFiles.map((file) => {
                const mediaUrl = resolveMediaPreviewUrl(file.url);
                return (
                  <div key={file.filename} className="col-12 col-sm-6 col-md-4 col-lg-3">
                    <div
                      className="card h-100 border shadow-xs overflow-hidden"
                      style={{ borderRadius: '14px', borderColor: '#E5EAF2' }}
                    >
                      {/* Thumbnail Preview */}
                      <div
                        className="bg-light d-flex align-items-center justify-content-center position-relative"
                        style={{ height: '165px', cursor: 'pointer', overflow: 'hidden' }}
                        onClick={() => setPreviewFile(file)}
                      >
                        {file.format === 'IMAGE' && (
                          <img
                            src={mediaUrl}
                            alt={file.filename}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        )}
                        {file.format === 'VIDEO' && (
                          <>
                            <video
                              src={mediaUrl}
                              muted
                              preload="metadata"
                              style={{ width: '100%', height: '100%', objectFit: 'cover', background: '#0f172a' }}
                            />
                            <span
                              className="position-absolute rounded-circle d-flex align-items-center justify-content-center text-white"
                              style={{
                                width: '42px',
                                height: '42px',
                                background: 'rgba(15, 23, 42, 0.72)'
                              }}
                            >
                              <i className="bi bi-play-fill fs-4 ms-1"></i>
                            </span>
                          </>
                        )}
                        {file.format === 'DOCUMENT' && (
                          <div className="text-center text-danger">
                            <i className="bi bi-file-earmark-pdf-fill" style={{ fontSize: '3rem' }}></i>
                            <div className="small fw-semibold text-muted mt-1">PDF Document</div>
                          </div>
                        )}
                        <span
                          className="position-absolute top-0 end-0 m-2 badge bg-dark bg-opacity-75"
                          style={{ fontSize: '0.68rem' }}
                        >
                          {file.format}
                        </span>
                      </div>

                      <div className="card-body p-3 d-flex flex-column justify-content-between">
                        <div className="mb-2">
                          <div className="fw-bold small text-dark text-truncate" title={file.filename}>
                            {file.filename}
                          </div>
                          <div className="text-muted" style={{ fontSize: '0.74rem' }}>
                            {formatMediaSize(file.size)} · {formatUploadedAt(file.uploadedAt)}
                          </div>
                        </div>

                        <div className="mc-actions-group justify-content-between pt-2 border-top">
                          <div className="d-flex align-items-center gap-1">
                            <button
                              type="button"
                              className="mc-action-btn-blue"
                              title="Preview"
                              onClick={() => setPreviewFile(file)}
                            >
                              <i className="bi bi-eye"></i>
                            </button>
                            <button
                              type="button"
                              className="mc-action-btn-green"
                              title={copiedName === file.filename ? 'Copied!' : 'Copy Server URL'}
                              onClick={() => handleCopyUrl(file)}
                            >
                              <i className={`bi ${copiedName === file.filename ? 'bi-check2' : 'bi-link-45deg'}`}></i>
                            </button>
                            {canManage && (
                              <button
                                type="button"
                                className="mc-action-btn-green"
                                title="Rename File"
                                onClick={() => handleOpenRename(file)}
                              >
                                <i className="bi bi-pencil"></i>
                              </button>
                            )}
                          </div>
                          {canManage && (
                            <button
                              type="button"
                              className="mc-action-btn-red"
                              title="Delete File"
                              onClick={() => handleDeleteFile(file)}
                            >
                              <i className="bi bi-trash"></i>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="table-responsive">
              <table className="mc-table">
                <thead>
                  <tr>
                    <th>Preview</th>
                    <th>Filename</th>
                    <th>Type</th>
                    <th>Size</th>
                    <th>Uploaded</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredFiles.map((file) => {
                    const mediaUrl = resolveMediaPreviewUrl(file.url);
                    return (
                      <tr key={file.filename}>
                        <td style={{ width: '76px' }}>
                          <div
                            className="rounded border bg-light d-flex align-items-center justify-content-center overflow-hidden"
                            style={{ width: '54px', height: '42px', cursor: 'pointer' }}
                            onClick={() => setPreviewFile(file)}
                          >
                            {file.format === 'IMAGE' ? (
                              <img src={mediaUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            ) : file.format === 'VIDEO' ? (
                              <i className="bi bi-play-circle-fill text-success fs-5"></i>
                            ) : (
                              <i className="bi bi-file-earmark-pdf-fill text-danger fs-5"></i>
                            )}
                          </div>
                        </td>
                        <td className="fw-semibold text-dark">{file.filename}</td>
                        <td>
                          <span className="badge bg-success-subtle text-success border border-success-subtle">
                            {file.format}
                          </span>
                        </td>
                        <td className="text-muted">{formatMediaSize(file.size)}</td>
                        <td className="mc-date-cell">{formatUploadedAt(file.uploadedAt)}</td>
                        <td>
                          <div className="mc-actions-group">
                            <button
                              type="button"
                              className="mc-action-btn-blue"
                              title="Preview"
                              onClick={() => setPreviewFile(file)}
                            >
                              <i className="bi bi-eye"></i>
                            </button>
                            <button
                              type="button"
                              className="mc-action-btn-green"
                              title={copiedName === file.filename ? 'Copied!' : 'Copy URL'}
                              onClick={() => handleCopyUrl(file)}
                            >
                              <i className={`bi ${copiedName === file.filename ? 'bi-check2' : 'bi-link-45deg'}`}></i>
                            </button>
                            {canManage && (
                              <>
                                <button
                                  type="button"
                                  className="mc-action-btn-green"
                                  title="Rename"
                                  onClick={() => handleOpenRename(file)}
                                >
                                  <i className="bi bi-pencil"></i>
                                </button>
                                <button
                                  type="button"
                                  className="mc-action-btn-red"
                                  title="Delete"
                                  onClick={() => handleDeleteFile(file)}
                                >
                                  <i className="bi bi-trash"></i>
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Preview Modal */}
      {previewFile && (
        <div className="resend-modal-backdrop" onClick={() => setPreviewFile(null)}>
          <div className="resend-modal-card" style={{ maxWidth: '720px' }} onClick={(e) => e.stopPropagation()}>
            <div className="resend-modal-header">
              <div className="d-flex align-items-center gap-3 overflow-hidden">
                <div className="resend-modal-header-icon">
                  <i className={`bi ${previewFile.format === 'IMAGE' ? 'bi-image' : previewFile.format === 'VIDEO' ? 'bi-play-btn' : 'bi-file-earmark-pdf'}`}></i>
                </div>
                <div className="overflow-hidden">
                  <h5 className="resend-modal-title text-truncate">{previewFile.filename}</h5>
                  <p className="resend-modal-sub">
                    {previewFile.format} · {formatMediaSize(previewFile.size)}
                  </p>
                </div>
              </div>
              <button type="button" className="resend-modal-close-btn" onClick={() => setPreviewFile(null)}>
                <i className="bi bi-x-lg"></i>
              </button>
            </div>
            <div className="resend-modal-body text-center">
              {previewFile.format === 'IMAGE' && (
                <img
                  src={resolveMediaPreviewUrl(previewFile.url)}
                  alt={previewFile.filename}
                  className="img-fluid rounded-3 border"
                  style={{ maxHeight: '62vh' }}
                />
              )}
              {previewFile.format === 'VIDEO' && (
                <video
                  src={resolveMediaPreviewUrl(previewFile.url)}
                  controls
                  autoPlay
                  className="w-100 rounded-3"
                  style={{ maxHeight: '62vh', background: '#000' }}
                />
              )}
              {previewFile.format === 'DOCUMENT' && (
                <div className="py-4">
                  <i className="bi bi-file-earmark-pdf-fill text-danger" style={{ fontSize: '4rem' }}></i>
                  <div className="fw-bold mt-2 mb-3">{previewFile.filename}</div>
                  <a
                    href={resolveMediaPreviewUrl(previewFile.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mc-hero-btn-create d-inline-flex"
                  >
                    <i className="bi bi-box-arrow-up-right"></i>
                    <span>Open PDF in New Tab</span>
                  </a>
                </div>
              )}

              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3 pt-3 border-top">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-success"
                  onClick={() => handleCopyUrl(previewFile)}
                >
                  <i className={`bi ${copiedName === previewFile.filename ? 'bi-check2' : 'bi-link-45deg'} me-1`}></i>
                  {copiedName === previewFile.filename ? 'Copied URL!' : 'Copy Link'}
                </button>
                <div className="d-flex gap-2">
                  {canManage && (
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-danger"
                      onClick={() => handleDeleteFile(previewFile)}
                    >
                      <i className="bi bi-trash me-1"></i>Delete
                    </button>
                  )}
                  <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setPreviewFile(null)}>
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Rename Modal */}
      {renameTarget && (
        <div className="resend-modal-backdrop" onClick={() => setRenameTarget(null)}>
          <div className="resend-modal-card" style={{ maxWidth: '460px' }} onClick={(e) => e.stopPropagation()}>
            <div className="resend-modal-header">
              <div className="d-flex align-items-center gap-3">
                <div className="resend-modal-header-icon">
                  <i className="bi bi-pencil-square"></i>
                </div>
                <div>
                  <h5 className="resend-modal-title">Rename Media File</h5>
                  <p className="resend-modal-sub">Original extension will be preserved automatically</p>
                </div>
              </div>
              <button type="button" className="resend-modal-close-btn" onClick={() => setRenameTarget(null)}>
                <i className="bi bi-x-lg"></i>
              </button>
            </div>
            <form onSubmit={handleRenameSubmit}>
              <div className="resend-modal-body">
                <label className="form-label small fw-bold">New Filename</label>
                <input
                  type="text"
                  className="form-control"
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  placeholder="Enter new filename"
                  required
                  autoFocus
                />
                <div className="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
                  <button type="button" className="btn btn-outline-secondary px-3" style={{ borderRadius: '10px' }} onClick={() => setRenameTarget(null)}>
                    Cancel
                  </button>
                  <button type="submit" disabled={renaming} className="mc-hero-btn-create">
                    {renaming ? 'Saving...' : 'Save Name'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
