import { VideoMetadata, ExtractedFrame, ExtractionSettings } from '../types';

export function formatDuration(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 100);
  const paddedMins = mins.toString().padStart(2, '0');
  const paddedSecs = secs.toString().padStart(2, '0');
  const paddedMs = ms.toString().padStart(2, '0');
  return `${paddedMins}:${paddedSecs}.${paddedMs}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

/**
 * Extracts comprehensive metadata from a local video file.
 */
export async function getVideoMetadata(file: File): Promise<VideoMetadata> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    const blobUrl = URL.createObjectURL(file);
    video.src = blobUrl;

    video.onloadedmetadata = () => {
      // Estimate FPS based on standard 30fps if exact framerate is unavailable
      const duration = video.duration;
      const width = video.videoWidth;
      const height = video.videoHeight;
      const fps = 30; // standard fallback

      resolve({
        name: file.name,
        duration,
        width,
        height,
        fps,
        fileSize: file.size,
        fileType: file.type || 'video/mp4',
        blobUrl,
        lastModified: file.lastModified,
      });
    };

    video.onerror = (e) => {
      URL.revokeObjectURL(blobUrl);
      reject(new Error(`Failed to load video: ${(video.error && video.error.message) || 'Unsupported video format'}`));
    };
  });
}

/**
 * Fast perceptual difference metric between two 48x48 ImageData buffers.
 * Measures both intensity and color distribution shifts.
 */
function calculateFrameDifference(imgDataA: ImageData, imgDataB: ImageData): number {
  const dataA = imgDataA.data;
  const dataB = imgDataB.data;
  const totalPixels = dataA.length / 4;
  let diffSum = 0;

  for (let i = 0; i < dataA.length; i += 4) {
    const rDiff = Math.abs(dataA[i] - dataB[i]);
    const gDiff = Math.abs(dataA[i + 1] - dataB[i + 1]);
    const bDiff = Math.abs(dataA[i + 2] - dataB[i + 2]);
    // Perceptual luminance weighting
    const luminanceDiff = (rDiff * 0.299 + gDiff * 0.587 + bDiff * 0.114) / 255;
    diffSum += luminanceDiff;
  }

  return diffSum / totalPixels;
}

export interface FrameExtractionProgress {
  stage: 'preparing' | 'extracting' | 'analyzing_scenes' | 'finalizing';
  currentFrame: number;
  totalEstimated: number;
  percentage: number;
  timestamp: number;
  details: string;
}

/**
 * Robust, client-side video frame extractor.
 * Supports configurable time intervals, custom intervals, and smart scene/motion detection.
 */
export async function extractVideoFrames(
  videoBlob: Blob,
  projectId: string,
  settings: ExtractionSettings,
  onProgress?: (progress: FrameExtractionProgress) => void,
  abortSignal?: AbortSignal
): Promise<ExtractedFrame[]> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    const videoUrl = URL.createObjectURL(videoBlob);
    video.src = videoUrl;

    const cleanup = () => {
      URL.revokeObjectURL(videoUrl);
      video.remove();
    };

    video.onloadeddata = async () => {
      try {
        const duration = video.duration;
        const width = video.videoWidth;
        const height = video.videoHeight;

        if (isNaN(duration) || duration <= 0) {
          cleanup();
          throw new Error('Video duration is invalid or 0');
        }

        // Setup high-resolution extraction canvas
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });

        // Setup miniature comparison canvas for smart scene detection (48x48)
        const compareCanvas = document.createElement('canvas');
        compareCanvas.width = 48;
        compareCanvas.height = 48;
        const compareCtx = compareCanvas.getContext('2d', { willReadFrequently: true });

        if (!ctx || !compareCtx) {
          cleanup();
          throw new Error('Could not initialize 2D canvas context');
        }

        const isSceneMode = settings.mode === 'scene';
        // In scene mode, probe at 0.35s intervals to catch transitions without overloading
        const stepInterval = isSceneMode ? Math.max(0.35, settings.interval || 0.5) : settings.interval;
        const timestamps: number[] = [];

        for (let t = 0; t < duration; t += stepInterval) {
          timestamps.push(t);
        }
        if (timestamps.length === 0 || timestamps[timestamps.length - 1] < duration - 0.2) {
          timestamps.push(Math.max(0, duration - 0.1));
        }

        const totalSteps = timestamps.length;
        const extractedFrames: ExtractedFrame[] = [];
        let previousCompareData: ImageData | null = null;
        let lastExtractedTime = -999;
        let frameCount = 0;

        onProgress?.({
          stage: 'preparing',
          currentFrame: 0,
          totalEstimated: totalSteps,
          percentage: 0,
          timestamp: 0,
          details: `Preparing extraction (${isSceneMode ? 'Smart Scene Detection' : `Every ${stepInterval}s`})...`,
        });

        // Frame seeking promise helper
        const seekToTime = (time: number): Promise<void> => {
          return new Promise((res, rej) => {
            if (abortSignal?.aborted) {
              return rej(new Error('Extraction cancelled by user'));
            }

            const onSeeked = () => {
              video.removeEventListener('seeked', onSeeked);
              video.removeEventListener('error', onErr);
              res();
            };

            const onErr = (e: Event) => {
              video.removeEventListener('seeked', onSeeked);
              video.removeEventListener('error', onErr);
              rej(e);
            };

            video.addEventListener('seeked', onSeeked, { once: true });
            video.addEventListener('error', onErr, { once: true });
            video.currentTime = Math.min(time, duration - 0.05);
          });
        };

        for (let i = 0; i < timestamps.length; i++) {
          if (abortSignal?.aborted) {
            cleanup();
            return reject(new Error('Extraction cancelled by user'));
          }

          const currentTime = timestamps[i];
          await seekToTime(currentTime);

          // Draw to miniature comparison canvas for scene analysis
          compareCtx.drawImage(video, 0, 0, 48, 48);
          const currentCompareData = compareCtx.getImageData(0, 0, 48, 48);

          let isSceneChange = false;
          let shouldKeep = true;

          if (previousCompareData) {
            const difference = calculateFrameDifference(previousCompareData, currentCompareData);
            const sensitivity = settings.sceneThreshold || 0.22;

            if (difference >= sensitivity) {
              isSceneChange = true;
            }

            if (isSceneMode) {
              // In smart scene mode: keep frame if significant change OR if at least 2.5 seconds have passed
              const timeSinceLast = currentTime - lastExtractedTime;
              if (difference >= sensitivity || timeSinceLast >= 2.5) {
                shouldKeep = true;
              } else {
                shouldKeep = false;
              }
            }
          } else {
            // Always keep the very first frame
            isSceneChange = true;
            shouldKeep = true;
          }

          if (shouldKeep) {
            // Capture full-fidelity frame
            ctx.drawImage(video, 0, 0, width, height);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.95);

            frameCount++;
            lastExtractedTime = currentTime;
            previousCompareData = currentCompareData;

            const frameItem: ExtractedFrame = {
              id: `${projectId}_f_${frameCount}_${Date.now()}`,
              projectId,
              frameNumber: frameCount,
              timestamp: currentTime,
              formattedTime: formatDuration(currentTime),
              dataUrl,
              width,
              height,
              isSelected: true,
              isSceneChange,
              createdAt: Date.now(),
              cropSettings: {
                mode: 'fill',
                zoom: 1,
                panX: 0,
                panY: 0,
                blurBackground: true,
                backgroundColor: '#0c0d12',
              },
            };

            extractedFrames.push(frameItem);
          }

          const pct = Math.round(((i + 1) / totalSteps) * 100);
          onProgress?.({
            stage: 'extracting',
            currentFrame: frameCount,
            totalEstimated: isSceneMode ? Math.round(totalSteps * 0.6) : totalSteps,
            percentage: pct,
            timestamp: currentTime,
            details: `Extracted ${frameCount} frames (${currentTime.toFixed(1)}s / ${duration.toFixed(1)}s)`,
          });
        }

        onProgress?.({
          stage: 'finalizing',
          currentFrame: frameCount,
          totalEstimated: frameCount,
          percentage: 100,
          timestamp: duration,
          details: `Completed: ${frameCount} high-resolution frames extracted.`,
        });

        cleanup();
        resolve(extractedFrames);
      } catch (err) {
        cleanup();
        reject(err);
      }
    };

    video.onerror = (e) => {
      cleanup();
      reject(new Error(`Failed to read video data: ${video.error?.message || 'Unknown media error'}`));
    };
  });
}
