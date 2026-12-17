import JSZip from 'jszip';
import { ExtractedFrame } from '../types';

export interface Render4x5Options {
  mode: 'fill' | 'fit' | 'custom';
  zoom: number; // 1.0 = 100%
  panX: number; // -50 to 50 percentage offset
  panY: number; // -50 to 50 percentage offset
  blurBackground?: boolean;
  backgroundColor?: string;
  format?: 'jpg' | 'png';
  quality?: number; // 0.8 - 1.0
}

export const TARGET_4X5_WIDTH = 1080;
export const TARGET_4X5_HEIGHT = 1350;

/**
 * Renders an image into strict 1080x1350 (4:5) format without distortion.
 */
export async function renderTo4x5Canvas(
  imageSrc: string,
  options: Render4x5Options
): Promise<string> {
  const img = new Image();
  img.crossOrigin = 'anonymous';

  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = () => reject(new Error('Failed to load image for 4:5 rendering'));
    img.src = imageSrc;
  });

  const canvas = document.createElement('canvas');
  canvas.width = TARGET_4X5_WIDTH;
  canvas.height = TARGET_4X5_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not get 2D canvas context');

  // Fill default background
  ctx.fillStyle = options.backgroundColor || '#0c0d12';
  ctx.fillRect(0, 0, TARGET_4X5_WIDTH, TARGET_4X5_HEIGHT);

  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;
  const targetAspect = TARGET_4X5_WIDTH / TARGET_4X5_HEIGHT; // 0.8
  const imgAspect = imgW / imgH;

  const mode = options.mode || 'fill';
  const zoom = Math.max(0.5, Math.min(3.0, options.zoom || 1.0));
  const panX = ((options.panX || 0) / 100) * TARGET_4X5_WIDTH;
  const panY = ((options.panY || 0) / 100) * TARGET_4X5_HEIGHT;

  if (mode === 'fit') {
    // Render ambient blurred background if requested
    if (options.blurBackground) {
      ctx.save();
      // Draw zoomed scaled version for ambient background
      ctx.filter = 'blur(40px) brightness(0.65)';
      const bgScale = Math.max(TARGET_4X5_WIDTH / imgW, TARGET_4X5_HEIGHT / imgH) * 1.2;
      const bgW = imgW * bgScale;
      const bgH = imgH * bgScale;
      const bgX = (TARGET_4X5_WIDTH - bgW) / 2;
      const bgY = (TARGET_4X5_HEIGHT - bgH) / 2;
      ctx.drawImage(img, bgX, bgY, bgW, bgH);
      ctx.restore();

      // Subtle vignette over blur
      const grad = ctx.createRadialGradient(
        TARGET_4X5_WIDTH / 2,
        TARGET_4X5_HEIGHT / 2,
        TARGET_4X5_WIDTH * 0.3,
        TARGET_4X5_WIDTH / 2,
        TARGET_4X5_HEIGHT / 2,
        TARGET_4X5_HEIGHT * 0.6
      );
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.4)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, TARGET_4X5_WIDTH, TARGET_4X5_HEIGHT);
    }

    // Draw main subject fitted inside 4:5 bounds without distortion
    const scale = Math.min(TARGET_4X5_WIDTH / imgW, TARGET_4X5_HEIGHT / imgH) * zoom;
    const destW = imgW * scale;
    const destH = imgH * scale;
    const destX = (TARGET_4X5_WIDTH - destW) / 2 + panX;
    const destY = (TARGET_4X5_HEIGHT - destH) / 2 + panY;

    // Soft drop shadow for fitted foreground subject
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 8;
    ctx.drawImage(img, destX, destY, destW, destH);
    ctx.shadowColor = 'transparent';
  } else {
    // Fill / Center-crop mode (covers full 1080x1350)
    const baseScale = Math.max(TARGET_4X5_WIDTH / imgW, TARGET_4X5_HEIGHT / imgH);
    const finalScale = baseScale * zoom;
    const destW = imgW * finalScale;
    const destH = imgH * finalScale;
    const destX = (TARGET_4X5_WIDTH - destW) / 2 + panX;
    const destY = (TARGET_4X5_HEIGHT - destH) / 2 + panY;

    ctx.drawImage(img, destX, destY, destW, destH);
  }

  const format = options.format === 'png' ? 'image/png' : 'image/jpeg';
  const quality = options.quality !== undefined ? options.quality : 0.95;
  return canvas.toDataURL(format, quality);
}

