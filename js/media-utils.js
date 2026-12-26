/**
 * ManholeGuard v2.0 — Client-Side Media Processing Utilities
 * - Photo compression via HTML5 Canvas (keeps uploads fast on 4G, Paper #5)
 * - Short video validation: max 15 seconds duration & max 15 MB file size
 * - Safe DataURL/Blob generation for Demo Mode & Firebase Storage uploads
 */

export const MAX_IMAGE_DIM = 960;
export const IMAGE_QUALITY = 0.65;
export const VIDEO_UPLOAD_DISABLED_NOTE = 'Video uploads disabled in Spark-plan pilot mode.';
export const MAX_VIDEO_SECONDS = 15;
export const MAX_VIDEO_BYTES = 15 * 1024 * 1024; // 15 MB
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
export const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Compress a photo File on the client using Canvas.
 * Returns { blob, dataUrl, fileName, originalBytes, compressedBytes, width, height, contentType }.
 */
export async function compressImageFile(file) {
  if (!file) throw new Error('No image file selected.');
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new Error('Only JPEG, PNG, or WebP photos are supported.');
  }

  const dataUrlInput = await readFileAsDataUrl(file);
  const img = await loadImage(dataUrlInput);

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > MAX_IMAGE_DIM || height > MAX_IMAGE_DIM) {
    const scale = Math.min(MAX_IMAGE_DIM / width, MAX_IMAGE_DIM / height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, width, height);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', IMAGE_QUALITY));
  const compressedDataUrl = canvas.toDataURL('image/jpeg', IMAGE_QUALITY);
  const safeBase = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.[^.]+$/, '');

  return {
    blob,
    dataUrl: compressedDataUrl,
    fileName: `${safeBase || 'evidence'}_compressed.jpg`,
    originalBytes: file.size,
    compressedBytes: blob ? blob.size : Math.round((compressedDataUrl.length * 3) / 4),
    width,
    height,
    contentType: 'image/jpeg'
  };
}

/**
 * Validate a short video file (<= 15 MB, <= 15 seconds) and capture a preview frame.
 */
export async function validateVideoFile(file) {
  if (!file) throw new Error('No video file selected.');
  if (!ALLOWED_VIDEO_TYPES.includes(file.type)) {
    throw new Error('Only MP4, WebM, or MOV short videos are allowed.');
  }
  if (file.size > MAX_VIDEO_BYTES) {
    throw new Error(`Video exceeds 15 MB limit (${formatBytes(file.size)}). Please trim or compress.`);
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const meta = await readVideoMetadata(objectUrl);
    if (meta.duration > MAX_VIDEO_SECONDS + 0.4) {
      throw new Error(`Video is ${meta.duration.toFixed(1)}s long. Maximum allowed duration is ${MAX_VIDEO_SECONDS} seconds.`);
    }
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    return {
      file,
      objectUrl,
      fileName: safeName,
      bytes: file.size,
      duration: Math.round(meta.duration * 10) / 10,
      width: meta.width,
      height: meta.height,
      contentType: file.type
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Invalid or corrupted image file.'));
    img.src = src;
  });
}

function readVideoMetadata(src) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    const timer = setTimeout(() => reject(new Error('Timed out reading video duration.')), 6000);
    video.onloadedmetadata = () => {
      clearTimeout(timer);
      resolve({
        duration: Number.isFinite(video.duration) ? video.duration : 0,
        width: video.videoWidth || 0,
        height: video.videoHeight || 0
      });
    };
    video.onerror = () => {
      clearTimeout(timer);
      reject(new Error('Could not decode video file. Please use MP4 or WebM.'));
    };
    video.src = src;
  });
}
