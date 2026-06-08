import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { config } from "../config.js";
import { getR2Client } from "../plugins/r2.js";

const CACHE_CONTROL = "public, max-age=2592000";

/**
 * Upload a buffer to R2 and return the public HTTPS URL.
 * @param key S3 object key (no leading slash), e.g. `logos/<merchantId>/file.jpg`
 */
export async function uploadFile(file: Buffer, key: string, contentType: string): Promise<string> {
  const r2 = config.r2;
  const s3 = getR2Client();
  if (!r2 || !s3) {
    throw new Error("R2 is not configured; set R2_* environment variables.");
  }

  await s3.send(
    new PutObjectCommand({
      Bucket: r2.bucketName,
      Key: key,
      Body: file,
      ContentType: contentType,
      CacheControl: CACHE_CONTROL,
    }),
  );

  return `${r2.publicUrl}/${key.replace(/^\//, "")}`;
}

export async function deleteFile(key: string): Promise<void> {
  const r2 = config.r2;
  const s3 = getR2Client();
  if (!r2 || !s3) return;

  await s3.send(
    new DeleteObjectCommand({
      Bucket: r2.bucketName,
      Key: key.replace(/^\//, ""),
    }),
  );
}
