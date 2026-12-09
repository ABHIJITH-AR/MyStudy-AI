import nodemailer from 'nodemailer';
import { env, mailConfigured } from '../config/env.js';

let transporter = null;

const getTransporter = () => {
  if (!mailConfigured) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000
    });
  }
  return transporter;
};

export const sendMail = async ({ to, subject, text, html }) => {
  const transport = getTransporter();
  if (!transport) return { sent: false, reason: 'SMTP_NOT_CONFIGURED' };
  await transport.sendMail({ from: env.SMTP_FROM, to, subject, text, html });
  return { sent: true };
};

export const sendVerificationEmail = async (to, name, link) =>
  sendMail({
    to,
    subject: 'Verify your MyStudy AI email',
    text: `Hi ${name},\n\nWelcome to MyStudy AI! Verify your email address within 24 hours:\n\n${link}\n\nIf you did not create this account, ignore this email.`,
    html: `<p>Hi ${name},</p><p>Welcome to <strong>MyStudy AI</strong>! Verify your email address within 24 hours:</p><p><a href="${link}">Verify my email</a></p><p>If you did not create this account, ignore this email.</p>`
  });

export const sendPasswordResetEmail = async (to, name, link) =>
  sendMail({
    to,
    subject: 'Reset your MyStudy AI password',
    text: `Hi ${name},\n\nWe received a request to reset your password. This link is valid for 60 minutes:\n\n${link}\n\nIf you did not request this, you can safely ignore this email.`,
    html: `<p>Hi ${name},</p><p>We received a request to reset your password. This link is valid for 60 minutes:</p><p><a href="${link}">Reset my password</a></p><p>If you did not request this, you can safely ignore this email.</p>`
  });

export { mailConfigured };
