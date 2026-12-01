import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { requireEnvironment } from "@/server/platform/environment";

function client(region?: string) {
  return new S3Client({ region: region ?? "af-south-1" });
}

export async function createS3UploadUrl(key: string, contentType: string, expiresIn = 300) {
  const region = requireEnvironment("awsRegion");
  const bucket = requireEnvironment("awsS3Bucket");
  return getSignedUrl(
    client(region),
    new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType, ServerSideEncryption: "AES256" }),
    { expiresIn },
  );
}

export async function createS3DownloadUrl(key: string, expiresIn = 300) {
  const region = requireEnvironment("awsRegion");
  const bucket = requireEnvironment("awsS3Bucket");
  return getSignedUrl(client(region), new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn });
}
