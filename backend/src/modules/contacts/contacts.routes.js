import { Router } from 'express';
import * as contactsController from './contacts.controller.js';
import { authenticate } from '../../middleware/auth.js';
import { requireTenant, requireRole } from '../../middleware/tenant.js';

const router = Router();

router.use(authenticate, requireTenant);

router.get('/', contactsController.list);
router.get('/reports', contactsController.list);
router.get('/export', requireRole(['owner']), contactsController.exportContactsFile);
router.get('/export/count', requireRole(['owner']), contactsController.exportCount);
router.get('/tags', contactsController.tags);
router.post('/resolve-by-phones', contactsController.resolveByPhones);
router.post('/bulk', requireRole(['owner', 'admin', 'marketer']), contactsController.bulkAction);
router.get('/:id', contactsController.details);
router.put('/:id', requireRole(['owner', 'admin', 'marketer']), contactsController.update);
router.post('/', requireRole(['owner', 'admin', 'marketer']), contactsController.create);
router.patch('/:id/consent', requireRole(['owner', 'admin', 'marketer']), contactsController.updateConsent);
router.delete('/:id', requireRole(['owner', 'admin']), contactsController.remove);

export default router;
