import React, { useEffect, useRef, useState } from 'react';
import api from '../services/api';

const FORMAT_RULES = {
  IMAGE: {
    label: 'Image',
    accept: '.jpg,.jpeg,.png',
    extensions: ['jpg', 'jpeg', 'png'],
    maxMB: 5,
    hint: 'Supported: .jpg, .jpeg, .png (Max 5 MB)'
  },
  VIDEO: {
    label: 'Video',
    accept: '.mp4',
    extensions: ['mp4'],
    maxMB: 16,
    hint: 'Supported: .mp4 (Max 16 MB for WhatsApp delivery)'
  },
  DOCUMENT: {
    label: 'Document',
    accept: '.pdf',
    extensions: ['pdf'],
    maxMB: 100,
    hint: 'Supported: .pdf (Max 100 MB)'
  }
};

function formatBytes(bytes) {
  if (!bytes || isNaN(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getPreviewUrl(url) {
  if (!url || typeof url !== 'string') return '';
  if (url.startsWith('/uploads/')) return `/api${url}`;
  return url;
}

/**
 * Reusable media uploader & server-library picker for template headers
 * (`IMAGE`, `VIDEO`, `DOCUMENT`) at send time.
 */
export default function TemplateMediaSelector({
  format = 'IMAGE',
  value = '',
  onChange,
  onUploadingChange,
  compact = false
}) {
  const cleanFormat = FORMAT_RULES[String(format || '').toUpperCase()]
    ? String(format).toUpperCase()
    : 'IMAGE';
  const rules = FORMAT_RULES[cleanFormat];

  const [mode, setMode] = useState('upload'); // 'upload' | 'library' | 'url'
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [selectedName, setSelectedName] = useState('');
  const [serverFiles, setServerFiles] = useState([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const fileInputRef = useRef(null);

  const setUploadState = (state) => {
    setUploading(state);
    if (onUploadingChange) onUploadingChange(state);
  };

  const fetchServerFiles = async () => {
    try {
      setLoadingLibrary(true);
      const res = await api.get('/whatsapp/templates/media', {
        params: { format: cleanFormat }
      });
      if (res.data?.success && Array.isArray(res.data.data)) {
        setServerFiles(res.data.data);
      }
    } catch (_) {
      setServerFiles([]);
    } finally {
      setLoadingLibrary(false);
    }
  };

  useEffect(() => {
    fetchServerFiles();
  }, [cleanFormat]);

  const handleFilePick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');

    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const sizeMB = file.size / (1024 * 1024);

    if (!rules.extensions.includes(ext)) {
      setError(`Invalid file format. ${rules.hint}`);
      return;
    }
    if (sizeMB > rules.maxMB) {
      setError(`${rules.label} size (${sizeMB.toFixed(1)} MB) exceeds ${rules.maxMB} MB limit.`);
      return;
    }

    try {
      setUploadState(true);
      setProgress(0);
      setSelectedName(file.name);

      const CHUNK_SIZE = 800 * 1024;
      const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE));
      const uploadId = `up_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      let finalUrl = '';

      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        const start = chunkIndex * CHUNK_SIZE;
        const end = Math.min(start + CHUNK_SIZE, file.size);
        const formData = new FormData();
        formData.append('uploadId', uploadId);
        formData.append('chunkIndex', String(chunkIndex));
        formData.append('totalChunks', String(totalChunks));
        formData.append('originalName', file.name);
        formData.append('file', file.slice(start, end), `chunk_${chunkIndex}`);

        const res = await api.post('/whatsapp/templates/upload-chunk', formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });

        setProgress(Math.round(((chunkIndex + 1) / totalChunks) * 100));
        if (res.data?.completed && res.data.data?.url) {
          finalUrl = res.data.data.url;
        }
      }

      if (!finalUrl) {
        throw new Error('Upload finished without receiving stored server URL.');
      }

      onChange(finalUrl);
      fetchServerFiles();
    } catch (err) {
      const msg = err.response?.data?.error?.message || err.response?.data?.message || err.message || 'Upload failed.';
      setError(msg);
    } finally {
      setUploadState(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleClear = () => {
    setError('');
    setSelectedName('');
    setProgress(0);
    onChange('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const previewUrl = getPreviewUrl(value);
  const displayName = selectedName || (value ? decodeURIComponent(value.split('/').pop().split('?')[0]) : '');

  return (
    <div className={`border rounded-3 bg-light-subtle ${compact ? 'p-2' : 'p-3'}`}>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
        <span className="small fw-bold text-dark d-flex align-items-center gap-1">
          <i className={`bi ${cleanFormat === 'IMAGE' ? 'bi-image' : cleanFormat === 'VIDEO' ? 'bi-play-circle' : 'bi-file-earmark-pdf'} text-success`}></i>
          <span>Header {rules.label} (Stored on Server)</span>
        </span>
        <div className="btn-group btn-group-sm">
          <button
            type="button"
            className={`btn btn-xs py-1 px-2 ${mode === 'upload' ? 'btn-success' : 'btn-outline-secondary'}`}
            style={{ fontSize: '0.73rem' }}
            onClick={() => setMode('upload')}
          >
            <i className="bi bi-cloud-arrow-up me-1"></i>Upload
          </button>
          <button
            type="button"
            className={`btn btn-xs py-1 px-2 ${mode === 'library' ? 'btn-success' : 'btn-outline-secondary'}`}
            style={{ fontSize: '0.73rem' }}
            onClick={() => {
              setMode('library');
              fetchServerFiles();
            }}
          >
            <i className="bi bi-folder2-open me-1"></i>Server ({serverFiles.length})
          </button>
          <button
            type="button"
            className={`btn btn-xs py-1 px-2 ${mode === 'url' ? 'btn-success' : 'btn-outline-secondary'}`}
            style={{ fontSize: '0.73rem' }}
            onClick={() => setMode('url')}
          >
            <i className="bi bi-link-45deg me-1"></i>URL
          </button>
        </div>
      </div>

      {error && (
        <div className="alert alert-danger py-1 px-2 small mb-2">
          <i className="bi bi-exclamation-triangle-fill me-1"></i>{error}
        </div>
      )}

      {mode === 'upload' && (
        <div>
          <input
            ref={fileInputRef}
            type="file"
            className="d-none"
            accept={rules.accept}
            onChange={handleFilePick}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="btn btn-outline-success btn-sm w-100 d-flex align-items-center justify-content-center gap-2 py-2 bg-white"
            style={{ borderStyle: 'dashed' }}
          >
            {uploading ? (
              <>
                <span className="spinner-border spinner-border-sm"></span>
                <span>Uploading to Server ({progress}%)...</span>
              </>
            ) : (
              <>
                <i className="bi bi-upload"></i>
                <span>{value ? `Replace ${rules.label} from Computer` : `Upload ${rules.label} to Server`}</span>
              </>
            )}
          </button>
          <div className="text-muted mt-1" style={{ fontSize: '0.7rem' }}>
            {rules.hint} — saved on server &amp; attached when sending.
          </div>
        </div>
      )}

      {mode === 'library' && (
        <div style={{ maxHeight: '165px', overflowY: 'auto' }} className="border rounded bg-white p-2">
          {loadingLibrary ? (
            <div className="text-center py-3 small text-muted">Loading server files...</div>
          ) : serverFiles.length === 0 ? (
            <div className="text-center py-3 small text-muted">
              No {rules.label.toLowerCase()} files stored on server yet. Upload one from the Upload tab.
            </div>
          ) : (
            <div className="d-flex flex-column gap-1">
              {serverFiles.map((file) => {
                const isSelected = value === file.url || value.endsWith(`/${encodeURIComponent(file.filename)}`);
                return (
                  <button
                    key={file.filename}
                    type="button"
                    onClick={() => {
                      setSelectedName(file.filename);
                      onChange(file.url);
                    }}
                    className={`btn btn-sm text-start d-flex align-items-center justify-content-between gap-2 ${
                      isSelected ? 'btn-success-subtle border border-success text-dark' : 'btn-light border'
                    }`}
                  >
                    <span className="text-truncate small" style={{ maxWidth: '210px' }}>
                      <i className={`bi ${cleanFormat === 'IMAGE' ? 'bi-image' : cleanFormat === 'VIDEO' ? 'bi-film' : 'bi-file-earmark-pdf'} me-1`}></i>
                      {file.filename}
                    </span>
                    <span className="text-muted flex-shrink-0" style={{ fontSize: '0.7rem' }}>
                      {formatBytes(file.size)} {isSelected ? '✓' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {mode === 'url' && (
        <div>
          <input
            type="url"
            className="form-control form-control-sm font-monospace"
            placeholder={cleanFormat === 'VIDEO' ? 'https://.../video.mp4' : cleanFormat === 'DOCUMENT' ? 'https://.../file.pdf' : 'https://.../image.jpg'}
            value={value}
            onChange={(e) => {
              setSelectedName('');
              onChange(e.target.value);
            }}
          />
          <div className="text-muted mt-1" style={{ fontSize: '0.7rem' }}>
            Or paste a direct public HTTPS link.
          </div>
        </div>
      )}

      {previewUrl && (
        <div className="mt-2 p-2 bg-white border rounded-2 d-flex align-items-center justify-content-between gap-2">
          <div className="d-flex align-items-center gap-2 overflow-hidden">
            {cleanFormat === 'IMAGE' && (
              <img
                src={previewUrl}
                alt="Selected header"
                style={{ width: '44px', height: '44px', objectFit: 'cover', borderRadius: '6px' }}
              />
            )}
            {cleanFormat === 'VIDEO' && (
              <video
                src={previewUrl}
                muted
                style={{ width: '56px', height: '44px', objectFit: 'cover', borderRadius: '6px', background: '#000' }}
              />
            )}
            {cleanFormat === 'DOCUMENT' && (
              <div className="p-2 bg-danger-subtle text-danger rounded">
                <i className="bi bi-file-earmark-pdf-fill"></i>
              </div>
            )}
            <div className="overflow-hidden">
              <div className="small fw-semibold text-truncate text-dark">{displayName || 'Selected Media'}</div>
              <div className="text-success" style={{ fontSize: '0.7rem' }}>
                ✓ Ready to send with template
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-outline-danger py-0 px-2"
            onClick={handleClear}
            title="Remove selected media"
          >
            <i className="bi bi-x-lg"></i>
          </button>
        </div>
      )}
    </div>
  );
}
