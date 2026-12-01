import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { requireEnvironment } from "@/server/platform/environment";

function converseText(output: { output?: { message?: { content?: Array<{ text?: string }> } } }): string {
  const parts = output.output?.message?.content ?? [];
  return parts.map((part) => part.text ?? "").join("").trim();
}

const DEFAULT_MAX_TOKENS = 1000;

/** Chat-style completion: ordered user/assistant turns, Bedrock model from AWS_BEDROCK_MODEL_ID. */
export async function chatWithBedrock(input: {
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  system?: string;
  maxTokens?: number;
}): Promise<string> {
  const modelId = requireEnvironment("awsBedrockModelId");
  const region = requireEnvironment("awsRegion");
  const client = new BedrockRuntimeClient({ region });
  const out = await client.send(
    new ConverseCommand({
      modelId,
      system: input.system ? [{ text: input.system }] : undefined,
      messages: input.messages.map((m) => ({ role: m.role, content: [{ text: m.content }] })),
      inferenceConfig: { maxTokens: input.maxTokens ?? DEFAULT_MAX_TOKENS },
    }),
  );
  return converseText(out as never);
}

/** Single-prompt completion (plain text out), Bedrock model from AWS_BEDROCK_MODEL_ID. */
export async function completeWithBedrock(input: { prompt: string; maxTokens?: number }): Promise<string> {
  return chatWithBedrock({ messages: [{ role: "user", content: input.prompt }], maxTokens: input.maxTokens });
}

export async function converseWithBedrock(input: {
  modelId: string;
  system?: string;
  prompt: string;
  maxTokens?: number;
}) {
  const region = requireEnvironment("awsRegion");
  const client = new BedrockRuntimeClient({ region });
  return client.send(
    new ConverseCommand({
      modelId: input.modelId,
      system: input.system ? [{ text: input.system }] : undefined,
      messages: [{ role: "user", content: [{ text: input.prompt }] }],
      inferenceConfig: { maxTokens: input.maxTokens ?? 1000 },
    }),
  );
}
