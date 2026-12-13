// Sending an email. With the bank's email (SMTP) settings in .env the email is really sent.
// Without them the system is in "preview mode": each email is saved as files in backend/.email-preview/
// (an .html file to open in a browser, the full .eml, and any attachments) so it can be checked first.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer, { type Transporter } from 'nodemailer';

const num = (v: string | undefined, fallback: number) => (v && !Number.isNaN(Number(v)) ? Number(v) : fallback);

export const emailConfig = {
  host: process.env.SMTP_HOST?.trim() || '',
  port: num(process.env.SMTP_PORT, 587),
  /** true for port 465; port 587 upgrades to an encrypted connection by itself. */
  secure: process.env.SMTP_SECURE === 'true',
  user: process.env.SMTP_USER?.trim() || '',
  pass: process.env.SMTP_PASS || '',
  from: process.env.EMAIL_FROM?.trim() || 'Unit Attendance <attendance@example.com>',
  /** Tries after the first one fails, and the wait between them. */
  retries: num(process.env.EMAIL_RETRIES, 3),
  retryMinutes: num(process.env.EMAIL_RETRY_MINUTES, 5),
  previewDir: fileURLToPath(new URL('../../.email-preview/', import.meta.url)),
};

export const emailMode = (): 'smtp' | 'preview' => (emailConfig.host ? 'smtp' : 'preview');

export interface Attachment {
  filename: string;
  content: Buffer;
  contentType: string;
}
export interface Mail {
  to: string[];
  subject: string;
  html: string;
  text: string;
  attachments: Attachment[];
  /** Used for the preview file names, e.g. "2026-12-14/closing-operations". */
  previewName: string;
}

let smtp: Transporter | null = null;
function smtpTransport() {
  smtp ??= nodemailer.createTransport({
    host: emailConfig.host,
    port: emailConfig.port,
    secure: emailConfig.secure,
    auth: emailConfig.user ? { user: emailConfig.user, pass: emailConfig.pass } : undefined,
    connectionTimeout: 20_000,
    greetingTimeout: 20_000,
    socketTimeout: 60_000,
  });
  return smtp;
}

/** Sends (or, in preview mode, saves) one email. Throws if it couldn't. */
export async function deliver(mail: Mail): Promise<'SENT' | 'SAVED'> {
  const message = { from: emailConfig.from, to: mail.to.join(', '), subject: mail.subject, html: mail.html, text: mail.text, attachments: mail.attachments };
  if (emailMode() === 'smtp') {
    await smtpTransport().sendMail(message);
    return 'SENT';
  }
  const base = path.join(emailConfig.previewDir, mail.previewName);
  await fs.mkdir(path.dirname(base), { recursive: true });
  const eml = await nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows' }).sendMail(message);
  await fs.writeFile(`${base}.eml`, eml.message as Buffer);
  await fs.writeFile(`${base}.html`, mail.html, 'utf8');
  for (const a of mail.attachments) await fs.writeFile(path.join(path.dirname(base), a.filename), a.content);
  return 'SAVED';
}

/** A short, safe error message for the delivery log (never includes the password). */
export function errorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return (emailConfig.pass ? msg.split(emailConfig.pass).join('***') : msg).slice(0, 300);
}
