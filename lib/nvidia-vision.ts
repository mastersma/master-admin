// AI ko bhejne se pehle photo chhoti karta hai, taaki jawab jaldi aaye

/**
 * Fetches a photo and returns a base64 data: URI. The photo is shrunk to max
 * 1024px JPEG with sharp (already a dependency) so the vision call is faster;
 * if sharp is unavailable the original is sent, unless it is too big.
 */
export async function fetchImageAsDataUri(imageUrl: string, maxFetchMs = 8_000): Promise<string | null> {
  const res = await fetch(imageUrl, { signal: AbortSignal.timeout(maxFetchMs) });
  if (!res.ok) return null;
  const original = Buffer.from(await res.arrayBuffer());
  const mimeType = res.headers.get('content-type') || 'image/jpeg';

  try {
    const sharpModule: any = await import('sharp');
    const sharp = sharpModule.default ?? sharpModule;
    const small: Buffer = await sharp(original)
      .rotate()
      .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
    return `data:image/jpeg;base64,${small.toString('base64')}`;
  } catch (err) {
    console.error('[nvidia-vision] image resize failed, using original:', err);
    if (original.length > 3_000_000) return null; // too heavy to send inline
    return `data:${mimeType};base64,${original.toString('base64')}`;
  }
}
