const nodemailer = require('nodemailer');

function configuredMailer() {
  const { SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_PORT = '587', EMAIL_FROM = SMTP_USER } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    const error = new Error('Email delivery is unavailable.');
    error.status = 503;
    throw error;
  }
  const transport = nodemailer.createTransport({
    host: SMTP_HOST, port: Number(SMTP_PORT), secure: SMTP_PORT === '465', requireTLS: SMTP_PORT !== '465',
    auth: { user: SMTP_USER, pass: SMTP_PASS }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
  });
  return message => transport.sendMail({ from: EMAIL_FROM, ...message });
}

module.exports = { configuredMailer };
