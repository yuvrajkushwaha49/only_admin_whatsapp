import logger from '../utils/logger.js';
import { executeQuery, isUsingFallback, getMemoryStore, saveMemoryStore } from '../database/db.js';
import { encryptToken, decryptToken } from '../utils/crypto.js';

let transporter = null;
let cachedFrom = null;
let smtpTableEnsured = false;

export function resetTransporterCache() {
  transporter = null;
  cachedFrom = null;
}

async function ensureSmtpTable() {
  if (smtpTableEnsured || isUsingFallback()) return;
  try {
    await executeQuery(`CREATE TABLE IF NOT EXISTS smtp_settings (
      id INT AUTO_INCREMENT PRIMARY KEY,
      host VARCHAR(255) NOT NULL,
      port INT NOT NULL DEFAULT 587,
      secure TINYINT(1) NOT NULL DEFAULT 0,
      smtp_user VARCHAR(255) NOT NULL,
      smtp_pass_encrypted TEXT NOT NULL,
      from_name VARCHAR(255) DEFAULT 'DRT Life Sciences',
      from_email VARCHAR(255) NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      updated_by BIGINT UNSIGNED NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    smtpTableEnsured = true;
  } catch (err) {
    logger.warn(`[EMAIL SERVICE] Failed to ensure smtp_settings table: ${err.message}`);
  }
}

function parseEnvFrom(rawFrom, fallbackUser) {
  if (!rawFrom) {
    return {
      fromName: 'DRT Life Sciences',
      fromEmail: fallbackUser || 'no-reply@whatsappdrt.cloud'
    };
  }
  const match = rawFrom.match(/^"?([^"<]+)"?\s*<([^>]+)>$/);
  if (match) {
    return { fromName: match[1].trim(), fromEmail: match[2].trim() };
  }
  return { fromName: 'DRT Life Sciences', fromEmail: rawFrom.trim() };
}

async function getStoredDbConfig() {
  if (isUsingFallback()) {
    const store = getMemoryStore();
    return store.smtp_settings || null;
  }
  await ensureSmtpTable();
  const rows = await executeQuery('SELECT * FROM smtp_settings ORDER BY id DESC LIMIT 1');
  return rows[0] || null;
}

export async function loadActiveSmtpConfig() {
  try {
    const row = await getStoredDbConfig();
    if (row && Number(row.is_active) !== 0 && row.host && row.smtp_user && row.smtp_pass_encrypted) {
      const pass = decryptToken(row.smtp_pass_encrypted);
      if (pass) {
        return {
          source: 'database',
          host: row.host,
          port: Number(row.port || 587),
          secure: Boolean(row.secure),
          user: row.smtp_user,
          pass,
          fromName: row.from_name || 'DRT Life Sciences',
          fromEmail: row.from_email || row.smtp_user,
          isActive: true
        };
      }
    }
  } catch (err) {
    logger.warn(`[EMAIL SERVICE] Failed reading DB smtp_settings: ${err.message}`);
  }

  const host = process.env.SMTP_HOST;
  const port = parseInt(process.env.SMTP_PORT || '587', 10);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;

  if (host && user && pass) {
    const parsedFrom = parseEnvFrom(process.env.SMTP_FROM, user);
    return {
      source: 'env',
      host,
      port,
      secure,
      user,
      pass,
      fromName: parsedFrom.fromName,
      fromEmail: parsedFrom.fromEmail,
      rawFrom: process.env.SMTP_FROM || null,
      isActive: true
    };
  }

  return null;
}

export async function getSmtpConfigForAdmin() {
  const row = await getStoredDbConfig();
  if (row) {
    let hasPassword = false;
    try {
      hasPassword = Boolean(row.smtp_pass_encrypted && decryptToken(row.smtp_pass_encrypted));
    } catch {
      hasPassword = false;
    }
    return {
      configured: Boolean(row.host && row.smtp_user && hasPassword && Number(row.is_active) !== 0),
      source: 'database',
      host: row.host || '',
      port: Number(row.port || 587),
      secure: Boolean(row.secure),
      user: row.smtp_user || '',
      hasPassword,
      fromName: row.from_name || 'DRT Life Sciences',
      fromEmail: row.from_email || row.smtp_user || '',
      isActive: Number(row.is_active) !== 0,
      updatedAt: row.updated_at || null
    };
  }

  const envHost = process.env.SMTP_HOST || '';
  const envPort = parseInt(process.env.SMTP_PORT || '587', 10);
  const envUser = process.env.SMTP_USER || '';
  const envPass = process.env.SMTP_PASS || '';
  const parsedFrom = parseEnvFrom(process.env.SMTP_FROM, envUser);

  if (envHost && envUser && envPass) {
    return {
      configured: true,
      source: 'env',
      host: envHost,
      port: envPort,
      secure: process.env.SMTP_SECURE === 'true' || envPort === 465,
      user: envUser,
      hasPassword: true,
      fromName: parsedFrom.fromName,
      fromEmail: parsedFrom.fromEmail,
      isActive: true,
      updatedAt: null
    };
  }

  return {
    configured: false,
    source: 'none',
    host: '',
    port: 587,
    secure: false,
    user: '',
    hasPassword: false,
    fromName: 'DRT Life Sciences',
    fromEmail: '',
    isActive: true,
    updatedAt: null
  };
}

export async function saveSmtpConfig({
  host,
  port = 587,
  secure = false,
  user,
  pass,
  fromName = 'DRT Life Sciences',
  fromEmail,
  isActive = true,
  updatedBy = null
}) {
  const cleanHost = String(host || '').trim();
  const cleanUser = String(user || '').trim();
  const cleanFromName = String(fromName || 'DRT Life Sciences').trim();
  const cleanFromEmail = String(fromEmail || cleanUser).trim();
  const numericPort = Number(port) || 587;
  const isSecure = Boolean(secure) || numericPort === 465;

  if (!cleanHost) throw new Error('SMTP host is required');
  if (!cleanUser) throw new Error('SMTP username is required');
  if (!cleanFromEmail) throw new Error('From email address is required');

  const existing = await getStoredDbConfig();
  let encryptedPass = existing?.smtp_pass_encrypted || '';
  if (pass && String(pass).trim() !== '') {
    encryptedPass = encryptToken(String(pass));
  }

  if (!encryptedPass) {
    throw new Error('SMTP password or app password is required');
  }

  if (isUsingFallback()) {
    const store = getMemoryStore();
    store.smtp_settings = {
      id: 1,
      host: cleanHost,
      port: numericPort,
      secure: isSecure ? 1 : 0,
      smtp_user: cleanUser,
      smtp_pass_encrypted: encryptedPass,
      from_name: cleanFromName,
      from_email: cleanFromEmail,
      is_active: isActive ? 1 : 0,
      updated_by: updatedBy,
      updated_at: new Date().toISOString()
    };
    saveMemoryStore();
  } else {
    await ensureSmtpTable();
    if (existing?.id) {
      await executeQuery(
        `UPDATE smtp_settings
         SET host = ?, port = ?, secure = ?, smtp_user = ?, smtp_pass_encrypted = ?,
             from_name = ?, from_email = ?, is_active = ?, updated_by = ?
         WHERE id = ?`,
        [
          cleanHost,
          numericPort,
          isSecure ? 1 : 0,
          cleanUser,
          encryptedPass,
          cleanFromName,
          cleanFromEmail,
          isActive ? 1 : 0,
          updatedBy,
          existing.id
        ]
      );
    } else {
      await executeQuery(
        `INSERT INTO smtp_settings
         (host, port, secure, smtp_user, smtp_pass_encrypted, from_name, from_email, is_active, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          cleanHost,
          numericPort,
          isSecure ? 1 : 0,
          cleanUser,
          encryptedPass,
          cleanFromName,
          cleanFromEmail,
          isActive ? 1 : 0,
          updatedBy
        ]
      );
    }
  }

  resetTransporterCache();
  logger.info(`[EMAIL SERVICE] SMTP settings saved (${cleanHost}:${numericPort}, active=${Boolean(isActive)})`);
  return getSmtpConfigForAdmin();
}

