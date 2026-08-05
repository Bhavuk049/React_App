const RESEND_API_URL = "https://api.resend.com/emails";

// Railway blocks outbound SMTP entirely (ports 25/465/587 all silently time out),
// so mail goes through Resend's HTTPS API instead of raw SMTP.
async function sendViaResend({ from, to, subject, text }) {
  const response = await fetch(RESEND_API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to: [to], subject, text }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Resend API error (${response.status}): ${body}`);
  }
}

export async function sendOtpEmail(email, code) {
  const from = process.env.MAIL_FROM || "TheUniqPick <onboarding@resend.dev>";
  const subject = "Your TheUniqPick verification code";
  const text = `Your verification code is ${code}. It expires in 10 minutes.`;

  if (process.env.NODE_ENV !== "production" || !process.env.RESEND_API_KEY) {
    // Dev fallback: outside production (or Resend unconfigured), just log the email instead of
    // sending it — keeps testing free and avoids hammering a real inbox with repeated OTPs.
    console.log(`[mailer:dev] to=${email} subject="${subject}"\n${text}`);
    return { delivered: false };
  }

  await sendViaResend({ from, to: email, subject, text });
  return { delivered: true };
}
