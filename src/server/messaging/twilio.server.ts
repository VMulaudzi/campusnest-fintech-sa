import twilio from "twilio";

function credentials() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!accountSid || !authToken) {
    throw new Error("Required platform configuration is missing: Twilio credentials");
  }
  return { accountSid, authToken };
}

export async function sendTwilioWhatsAppMessage(input: { to: string; body: string }) {
  const { accountSid, authToken } = credentials();
  const from = process.env.TWILIO_WHATSAPP_FROM;
  if (!from) throw new Error("Required platform configuration is missing: TWILIO_WHATSAPP_FROM");
  const fromValue = from.startsWith("whatsapp:") ? from : `whatsapp:${from}`;
  return twilio(accountSid, authToken).messages.create({
    to: input.to.startsWith("whatsapp:") ? input.to : `whatsapp:${input.to}`,
    from: fromValue,
    body: input.body,
  });
}

export async function sendTwilioMessage(input: { to: string; body: string }) {
  const { accountSid, authToken } = credentials();
  const from = process.env.TWILIO_SMS_FROM;
  if (!from) throw new Error("Required platform configuration is missing: TWILIO_SMS_FROM");
  return twilio(accountSid, authToken).messages.create({
    to: input.to,
    from,
    body: input.body,
  });
}
