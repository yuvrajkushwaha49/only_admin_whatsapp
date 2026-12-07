import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';
import { initSocket } from '../services/socket';
import {
  getCurrentDevicePushState,
  syncBrowserPushSubscription,
  disableBrowserPush,
  sendTestWebPush
} from '../services/pushNotifications';
import iconImg from '../assets/icon.png';
import '../styles/newNavbar.css';

export default function Navbar({ onToggleSidebar, sidebarOpen }) {
  const { user, business, logout } = useAuth();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState([]);
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [liveToast, setLiveToast] = useState(null);
  const [pushState, setPushState] = useState({
    supported: false,
    permission: 'default',
    subscribed: false
  });
  const [pushBusy, setPushBusy] = useState(false);
  const [pushFeedback, setPushFeedback] = useState('');
  const [pushPromptDismissed, setPushPromptDismissed] = useState(() => {
    try {
      return localStorage.getItem('cf_push_prompt_dismissed') === '1';
    } catch (_) {
      return false;
    }
  });

  const notifRef = useRef(null);
  const profileRef = useRef(null);
  const userRef = useRef(user);
  const toastTimerRef = useRef(null);
  const audioCtxRef = useRef(null);
  const audioUnlockedRef = useRef(false);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return undefined;

    const unlockAudio = () => {
      audioUnlockedRef.current = true;
      try {
        if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
          audioCtxRef.current = new AudioCtx();
        }
        if (audioCtxRef.current.state === 'suspended') {
          audioCtxRef.current.resume().catch(() => {});
        }
      } catch (_) {}
      window.removeEventListener('pointerdown', unlockAudio, true);
      window.removeEventListener('keydown', unlockAudio, true);
      window.removeEventListener('touchstart', unlockAudio, true);
    };

    window.addEventListener('pointerdown', unlockAudio, { capture: true, passive: true });
    window.addEventListener('keydown', unlockAudio, { capture: true, passive: true });
    window.addEventListener('touchstart', unlockAudio, { capture: true, passive: true });

    return () => {
      window.removeEventListener('pointerdown', unlockAudio, true);
      window.removeEventListener('keydown', unlockAudio, true);
      window.removeEventListener('touchstart', unlockAudio, true);
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  const playNotificationSound = useCallback(async () => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      const hasGesture = audioUnlockedRef.current || Boolean(navigator.userActivation?.hasBeenActive);
      if (!hasGesture) return;

      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (ctx.state !== 'running') return;

      const now = ctx.currentTime;
      const playTone = (freq, startOffset, duration) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(0.0001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(0.08, now + startOffset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + duration + 0.02);
      };
      playTone(880, 0, 0.14);
      playTone(1174.66, 0.12, 0.18);
    } catch (_) {}
  }, []);

  const fetchNotifications = useCallback(async (silent = true) => {
    try {
      if (!silent) setLoadingNotifs(true);
      const res = await api.get('/notifications');
      if (res.data?.success && res.data?.data) {
        const list = Array.isArray(res.data.data.notifications) ? res.data.data.notifications : [];
        const count =
          typeof res.data.data.unreadCount === 'number'
            ? res.data.data.unreadCount
            : list.filter((n) => !n.is_read).length;
        setNotifications(list);
        setUnreadNotifs(count);
      }
    } catch (_) {
      // ignore transient errors
    } finally {
      if (!silent) setLoadingNotifs(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications(true);
    const interval = setInterval(() => fetchNotifications(true), 30000);

    const socket = initSocket();
    const handleRefresh = () => fetchNotifications(true);
    const handleIncomingNotification = (notif) => {
      if (!notif) {
        fetchNotifications(true);
        return;
      }
      const currentUserId = userRef.current?.id;
      if (notif.user_id && currentUserId && Number(notif.user_id) !== Number(currentUserId)) {
        return;
      }

      setNotifications((prev) => {
        const exists = prev.some((item) => Number(item.id) === Number(notif.id));
        if (exists) return prev;
        return [notif, ...prev].slice(0, 50);
      });
      setUnreadNotifs((c) => c + 1);
      setLiveToast(notif);
      playNotificationSound();

      // Foreground/minimized fallback using matching tag so Chrome deduplicates with Web Push
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted' &&
        (document.hidden || !document.hasFocus())
      ) {
        try {
          const notifTag = notif.id ? `cf-notif-${notif.id}` : `cf-live-${Date.now()}`;
          const targetUrl = resolveAllowedLink(notif.link) || '/inbox';
          if ('serviceWorker' in navigator) {
            navigator.serviceWorker.getRegistration('/sw.js').then((reg) => {
              if (reg?.showNotification) {
                reg.showNotification(notif.title || 'New Notification', {
                  body: notif.message || '',
                  icon: '/icon.png?v=drt1',
                  badge: '/icon.png?v=drt1',
                  tag: notifTag,
                  data: { url: targetUrl }
                });
              }
            }).catch(() => {});
          }
        } catch (_) {}
      }

      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => {
        setLiveToast(null);
      }, 6000);
    };

    if (socket) {
      socket.on('notification', handleIncomingNotification);
      socket.on('campaign:status_update', handleRefresh);
      socket.on('leads:updated', handleRefresh);
    }

    return () => {
      clearInterval(interval);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (socket) {
        socket.off('notification', handleIncomingNotification);
        socket.off('campaign:status_update', handleRefresh);
        socket.off('leads:updated', handleRefresh);
      }
    };
  }, [fetchNotifications, playNotificationSound]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setShowProfileMenu(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setShowNotifMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const toggleNotifications = () => {
    setShowProfileMenu(false);
    setShowNotifMenu((prev) => {
      const next = !prev;
      if (next) fetchNotifications(false);
      return next;
    });
  };

  const isInboxOnlyMember = ['marketer', 'agent'].includes(
    String(user?.role || '').toLowerCase()
  );

  const resolveAllowedLink = useCallback(
    (rawLink) => {
      if (!rawLink) return null;
      if (isInboxOnlyMember) {
        return rawLink.startsWith('/inbox') || rawLink.startsWith('/leads')
          ? rawLink
          : '/inbox';
      }
      return rawLink;
    },
    [isInboxOnlyMember]
  );

  useEffect(() => {
    if (!user?.id) return undefined;
    let active = true;

    const initPush = async () => {
      try {
        await syncBrowserPushSubscription({ prompt: false });
      } catch (_) {}
      const state = await getCurrentDevicePushState();
      if (active) setPushState(state);
    };
    initPush();

    const handleSwMessage = (event) => {
      if (event?.data?.type === 'NAVIGATE_PUSH' && event.data?.url) {
        const target = resolveAllowedLink(event.data.url);
        if (target) navigate(target);
      }
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

    return () => {
      active = false;
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [user?.id, navigate, resolveAllowedLink]);

  const handleEnablePush = async () => {
    try {
      setPushBusy(true);
      setPushFeedback('');
      const res = await syncBrowserPushSubscription({ prompt: true });
      const next = await getCurrentDevicePushState();
      setPushState(next);
      if (res.permission === 'denied') {
        setPushFeedback('Blocked in browser settings');
      } else if (res.subscribed) {
        setPushFeedback('Browser push enabled');
      }
    } catch (err) {
      setPushFeedback(err?.response?.data?.message || err?.message || 'Could not enable push');
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePush = async () => {
    try {
      setPushBusy(true);
      setPushFeedback('');
      await disableBrowserPush();
      const next = await getCurrentDevicePushState();
      setPushState(next);
      setPushFeedback('Browser push paused');
    } catch (_) {
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    try {
      setPushBusy(true);
      setPushFeedback('');
      const res = await sendTestWebPush();
      setPushFeedback(res?.message || 'Test push triggered');
    } catch (err) {
      setPushFeedback(err?.response?.data?.message || 'Failed to send test push');
    } finally {
      setPushBusy(false);
    }
  };

  const handleDismissPushChip = () => {
    setPushPromptDismissed(true);
    try {
      localStorage.setItem('cf_push_prompt_dismissed', '1');
    } catch (_) {}
  };

  const handleMarkAsRead = async (notif) => {
    if (!notif.is_read) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, is_read: true } : n))
      );
      setUnreadNotifs((c) => Math.max(0, c - 1));
      try {
        await api.patch(`/notifications/${notif.id}/read`);
      } catch (_) {}
    }
    const target = resolveAllowedLink(notif.link);
    if (target) {
      setShowNotifMenu(false);
      navigate(target);
    }
  };

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadNotifs(0);
    try {
      await api.post('/notifications/read-all');
    } catch (_) {
      fetchNotifications(true);
    }
  };

  const handleDeleteNotification = async (e, notif) => {
    e.stopPropagation();
    setNotifications((prev) => prev.filter((n) => n.id !== notif.id));
    if (!notif.is_read) {
      setUnreadNotifs((c) => Math.max(0, c - 1));
    }
    try {
      await api.delete(`/notifications/${notif.id}`);
    } catch (_) {
      fetchNotifications(true);
    }
  };

  const handleClearAll = async () => {
    setNotifications([]);
    setUnreadNotifs(0);
    try {
      await api.delete('/notifications');
    } catch (_) {
      fetchNotifications(true);
    }
  };

  const formatNotifTime = (val) => {
    if (!val) return '';
    const d = new Date(val);
    if (isNaN(d.getTime())) return '';
    const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
    if (diffSec < 60) return 'Just now';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
  };

  const getNotifIcon = (type) => {
    const t = String(type || 'info').toLowerCase();
    if (t === 'success') return 'bi-check-circle-fill text-success';
    if (t === 'warning') return 'bi-exclamation-triangle-fill text-warning';
    if (t === 'danger' || t === 'error') return 'bi-x-circle-fill text-danger';
    return 'bi-bell-fill text-success';
  };

  const userInitial = user?.name
    ? user.name.trim().charAt(0).toUpperCase()
    : user?.email
    ? user.email.charAt(0).toUpperCase()
    : 'T';

  const canViewAuditLogs = ['owner', 'admin', 'superadmin'].includes(
    String(user?.role || '').toLowerCase()
  );

  return (
    <>
    <header className="aiveexa-top-navbar">
      {/* Left side: Logo & Hamburger */}
      <div className="aiveexa-top-left">
        <Link to={isInboxOnlyMember ? '/inbox' : '/dashboard'} className="aiveexa-brand-link">
          <img
            src={iconImg}
            alt="WhatsApp DRT"
            className="aiveexa-brand-icon"
          />
          <span className="aiveexa-brand-title">WhatsApp DRT</span>
        </Link>

        <button
          type="button"
          className="aiveexa-hamburger-btn"
          onClick={onToggleSidebar}
          aria-label="Toggle Sidebar"
          title={sidebarOpen ? 'Collapse menu' : 'Expand menu'}
        >
          <i className="bi bi-list"></i>
        </button>
      </div>

      {/* Right side: Push quick-enable, Notifications & User Avatar */}
      <div className="aiveexa-top-right">
        {pushState.supported &&
          !pushState.subscribed &&
          pushState.permission === 'default' &&
          !pushPromptDismissed && (
            <div
              className="d-none d-sm-inline-flex align-items-center gap-1 px-2 py-1 rounded-pill border"
              style={{
                backgroundColor: '#ecfdf5',
                borderColor: '#a7f3d0',
                fontSize: '0.74rem'
              }}
            >
              <button
                type="button"
                onClick={handleEnablePush}
                disabled={pushBusy}
                className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold d-flex align-items-center gap-1"
                style={{ color: '#047857', fontSize: '0.74rem' }}
                title="Receive browser push alerts when leads arrive even if tab is closed"
              >
                <i className="bi bi-bell-fill"></i>
                <span>{pushBusy ? 'Enabling...' : 'Enable Push'}</span>
              </button>
              <button
                type="button"
                onClick={handleDismissPushChip}
                className="btn btn-link btn-sm p-0 text-muted text-decoration-none ms-1"
                aria-label="Dismiss push prompt"
                style={{ fontSize: '0.75rem', lineHeight: 1 }}
              >
                <i className="bi bi-x"></i>
              </button>
            </div>
          )}

        {/* Notification Bell + Dropdown */}
        <div ref={notifRef} className="aiveexa-notif-container">
          <button
            type="button"
            className="aiveexa-icon-btn aiveexa-notif-btn"
            title="Notifications"
            aria-label="Notifications"
            onClick={toggleNotifications}
          >
            <i className="bi bi-bell"></i>
            {unreadNotifs > 0 && (
              <span className="aiveexa-notif-badge">
                {unreadNotifs > 99 ? '99+' : unreadNotifs}
              </span>
            )}
          </button>

          {showNotifMenu && (
            <div className="aiveexa-notif-dropdown shadow">
              <div className="aiveexa-notif-header">
                <div className="d-flex align-items-center gap-2">
                  <span className="fw-bold text-dark" style={{ fontSize: '0.92rem' }}>
                    Notifications
                  </span>
                  {unreadNotifs > 0 && (
                    <span
                      className="badge rounded-pill"
                      style={{
                        backgroundColor: '#dcfce7',
                        color: '#15803d',
                        fontSize: '0.7rem'
                      }}
                    >
                      {unreadNotifs} new
                    </span>
                  )}
                </div>

                {notifications.length > 0 && (
                  <div className="d-flex align-items-center gap-2">
                    {unreadNotifs > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
                        style={{ color: '#16a34a', fontSize: '0.75rem' }}
                      >
                        Mark all read
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleClearAll}
                      className="btn btn-link btn-sm p-0 text-decoration-none text-muted"
                      style={{ fontSize: '0.75rem' }}
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              {pushState.supported && (
                <div
                  className="px-3 py-2 border-bottom d-flex flex-column gap-1"
                  style={{ backgroundColor: '#f8fafc', fontSize: '0.76rem' }}
                >
                  <div className="d-flex align-items-center justify-content-between gap-2">
                    <div className="d-flex align-items-center gap-1 fw-semibold text-dark">
                      <i
                        className={`bi ${
                          pushState.subscribed
                            ? 'bi-broadcast text-success'
                            : pushState.permission === 'denied'
                            ? 'bi-slash-circle text-danger'
                            : 'bi-bell-slash text-secondary'
                        }`}
                      ></i>
                      <span>
                        {pushState.subscribed
                          ? 'Browser Push Active'
                          : pushState.permission === 'denied'
                          ? 'Browser Push Blocked'
                          : 'Browser Push Off'}
                      </span>
                    </div>

                    <div className="d-flex align-items-center gap-2">
                      {pushState.subscribed ? (
                        <>
                          <button
                            type="button"
                            onClick={handleTestPush}
                            disabled={pushBusy}
                            className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
                            style={{ color: '#16a34a', fontSize: '0.73rem' }}
                          >
                            Test
                          </button>
                          <button
                            type="button"
                            onClick={handleDisablePush}
                            disabled={pushBusy}
                            className="btn btn-link btn-sm p-0 text-decoration-none text-muted"
                            style={{ fontSize: '0.73rem' }}
                          >
                            Turn off
                          </button>
                        </>
                      ) : pushState.permission === 'denied' ? (
                        <span className="text-muted" style={{ fontSize: '0.7rem' }}>
                          Allow in site settings
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={handleEnablePush}
                          disabled={pushBusy}
                          className="btn btn-success btn-sm py-0 px-2"
                          style={{ fontSize: '0.72rem' }}
                        >
                          {pushBusy ? 'Enabling...' : 'Enable'}
                        </button>
                      )}
                    </div>
                  </div>
                  {pushFeedback && (
                    <div className="text-muted" style={{ fontSize: '0.7rem' }}>
                      {pushFeedback}
                    </div>
                  )}
                </div>
              )}

              <div className="aiveexa-notif-list">
                {loadingNotifs && notifications.length === 0 ? (
                  <div className="text-center py-4 text-muted small">
                    <div className="spinner-border spinner-border-sm text-success me-2" role="status" />
                    Loading notifications...
                  </div>
                ) : notifications.length === 0 ? (
                  <div className="text-center py-4 px-3 text-muted">
                    <i className="bi bi-bell-slash fs-4 d-block mb-1 opacity-50"></i>
                    <div className="small">All caught up! No notifications yet.</div>
                  </div>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleMarkAsRead(n)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleMarkAsRead(n);
                        }
                      }}
                      className={`aiveexa-notif-item ${!n.is_read ? 'is-unread' : ''}`}
                    >
                      <i
                        className={`bi ${getNotifIcon(n.type)} flex-shrink-0 mt-1`}
                        style={{ fontSize: '0.92rem' }}
                      ></i>

                      <div className="flex-grow-1 min-w-0">
                        <div className="d-flex align-items-start justify-content-between gap-2">
                          <span
                            className="fw-semibold text-dark text-truncate"
                            style={{ fontSize: '0.82rem' }}
                          >
                            {n.title || 'Notification'}
                          </span>
                          <span
                            className="text-muted flex-shrink-0"
                            style={{ fontSize: '0.7rem' }}
                          >
                            {formatNotifTime(n.created_at)}
                          </span>
                        </div>
                        {n.message && (
                          <div
                            className="text-muted mt-1"
                            style={{ fontSize: '0.76rem', lineHeight: 1.35 }}
                          >
                            {n.message}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => handleDeleteNotification(e, n)}
                        className="btn btn-link p-0 text-muted text-decoration-none flex-shrink-0 ms-1"
                        title="Dismiss"
                        aria-label="Dismiss notification"
                      >
                        <i className="bi bi-x" style={{ fontSize: '0.95rem' }}></i>
                      </button>
                    </div>
                  ))
                )}
              </div>

              {canViewAuditLogs && (
                <div className="aiveexa-notif-footer">
                  <Link
                    to="/activity-logs"
                    onClick={() => setShowNotifMenu(false)}
                    className="text-decoration-none fw-semibold small"
                    style={{ color: '#16a34a', fontSize: '0.78rem' }}
                  >
                    View Activity Logs
                  </Link>
                </div>
              )}
            </div>
          )}
        </div>

        {/* User Profile Avatar with dropdown */}
        <div ref={profileRef} className="aiveexa-profile-container">
          <button
            type="button"
            className="aiveexa-avatar-btn"
            onClick={() => {
              setShowNotifMenu(false);
              setShowProfileMenu((prev) => !prev);
            }}
            aria-label="User Profile"
          >
            <span>{userInitial}</span>
          </button>

          {showProfileMenu && (
            <div className="aiveexa-profile-dropdown shadow">
              <div className="aiveexa-profile-dropdown-header">
                <div className="fw-bold text-dark">{user?.name || 'Workspace User'}</div>
                <div className="small text-muted text-truncate">{user?.email}</div>
                <div className="small fw-semibold text-success text-truncate mt-1">
                  {business?.name || 'DRT Life Sciences'}
                </div>
              </div>
              <div className="dropdown-divider my-1"></div>

              <button
                type="button"
                className="dropdown-item py-2 px-3 small d-flex align-items-center gap-2 text-danger"
                onClick={() => {
                  setShowProfileMenu(false);
                  logout();
                }}
              >
                <i className="bi bi-box-arrow-right"></i>
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>

    {liveToast && (
      <div
        className="aiveexa-live-notif-toast shadow-lg"
        role="status"
        onClick={() => {
          const target = liveToast;
          setLiveToast(null);
          handleMarkAsRead(target);
        }}
      >
        <div className="aiveexa-live-notif-icon">
          <i className={`bi ${getNotifIcon(liveToast.type)}`}></i>
        </div>
        <div className="flex-grow-1 min-w-0">
          <div className="fw-bold text-dark text-truncate" style={{ fontSize: '0.84rem' }}>
            {liveToast.title || 'New Notification'}
          </div>
          {liveToast.message && (
            <div className="text-muted text-truncate mt-1" style={{ fontSize: '0.76rem' }}>
              {liveToast.message}
            </div>
          )}
        </div>
        <button
          type="button"
          className="btn-close btn-close-sm flex-shrink-0"
          aria-label="Close notification"
          onClick={(e) => {
            e.stopPropagation();
            setLiveToast(null);
          }}
        />
      </div>
    )}
    </>
  );
}
