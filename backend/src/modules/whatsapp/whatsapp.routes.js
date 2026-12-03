import { Router } from 'express';
import * as whatsappController from './whatsapp.controller.js';
import inboxRouter from '../inbox/inbox.routes.js';
import { templateMediaUpload, chunkUpload, profilePictureUpload } from './templateMediaUpload.js';
import { authenticate } from '../../middleware/auth.js';
import { requireTenant, requireRole } from '../../middleware/tenant.js';

const router = Router();

router.use(authenticate, requireTenant);

// WhatsApp Accounts & Embedded Signup
router.get('/accounts/connect/start', whatsappController.getConnectConfig);
router.get('/detect-meta', whatsappController.detectMetaAccount);
router.get('/accounts/detect-meta', whatsappController.detectMetaAccount);
router.post('/auto-connect', requireRole(['owner', 'admin', 'marketer']), whatsappController.autoConnectMetaAccount);
router.post('/accounts/auto-connect', requireRole(['owner', 'admin', 'marketer']), whatsappController.autoConnectMetaAccount);
router.post('/accounts/connect/complete', requireRole(['owner', 'admin', 'marketer']), whatsappController.completeEmbeddedSignup);
router.get('/accounts/waba-info', requireRole(['owner', 'admin', 'marketer']), whatsappController.getWabaOnboardingInfo);
router.get('/accounts/billing-status', requireRole(['owner', 'admin', 'marketer']), whatsappController.getWabaBillingStatus);
router.post('/accounts/phone-numbers/add-and-send-otp', requireRole(['owner', 'admin', 'marketer']), whatsappController.addPhoneNumberAndSendOtp);
router.post('/accounts/phone-numbers/resend-otp', requireRole(['owner', 'admin', 'marketer']), whatsappController.resendPhoneNumberOtp);
router.post('/accounts/phone-numbers/verify-and-connect', requireRole(['owner', 'admin', 'marketer']), whatsappController.verifyPhoneNumberAndConnect);
router.post('/connect', requireRole(['owner', 'admin', 'marketer']), whatsappController.connect);
router.get('/accounts', whatsappController.listAccounts);
router.get('/accounts/:id', whatsappController.getAccount);
router.post('/accounts/:id/verify', requireRole(['owner', 'admin', 'marketer']), whatsappController.verifyAccount);
router.post('/accounts/:id/register-pin', requireRole(['owner', 'admin', 'marketer']), whatsappController.registerAccountPin);
router.post('/accounts/:id/reconnect', requireRole(['owner', 'admin', 'marketer']), whatsappController.verifyAccount);
router.post('/accounts/:id/primary', requireRole(['owner', 'admin', 'marketer']), whatsappController.setPrimaryAccount);
router.post('/accounts/:id/update-token', requireRole(['owner', 'admin', 'marketer']), whatsappController.updateAccountToken);
router.post('/accounts/:id/test-message', requireRole(['owner', 'admin', 'marketer']), whatsappController.sendTestMessage);
router.post('/send-test', requireRole(['owner', 'admin', 'marketer']), whatsappController.sendTestMessage);
router.post('/templates/send-test', requireRole(['owner', 'admin', 'marketer']), whatsappController.sendTestMessage);
router.delete('/accounts/:id/permanent', requireRole(['owner', 'admin']), whatsappController.deleteAccount);
router.delete('/accounts/:id', requireRole(['owner', 'admin']), (req, res, next) => {
  if (req.query.permanent === 'true') {
    return whatsappController.deleteAccount(req, res, next);
  }
  return whatsappController.disconnectAccount(req, res, next);
});
router.post('/accounts/:accountId/sync-templates', requireRole(['owner', 'admin', 'marketer']), whatsappController.syncTemplates);
router.get('/webhook/ping', whatsappController.testWebhookPing);
router.post('/webhook/ping', whatsappController.testWebhookPing);
router.get('/webhook/status', whatsappController.getWebhookStatus);

// WhatsApp Business Profile
router.get('/profile', whatsappController.getBusinessProfile);
router.post('/profile/sync', requireRole(['owner', 'admin', 'marketer']), whatsappController.syncBusinessProfile);
router.post('/profile/picture', requireRole(['owner', 'admin', 'marketer']), profilePictureUpload.single('file'), whatsappController.uploadBusinessProfilePicture);
router.put('/profile', requireRole(['owner', 'admin', 'marketer']), whatsappController.updateBusinessProfileInfo);
router.get('/accounts/:id/profile', whatsappController.getBusinessProfile);
router.post('/accounts/:id/profile/sync', requireRole(['owner', 'admin', 'marketer']), whatsappController.syncBusinessProfile);
router.post('/accounts/:id/profile/picture', requireRole(['owner', 'admin', 'marketer']), profilePictureUpload.single('file'), whatsappController.uploadBusinessProfilePicture);
router.put('/accounts/:id/profile', requireRole(['owner', 'admin', 'marketer']), whatsappController.updateBusinessProfileInfo);

// WhatsApp Health
router.get('/health', whatsappController.getWhatsAppHealth);
router.post('/health/refresh', requireRole(['owner', 'admin', 'marketer']), whatsappController.refreshWhatsAppHealth);
router.get('/accounts/:id/health', whatsappController.getWhatsAppHealth);
router.post('/accounts/:id/health/refresh', requireRole(['owner', 'admin', 'marketer']), whatsappController.refreshWhatsAppHealth);

// WhatsApp Templates Management
router.get('/templates', whatsappController.listTemplates);
router.get('/templates/media', whatsappController.listTemplateMedia);
router.patch('/templates/media/:filename', requireRole(['owner', 'admin', 'marketer']), whatsappController.renameTemplateMedia);
router.delete('/templates/media/:filename', requireRole(['owner', 'admin', 'marketer']), whatsappController.deleteTemplateMedia);
router.post('/templates', requireRole(['owner', 'admin', 'marketer']), whatsappController.createTemplate);
router.put('/templates/:id', requireRole(['owner', 'admin', 'marketer']), whatsappController.updateTemplate);
router.post('/templates/:id/submit', requireRole(['owner', 'admin', 'marketer']), whatsappController.submitDraftTemplate);
router.post('/templates/upload-media', requireRole(['owner', 'admin', 'marketer']), templateMediaUpload.single('file'), whatsappController.uploadTemplateMedia);
router.post('/templates/upload-chunk', requireRole(['owner', 'admin', 'marketer']), chunkUpload.single('file'), whatsappController.uploadTemplateMediaChunk);
router.post('/templates/sync', requireRole(['owner', 'admin', 'marketer']), whatsappController.syncTemplates);
router.get('/templates/:id', requireRole(['owner', 'admin', 'marketer']), whatsappController.getTemplate);
router.get('/templates/:id/status', requireRole(['owner', 'admin', 'marketer']), whatsappController.checkTemplateStatus);
router.delete('/templates/:id', requireRole(['owner', 'admin']), whatsappController.deleteTemplate);

// WhatsApp Inbox & Two-Way Conversations
router.use('/', inboxRouter);

export default router;
