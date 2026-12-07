import { executeQuery, isUsingFallback, getMemoryStore } from '../../database/db.js';
import { emitToTenant } from '../../socket.js';
import { sendWebPushForNotification } from './push.service.js';

function isGlobalOrUserNotif(n, bId, uId) {
  const matchBusiness = !bId || Number(n.business_id) === Number(bId) || n.business_id === null;
  const matchUser = !uId || !n.user_id || Number(n.user_id) === Number(uId);
  return matchBusiness && matchUser;
}

/**
 * Get all notifications for a business / user
 */
export async function getNotifications({ businessId, userId }) {
  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.notifications) store.notifications = [];
    
    const bId = Number(businessId);
    const uId = userId ? Number(userId) : null;

    const list = store.notifications
      .filter((n) => {
        const matchBusiness = !businessId || n.business_id === bId || n.business_id === null;
        const matchUser = !n.user_id || !uId || n.user_id === uId;
        return matchBusiness && matchUser;
      })
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    const unreadCount = list.filter((n) => !n.is_read).length;
    return { notifications: list, unreadCount };
  }

  try {
    let sql = `SELECT id, business_id, user_id, title, message, type, is_read, link, created_at
       FROM notifications
       WHERE (business_id = ? OR business_id IS NULL)`;
    const params = [businessId];
    if (userId) {
      sql += ` AND (user_id = ? OR user_id IS NULL)`;
      params.push(userId);
    }
    sql += ` ORDER BY created_at DESC LIMIT 50`;

    const rows = await executeQuery(sql, params);

    const formatted = rows.map((r) => ({
      ...r,
      is_read: Boolean(r.is_read)
    }));

    const unreadCount = formatted.filter((n) => !n.is_read).length;
    return { notifications: formatted, unreadCount };
  } catch (err) {
    console.error('Error fetching notifications from MySQL:', err.message);
    return { notifications: [], unreadCount: 0 };
  }
}

/**
 * Mark a single notification as read
 */
export async function markNotificationAsRead({ id, businessId, userId }) {
  const notifId = Number(id);

  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.notifications) store.notifications = [];
    const notif = store.notifications.find(
      (n) => n.id === notifId && isGlobalOrUserNotif(n, businessId, userId)
    );
    if (notif) {
      notif.is_read = true;
    }
    return { id: notifId, is_read: true };
  }

  try {
    let sql = `UPDATE notifications SET is_read = TRUE WHERE id = ? AND (business_id = ? OR business_id IS NULL)`;
    const params = [notifId, businessId];
    if (userId) {
      sql += ` AND (user_id = ? OR user_id IS NULL)`;
      params.push(userId);
    }
    await executeQuery(sql, params);
    return { id: notifId, is_read: true };
  } catch (err) {
    console.error('Error marking notification as read in MySQL:', err.message);
    return { id: notifId, is_read: true };
  }
}

/**
 * Mark all notifications as read for current business/user
 */
export async function markAllNotificationsAsRead({ businessId, userId }) {
  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.notifications) store.notifications = [];
    const bId = Number(businessId);
    store.notifications.forEach((n) => {
      if (isGlobalOrUserNotif(n, bId, userId)) {
        n.is_read = true;
      }
    });
    return { success: true };
  }

  try {
    let sql = `UPDATE notifications SET is_read = TRUE WHERE (business_id = ? OR business_id IS NULL)`;
    const params = [businessId];
    if (userId) {
      sql += ` AND (user_id = ? OR user_id IS NULL)`;
      params.push(userId);
    }
    await executeQuery(sql, params);
    return { success: true };
  } catch (err) {
    console.error('Error marking all notifications as read in MySQL:', err.message);
    return { success: true };
  }
}

/**
 * Delete a single notification
 */
export async function deleteNotification({ id, businessId, userId = null }) {
  const notifId = Number(id);

  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (store.notifications) {
      store.notifications = store.notifications.filter(
        (n) => !(n.id === notifId && isGlobalOrUserNotif(n, businessId, userId))
      );
    }
    return { success: true };
  }

  try {
    let sql = `DELETE FROM notifications WHERE id = ? AND (business_id = ? OR business_id IS NULL)`;
    const params = [notifId, businessId];
    if (userId) {
      sql += ` AND (user_id = ? OR user_id IS NULL)`;
      params.push(userId);
    }
    await executeQuery(sql, params);
    return { success: true };
  } catch (err) {
    console.error('Error deleting notification from MySQL:', err.message);
    return { success: true };
  }
}

