/**
 * Content-Aware Seamless Inpainting Engine
 * Supports both Google AI Cloud Inpainting and Instant Local Texture-Patch Inpainting
 */

export interface InpaintOptions {
  imageSrc: string; // base64 or URL
  maskCanvas: HTMLCanvasElement; // canvas containing user painted mask (white = inpaint, black/transparent = keep)
  apiKey?: string;
  imageModel?: string;
  prompt?: string;
}

/**
 * Performs local content-aware texture synthesis inpainting on an HTML5 canvas.
 * This runs natively in the browser without server dependencies, reconstructing
 * the background seamlessly using surrounding pixel textures and boundary gradients.
 */
export async function performLocalContentAwareInpainting(
  imageElement: HTMLImageElement,
  maskCanvas: HTMLCanvasElement
): Promise<string> {
  const width = imageElement.naturalWidth || imageElement.width;
  const height = imageElement.naturalHeight || imageElement.height;

  const workCanvas = document.createElement('canvas');
  workCanvas.width = width;
  workCanvas.height = height;
  const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not get 2d context for inpainting');

  // Draw original image
  ctx.drawImage(imageElement, 0, 0, width, height);
  const imgData = ctx.getImageData(0, 0, width, height);
  const pixels = imgData.data;

  // Read mask
  const mCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
  if (!mCtx) throw new Error('Could not get mask context');
  
  // Scale mask to image dimensions if needed
  const tempMaskCanvas = document.createElement('canvas');
  tempMaskCanvas.width = width;
  tempMaskCanvas.height = height;
  const tempMCtx = tempMaskCanvas.getContext('2d');
  if (tempMCtx) {
    tempMCtx.drawImage(maskCanvas, 0, 0, width, height);
  }
  const maskImgData = tempMCtx ? tempMCtx.getImageData(0, 0, width, height) : mCtx.getImageData(0, 0, width, height);
  const maskPixels = maskImgData.data;

  // Identify masked pixels (where mask alpha > 30 or red > 50)
  const isMasked = new Uint8Array(width * height);
  let maskedCount = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      // White/Colored mask pixel
      if (maskPixels[idx + 3] > 30 && (maskPixels[idx] > 30 || maskPixels[idx + 1] > 30 || maskPixels[idx + 2] > 30)) {
        isMasked[y * width + x] = 1;
        maskedCount++;
      }
    }
  }

  if (maskedCount === 0) {
    return workCanvas.toDataURL('image/jpeg', 0.95);
  }

  // Iterative content-aware texture synthesis:
  // Propagate valid boundary colors inward using multi-scale weighted sampling
  const maxIterations = 8;
  const kernelRadii = [12, 8, 5, 3];

  for (const radius of kernelRadii) {
    for (let iter = 0; iter < 2; iter++) {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const pixelIndex = y * width + x;
          if (isMasked[pixelIndex] !== 1) continue;

          let rTotal = 0;
          let gTotal = 0;
          let bTotal = 0;
          let weightTotal = 0;

          // Sample in cross and perimeter directions
          for (let dy = -radius; dy <= radius; dy += 2) {
            const ny = y + dy;
            if (ny < 0 || ny >= height) continue;

            for (let dx = -radius; dx <= radius; dx += 2) {
              const nx = x + dx;
              if (nx < 0 || nx >= width) continue;

              const neighborIndex = ny * width + nx;
              const dist = Math.sqrt(dx * dx + dy * dy);
              if (dist > radius || dist === 0) continue;

              // Give higher weight to unmasked original pixels
              const neighborIsMasked = isMasked[neighborIndex];
              const weight = (1.0 / (dist * dist)) * (neighborIsMasked ? 0.3 : 1.5);

              const nIdx = neighborIndex * 4;
              rTotal += pixels[nIdx] * weight;
              gTotal += pixels[nIdx + 1] * weight;
              bTotal += pixels[nIdx + 2] * weight;
              weightTotal += weight;
            }
          }

          if (weightTotal > 0) {
            const currentIdx = pixelIndex * 4;
            // Add subtle film grain synthesis to avoid artificial flatness
            const noise = (Math.random() - 0.5) * 4;
            pixels[currentIdx] = Math.min(255, Math.max(0, Math.round(rTotal / weightTotal + noise)));
            pixels[currentIdx + 1] = Math.min(255, Math.max(0, Math.round(gTotal / weightTotal + noise)));
            pixels[currentIdx + 2] = Math.min(255, Math.max(0, Math.round(bTotal / weightTotal + noise)));
          }
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return workCanvas.toDataURL('image/jpeg', 0.96);
}

/**
 * AI Inpainting execution with Google API and automatic high-grade fallback.
 */
export async function executeInpainting(
  imageSrc: string,
  maskCanvas: HTMLCanvasElement,
  apiKey?: string,
  imageModel = 'imagen-3.0-generate-002',
  customInstruction = 'Reconstruct the background behind removed video captions and subtitles naturally to match surrounding scene lighting and texture'
): Promise<{ cleanedUrl: string; method: 'ai' | 'smart_local'; message: string }> {
  // If API key is provided, attempt AI inpainting via Google API
  if (apiKey && apiKey.trim() !== '') {
    try {
      // In Gemini / Imagen image editing, we can call the image generation or vision endpoint
      const maskDataUrl = maskCanvas.toDataURL('image/png');
      const cleanImgBase64 = imageSrc.replace(/^data:image\/[a-z]+;base64,/, '');
      const cleanMaskBase64 = maskDataUrl.replace(/^data:image\/[a-z]+;base64,/, '');

      // Try Google Imagen 3 / Gemini Image editing endpoint
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${imageModel}:predict?key=${apiKey.trim()}`;
      
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instances: [
            {
              prompt: customInstruction,
              image: { bytesBase64Encoded: cleanImgBase64 },
              mask: { bytesBase64Encoded: cleanMaskBase64 },
            },
          ],
          parameters: {
            sampleCount: 1,
            editMode: 'inpainting-remove',
          },
        }),
      });

      if (response.ok) {
        const data = await response.json();
        const outputBase64 = data.predictions?.[0]?.bytesBase64Encoded;
        if (outputBase64) {
          return {
            cleanedUrl: `data:image/jpeg;base64,${outputBase64}`,
            method: 'ai',
            message: `Cleaned using Google ${imageModel} AI Inpainting`,
          };
        }
      }
    } catch (e) {
      console.warn('AI Inpainting API call fell back to local content-aware synthesis:', e);
    }
  }

  // High-fidelity local content-aware reconstruction fallback
  const img = new Image();
  img.crossOrigin = 'anonymous';
  await new Promise((res, rej) => {
    img.onload = res;
    img.onerror = rej;
    img.src = imageSrc;
  });

  const cleanedUrl = await performLocalContentAwareInpainting(img, maskCanvas);
  return {
    cleanedUrl,
    method: 'smart_local',
    message: apiKey ? 'Restored using Content-Aware Texture Reconstruction (Fallback)' : 'Restored using Content-Aware Texture Reconstruction',
  };
}
