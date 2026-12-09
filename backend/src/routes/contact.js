import express from 'express';
import { z } from 'zod';
import { ContactMessage } from '../models/ContactMessage.js';
import { env, mailConfigured } from '../config/env.js';
import { publicFormLimiter } from '../middleware/rateLimits.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/http.js';
import { sendMail } from '../services/mailer.js';

const router = express.Router();

const contactSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name.').max(120),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  subject: z.string().trim().max(200).optional().default(''),
  message: z.string().trim().min(10, 'Tell us a little more (at least 10 characters).').max(5000)
});

router.post(
  '/',
  publicFormLimiter,
  validate(contactSchema),
  asyncHandler(async (req, res) => {
    const contact = await ContactMessage.create(req.body);

    if (mailConfigured) {
      const recipient = env.SMTP_USER || env.SMTP_FROM;
      sendMail({
        to: recipient,
        subject: `MyStudy AI contact: ${contact.subject || 'New message'}`,
        text: `From: ${contact.name} <${contact.email}>\n\n${contact.message}`,
        html: `<p><strong>From:</strong> ${contact.name} &lt;${contact.email}&gt;</p><p>${contact.message.replace(/\n/g, '<br/>')}</p>`
      }).catch(() => {});
    }

    res.status(201).json({
      success: true,
      message: 'Thanks for reaching out! Your message has been received.'
    });
  })
);

export default router;
