export type PlatformEnvironment = {
  supabaseUrl?: string;
  supabasePublishableKey?: string;
  supabaseServiceRoleKey?: string;
  awsRegion?: string;
  awsSesFromEmail?: string;
  awsBedrockModelId?: string;
  cronSecret?: string;
  appBaseUrl?: string;
};

export function getPlatformEnvironment(): PlatformEnvironment {
  return {
    supabaseUrl: process.env.SUPABASE_URL,
    supabasePublishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
    supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    awsRegion: process.env.AWS_REGION,
    awsSesFromEmail: process.env.AWS_SES_FROM_EMAIL,
    awsBedrockModelId: process.env.AWS_BEDROCK_MODEL_ID,
    cronSecret: process.env.CRON_SECRET,
    appBaseUrl: process.env.APP_BASE_URL ?? process.env.PUBLIC_SITE_URL ?? process.env.APP_URL,
  };
}

export function requireEnvironment(name: keyof PlatformEnvironment): string {
  const value = getPlatformEnvironment()[name];
  if (!value) throw new Error(`Required platform configuration is missing: ${name}`);
  return value;
}