async function createNodemailerTransport(config) {
  const nodemailerModule = await import('nodemailer');
  const nodemailer = nodemailerModule.default || nodemailerModule;
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: {
      user: config.user,
      pass: config.pass
    },
    tls: {
      rejectUnauthorized: false
    }
  });
}

async function getTransporter() {
  if (transporter) return { transporter, from: cachedFrom };

  const cfg = await loadActiveSmtpConfig();
  if (!cfg) return { transporter: null, from: '"DRT Life Sciences" <no-reply@whatsappdrt.cloud>' };

  try {
    transporter = await createNodemailerTransport(cfg);
    cachedFrom = cfg.rawFrom || `"${cfg.fromName}" <${cfg.fromEmail}>`;
    logger.info(`SMTP mailer initialized (${cfg.source}) with host: ${cfg.host}:${cfg.port}`);
  } catch (err) {
    logger.warn(`[EMAIL SERVICE] Nodemailer initialization skipped (${err.message}).`);
    transporter = null;
  }

  return { transporter, from: cachedFrom || '"DRT Life Sciences" <no-reply@whatsappdrt.cloud>' };
}

export async function testSmtpConnection({ to, overrideConfig = null }) {
  const recipient = String(to || '').trim();
  if (!recipient) throw new Error('Test recipient email is required');

  let cfg = await loadActiveSmtpConfig();
  if (overrideConfig && overrideConfig.host && overrideConfig.user) {
    let pass = overrideConfig.pass && String(overrideConfig.pass).trim() !== ''
      ? String(overrideConfig.pass)
      : cfg?.pass;
    if (!pass) {
      const existing = await getStoredDbConfig();
      if (existing?.smtp_pass_encrypted) {
        pass = decryptToken(existing.smtp_pass_encrypted);
      }
    }
    if (!pass) {
      throw new Error('SMTP password is required to test connection');
    }
    const port = Number(overrideConfig.port) || 587;
    cfg = {
      host: String(overrideConfig.host).trim(),
      port,
      secure: Boolean(overrideConfig.secure) || port === 465,
      user: String(overrideConfig.user).trim(),
      pass,
      fromName: String(overrideConfig.fromName || 'DRT Life Sciences').trim(),
      fromEmail: String(overrideConfig.fromEmail || overrideConfig.user).trim()
    };
  }

  if (!cfg) {
    throw new Error('SMTP is not configured yet. Please enter SMTP host, username, and password.');
  }

  const testTransport = await createNodemailerTransport(cfg);
  await testTransport.verify();

  const from = cfg.rawFrom || `"${cfg.fromName}" <${cfg.fromEmail}>`;
  const info = await testTransport.sendMail({
    from,
    to: recipient,
    subject: 'SMTP Test Email - DRT Life Sciences',
    text: `Hello,\n\nYour SMTP configuration for DRT Life Sciences (${cfg.host}:${cfg.port}) is working properly.\n\nSent at: ${new Date().toISOString()}`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 540px; margin: 20px auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
        <h2 style="margin: 0 0 8px; color: #0f172a;">DRT Life Sciences</h2>
        <p style="margin: 0 0 16px; color: #16a34a; font-weight: 600;">SMTP Configuration Verified</p>
        <p style="margin: 0 0 12px; color: #475569; font-size: 14px; line-height: 1.5;">
          This test email confirms that your SMTP server (<strong>${cfg.host}:${cfg.port}</strong>) is ready to deliver Forgot Password OTP emails.
        </p>
        <p style="margin: 0; color: #94a3b8; font-size: 12px;">whatsappdrt.cloud</p>
      </div>
    `
  });

  logger.info(`[EMAIL SERVICE] Test email sent to ${recipient}: ${info.messageId}`);
  return { success: true, messageId: info.messageId, recipient };
}

/**
 * Send Password Reset OTP Email
 */
export async function sendPasswordResetOtpEmail({ to, name = 'Valued User', otp, expiresInMinutes = 10 }) {
  const subject = `Your Password Reset Code: ${otp} - DRT Life Sciences`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Password Reset OTP</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 0; color: #1e293b; }
        .wrapper { max-width: 580px; margin: 30px auto; background: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
        .header { background: linear-gradient(135deg, #065f46 0%, #0f766e 100%); padding: 28px 32px; text-align: center; color: #ffffff; }
        .header h1 { margin: 0; font-size: 22px; font-weight: 700; letter-spacing: -0.5px; }
        .header p { margin: 6px 0 0 0; font-size: 13px; color: #d1fae5; }
        .content { padding: 32px; }
        .greeting { font-size: 16px; font-weight: 600; margin-bottom: 12px; color: #0f172a; }
        .text { font-size: 14px; line-height: 1.6; color: #475569; margin-bottom: 24px; }
        .otp-box { background: #f0fdf4; border: 2px dashed #22c55e; border-radius: 10px; padding: 20px; text-align: center; margin: 24px 0; }
        .otp-label { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px; color: #166534; margin-bottom: 8px; }
        .otp-code { font-size: 36px; font-weight: 800; letter-spacing: 8px; color: #15803d; font-family: 'Courier New', Courier, monospace; margin: 0; }
        .timer-badge { display: inline-block; background: #fee2e2; color: #991b1b; padding: 4px 12px; border-radius: 20px; font-size: 12px; font-weight: 600; margin-top: 12px; }
        .security-notice { background: #f8fafc; border-left: 4px solid #0f766e; padding: 12px 16px; border-radius: 0 6px 6px 0; font-size: 13px; color: #64748b; line-height: 1.5; margin-top: 24px; }
        .footer { padding: 24px 32px; background: #f8fafc; border-top: 1px solid #f1f5f9; text-align: center; font-size: 12px; color: #94a3b8; }
      </style>
    </head>
    <body>
      <div class="wrapper">
        <div class="header">
          <h1>DRT Life Sciences</h1>
          <p>WhatsApp Marketing &amp; CRM Platform (whatsappdrt.cloud)</p>
        </div>
        <div class="content">
          <div class="greeting">Hello ${name},</div>
          <p class="text">
            We received a request to reset your password for your <strong>DRT Life Sciences</strong> account (${to}). Please use the One-Time Password (OTP) below to verify your identity:
          </p>
          <div class="otp-box">
            <div class="otp-label">Verification OTP Code</div>
            <div class="otp-code">${otp}</div>
            <div class="timer-badge">Valid for ${expiresInMinutes} minutes</div>
          </div>
          <div class="security-notice">
            <strong>Security Notice:</strong> Never share this OTP with anyone, including DRT Life Sciences support staff. If you did not initiate this password reset request, you can safely ignore this email.
          </div>
        </div>
        <div class="footer">
          &copy; ${new Date().getFullYear()} DRT Life Sciences. All rights reserved.<br>
          This is an automated security transmission from whatsappdrt.cloud.
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `Hello ${name},\n\nYour DRT Life Sciences password reset verification code is: ${otp}\n\nThis OTP is valid for ${expiresInMinutes} minutes.\nIf you did not request this, please ignore this email.\n\nDRT Life Sciences Security Team`;

  const { transporter: mailTransporter, from } = await getTransporter();

  if (mailTransporter) {
    try {
      const info = await mailTransporter.sendMail({
        from,
        to,
        subject,
        text,
        html
      });
      logger.info(`[EMAIL SERVICE] Password reset OTP sent to ${to}: ${info.messageId}`);
      return { success: true, messageId: info.messageId, isDelivered: true };
    } catch (err) {
      logger.error(`[EMAIL SERVICE] Failed to send email via SMTP: ${err.message}`);
      return { success: false, isDelivered: false, simulated: false, error: err.message };
    }
  }

  // Unconfigured fallback (local dev / testing)
  logOtpToConsole(to, otp, expiresInMinutes);
  return { success: true, isDelivered: false, simulated: true };
}

function logOtpToConsole(to, otp, expiresInMinutes) {
  console.log('\n======================================================');
  console.log(' [EMAIL SERVICE] PASSWORD RESET OTP (SIMULATED)');
  console.log('======================================================');
  console.log(` To:      ${to}`);
  console.log(` OTP:     ${otp}`);
  console.log(` Expires: ${expiresInMinutes} minutes`);
  console.log('======================================================\n');
}

export default {
  sendPasswordResetOtpEmail,
  getSmtpConfigForAdmin,
  saveSmtpConfig,
  testSmtpConnection,
  loadActiveSmtpConfig,
  resetTransporterCache
};
