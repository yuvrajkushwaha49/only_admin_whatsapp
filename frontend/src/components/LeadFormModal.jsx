import React, { useEffect, useState } from 'react';
import { INDIA_STATES_DISTRICTS, INDIA_STATE_NAMES, LEAD_SOURCE_OPTIONS } from '../data/indiaStatesDistricts';

function stripIndiaPrefix(phone) {
  const raw = String(phone || '').trim();
  if (raw.startsWith('+91') && raw.length === 13) return raw.slice(3);
  return raw;
}

/**
 * Add / Edit Lead modal matching the Lead Manager specification.
 */
export default function LeadFormModal({
  isOpen,
  mode = 'create',
  initialLead = null,
  agents = [],
  saving = false,
  error = '',
  onClose,
  onSubmit
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [state, setState] = useState('');
  const [district, setDistrict] = useState('');
  const [source, setSource] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [dlNumber, setDlNumber] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setLocalError('');
    if (mode === 'edit' && initialLead) {
      setName(initialLead.name || '');
      setPhone(stripIndiaPrefix(initialLead.phone || ''));
      setEmail(initialLead.email || '');
      setState(initialLead.state || '');
      setDistrict(initialLead.district || '');
      setSource(initialLead.source || '');
      setCompanyName(initialLead.company_name || '');
      setDlNumber(initialLead.dl_number || '');
      setGstNumber(initialLead.gst_number || '');
      setAssignedTo(initialLead.assigned_to ? String(initialLead.assigned_to) : '');
    } else {
      setName('');
      setPhone('');
      setEmail('');
      setState('');
      setDistrict('');
      setSource('');
      setCompanyName('');
      setDlNumber('');
      setGstNumber('');
      setAssignedTo('');
    }
  }, [isOpen, mode, initialLead]);

  if (!isOpen) return null;

  const districts = state ? INDIA_STATES_DISTRICTS[state] || [] : [];

  const handleSubmit = (e) => {
    e.preventDefault();
    setLocalError('');

    if (!name.trim()) {
      setLocalError('Name is required.');
      return;
    }
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15) {
      setLocalError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!state) {
      setLocalError('Please select a state.');
      return;
    }
    if (!district) {
      setLocalError('Please select a district.');
      return;
    }
    if (!source) {
      setLocalError('Please select a lead source.');
      return;
    }

    onSubmit({
      name: name.trim(),
      phone: phone.trim(),
      email: email.trim() || null,
      state,
      district,
      source,
      company_name: companyName.trim() || null,
      dl_number: dlNumber.trim() || null,
      gst_number: gstNumber.trim().toUpperCase() || null,
      assigned_to: assignedTo ? Number(assignedTo) : null
    });
  };

  return (
    <div
      className="modal show d-block"
      tabIndex="-1"
      style={{ backgroundColor: 'rgba(15, 23, 42, 0.5)', zIndex: 1065 }}
    >
      <div className="modal-dialog modal-dialog-centered modal-lg" style={{ maxWidth: '580px' }}>
        <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '18px', overflow: 'hidden' }}>
          <div className="modal-header bg-white border-0 px-4 pt-4 pb-2 d-flex align-items-center justify-content-between">
            <h5 className="modal-title fw-bold text-dark mb-0">
              {mode === 'edit' ? 'Edit Lead' : 'Add Lead'}
            </h5>
            <button
              type="button"
              onClick={onClose}
              className="btn btn-sm rounded-circle d-flex align-items-center justify-content-center"
              style={{
                width: '32px',
                height: '32px',
                border: '1.5px solid #22c55e',
                color: '#16a34a',
                background: '#fff'
              }}
              aria-label="Close"
            >
              <i className="bi bi-x-lg" style={{ fontSize: '0.8rem' }}></i>
            </button>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="modal-body px-4 pt-2 pb-4">
              {(localError || error) && (
                <div className="alert alert-danger py-2 px-3 small mb-3 rounded-3">
                  <i className="bi bi-exclamation-triangle-fill me-2"></i>
                  {localError || error}
                </div>
              )}

              <div className="row g-3">
                <div className="col-12 col-sm-6">
                  <label className="form-label small fw-semibold text-dark mb-1">
                    Name <span className="text-danger">*</span>
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Customer / Lead name"
                    required
                    autoFocus
                  />
                </div>

                <div className="col-12 col-sm-6">
                  <label className="form-label small fw-semibold text-dark mb-1">
                    Phone <span className="text-danger">*</span>
                  </label>
                  <input
                    type="tel"
                    className="form-control"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="10-digit mobile"
                    required
                  />
                </div>

                <div className="col-12">
                  <label className="form-label small fw-semibold text-dark mb-1">
                    Email (optional)
                  </label>
                  <input
                    type="email"
                    className="form-control"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="customer@example.com"
                  />
                </div>

                <div className="col-12 col-sm-6">
                  <label className="form-label small fw-semibold text-dark mb-1">
                    State <span className="text-danger">*</span>
                  </label>
                  <select
                    className="form-select"
                    value={state}
                    onChange={(e) => {
                      setState(e.target.value);
                      setDistrict('');
                    }}
                    required
                  >
                    <option value="">Select state</option>
                    {INDIA_STATE_NAMES.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>

                <div className="col-12 col-sm-6">
                  <label className="form-label small fw-semibold text-dark mb-1">
                    District <span className="text-danger">*</span>
                  </label>
                  <select
                    className="form-select"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    disabled={!state}
                    required
                  >
                    <option value="">{state ? 'Select district' : 'Select a state first'}</option>
                    {districts.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>

                <div className="col-12 col-sm-6">
                  <label className="form-label small fw-semibold text-dark mb-1">
                    Lead Source <span className="text-danger">*</span>
                  </label>
                  <select
                    className="form-select"
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                    required
                  >
                    <option value="">Select source</option>
                    {LEAD_SOURCE_OPTIONS.map((src) => (
                      <option key={src} value={src}>{src}</option>
                    ))}
                  </select>
                </div>

                <div className="col-12 mt-4 mb-0">
                  <div className="small text-muted fw-medium">Business details (optional)</div>
                </div>

                <div className="col-12">
                  <label className="form-label small fw-semibold text-dark mb-1">
                    Company Name
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="e.g. DRT Pharma Distributors"
                  />
                </div>

                <div className="col-12 col-sm-6">
                  <label className="form-label small fw-semibold text-dark mb-1">
                    DL Number
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    value={dlNumber}
                    onChange={(e) => setDlNumber(e.target.value)}
                    placeholder="Drug licence number"
                  />
                </div>

                <div className="col-12 col-sm-6">
                  <label className="form-label small fw-semibold text-dark mb-1">
                    GST Number
                  </label>
                  <input
                    type="text"
                    className="form-control text-uppercase"
                    maxLength={15}
                    value={gstNumber}
                    onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                    placeholder="15 characters, e.g. 27AAPFU0939F1ZV"
                  />
                </div>

                <div className="col-12 col-sm-6">
                  <label className="form-label small fw-semibold text-dark mb-1">
                    Assign To
                  </label>
                  <select
                    className="form-select"
                    value={assignedTo}
                    onChange={(e) => setAssignedTo(e.target.value)}
                  >
                    <option value="">Unassigned</option>
                    {agents.map((ag) => (
                      <option key={ag.id} value={ag.id}>
                        {ag.name || ag.email}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="d-flex justify-content-end align-items-center gap-3 mt-4 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="btn btn-link text-decoration-none fw-semibold"
                  style={{ color: '#16a34a' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn fw-semibold text-white d-inline-flex align-items-center gap-2 px-4 py-2"
                  style={{ backgroundColor: '#22c55e', borderRadius: '10px', border: 'none' }}
                >
                  {saving ? (
                    <>
                      <span className="spinner-border spinner-border-sm"></span>
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <i className="bi bi-check-lg"></i>
                      <span>{mode === 'edit' ? 'Save Changes' : 'Add Lead'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
