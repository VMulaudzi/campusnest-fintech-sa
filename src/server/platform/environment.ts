export type PlatformEnvironment = {
  databaseUrl?: string;
  clerkPublishableKey?: string;
  clerkSecretKey?: string;
  awsRegion?: string;
  awsS3Bucket?: string;
  awsSesFromEmail?: string;
  awsBedrockModelId?: string;
  cronSecret?: string;
  appBaseUrl?: string;
};

export function getPlatformEnvironment(): PlatformEnvironment {
  return {
    databaseUrl: process.env.DATABASE_URL,
    clerkPublishableKey: process.env.CLERK_PUBLISHABLE_KEY,
    clerkSecretKey: process.env.CLERK_SECRET_KEY,
    awsRegion: process.env.AWS_REGION,
    awsS3Bucket: process.env.AWS_S3_BUCKET,
    awsSesFromEmail: process.env.AWS_SES_FROM_EMAIL,
    awsBedrockModelId: process.env.AWS_BEDROCK_MODEL_ID,
    cronSecret: process.env.CRON_SECRET,
    appBaseUrl:
      process.env.APP_BASE_URL ??
      process.env.PUBLIC_SITE_URL ??
      process.env.APP_URL,
  };
}

export function requireEnvironment(name: keyof PlatformEnvironment): string {
  const value = getPlatformEnvironment()[name];
  if (!value) throw new Error(`Required platform configuration is missing: ${name}`);
  return value;
}
