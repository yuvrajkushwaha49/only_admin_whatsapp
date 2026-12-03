import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';
import { initSocket } from '../services/socket';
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

  const notifRef = useRef(null);
  const profileRef = useRef(null);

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
    if (socket) {
      socket.on('notification', handleRefresh);
      socket.on('campaign:status_update', handleRefresh);
      socket.on('leads:updated', handleRefresh);
    }

    return () => {
      clearInterval(interval);
      if (socket) {
        socket.off('notification', handleRefresh);
        socket.off('campaign:status_update', handleRefresh);
        socket.off('leads:updated', handleRefresh);
      }
    };
  }, [fetchNotifications]);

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
    if (notif.link) {
      setShowNotifMenu(false);
      navigate(isInboxOnlyMember ? '/inbox' : notif.link);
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

  const isInboxOnlyMember = ['marketer', 'agent'].includes(
    String(user?.role || '').toLowerCase()
  );
  const canViewAuditLogs = ['owner', 'admin', 'superadmin'].includes(
    String(user?.role || '').toLowerCase()
  );

  return (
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

      {/* Right side: Notifications & User Avatar */}
      <div className="aiveexa-top-right">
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
  );
}
