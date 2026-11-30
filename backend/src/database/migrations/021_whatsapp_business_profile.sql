-- ==============================================================================
-- Migration 021: WhatsApp Business Profile Cache & Sync Timestamp
-- Stores synced Meta WhatsApp Business Profile fields per whatsapp_account
-- ==============================================================================

ALTER TABLE whatsapp_accounts
  ADD COLUMN business_profile_json LONGTEXT NULL,
  ADD COLUMN profile_synced_at TIMESTAMP NULL;
