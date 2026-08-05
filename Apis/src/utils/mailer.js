import dns from "node:dns/promises";
import nodemailer from "nodemailer";

let usingRealTransport = false;

async function buildTransporter() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;

  if (process.env.NODE_ENV !== "production" || !SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS) {
    // Dev fallback: outside production (or SMTP unconfigured), just log the email instead of sending it
    // — keeps testing free and avoids hammering a real inbox with repeated OTPs.
    usingRealTransport = false;
    return { sendMail: async (mail) => console.log(`[mailer:dev] to=${mail.to} subject="${mail.subject}"\n${mail.text}`) };
  }

  // nodemailer decides whether to even attempt IPv4 by inspecting os.networkInterfaces(),
  // which misreads Railway's container networking as IPv4-less — so it only ever queries
  // AAAA records for smtp.gmail.com, and Railway has no outbound route to that IPv6
  // address. Resolve the A record ourselves and connect to that IP directly to sidestep it.
  const { address } = await dns.lookup(SMTP_HOST, { family: 4 });
  usingRealTransport = true;
  return nodemailer.createTransport({
    host: address,
    port: Number(SMTP_PORT),
    secure: Number(SMTP_PORT) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
    tls: { servername: SMTP_HOST },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 10_000,
  });
}

export async function sendOtpEmail(email, code) {
  const mail = {
    from: process.env.MAIL_FROM || "TheUniqPick <no-reply@theuniqpick.local>",
    to: email,
    subject: "Your TheUniqPick verification code",
    text: `Your verification code is ${code}. It expires in 10 minutes.`,
  };

  const transporter = await buildTransporter();
  await transporter.sendMail(mail);
  return { delivered: usingRealTransport };
}
