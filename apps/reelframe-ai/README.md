# ReelFrame AI – Video-to-Image Extraction & Cleanup Studio

**ReelFrame AI** is a professional, local-first web studio designed to turn UGC videos, Instagram Reels, TikToks, and product videos into high-converting, studio-grade 4:5 image ads and marketing assets.

Extract high-fidelity frames, rank them using Google Gemini Multimodal Vision, seamlessly remove subtitles and text overlays without blur or pixelation, and export strict 1080×1350 portrait images packaged into an organized ZIP archive.

---

## 🌟 Key Features

1. **Local-First Video Extraction & Player**
   - High-performance, hardware-accelerated client-side video processing (supports MP4, MOV, WEBM, and AVI).
   - Video scrubber, play/pause, seek timeline, resolution, FPS, and file size detection.
   - Configurable extraction intervals: 0.25s, 0.5s, 1.0s, 2.0s, and Custom interval.
   - **Smart Scene AI Detection**: Perceptual difference algorithms detect camera transitions, pose changes, and subject movements while skipping redundant frames.

2. **Google Gemini Multimodal Vision Scoring**
   - Scores every extracted frame from 1 to 100 based on sharpness, lighting, composition, and ad usability.
   - Evaluates face presence & quality, product visibility, pose, camera angle, and blur level.
   - Flags artificial subtitles and stickers while safeguarding original brand labels, physical packaging, and clothing logos.
   - Generates actionable UGC advertising recommendations for ad creatives.

3. **Frame Gallery & Inspection Studio**
   - Interactive responsive grid with AI score badges, timestamps, face/product pills, and scene descriptions.
   - Filter by high quality (Score ≥ 80), faces, products, captions, or clean frames.
   - Sort by AI score or timeline order.
   - Large inspection modal with comprehensive Gemini Vision breakdown.

4. **AI Text & Caption Removal Studio**
   - Interactive mask painting canvas with customizable brush size, eraser, clear, and undo/redo history.
   - **Gemini Auto-Detect**: Identifies text overlay coordinates and auto-highlights caption boxes.
   - Quick preset masks (e.g. Lower Subtitle Banner).
   - **Dual-Tier Reconstruction Engine**:
     - *Google Cloud Inpainting* via configured image models (`imagen-3.0-generate-002`, `gemini-3-pro-image`, `gemini-nano-banana-2.1`).
     - *Content-Aware Texture Synthesis*: Instant local inpainting that synthesizes surrounding scene grain and gradients without server roundtrips or blur.
   - Interactive Before/After comparison slider.

5. **Strict 4:5 Portrait Export (1080 × 1350 px)**
   - Strict 4:5 framing workspace optimized for Instagram Feeds, Meta Ads, and TikTok.
   - Framing modes:
     - **Fill**: Smart center-crop to 4:5 without stretching subjects.
     - **Fit**: Preserves full subject with ambient blurred backdrop or solid studio graphite background.
   - Real-time Zoom, Pan X, and Pan Y controls.
   - Full-quality JPG and lossless PNG rendering.

6. **Automated Bulk ZIP Export**
   - Multi-frame selection and single-click bulk processing.
   - Generates an organized ZIP archive:
     ```
     ProjectName_ReelFrame_Export.zip/
     ├── Original Frames/
     │   ├── VideoName_Frame_001.jpg
     │   └── VideoName_Frame_002.jpg
     ├── Cleaned Frames/
     │   └── VideoName_Frame_001_Cleaned.jpg
     └── 4x5 Final Images/
         └── VideoName_Frame_001_4x5_1080x1350.jpg
     ```

7. **Local Privacy & Project Persistence**
   - Local-first IndexedDB storage stores video blobs, extracted frames, masks, and settings directly in your browser.
   - No video footage is uploaded to external servers without your instruction.
   - Personal API keys are stored solely in local client storage.

---

## 🚀 Quick Start Guide

### 1. Prerequisites
- [Node.js](https://nodejs.org/) (v18 or higher; v22 recommended)
- Modern web browser (Chrome, Edge, Firefox, Brave, Safari)

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Google Gemini API Key
You can configure your API key either via environment variables or directly inside the app's **Settings** tab.

#### Option A: Inside App Settings (Recommended for personal local use)
1. Launch the app (`npm run dev`).
2. Navigate to **Settings** in the top navigation bar.
3. Paste your Google Gemini API key (from [Google AI Studio](https://aistudio.google.com/app/apikey)).
4. Click **Test API Key** to verify connectivity, then click **Save Settings**.

#### Option B: Via `.env` File
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
Fill in your credentials:
```env
GOOGLE_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.8-flash
IMAGE_MODEL=imagen-3.0-generate-002
```

### 4. Start Development Server
```bash
npm run dev
```
Open your browser at `http://localhost:5173/`.

### 5. Build for Production
```bash
npm run build
```
The compiled, optimized distribution will be generated in `dist/`.

---

## 🛠 Tech Stack

- **Framework**: React 19, TypeScript
- **Bundler**: Vite 6
- **Styling**: Tailwind CSS v4 (Dark graphite studio theme, purple accents)
- **Icons**: Lucide React
- **AI Models**: Google Gemini 3.8 Flash, Gemini 4 Argon, Imagen 3
- **Archive Engine**: JSZip
- **Local Database**: IndexedDB via `idb`
- **Video Extraction**: HTML5 Canvas & Video API with perceptual difference analysis
