// Files people attach while making a task (Quick add): photos and PDFs only, checked here before anything is
// uploaded. The server has its own size limit (ATTACHMENT_MAX_SIZE, 10 MB by default); this one matches it.

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_FILES = 10;

const TYPES = {
  'application/pdf': 'pdf',
  'image/jpeg': 'image',
  'image/jpg': 'image',
  'image/png': 'image',
  'image/webp': 'image',
};
const EXTENSIONS = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

/** What the file picker offers (types and extensions: some Android pickers only match on the extension). */
export const ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp';

/** The file's type, from the browser or (when the browser gives none) from its extension. */
export function typeOf(file) {
  if (file?.type && TYPES[file.type]) return file.type;
  const ext = String(file?.name || '').split('.').pop().toLowerCase();
  return EXTENSIONS[ext] || file?.type || '';
}

export const isImageFile = (file) => TYPES[typeOf(file)] === 'image';

/** Why this file cannot be attached, or null when it can. */
export function fileProblem(file) {
  if (!file) return 'No file';
  if (!TYPES[typeOf(file)]) return `${file.name || 'That file'}: only PDF, JPG, PNG and WebP can be attached`;
  if (!file.size) return `${file.name || 'That file'} is empty`;
  if (file.size > MAX_FILE_BYTES) return `${file.name || 'That file'} is larger than ${Math.round(MAX_FILE_BYTES / 1048576)} MB`;
  return null;
}

/** Same name, size and date: the same file picked twice. */
export const fileKey = (file) => `${file.name}|${file.size}|${file.lastModified || 0}`;

/**
 * A pasted screenshot arrives as "image.png" (or with no name): give it a readable one. The browser's File may
 * also lack a type; the one read from the name is kept so the server accepts it.
 */
export function namedFile(file) {
  const type = typeOf(file);
  const plain = !file.name || /^image\.(png|jpe?g|webp)$/i.test(file.name);
  if (!plain && file.type === type) return file;
  const stamp = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const ext = Object.keys(EXTENSIONS).find((e) => EXTENSIONS[e] === type) || 'png';
  const name = plain
    ? `Pasted image ${stamp.getFullYear()}-${pad(stamp.getMonth() + 1)}-${pad(stamp.getDate())} ${pad(stamp.getHours())}.${pad(stamp.getMinutes())}.${pad(stamp.getSeconds())}.${ext}`
    : file.name;
  try {
    return new File([file], name, { type, lastModified: file.lastModified || Date.now() });
  } catch {
    return file; // very old browsers without the File constructor
  }
}

/** The files carried by a paste or a drop (clipboardData / dataTransfer). */
export function filesFrom(transfer) {
  if (!transfer) return [];
  const out = [...(transfer.files || [])];
  if (!out.length && transfer.items) {
    for (const item of transfer.items) {
      if (item.kind === 'file') { const f = item.getAsFile(); if (f) out.push(f); }
    }
  }
  return out;
}

/** True while something being dragged over the page holds files (not text or a board card). */
export const dragHasFiles = (e) => [...(e?.dataTransfer?.types || [])].includes('Files');

/**
 * Open the browser's file picker for photos and PDFs. On a phone the browser offers the gallery, the camera
 * and the files app. Resolves with the chosen files ([] when nothing was chosen). Call it straight from a tap:
 * iOS opens a picker only from one.
 */
export function pickFiles({ multiple = true } = {}) {
  if (typeof document === 'undefined') return Promise.resolve([]);
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = ACCEPT;
    input.multiple = multiple;
    // Kept in the page until it is used: some mobile browsers drop the change event of a detached input.
    input.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(input);
    const done = (files) => { input.remove(); resolve(files); };
    input.onchange = () => done([...(input.files || [])]);
    input.oncancel = () => done([]);
    input.click();
  });
}
