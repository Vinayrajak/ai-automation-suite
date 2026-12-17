import { FrameAIAnalysis, ExtractedFrame } from '../types';

/**
 * Validates connection to the Google Gemini API with the user's API key.
 */
export async function testGeminiApiKey(
  apiKey: string,
  model = 'gemini-3.8-flash'
): Promise<{ success: boolean; message: string }> {
  if (!apiKey || apiKey.trim() === '') {
    return { success: false, message: 'API key is empty. Please enter your Google Gemini API key.' };
  }

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey.trim()}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: 'Ping: reply with "connected" in JSON format: {"status":"connected"}' }],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      const errMsg = errorData.error?.message || `HTTP ${response.status}: ${response.statusText}`;
      return { success: false, message: `Google API Error: ${errMsg}` };
    }

    const data = await response.json();
    if (data.candidates && data.candidates.length > 0) {
      return { success: true, message: `Connected successfully to Google Gemini (${model})!` };
    } else {
      return { success: false, message: 'Received unexpected response format from Google Gemini.' };
    }
  } catch (error: any) {
    return {
      success: false,
      message: error.message || 'Network error while attempting to connect to Google API. Check internet connection.',
    };
  }
}

/**
 * Extracts raw base64 data from a dataUrl (e.g. data:image/jpeg;base64,xxxx)
 */
function cleanBase64(dataUrl: string): { mimeType: string; data: string } {
  const matches = dataUrl.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/);
  if (matches && matches.length === 3) {
    return { mimeType: matches[1], data: matches[2] };
  }
  // Fallback if raw base64 without prefix
  return { mimeType: 'image/jpeg', data: dataUrl };
}

const FRAME_ANALYSIS_PROMPT = `You are ReelFrame AI's professional creative director and computer vision engine.
Analyze this video frame extracted from a reel, TikTok, product video, or UGC clip for marketing/social media ad usability.

Evaluate the image strictly and return a JSON object with this exact schema:
{
  "score": <number between 1 and 100 based on aesthetic quality, sharpness, lighting, composition, and usefulness for ad creatives>,
  "sceneDescription": "<concise 1-2 sentence description of what is happening in the frame>",
  "hasFace": <boolean, true if human face is clearly visible>,
  "faceQuality": "<one of: Excellent | Good | Average | Poor | Not Detected>",
  "hasProduct": <boolean, true if commercial product, bottle, packaging, or showcase item is visible>,
  "productDescription": "<short description of product if visible, or empty string>",
  "pose": "<subject pose or body language, e.g. holding product, smiling at camera, walking, talking, neutral>",
  "cameraAngle": "<e.g. Close-up, Medium Shot, Eye-level, Low Angle, Top-down>",
  "lighting": "<one of: Professional | Good | Natural | Harsh | Dim | Uneven>",
  "background": "<brief description of the background setting>",
  "composition": "<rule of thirds, centered subject, dynamic diagonal, etc.>",
  "hasTextOverlay": <boolean, true if artificial text overlays, subtitles, captions, or stickers are present>,
  "detectedCaptions": ["<list of any detected overlay text strings>"],
  "textOverlayType": "<one of: subtitle | social_caption | sticker | product_packaging | environment_text | brand_logo | none>",
  "textRemovalSuggested": <boolean, TRUE only for artificial video subtitles, social media text captions, or stickers. FALSE for physical product labels, shirts, physical environment signs, or natural brand packaging>,
  "isUsable": <boolean, true if frame is sharp, well-lit, non-distorted, and suitable for advertising or social posts>,
  "blurLevel": "<one of: Sharp | Slight Motion | Moderate Blur | Heavy Blur>",
  "watermarksDetected": <boolean>,
  "marketingRecommendation": "<why this frame is or isn't recommended for UGC image ads, Facebook/Instagram feeds, or product hero images>",
  "tags": ["<3 to 6 relevant tags like 'UGC', 'Face', 'Product Hero', 'Lifestyle', 'Clean'>"]
}

Be decisive and honest about blur, eye blinks, awkward mid-speech frames, or low quality. Recommend frames with engaging facial expressions, sharp product focus, and aesthetic lighting.`;

/**
 * Performs full multimodal vision analysis on a single extracted video frame.
 */
export async function analyzeFrameWithGemini(
  imageBase64DataUrl: string,
  apiKey: string,
  model = 'gemini-3.8-flash'
): Promise<FrameAIAnalysis> {
  if (!apiKey || apiKey.trim() === '') {
    throw new Error('Google Gemini API Key is required for frame analysis.');
  }

  const { mimeType, data: base64Data } = cleanBase64(imageBase64DataUrl);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey.trim()}`;

  const payload = {
    contents: [
      {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
          {
            text: FRAME_ANALYSIS_PROMPT,
          },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.2,
    },
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorJson = await response.json().catch(() => ({}));
    const message = errorJson.error?.message || `HTTP ${response.status}: ${response.statusText}`;
    throw new Error(`Gemini Vision analysis failed: ${message}`);
  }

  const result = await response.json();
  const textOutput = result.candidates?.[0]?.content?.parts?.[0]?.text;

  if (!textOutput) {
    throw new Error('Gemini API did not return candidates for this frame.');
  }

  try {
    const parsed: FrameAIAnalysis = JSON.parse(textOutput);
    // Sanitize score to 1-100 range
    parsed.score = Math.min(100, Math.max(1, Math.round(parsed.score || 50)));
    return parsed;
  } catch (parseError) {
    console.error('Failed to parse Gemini JSON output:', textOutput);
    throw new Error('Gemini response was not valid JSON format.');
  }
}

/**
 * Automatically detects text overlay bounding regions using Gemini Vision.
 * Returns normalized bounding boxes for overlay captions/subtitles that should be removed.
 */
export interface TextOverlayBox {
  box_2d: [number, number, number, number]; // [ymin, xmin, ymax, xmax] in 0-1000 scale
  label: string;
  type: 'subtitle' | 'caption' | 'sticker' | 'other';
}

export async function detectTextOverlayRegions(
  imageBase64DataUrl: string,
  apiKey: string,
  model = 'gemini-3.8-flash'
): Promise<TextOverlayBox[]> {
  if (!apiKey) return [];

  const { mimeType, data: base64Data } = cleanBase64(imageBase64DataUrl);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey.trim()}`;

  const prompt = `Locate artificial video subtitles, social media captions, stickers, and text overlays in this image that should be cleaned up.
DO NOT locate original physical packaging labels, clothing designs, or physical store signs.
Return JSON array of detected artificial overlay boxes in 0-1000 normalized coordinates:
[
  {
    "box_2d": [ymin, xmin, ymax, xmax],
    "label": "<text content>",
    "type": "<subtitle | caption | sticker | other>"
  }
]
If none found, return empty array [].`;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { inlineData: { mimeType, data: base64Data } },
              { text: prompt },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      }),
    });

    if (!response.ok) return [];
    const json = await response.json();
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (text) {
      const boxes: TextOverlayBox[] = JSON.parse(text);
      return Array.isArray(boxes) ? boxes : [];
    }
    return [];
  } catch (e) {
    console.warn('Text detection error:', e);
    return [];
  }
}