/**
 * Clear all notifications for current business/user
 */
export async function clearAllNotifications({ businessId, userId = null }) {
  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (store.notifications) {
      const bId = Number(businessId);
      store.notifications = store.notifications.filter(
        (n) => !isGlobalOrUserNotif(n, bId, userId)
      );
    }
    return { success: true };
  }

  try {
    let sql = `DELETE FROM notifications WHERE business_id = ?`;
    const params = [businessId];
    if (userId) {
      sql += ` AND (user_id = ? OR user_id IS NULL)`;
      params.push(userId);
    }
    await executeQuery(sql, params);
    return { success: true };
  } catch (err) {
    console.error('Error clearing notifications in MySQL:', err.message);
    return { success: true };
  }
}

/**
 * Create a new notification
 */
export async function createNotification({
  businessId,
  userId = null,
  title,
  message,
  type = 'info',
  link = null,
  sendPush = false
}) {
  const now = new Date();
  let created = null;

  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!store.notifications) store.notifications = [];
    const newId = (store.notifications.length > 0 ? Math.max(...store.notifications.map((n) => n.id || 0)) : 0) + 1;
    created = {
      id: newId,
      business_id: businessId ? Number(businessId) : null,
      user_id: userId ? Number(userId) : null,
      title,
      message,
      type,
      is_read: false,
      link,
      created_at: now.toISOString()
    };
    store.notifications.unshift(created);
  } else {
    try {
      const result = await executeQuery(
        `INSERT INTO notifications (business_id, user_id, title, message, type, is_read, link, created_at)
         VALUES (?, ?, ?, ?, ?, FALSE, ?, UTC_TIMESTAMP())`,
        [businessId, userId, title, message, type, link]
      );
      created = {
        id: result.insertId,
        business_id: businessId ? Number(businessId) : null,
        user_id: userId ? Number(userId) : null,
        title,
        message,
        type,
        is_read: false,
        link,
        created_at: now.toISOString()
      };
    } catch (err) {
      console.error('Error creating notification in MySQL:', err.message);
      return null;
    }
  }

  if (created && businessId) {
    try {
      emitToTenant(Number(businessId), 'notification', created);
    } catch (_) {}

    const isLeadOrInboxLink =
      typeof link === 'string' && (link.startsWith('/inbox') || link.startsWith('/leads'));
    if (sendPush || isLeadOrInboxLink) {
      sendWebPushForNotification(created).catch((err) => {
        console.warn('[WebPush] Failed to dispatch notification push:', err?.message || err);
      });
    }
  }

  return created;
}

/**
 * Notify workspace owners/admins and (optionally) a specific assigned user.
 * Keeps Lead / Inbox alerts scoped so unrelated members do not see unallotted leads.
 */
export async function notifyLeadOrInboxUsers({
  businessId,
  assignedUserId = null,
  includeOwnersAndAdmins = true,
  title,
  message,
  type = 'info',
  link = null
}) {
  const numBusinessId = Number(businessId);
  if (!numBusinessId || !title) return [];

  const targetIds = new Set();
  if (assignedUserId) {
    targetIds.add(Number(assignedUserId));
  }

  if (includeOwnersAndAdmins) {
    try {
      if (isUsingFallback()) {
        const store = getMemoryStore();
        (store.users || []).forEach((u) => {
          const role = String(u.role || '').toLowerCase();
          const status = String(u.status || 'active').toLowerCase();
          if (
            Number(u.business_id) === numBusinessId &&
            (role === 'owner' || role === 'admin') &&
            status !== 'suspended'
          ) {
            targetIds.add(Number(u.id));
          }
        });
      } else {
        const rows = await executeQuery(
          `SELECT id FROM users WHERE business_id = ? AND role IN ('owner', 'admin') AND (status IS NULL OR status != 'suspended')`,
          [numBusinessId]
        );
        (rows || []).forEach((r) => {
          if (r.id) targetIds.add(Number(r.id));
        });
      }
    } catch (_) {}
  }

  if (targetIds.size === 0) return [];

  const results = [];
  for (const uid of targetIds) {
    const item = await createNotification({
      businessId: numBusinessId,
      userId: uid,
      title,
      message,
      type,
      link,
      sendPush: true
    });
    if (item) results.push(item);
  }
  return results;
}

export default {
  getNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  deleteNotification,
  clearAllNotifications,
  createNotification,
  notifyLeadOrInboxUsers
};
