const nodemailer = require('nodemailer');

function createTransport(smtpConfig) {
  return nodemailer.createTransport({
    host: smtpConfig.host,
    port: Number(smtpConfig.port) || 587,
    secure: Number(smtpConfig.port) === 465,
    auth: { user: smtpConfig.user, pass: smtpConfig.password },
  });
}

async function sendMail(smtpConfig, { to, subject, html, fromName, fromEmail, attachments }) {
  const transporter = createTransport(smtpConfig);
  const from = fromName ? `"${fromName}" <${fromEmail || smtpConfig.user}>` : (fromEmail || smtpConfig.user);
  const mailAttachments = (attachments || []).map((a) => ({ filename: a.name, path: a.path }));
  const info = await transporter.sendMail({ from, to, subject, html, attachments: mailAttachments });
  return { messageId: info.messageId };
}

async function verifyTransport(smtpConfig) {
  const transporter = createTransport(smtpConfig);
  await transporter.verify();
  return true;
}

module.exports = { createTransport, sendMail, verifyTransport };
