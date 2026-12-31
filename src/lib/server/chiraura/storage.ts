/**
 * R2 keys are random and unrelated to database ids / public ids.
 * The bucket is private; objects are only served through Worker routes
 * that check visibility first.
 */
export function createR2Key(): string {
  return `chiraura/${crypto.randomUUID()}`;
}

export async function putImage(bucket: R2Bucket, key: string, data: ArrayBuffer): Promise<void> {
  await bucket.put(key, data, {
    httpMetadata: { contentType: "image/webp" },
  });
}

export async function deleteImages(bucket: R2Bucket, keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  await bucket.delete(keys);
}
