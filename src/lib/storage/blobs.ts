import { createHmac, timingSafeEqual } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getConfig, hasS3Credentials, type AppConfig } from "@/lib/config";
import { BlobError } from "@/lib/errors";

export interface PresignedUpload {
  method: "PUT";
  url: string;
  headers: Record<string, string>;
  expiresInSeconds: number;
}

export interface BlobStore {
  readonly isLocal: boolean;
  putBytes(
    bucket: string,
    key: string,
    data: Uint8Array | Buffer,
    contentType: string
  ): Promise<void>;
  getBytes(bucket: string, key: string): Promise<Buffer>;
  headSize(bucket: string, key: string): Promise<number>;
  delete(bucket: string, key: string): Promise<void>;
  presignUpload(
    bucket: string,
    key: string,
    contentType: string,
    sizeBytes: number
  ): Promise<PresignedUpload>;
}

function sanitizeKeySegment(value: string): string {
  const cleaned = value.replace(/^\/+/, "");
  if (
    !cleaned ||
    cleaned.includes("..") ||
    cleaned.includes("\\") ||
    cleaned.includes("\0")
  ) {
    throw new BlobError(`Invalid blob key: ${value}`);
  }
  return cleaned;
}

export class LocalBlobStore implements BlobStore {
  readonly isLocal = true;
  private readonly rootDir: string;
  private readonly signingSecret: string;

  constructor(rootDir: string, signingSecret: string) {
    this.rootDir = path.resolve(/*turbopackIgnore: true*/ process.cwd(), rootDir);
    this.signingSecret = signingSecret;
  }

  private resolveTarget(bucket: string, key: string): string {
    const safeBucket = sanitizeKeySegment(bucket).replace(/\//g, "_");
    const safeKey = sanitizeKeySegment(key);
    const full = path.resolve(this.rootDir, safeBucket, safeKey);
    const bucketRoot = path.resolve(this.rootDir, safeBucket);
    if (full !== bucketRoot && !full.startsWith(bucketRoot + path.sep)) {
      throw new BlobError(`Path escapes blob root: ${key}`);
    }
    return full;
  }

  async putBytes(
    bucket: string,
    key: string,
    data: Uint8Array | Buffer,
    _contentType: string
  ): Promise<void> {
    void _contentType;
    try {
      const target = this.resolveTarget(bucket, key);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, data);
    } catch (error) {
      if (error instanceof BlobError) throw error;
      throw new BlobError(`Failed to write local blob: ${String(error)}`);
    }
  }

  async getBytes(bucket: string, key: string): Promise<Buffer> {
    try {
      const target = this.resolveTarget(bucket, key);
      return await fs.readFile(target);
    } catch (error) {
      if (error instanceof BlobError) throw error;
      throw new BlobError(`Blob not found: ${key}`);
    }
  }

  async headSize(bucket: string, key: string): Promise<number> {
    try {
      const target = this.resolveTarget(bucket, key);
      const st = await fs.stat(target);
      return st.size;
    } catch (error) {
      if (error instanceof BlobError) throw error;
      throw new BlobError(`Blob not found: ${key}`);
    }
  }

  async delete(bucket: string, key: string): Promise<void> {
    try {
      const target = this.resolveTarget(bucket, key);
      await fs.rm(target, { force: true });
    } catch (error) {
      if (error instanceof BlobError) throw error;
      throw new BlobError(`Failed to delete local blob: ${String(error)}`);
    }
  }

  signUploadParams(
    bucket: string,
    key: string,
    contentType: string,
    sizeBytes: number,
    expiresAtSec: number
  ): string {
    const payload = `${bucket}|${key}|${contentType}|${sizeBytes}|${expiresAtSec}`;
    return createHmac("sha256", this.signingSecret).update(payload).digest("hex");
  }

