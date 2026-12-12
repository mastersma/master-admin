// Sirf server par use karein. Keys Vercel env me hain.
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

function env(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Vercel me ${name} set nahi hai.`);
  return value;
}

function client() {
  return new S3Client({
    region: "auto",
    endpoint: `https://${env("MASTER_R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: env("MASTER_R2_ACCESS_KEY_ID"),
      secretAccessKey: env("MASTER_R2_SECRET_ACCESS_KEY"),
    },
    requestChecksumCalculation: "WHEN_REQUIRED",
  });
}

export function uploadUrl(key: string, contentType: string) {
  return getSignedUrl(
    client(),
    new PutObjectCommand({ Bucket: env("MASTER_R2_BUCKET_NAME"), Key: key, ContentType: contentType }),
    { expiresIn: 300 }
  );
}

export function viewUrl(key: string) {
  return getSignedUrl(
    client(),
    new GetObjectCommand({ Bucket: env("MASTER_R2_BUCKET_NAME"), Key: key }),
    { expiresIn: 3600 }
  );
}
