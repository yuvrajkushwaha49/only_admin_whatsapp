import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import '../styles/dashboard.css';

function formatSyncedAt(val) {
  if (!val) return null;
  const d = new Date(val);
  if (isNaN(d.getTime())) return null;
  const day = d.getDate();
  const month = d.toLocaleDateString('en-US', { month: 'short' });
  const year = d.getFullYear();
  const time = d
    .toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
    .toUpperCase();
  return `${day} ${month}, ${year}, ${time}`;
}

export default function WhatsAppBusinessProfile() {
  const [accounts, setAccounts] = useState([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [profileData, setProfileData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [uploadingPic, setUploadingPic] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [imgError, setImgError] = useState(false);
  const [useLocalImgFallback, setUseLocalImgFallback] = useState(false);

  const fileInputRef = useRef(null);

  const loadAccountsAndProfile = useCallback(async (preferredAccountId = '') => {
    try {
      setLoading(true);
      const accRes = await api.get('/whatsapp/accounts');
      const accList = accRes.data?.success ? (accRes.data.data || []) : [];
      setAccounts(accList);

      let targetId = preferredAccountId || selectedAccountId;
      if (!targetId && accList.length > 0) {
        const primary = accList.find((a) => a.is_primary) || accList[0];
        targetId = String(primary.id);
        setSelectedAccountId(targetId);
      }

      const query = targetId ? `?accountId=${encodeURIComponent(targetId)}` : '';
      const profRes = await api.get(`/whatsapp/profile${query}`);
      if (profRes.data?.success) {
        setProfileData(profRes.data.data);
        setImgError(false);
        setUseLocalImgFallback(false);
      }
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || err.response?.data?.error?.message || 'Failed to load WhatsApp Business Profile.'
      });
    } finally {
      setLoading(false);
    }
  }, [selectedAccountId]);

  useEffect(() => {
    loadAccountsAndProfile();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAccountChange = async (e) => {
    const nextId = e.target.value;
    setSelectedAccountId(nextId);
    setFeedback({ type: '', text: '' });
    await loadAccountsAndProfile(nextId);
  };

  const handleSyncProfile = async () => {
    try {
      setSyncing(true);
      setFeedback({ type: '', text: '' });
      const res = await api.post('/whatsapp/profile/sync', {
        accountId: selectedAccountId || undefined
      });
      if (res.data?.success) {
        setProfileData(res.data.data);
        setImgError(false);
        setUseLocalImgFallback(false);
        setFeedback({
          type: 'success',
          text: res.data.message || 'WhatsApp Business Profile synced with Meta.'
        });
      }
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || err.response?.data?.error?.message || 'Failed to sync WhatsApp Business Profile from Meta.'
      });
    } finally {
      setSyncing(false);
    }
  };

  const handlePictureClick = () => {
    if (uploadingPic) return;
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validTypes = ['image/jpeg', 'image/jpg', 'image/png'];
    if (!validTypes.includes(file.type.toLowerCase()) && !/\.(jpe?g|png)$/i.test(file.name)) {
      setFeedback({ type: 'warning', text: 'Please select a valid JPG or PNG square image.' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFeedback({ type: 'warning', text: 'Profile picture must be 5 MB or smaller.' });
      return;
    }

    try {
      setUploadingPic(true);
      setFeedback({ type: '', text: '' });

      const formData = new FormData();
      formData.append('file', file);
      if (selectedAccountId) {
        formData.append('accountId', selectedAccountId);
      }

      const res = await api.post('/whatsapp/profile/picture', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      if (res.data?.success) {
        setProfileData(res.data.data);
        setImgError(false);
        setUseLocalImgFallback(false);
        setFeedback({
          type: 'success',
          text: res.data.message || 'Profile picture updated and confirmed with Meta.'
        });
      }
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err.response?.data?.message || err.response?.data?.error?.message || 'Failed to update profile picture on WhatsApp.'
      });
    } finally {
      setUploadingPic(false);
    }
  };

  const profile = profileData?.profile || null;
  const hasAccount = Boolean(profileData?.hasAccount);
  const formattedSyncTime = formatSyncedAt(profileData?.lastSyncedAt);

  const activePictureUrl = useLocalImgFallback
    ? profile?.localProfilePictureUrl
    : (profile?.profilePictureUrl || profile?.localProfilePictureUrl);

  const isConnected = (profile?.connectionStatus || '').toLowerCase() === 'connected';
  const websiteText = profile?.websites?.length > 0 ? profile.websites.join(', ') : null;

  return (
    <div className="wa-conn-viewport">
      {/* Top Header Card */}
      <div className="wa-profile-header-card mb-4">
        <div>
          <h1 className="wa-profile-page-title">WhatsApp Business Profile</h1>
          <div className="wa-profile-sync-meta">
            {formattedSyncTime ? `Last synced ${formattedSyncTime}` : 'Not synced yet'}
          </div>
        </div>

        <div className="d-flex flex-wrap align-items-center gap-2">
          {accounts.length > 1 && (
            <select
              className="form-select form-select-sm"
              style={{ width: 'auto', minWidth: '210px', borderRadius: '8px' }}
              value={selectedAccountId}
              onChange={handleAccountChange}
              aria-label="Select WhatsApp Number"
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.phone_number} — {acc.display_name || 'WhatsApp'}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            className="wa-profile-sync-btn"
            onClick={handleSyncProfile}
            disabled={syncing || loading || !hasAccount}
          >
            <i className={`bi bi-arrow-clockwise ${syncing ? 'wa-spin' : ''}`}></i>
            <span>{syncing ? 'Syncing...' : 'Sync with WhatsApp'}</span>
          </button>
        </div>
      </div>

      {feedback.text && (
        <div className={`alert alert-${feedback.type} alert-dismissible fade show shadow-sm mb-3`} role="alert">
          <div className="d-flex align-items-center gap-2 small">
            <i className={`bi ${feedback.type === 'success' ? 'bi-check-circle-fill text-success' : 'bi-exclamation-triangle-fill'} fs-5`}></i>
            <span>{feedback.text}</span>
          </div>
          <button type="button" className="btn-close" onClick={() => setFeedback({ type: '', text: '' })}></button>
        </div>
      )}

      {profileData?.syncWarning && (
        <div className="alert alert-warning alert-dismissible fade show shadow-sm mb-3 small" role="alert">
          <i className="bi bi-exclamation-circle me-2"></i>
          Could not refresh live profile from Meta: {profileData.syncWarning}
        </div>
      )}

      <div className="row g-4 align-items-start">
        {/* Left Main Content */}
        <div className="col-12 col-lg-8">
          {loading ? (
            <div className="wa-profile-card text-center py-5 text-muted">
              <div className="spinner-border text-success mb-2" role="status"></div>
              <div className="small">Loading WhatsApp Business Profile...</div>
            </div>
          ) : !hasAccount ? (
            <div className="wa-profile-card text-center py-5">
              <i className="bi bi-whatsapp fs-1 text-success opacity-75 d-block mb-2"></i>
              <h5 className="fw-bold text-dark mb-1">No Connected WhatsApp Number</h5>
              <p className="text-muted small mb-3">
                Connect your WhatsApp Business Account first to view and manage its Business Profile.
              </p>
              <Link
                to="/connect"
                className="btn btn-sm text-white fw-semibold px-3 py-2"
                style={{ background: '#1cc861', borderColor: '#1cc861', borderRadius: '8px' }}
              >
                Connect WhatsApp Account
              </Link>
            </div>
          ) : (
            <>
              {/* Profile Picture Card */}
              <div className="wa-profile-card mb-4">
                <h2 className="wa-profile-section-title mb-3">Profile Picture</h2>

                <div className="d-flex align-items-center gap-4 flex-wrap">
                  <div className="wa-profile-avatar-circle">
                    {activePictureUrl && !imgError ? (
                      <img
                        src={activePictureUrl}
                        alt="WhatsApp Business Profile"
                        onError={() => {
                          if (!useLocalImgFallback && profile?.localProfilePictureUrl && activePictureUrl !== profile.localProfilePictureUrl) {
                            setUseLocalImgFallback(true);
                          } else {
                            setImgError(true);
                          }
                        }}
                      />
                    ) : (
                      <div className="wa-profile-avatar-placeholder">
                        <i className="bi bi-shop"></i>
                      </div>
                    )}
                  </div>

                  <div>
                    <p className="wa-profile-pic-desc">
                      This is the picture WhatsApp shows your customers.<br />
                      Use a clear, square image of your business logo.
                    </p>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/jpg"
                      className="d-none"
                      onChange={handleFileChange}
                    />

                    <button
                      type="button"
                      className="wa-profile-change-btn"
                      onClick={handlePictureClick}
                      disabled={uploadingPic}
                    >
                      {uploadingPic ? (
                        <>
                          <span className="spinner-border spinner-border-sm"></span>
                          <span>Uploading to Meta...</span>
                        </>
                      ) : (
                        <>
                          <i className="bi bi-upload"></i>
                          <span>Change Picture</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Business Information Card */}
              <div className="wa-profile-card">
                <div className="d-flex align-items-center justify-content-between gap-2 mb-4">
                  <h2 className="wa-profile-section-title mb-0">Business Information</h2>
                  <span className={`wa-conn-badge ${isConnected ? 'configured' : 'pending'}`}>
                    {isConnected ? 'Connected' : (profile?.connectionStatus || 'Disconnected')}
                  </span>
                </div>

                <div className="wa-profile-info-grid">
                  <div className="wa-profile-field">
                    <div className="wa-profile-field-label">Business Name</div>
                    <div className={`wa-profile-field-value ${!profile?.businessName ? 'is-empty' : ''}`}>
                      {profile?.businessName || 'Not set'}
                    </div>
                    <div className="wa-profile-field-note">
                      Managed by Meta &mdash; changed in Business Manager.
                    </div>
                  </div>

                  <div className="wa-profile-field">
                    <div className="wa-profile-field-label">Phone Number</div>
                    <div className={`wa-profile-field-value ${!profile?.phoneNumber ? 'is-empty' : ''}`}>
                      {profile?.phoneNumber || 'Not set'}
                    </div>
                    <div className="wa-profile-field-note">
                      Managed by Meta &mdash; changed in Business Manager.
                    </div>
                  </div>

                  <div className="wa-profile-field">
                    <div className="wa-profile-field-label">About</div>
                    <div className={`wa-profile-field-value ${!profile?.about ? 'is-empty' : ''}`}>
                      {profile?.about || 'Not set'}
                    </div>
                  </div>

                  <div className="wa-profile-field">
                    <div className="wa-profile-field-label">Category</div>
                    <div className="wa-profile-field-value">
                      {profile?.vertical || 'OTHER'}
                    </div>
                  </div>

                  <div className="wa-profile-field">
                    <div className="wa-profile-field-label">Description</div>
                    <div className={`wa-profile-field-value ${!profile?.description ? 'is-empty' : ''}`}>
                      {profile?.description || 'Not set'}
                    </div>
                  </div>

                  <div className="wa-profile-field">
                    <div className="wa-profile-field-label">Email</div>
                    <div className={`wa-profile-field-value ${!profile?.email ? 'is-empty' : ''}`}>
                      {profile?.email || 'Not set'}
                    </div>
                  </div>

                  <div className="wa-profile-field">
                    <div className="wa-profile-field-label">Address</div>
                    <div className={`wa-profile-field-value ${!profile?.address ? 'is-empty' : ''}`}>
                      {profile?.address || 'Not set'}
                    </div>
                  </div>

                  <div className="wa-profile-field">
                    <div className="wa-profile-field-label">Website</div>
                    <div className={`wa-profile-field-value ${!websiteText ? 'is-empty' : ''}`}>
                      {profile?.websites?.length > 0 ? (
                        <div className="d-flex flex-column gap-1">
                          {profile.websites.map((url, idx) => (
                            <a
                              key={idx}
                              href={/^https?:\/\//i.test(url) ? url : `https://${url}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-decoration-none text-success fw-medium text-break"
                            >
                              {url}
                            </a>
                          ))}
                        </div>
                      ) : (
                        'Not set'
                      )}
                    </div>
                  </div>
                </div>

                <div className="wa-profile-info-banner">
                  <i className="bi bi-info-circle"></i>
                  <span>These details are edited in Meta Business Manager. Profile picture changes can be made here.</span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Right Column: About your WhatsApp profile Guide */}
        <div className="col-12 col-lg-4">
          <div className="wa-conn-guide-card">
            <div className="wa-conn-guide-header">
              <i className="bi bi-info-circle text-success"></i>
              <h2 className="wa-conn-guide-title">About your WhatsApp profile</h2>
            </div>

            <p className="wa-conn-guide-text">
              This is the identity your customers see when they receive a message from you &mdash; the picture, the name and the business details WhatsApp shows on your profile card.
            </p>

            <div className="wa-conn-guide-section">
              <h3>The picture is yours</h3>
              <p>
                Upload your own business logo. Your platform never replaces a customer profile picture with its own branding.
              </p>
            </div>

            <div className="wa-conn-guide-section">
              <h3>Square works best</h3>
              <p>
                WhatsApp crops the picture into a circle. A square logo with some padding around it survives that crop cleanly.
              </p>
            </div>

            <div className="wa-conn-guide-section">
              <h3>Name and number are fixed</h3>
              <p>
                Your business name is approved by Meta and changed in Business Manager, not here. The same goes for the phone number.
              </p>
            </div>

            <div className="wa-conn-guide-section">
              <h3>Updates take a moment</h3>
              <p>
                The new picture is sent to Meta and can take a few seconds to appear. We read the profile back afterwards to confirm it took.
              </p>
            </div>

            <div className="wa-conn-callout">
              Changing the picture affects what every one of your customers sees in WhatsApp &mdash; it is not limited to new conversations.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
