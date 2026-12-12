import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { validateImageBuffer } from '../../domain/rules.ts';

export const LOCAL_UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

function getS3Config() {
  const bucket = process.env.S3_BUCKET?.trim();
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim();
  const endpoint = process.env.S3_ENDPOINT?.trim();
  const region = process.env.S3_REGION?.trim() || 'auto';
  const publicBaseUrl = process.env.S3_PUBLIC_BASE_URL?.trim();

  if (!bucket || !accessKeyId || !secretAccessKey) {
    return null;
  }
  return { bucket, accessKeyId, secretAccessKey, endpoint, region, publicBaseUrl };
}

export function isS3Configured(): boolean {
  return getS3Config() !== null;
}

export async function uploadValidatedImage(params: {
  buffer: Buffer;
  declaredMime: string;
  folder: 'avatars' | 'products';
  ownerId: string;
}): Promise<{ url: string; mime: string; storage: 's3' | 'local' }> {
  const validation = validateImageBuffer(params.buffer, params.declaredMime);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const safeFileName = `${crypto.randomUUID()}.${validation.ext}`;
  const objectKey = `${params.folder}/${params.ownerId}/${safeFileName}`;
  const s3Config = getS3Config();

  if (s3Config) {
    const client = new S3Client({
      region: s3Config.region,
      endpoint: s3Config.endpoint || undefined,
      credentials: {
        accessKeyId: s3Config.accessKeyId,
        secretAccessKey: s3Config.secretAccessKey,
      },
    });

    await client.send(
      new PutObjectCommand({
        Bucket: s3Config.bucket,
        Key: objectKey,
        Body: params.buffer,
        ContentType: validation.mime,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );

    const baseUrl = s3Config.publicBaseUrl
      ? s3Config.publicBaseUrl.replace(/\/+$/, '')
      : s3Config.endpoint
        ? `${s3Config.endpoint.replace(/\/+$/, '')}/${s3Config.bucket}`
        : `https://${s3Config.bucket}.s3.${s3Config.region}.amazonaws.com`;

    return {
      url: `${baseUrl}/${objectKey}`,
      mime: validation.mime,
      storage: 's3',
    };
  }

  // Confined local disk fallback when S3/R2 secrets are not yet provisioned
  const targetDir = path.resolve(LOCAL_UPLOADS_DIR, params.folder, params.ownerId);
  if (!targetDir.startsWith(LOCAL_UPLOADS_DIR + path.sep)) {
    throw new Error('Ruta de almacenamiento inválida.');
  }
  await fs.mkdir(targetDir, { recursive: true });
  const targetPath = path.resolve(targetDir, safeFileName);
  if (!targetPath.startsWith(LOCAL_UPLOADS_DIR + path.sep)) {
    throw new Error('Ruta de archivo inválida.');
  }
  await fs.writeFile(targetPath, params.buffer);

  return {
    url: `/uploads/${objectKey}`,
    mime: validation.mime,
    storage: 'local',
  };
}
