import React from 'react';

/**
 * Reusable in-app confirmation modal replacing browser window.confirm alerts.
 */
export default function ConfirmActionModal({
  show,
  title = 'Confirm Action',
  message = '',
  details = [],
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  variant = 'success',
  iconClass = 'bi-send-fill',
  loading = false,
  onConfirm,
  onCancel
}) {
  if (!show) return null;

  const isDanger = variant === 'danger';
  const isWarning = variant === 'warning';
  const accentColor = isDanger ? '#ef4444' : isWarning ? '#f97316' : '#1cc861';
  const badgeBg = isDanger
    ? 'rgba(239, 68, 68, 0.12)'
    : isWarning
      ? 'rgba(249, 115, 22, 0.12)'
      : 'rgba(28, 200, 97, 0.12)';

  return (
    <div
      className="modal fade show d-block"
      tabIndex="-1"
      role="dialog"
      aria-modal="true"
      style={{ backgroundColor: 'rgba(15, 23, 42, 0.6)', zIndex: 1090 }}
      onClick={() => {
        if (!loading && onCancel) onCancel();
      }}
    >
      <div
        className="modal-dialog modal-dialog-centered"
        style={{ maxWidth: '440px' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '16px' }}>
          <div className="modal-header border-0 pt-4 px-4 pb-2">
            <div className="d-flex align-items-center gap-3">
              <div
                className="d-flex align-items-center justify-content-center flex-shrink-0"
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '12px',
                  backgroundColor: badgeBg,
                  color: accentColor,
                  fontSize: '1.15rem'
                }}
              >
                <i className={`bi ${iconClass}`}></i>
              </div>
              <h5 className="modal-title fw-bold text-dark mb-0" style={{ fontSize: '1.05rem' }}>
                {title}
              </h5>
            </div>
            <button
              type="button"
              className="btn-close"
              disabled={loading}
              onClick={onCancel}
              aria-label="Close"
            />
          </div>

          <div className="modal-body px-4 py-2">
            <p className="text-secondary small mb-3" style={{ lineHeight: 1.55 }}>
              {message}
            </p>

            {Array.isArray(details) && details.length > 0 && (
              <div
                className="border rounded-3 p-3 mb-2 small"
                style={{ backgroundColor: '#f8fafc', borderColor: '#e2e8f0' }}
              >
                {details.map((item, idx) => (
                  <div
                    key={idx}
                    className={`d-flex justify-content-between gap-2 ${
                      idx < details.length - 1 ? 'mb-2' : ''
                    }`}
                  >
                    <span className="text-muted">{item.label}:</span>
                    <span className="fw-semibold text-dark text-end">{item.value}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="modal-footer border-0 px-4 pb-4 pt-2 d-flex justify-content-end gap-2">
            <button
              type="button"
              className="btn btn-outline-secondary px-3"
              style={{ borderRadius: '8px', fontSize: '0.88rem' }}
              disabled={loading}
              onClick={onCancel}
            >
              {cancelText}
            </button>
            <button
              type="button"
              className="btn text-white fw-semibold px-4 d-inline-flex align-items-center gap-2"
              style={{
                backgroundColor: accentColor,
                borderColor: accentColor,
                borderRadius: '8px',
                fontSize: '0.88rem',
                boxShadow: isDanger
                  ? '0 4px 10px rgba(239, 68, 68, 0.25)'
                  : isWarning
                    ? '0 4px 10px rgba(249, 115, 22, 0.25)'
                    : '0 4px 10px rgba(28, 200, 97, 0.25)'
              }}
              disabled={loading}
              onClick={onConfirm}
            >
              {loading ? (
                <>
                  <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true" />
                  <span>Processing...</span>
                </>
              ) : (
                <>
                  <i className={`bi ${iconClass}`}></i>
                  <span>{confirmText}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
