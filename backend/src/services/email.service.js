import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { query } from '../db/pool.js';
import { logger } from '../utils/logger.js';

let transporter = null;

function getTransporter() {
  if (!env.smtp.host || !env.smtp.user || !env.smtp.pass) {
    return null;
  }
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.port === 465,
      auth: {
        user: env.smtp.user,
        pass: env.smtp.pass,
      },
    });
  }
  return transporter;
}

export async function sendEmailNotification({ to, subject, text, jobId = null }) {
  const mailer = getTransporter();
  let deliveryMode = 'simulated';
  let status = 'sent';

  if (mailer) {
    try {
      await mailer.sendMail({
        from: env.smtp.from,
        to,
        subject,
        text,
      });
      deliveryMode = 'smtp';
    } catch (err) {
      status = 'failed';
      logger.error({ err: err.message, to, subject }, 'SMTP email delivery failed');
    }
  } else {
    logger.info({ to, subject }, 'Simulated email notification logged');
  }

  await query(
    `INSERT INTO notification_logs (recipient_email, subject, body_preview, channel, delivery_mode, status, job_id)
     VALUES ($1, $2, $3, 'email', $4, $5, $6)`,
    [to, subject, text.slice(0, 500), deliveryMode, status, jobId]
  );

  return { deliveryMode, status };
}
