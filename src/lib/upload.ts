export const MAX_RAW_BODY_BYTES = Math.floor(3.2 * 1024 * 1024); // 3.2 MB
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

const ALLOWED_IMAGE_MIMES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export type BoundedBodyResult<T = unknown> =
  | { ok: true; data: T; rawBytes: number }
  | { ok: false; status: 400 | 413; error: string };

/**
 * Reads a bounded JSON request body, checking `Content-Length` AND streaming
 * byte count before calling `JSON.parse()` so oversized payloads return HTTP 413.
 */
export async function readBoundedJsonBody<T = unknown>(
  request: Request,
  maxBytes: number = MAX_RAW_BODY_BYTES
): Promise<BoundedBodyResult<T>> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return {
        ok: false,
        status: 413,
        error: `Request body exceeds maximum size of ${maxBytes} bytes`,
      };
    }
  }

  let totalBytes = 0;
  const chunks: Uint8Array[] = [];

  if (request.body) {
    const reader = request.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > maxBytes) {
            await reader.cancel().catch(() => undefined);
            return {
              ok: false,
              status: 413,
              error: `Request body exceeds maximum size of ${maxBytes} bytes`,
            };
          }
          chunks.push(value);
        }
      }
    } catch {
      return {
        ok: false,
        status: 400,
        error: 'Failed to read request body stream',
      };
    }
  } else {
    const buf = new Uint8Array(await request.arrayBuffer());
    totalBytes = buf.byteLength;
    if (totalBytes > maxBytes) {
      return {
        ok: false,
        status: 413,
        error: `Request body exceeds maximum size of ${maxBytes} bytes`,
      };
    }
    chunks.push(buf);
  }

  const combined = Buffer.concat(chunks);
  const text = combined.toString('utf8').trim();
  if (!text) {
    return {
      ok: false,
      status: 400,
      error: 'Empty JSON body',
    };
  }

  try {
    const parsed = JSON.parse(text) as T;
    return { ok: true, data: parsed, rawBytes: totalBytes };
  } catch {
    return {
      ok: false,
      status: 400,
      error: 'Malformed JSON body',
    };
  }
}

/**
 * Same bounded byte reading as `readBoundedJsonBody`, but treats an empty body
 * as `{}` so optional-body POST endpoints work with or without a JSON payload.
 */
export async function readOptionalBoundedJsonBody<T = Record<string, unknown>>(
  request: Request,
  maxBytes: number = 64 * 1024
): Promise<BoundedBodyResult<T>> {
  const res = await readBoundedJsonBody<T>(request, maxBytes);
  if (!res.ok && res.status === 400 && res.error === 'Empty JSON body') {
    return { ok: true, data: {} as T, rawBytes: 0 };
  }
  return res;
}

function detectImageMimeFromMagicBytes(bytes: Buffer): AllowedImageMime | null {
  // JPEG: FF D8 FF
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: 'RIFF' at 0..3 AND 'WEBP' at 8..11
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

export type ImageValidationResult =
  | {
      ok: true;
      mime: AllowedImageMime;
      sizeBytes: number;
      base64: string;
      dataUrl: string;
    }
  | {
      ok: false;
      status: 400;
      error: string;
    };

/**
 * Validates an uploaded base64 or data-URL image:
 * - Allows ONLY image/jpeg, image/png, image/webp
 * - Enforces <= 2 MB decoded size
 * - Verifies strict magic bytes (rejecting spoofed MIME headers, SVG, HTML, etc.)
 */
export function validateUploadedImage(
  dataUrlOrBase64: string,
  declaredMime?: string
): ImageValidationResult {
  const trimmed = dataUrlOrBase64.trim();
  if (!trimmed) {
    return { ok: false, status: 400, error: 'Empty image payload' };
  }

  let dataUrlMime: string | undefined;
  let base64Payload = trimmed;

  if (trimmed.startsWith('data:')) {
    const match = /^data:([^;]+);base64,(.+)$/is.exec(trimmed);
    if (!match) {
      return {
        ok: false,
        status: 400,
        error: 'Invalid image data URL format; base64 encoding required',
      };
    }
    dataUrlMime = match[1].trim().toLowerCase();
    base64Payload = match[2].trim();
  }

  const normalizedDeclared = declaredMime?.trim().toLowerCase();
  if (normalizedDeclared && !ALLOWED_IMAGE_MIMES.has(normalizedDeclared)) {
    return {
      ok: false,
      status: 400,
      error: `Unsupported image MIME type "${normalizedDeclared}"`,
    };
  }
  if (dataUrlMime && !ALLOWED_IMAGE_MIMES.has(dataUrlMime)) {
    return {
      ok: false,
      status: 400,
      error: `Unsupported data URL MIME type "${dataUrlMime}"`,
    };
  }

  const cleanedBase64 = base64Payload.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleanedBase64) || cleanedBase64.length % 4 !== 0) {
    return {
      ok: false,
      status: 400,
      error: 'Invalid base64 image payload',
    };
  }

  // Fast pre-decode size bound check
  const estimatedDecodedBytes = Math.floor((cleanedBase64.length * 3) / 4);
  if (estimatedDecodedBytes > MAX_IMAGE_BYTES + 4) {
    return {
      ok: false,
      status: 400,
      error: 'Decoded image exceeds maximum 2 MB limit',
    };
  }

  const bytes = Buffer.from(cleanedBase64, 'base64');
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      status: 400,
      error: 'Decoded image must be between 1 byte and 2 MB',
    };
  }

  const detectedMime = detectImageMimeFromMagicBytes(bytes);
  if (!detectedMime) {
    return {
      ok: false,
      status: 400,
      error: 'Invalid or unsupported image magic bytes; only JPEG, PNG, and WebP are accepted',
    };
  }

  if (dataUrlMime && dataUrlMime !== detectedMime) {
    return {
      ok: false,
      status: 400,
      error: `Spoofed image MIME: header says "${dataUrlMime}" but magic bytes are "${detectedMime}"`,
    };
  }
  if (normalizedDeclared && normalizedDeclared !== detectedMime) {
    return {
      ok: false,
      status: 400,
      error: `Spoofed image MIME: declared "${normalizedDeclared}" but magic bytes are "${detectedMime}"`,
    };
  }

  return {
    ok: true,
    mime: detectedMime,
    sizeBytes: bytes.length,
    base64: cleanedBase64,
    dataUrl: `data:${detectedMime};base64,${cleanedBase64}`,
  };
}
