// server/utils/mailer.js
//
// Shared SMTP sender (same SMTP_* / MAIL_FROM settings as the invoice email in
// routes/bill.js). isMailConfigured() lets callers skip quietly when the
// server has no SMTP set up.
const nodemailer = require('nodemailer');

let transporter = null;

function isMailConfigured() {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporter;
}

async function sendMail(options) {
  if (!isMailConfigured()) {
    throw Object.assign(new Error('Email is not set up on the server (SMTP settings missing).'), { status: 400 });
  }
  return getTransporter().sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    ...options,
  });
}

// Collects a PDF that a builder writes to a stream into one Buffer.
function pdfToBuffer(build) {
  const { PassThrough } = require('stream');
  return new Promise((resolve, reject) => {
    const pass = new PassThrough();
    const chunks = [];
    pass.on('data', (c) => chunks.push(c));
    pass.on('end', () => resolve(Buffer.concat(chunks)));
    pass.on('error', reject);
    try {
      build(pass);
    } catch (err) {
      reject(err);
    }
  });
}

module.exports = { isMailConfigured, sendMail, pdfToBuffer };
