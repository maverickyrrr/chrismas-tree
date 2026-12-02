import { maxPhotoBytes, photoRoute } from '../shared/postcards';

export interface PhotoStore {
  put(key: string, data: Uint8Array): Promise<void>;
  get(key: string): Promise<NonNullable<ConstructorParameters<typeof Response>[0]> | null>;
}

// The writer always exports a JPEG. Check the actual frame and dimensions
// before a byte can become a public image, independently of the file extension.
export function decodePhoto(encoded: unknown) {
  if (typeof encoded !== 'string' || !encoded.startsWith('data:image/jpeg;base64,') || encoded.length > 24 + Math.ceil(maxPhotoBytes * 4/3)) return null;
  let raw: string;
  try { raw = atob(encoded.slice(23)); } catch { return null; }
  const data = Uint8Array.from(raw, ch => ch.charCodeAt(0));
  if (data.length < 16 || data.length > maxPhotoBytes || data[0] !== 255 || data[1] !== 216 ||
      data.at(-2) !== 255 || data.at(-1) !== 217) return null;
  let p = 2;
  while (p + 8 < data.length && data[p] === 255) {
    const marker = data[p+1];
    const length = data[p+2]*256 + data[p+3];
    if (length < 2 || p + length + 2 > data.length) return null;
    if (marker === 192 || marker === 194) {
      const height = data[p+5]*256 + data[p+6], width = data[p+7]*256 + data[p+8];
      return height > 0 && height <= 1440 && width > 0 && width <= 1440 ? data : null;
    }
    if (marker === 218) return null;
    p += length + 2;
  }
  return null;
}

export async function photoResponse(request: Request, store: PhotoStore) {
  if (!['HEAD','GET'].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  const key = new URL(request.url).pathname.slice(photoRoute.length);
  if (!/^[a-f0-9]{64}\.jpg$/.test(key)) return new Response(null, { status: 404 });
  const body = await store.get(key);
  if (!body) return new Response(null, { status: 404 });
  return new Response(request.method === 'HEAD' ? null : body, { headers: {
    'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=31536000, immutable',
  } });
}
