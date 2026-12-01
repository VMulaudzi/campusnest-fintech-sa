import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses";
import { requireEnvironment } from "@/server/platform/environment";

export async function sendEmail(input: {
  from?: string;
  to: string[];
  subject: string;
  text?: string;
  html?: string;
}): Promise<{ id: string | null }> {
  const region = requireEnvironment("awsRegion");
  const source = input.from ?? requireEnvironment("awsSesFromEmail");
  const ses = new SESClient({ region });
  const out = await ses.send(
    new SendEmailCommand({
      Destination: { ToAddresses: input.to },
      Source: source,
      Message: {
        Subject: { Data: input.subject, Charset: "UTF-8" },
        Body: {
          ...(input.text !== undefined ? { Text: { Data: input.text, Charset: "UTF-8" } } : {}),
          ...(input.html ? { Html: { Data: input.html, Charset: "UTF-8" } } : {}),
        },
      },
    }),
  );
  return { id: out.MessageId ?? null };
}

export async function sendSesEmail(input: {
  to: string[];
  subject: string;
  text: string;
  html?: string;
}): Promise<{ id: string | null }> {
  const region = requireEnvironment("awsRegion");
  const from = requireEnvironment("awsSesFromEmail");
  const ses = new SESClient({ region });
  const out = await ses.send(
    new SendEmailCommand({
      Destination: { ToAddresses: input.to },
      Source: from,
      Message: {
        Subject: { Data: input.subject, Charset: "UTF-8" },
        Body: {
          Text: { Data: input.text, Charset: "UTF-8" },
          ...(input.html ? { Html: { Data: input.html, Charset: "UTF-8" } } : {}),
        },
      },
    }),
  );
  return { id: out.MessageId ?? null };
}
