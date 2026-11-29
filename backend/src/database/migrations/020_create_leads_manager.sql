-- 020_create_leads_manager.sql
-- Lead Manager CRM tables (leads + follow-up/status journey timeline)

CREATE TABLE IF NOT EXISTS leads (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  business_id BIGINT UNSIGNED NOT NULL,
  contact_id BIGINT UNSIGNED NULL,
  name VARCHAR(255) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  email VARCHAR(255) NULL,
  state VARCHAR(120) NULL,
  district VARCHAR(120) NULL,
  source VARCHAR(100) NOT NULL DEFAULT 'Manual',
  status VARCHAR(60) NOT NULL DEFAULT 'new_lead',
  campaign_name VARCHAR(255) NULL,
  company_name VARCHAR(255) NULL,
  dl_number VARCHAR(120) NULL,
  gst_number VARCHAR(30) NULL,
  assigned_to BIGINT UNSIGNED NULL,
  added_by VARCHAR(150) NULL,
  next_follow_up_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_leads_business_status (business_id, status),
  INDEX idx_leads_business_source (business_id, source),
  INDEX idx_leads_business_assigned (business_id, assigned_to),
  INDEX idx_leads_business_phone (business_id, phone),
  INDEX idx_leads_created (business_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lead_activities (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  lead_id BIGINT UNSIGNED NOT NULL,
  business_id BIGINT UNSIGNED NOT NULL,
  activity_type VARCHAR(60) NOT NULL DEFAULT 'note',
  title VARCHAR(255) NOT NULL,
  description TEXT NULL,
  actor_name VARCHAR(150) NULL,
  next_follow_up_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_lead_activities_lead (lead_id, created_at),
  INDEX idx_lead_activities_business (business_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