  verifyUploadSignature(
    bucket: string,
    key: string,
    contentType: string,
    sizeBytes: number,
    expiresAtSec: number,
    sig: string
  ): boolean {
    if (Date.now() / 1000 > expiresAtSec) return false;
    const expected = this.signUploadParams(
      bucket,
      key,
      contentType,
      sizeBytes,
      expiresAtSec
    );
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(sig, "utf8");
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  async presignUpload(
    bucket: string,
    key: string,
    contentType: string,
    sizeBytes: number
  ): Promise<PresignedUpload> {
    const expiresInSeconds = 900;
    const expiresAtSec = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const sig = this.signUploadParams(
      bucket,
      key,
      contentType,
      sizeBytes,
      expiresAtSec
    );
    const qs = new URLSearchParams({
      bucket,
      key: sanitizeKeySegment(key),
      contentType,
      sizeBytes: String(sizeBytes),
      expires: String(expiresAtSec),
      sig,
    });
    return {
      method: "PUT",
      url: `/api/uploads/local?${qs.toString()}`,
      headers: {
        "Content-Type": contentType,
      },
      expiresInSeconds,
    };
  }
}

export class S3BlobStore implements BlobStore {
  readonly isLocal = false;
  private readonly client: S3Client;

  constructor(cfg: AppConfig) {
    this.client = new S3Client({
      endpoint: cfg.s3EndpointUrl,
      region: cfg.s3Region,
      forcePathStyle: true,
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
      credentials: {
        accessKeyId: cfg.s3AccessKeyId,
        secretAccessKey: cfg.s3SecretAccessKey,
      },
    });
  }

  async putBytes(
    bucket: string,
    key: string,
    data: Uint8Array | Buffer,
    contentType: string
  ): Promise<void> {
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: sanitizeKeySegment(key),
          Body: data,
          ContentType: contentType,
        })
      );
    } catch (error) {
      throw new BlobError(`S3 put failed (${key}): ${String(error)}`);
    }
  }

  async getBytes(bucket: string, key: string): Promise<Buffer> {
    try {
      const resp = await this.client.send(
        new GetObjectCommand({
          Bucket: bucket,
          Key: sanitizeKeySegment(key),
        })
      );
      if (!resp.Body) {
        throw new BlobError(`Empty S3 body for ${key}`);
      }
      const bytes = await resp.Body.transformToByteArray();
      return Buffer.from(bytes);
    } catch (error) {
      if (error instanceof BlobError) throw error;
      throw new BlobError(`S3 get failed (${key}): ${String(error)}`);
    }
  }

  async headSize(bucket: string, key: string): Promise<number> {
    try {
      const resp = await this.client.send(
        new HeadObjectCommand({
          Bucket: bucket,
          Key: sanitizeKeySegment(key),
        })
      );
      return Number(resp.ContentLength ?? 0);
    } catch (error) {
      throw new BlobError(`S3 head failed (${key}): ${String(error)}`);
    }
  }

  async delete(bucket: string, key: string): Promise<void> {
    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: bucket,
          Key: sanitizeKeySegment(key),
        })
      );
    } catch (error) {
      throw new BlobError(`S3 delete failed (${key}): ${String(error)}`);
    }
  }

  async presignUpload(
    bucket: string,
    key: string,
    contentType: string,
    sizeBytes: number
  ): Promise<PresignedUpload> {
    try {
      const expiresInSeconds = 900;
      const command = new PutObjectCommand({
        Bucket: bucket,
        Key: sanitizeKeySegment(key),
        ContentType: contentType,
        ContentLength: sizeBytes,
      });
      const url = await getSignedUrl(this.client, command, {
        expiresIn: expiresInSeconds,
      });
      return {
        method: "PUT",
        url,
        headers: {
          "Content-Type": contentType,
        },
        expiresInSeconds,
      };
    } catch (error) {
      throw new BlobError(`S3 presign failed (${key}): ${String(error)}`);
    }
  }
}

let cachedBlobStore: BlobStore | null = null;
let cachedBlobMode: string | null = null;

export function getBlobStore(cfg: AppConfig = getConfig()): BlobStore {
  const s3Ready = hasS3Credentials(cfg);
  const modeKey = s3Ready
    ? `s3:${cfg.s3EndpointUrl}:${cfg.uploadsBucket}:${cfg.mediaBucket}`
    : `local:${cfg.localBlobDir}`;
  if (cachedBlobStore && cachedBlobMode === modeKey) {
    return cachedBlobStore;
  }
  cachedBlobStore = s3Ready
    ? new S3BlobStore(cfg)
    : new LocalBlobStore(cfg.localBlobDir, cfg.localUploadSecret);
  cachedBlobMode = modeKey;
  return cachedBlobStore;
}

export function resetBlobStoreCache(): void {
  cachedBlobStore = null;
  cachedBlobMode = null;
}