export interface ZipExportProgress {
  current: number;
  total: number;
  percent: number;
  currentFilename: string;
}

/**
 * Creates and triggers download of a organized ZIP archive containing:
 * - Original Frames/
 * - Cleaned Frames/ (if available)
 * - 4x5 Final Images/ (strictly 1080x1350)
 */
export async function createAndDownloadBulkZip(
  projectName: string,
  frames: ExtractedFrame[],
  format: 'jpg' | 'png' = 'jpg',
  quality = 0.95,
  onProgress?: (progress: ZipExportProgress) => void
): Promise<Blob> {
  const zip = new JSZip();
  const safeProjectName = (projectName || 'ReelFrame').replace(/[^a-zA-Z0-9_-]/g, '_');

  const origFolder = zip.folder('Original Frames');
  const cleanFolder = zip.folder('Cleaned Frames');
  const finalFolder = zip.folder('4x5 Final Images');

  const ext = format === 'png' ? 'png' : 'jpg';
  const mime = format === 'png' ? 'image/png' : 'image/jpeg';

  const total = frames.length;

  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    const paddedIndex = String(i + 1).padStart(3, '0');
    const filename = `${safeProjectName}_Frame_${paddedIndex}.${ext}`;

    onProgress?.({
      current: i + 1,
      total,
      percent: Math.round(((i + 1) / total) * 90),
      currentFilename: filename,
    });

    // 1. Original frame
    const origBase64 = frame.dataUrl.replace(/^data:image\/[a-z]+;base64,/, '');
    origFolder?.file(filename, origBase64, { base64: true });

    // 2. Cleaned frame (if frame was cleaned)
    if (frame.isCleaned && frame.cleanedDataUrl) {
      const cleanBase64 = frame.cleanedDataUrl.replace(/^data:image\/[a-z]+;base64,/, '');
      cleanFolder?.file(`${safeProjectName}_Frame_${paddedIndex}_Cleaned.${ext}`, cleanBase64, { base64: true });
    }

    // 3. 4:5 Final Image
    // Use cleaned image if available, else original
    const sourceImage = (frame.isCleaned && frame.cleanedDataUrl) ? frame.cleanedDataUrl : frame.dataUrl;
    const final4x5DataUrl = await renderTo4x5Canvas(sourceImage, {
      mode: frame.cropSettings?.mode || 'fill',
      zoom: frame.cropSettings?.zoom || 1.0,
      panX: frame.cropSettings?.panX || 0,
      panY: frame.cropSettings?.panY || 0,
      blurBackground: frame.cropSettings?.blurBackground ?? true,
      backgroundColor: frame.cropSettings?.backgroundColor || '#0c0d12',
      format,
      quality,
    });

    const finalBase64 = final4x5DataUrl.replace(/^data:image\/[a-z]+;base64,/, '');
    finalFolder?.file(`${safeProjectName}_Frame_${paddedIndex}_4x5_1080x1350.${ext}`, finalBase64, { base64: true });
  }

  onProgress?.({
    current: total,
    total,
    percent: 95,
    currentFilename: 'Compressing ZIP package...',
  });

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  onProgress?.({
    current: total,
    total,
    percent: 100,
    currentFilename: 'Complete! Downloading...',
  });

  // Trigger browser download
  const downloadUrl = URL.createObjectURL(zipBlob);
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = `${safeProjectName}_ReelFrame_Export.zip`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(downloadUrl);

  return zipBlob;
}

/**
 * Triggers instant single image download
 */
export function downloadImage(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
