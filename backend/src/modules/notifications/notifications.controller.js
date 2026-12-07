import notificationsService from './notifications.service.js';
import pushService from './push.service.js';

export async function getNotifications(req, res, next) {
  try {
    const businessId = req.user?.business_id || req.headers['x-tenant-id'] || 1;
    const userId = req.user?.id || null;

    const data = await notificationsService.getNotifications({ businessId, userId });
    res.json({
      success: true,
      data
    });
  } catch (error) {
    next(error);
  }
}

export async function markAsRead(req, res, next) {
  try {
    const { id } = req.params;
    const businessId = req.user?.business_id || req.headers['x-tenant-id'] || 1;
    const userId = req.user?.id || null;

    const data = await notificationsService.markNotificationAsRead({ id, businessId, userId });
    res.json({
      success: true,
      message: 'Notification marked as read',
      data
    });
  } catch (error) {
    next(error);
  }
}

export async function markAllAsRead(req, res, next) {
  try {
    const businessId = req.user?.business_id || req.headers['x-tenant-id'] || 1;
    const userId = req.user?.id || null;

    await notificationsService.markAllNotificationsAsRead({ businessId, userId });
    res.json({
      success: true,
      message: 'All notifications marked as read'
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteNotification(req, res, next) {
  try {
    const { id } = req.params;
    const businessId = req.user?.business_id || req.headers['x-tenant-id'] || 1;
    const userId = req.user?.id || null;

    await notificationsService.deleteNotification({ id, businessId, userId });
    res.json({
      success: true,
      message: 'Notification removed'
    });
  } catch (error) {
    next(error);
  }
}

export async function clearAll(req, res, next) {
  try {
    const businessId = req.user?.business_id || req.headers['x-tenant-id'] || 1;
    const userId = req.user?.id || null;

    await notificationsService.clearAllNotifications({ businessId, userId });
    res.json({
      success: true,
      message: 'All notifications cleared'
    });
  } catch (error) {
    next(error);
  }
}

export async function getPushPublicKey(req, res, next) {
  try {
    const publicKey = await pushService.getPublicVapidKey();
    res.json({
      success: true,
      data: { publicKey }
    });
  } catch (error) {
    next(error);
  }
}

export async function getPushStatus(req, res, next) {
  try {
    const businessId = req.user?.business_id || req.headers['x-tenant-id'] || 1;
    const userId = req.user?.id || null;
    const endpoint = req.query?.endpoint || '';

    const status = await pushService.getPushStatus({ businessId, userId, endpoint });
    res.json({
      success: true,
      data: status
    });
  } catch (error) {
    next(error);
  }
}

export async function subscribePush(req, res, next) {
  try {
    const businessId = req.user?.business_id || req.headers['x-tenant-id'] || 1;
    const userId = req.user?.id || null;
    const subscription = req.body?.subscription || req.body;
    const userAgent = req.headers['user-agent'] || '';

    const data = await pushService.savePushSubscription({
      businessId,
      userId,
      subscription,
      userAgent
    });
    res.json({
      success: true,
      message: 'Browser push notifications enabled',
      data
    });
  } catch (error) {
    next(error);
  }
}

export async function unsubscribePush(req, res, next) {
  try {
    const userId = req.user?.id || null;
    const endpoint = req.body?.endpoint || '';

    const data = await pushService.removePushSubscription({ userId, endpoint });
    res.json({
      success: true,
      message: 'Browser push notifications disabled',
      data
    });
  } catch (error) {
    next(error);
  }
}

export async function sendTestPush(req, res, next) {
  try {
    const businessId = req.user?.business_id || req.headers['x-tenant-id'] || 1;
    const userId = req.user?.id || null;

    const result = await pushService.sendTestPushNotification({ businessId, userId });
    res.json({
      success: true,
      message:
        result.sent > 0
          ? 'Test push notification sent to your browser'
          : 'No active push subscription found for your browser yet',
      data: result
    });
  } catch (error) {
    next(error);
  }
}

export default {
  getNotifications,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  clearAll,
  getPushPublicKey,
  getPushStatus,
  subscribePush,
  unsubscribePush,
  sendTestPush
};

