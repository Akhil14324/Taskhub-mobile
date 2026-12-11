// Pictures pasted or dropped into a chat: what is accepted, and making them lighter before upload.

const MB = 1024 * 1024;
export const UPLOAD_LIMIT = 5 * MB; // the server's limit (UPLOAD_MAX_SIZE)
const SOURCE_LIMIT = 30 * MB; // bigger than this is not worth decoding on a phone
const LIGHT_ENOUGH = 1 * MB; // below this a picture goes up exactly as it is
const MAX_SIDE = 2560;
const TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/bmp'];

/** Why a picture cannot be sent, or null when it can. */
export function pictureProblem(file) {
  if (!TYPES.includes(file.type)) return 'Only PNG, JPG, GIF, WebP and BMP pictures can be pasted.';
  // A GIF is sent untouched (redrawing it would stop the animation).
  if (file.type === 'image/gif' && file.size > UPLOAD_LIMIT) return 'GIFs up to 5 MB can be sent.';
  if (file.size > SOURCE_LIMIT) return 'Pictures up to 30 MB can be pasted.';
  return null;
}

const encode = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));

function draw(image, side, background) {
  const scale = Math.min(1, side / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext('2d');
  if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function shrink(file) {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    // Screenshots stay PNG (sharp text) when that is already small enough.
    if (file.type === 'image/png') {
      const png = await encode(draw(image, MAX_SIDE), 'image/png');
      if (png && png.size <= 2 * MB) return png;
    }
    let out = null;
    for (const [side, quality] of [[MAX_SIDE, 0.9], [MAX_SIDE, 0.8], [1920, 0.8]]) {
      out = await encode(draw(image, side, '#ffffff'), 'image/jpeg', quality);
      if (out && out.size <= UPLOAD_LIMIT) break;
    }
    return out;
  } finally {
    image.close?.();
  }
}

/** The blob to upload and a file name whose ending matches it. Throws when it cannot be made to fit. */
export async function preparePicture(file) {
  let blob = file;
  const asIs = file.type === 'image/gif' || (file.type !== 'image/bmp' && file.size <= LIGHT_ENOUGH);
  if (!asIs) {
    const smaller = await shrink(file).catch(() => null);
    if (smaller && (smaller.size < file.size || file.type === 'image/bmp')) blob = smaller;
  }
  if (blob.size > UPLOAD_LIMIT) throw new Error('This picture is too large to send, even after compressing it.');
  const ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
  const base = file.name && file.name !== 'image.png' ? file.name.replace(/\.[^.]*$/, '') : `pasted_${Date.now()}`;
  return { blob, name: `${base}.${ext}` };
}

/** A fingerprint of the picture's bytes, so the same one is not queued twice. Null when unavailable. */
export async function pictureHash(file) {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The pictures in a paste, or none when the paste is really text. Cells and paragraphs copied from Excel or
 * Word carry a picture of themselves beside the text; there the text is what was meant. A copied picture file
 * may carry its own name as text, which does not count.
 */
export function picturesFromPaste(data) {
  const files = Array.from(data?.items || []).filter((it) => it.kind === 'file').map((it) => it.getAsFile())
    .filter((f) => f && /^image\//.test(f.type));
  if (!files.length) return [];
  const text = (data.getData?.('text/plain') || '').trim();
  if (text && !files.some((f) => f.name && text.endsWith(f.name))) return [];
  return files;
}
