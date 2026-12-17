import React, { useState, useRef, useEffect } from 'react';
import {
  Wand2,
  Paintbrush,
  Eraser,
  RotateCcw,
  RotateCw,
  Trash2,
  Sparkles,
  Maximize2,
  Eye,
  Sliders,
  CheckCircle2,
  Type,
  ArrowRight,
  ShieldCheck,
  Undo2,
  Redo2,
  SplitSquareVertical,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { executeInpainting } from '../services/inpaintingService';
import { detectTextOverlayRegions } from '../services/geminiService';
import { ExtractedFrame } from '../types';

export const ImageCleanupView: React.FC = () => {
  const {
    frames,
    activeCleanupFrame,
    setActiveCleanupFrame,
    handleSaveCleanedFrame,
    setActiveExportFrame,
    setActiveTab,
    settings,
    showNotification,
  } = useStudio();

  // Canvas refs
  const containerRef = useRef<HTMLDivElement>(null);
  const imageCanvasRef = useRef<HTMLCanvasElement>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement>(null);

  // Brush settings
  const [brushSize, setBrushSize] = useState<number>(36);
  const [isEraser, setIsEraser] = useState<boolean>(false);
  const [isDrawing, setIsDrawing] = useState<boolean>(false);
  const [hasMask, setHasMask] = useState<boolean>(false);

  // Undo / Redo history for mask canvas
  const [history, setHistory] = useState<ImageData[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);

  // Inpainting & comparison states
  const [isCleaning, setIsCleaning] = useState<boolean>(false);
  const [cleanedPreviewUrl, setCleanedPreviewUrl] = useState<string | null>(null);
  const [compareSliderPos, setCompareSliderPos] = useState<number>(50); // percentage 0 - 100
  const [isDraggingSlider, setIsDraggingSlider] = useState<boolean>(false);
  const [cleanupActionType, setCleanupActionType] = useState<string>('subtitles');

  // Selected frame
  const currentFrame = activeCleanupFrame || (frames.length > 0 ? frames[0] : null);

  // Initialize and draw base image onto canvas
  useEffect(() => {
    if (!currentFrame) return;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const imgCanvas = imageCanvasRef.current;
      const maskCanvas = maskCanvasRef.current;
      if (!imgCanvas || !maskCanvas) return;

      imgCanvas.width = img.naturalWidth || img.width;
      imgCanvas.height = img.naturalHeight || img.height;
      maskCanvas.width = img.naturalWidth || img.width;
      maskCanvas.height = img.naturalHeight || img.height;

      const imgCtx = imgCanvas.getContext('2d');
      const maskCtx = maskCanvas.getContext('2d');
      if (imgCtx && maskCtx) {
        imgCtx.drawImage(img, 0, 0);
        // Clear mask
        maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
        setHasMask(false);

        // Save initial blank state to history
        const blank = maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height);
        setHistory([blank]);
        setHistoryIndex(0);
      }

      // If frame was already cleaned previously, load it
      if (currentFrame.isCleaned && currentFrame.cleanedDataUrl) {
        setCleanedPreviewUrl(currentFrame.cleanedDataUrl);
      } else {
        setCleanedPreviewUrl(null);
      }
    };
    img.src = currentFrame.dataUrl;
  }, [currentFrame?.id]);

  // Push mask state to history
  const pushHistoryState = () => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    const ctx = maskCanvas.getContext('2d');
    if (!ctx) return;

    const data = ctx.getImageData(0, 0, maskCanvas.width, maskCanvas.height);
    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push(data);
    if (newHistory.length > 20) newHistory.shift(); // Limit to 20 states
    setHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
    setHasMask(true);
  };

  const handleUndo = () => {
    if (historyIndex <= 0) return;
    const targetIndex = historyIndex - 1;
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    const ctx = maskCanvas.getContext('2d');
    if (!ctx) return;

    ctx.putImageData(history[targetIndex], 0, 0);
    setHistoryIndex(targetIndex);
  };

  const handleRedo = () => {
    if (historyIndex >= history.length - 1) return;
    const targetIndex = historyIndex + 1;
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    const ctx = maskCanvas.getContext('2d');
    if (!ctx) return;

    ctx.putImageData(history[targetIndex], 0, 0);
    setHistoryIndex(targetIndex);
  };

  const clearMask = () => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    const ctx = maskCanvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
    pushHistoryState();
    setHasMask(false);
  };

  // Canvas drawing handlers (scaled to actual canvas dimensions)
  const getCanvasCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = maskCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement>) => {
    setIsDrawing(true);
    draw(e);
  };

  const stopDrawing = () => {
    if (isDrawing) {
      setIsDrawing(false);
      pushHistoryState();
    }
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing && e.type !== 'mousedown') return;
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    const ctx = maskCanvas.getContext('2d');
    if (!ctx) return;

    const { x, y } = getCanvasCoords(e);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = brushSize;

    if (isEraser) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(x, y, brushSize / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = 'rgba(239, 68, 68, 0.75)'; // Bright semi-transparent red mask
      ctx.beginPath();
      ctx.arc(x, y, brushSize / 2, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // Quick Preset: Auto-Highlight bottom subtitle region (where 95% of reel subtitles appear)
  const handleSelectBottomSubtitlesPreset = () => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    const ctx = maskCanvas.getContext('2d');
    if (!ctx) return;

    const w = maskCanvas.width;
    const h = maskCanvas.height;

    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(239, 68, 68, 0.75)';
    // Draw subtitle bar band around 72% - 88% height
    ctx.fillRect(w * 0.08, h * 0.72, w * 0.84, h * 0.16);
    pushHistoryState();
    showNotification('Applied Subtitle Region Mask preset', 'info');
  };

  // Quick Preset: Auto-Detect with Gemini Vision
  const handleAutoDetectCaptions = async () => {
    if (!currentFrame) return;
    if (!settings.apiKey) {
      showNotification('Google Gemini API Key required for auto-detecting caption boxes. Use manual brush or set key in Settings.', 'info');
      handleSelectBottomSubtitlesPreset();
      return;
    }

    showNotification('Detecting artificial text overlays with Gemini Vision...', 'info');
    const boxes = await detectTextOverlayRegions(currentFrame.dataUrl, settings.apiKey, settings.geminiModel);
    
    if (boxes.length === 0) {
      showNotification('No artificial overlays detected. You can brush manually over unwanted areas.', 'info');
      return;
    }

    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    const ctx = maskCanvas.getContext('2d');
    if (!ctx) return;

    const w = maskCanvas.width;
    const h = maskCanvas.height;

    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(239, 68, 68, 0.75)';

    for (const box of boxes) {
      const [ymin, xmin, ymax, xmax] = box.box_2d;
      const x = (xmin / 1000) * w;
      const y = (ymin / 1000) * h;
      const boxW = ((xmax - xmin) / 1000) * w;
      const boxH = ((ymax - ymin) / 1000) * h;
      // Add slight padding to capture text edges
      ctx.fillRect(Math.max(0, x - 10), Math.max(0, y - 6), boxW + 20, boxH + 12);
    }

    pushHistoryState();
    showNotification(`Auto-highlighted ${boxes.length} text overlay region(s)!`, 'success');
  };

  // Run AI Cleanup
  const handleRunCleanup = async () => {
    if (!currentFrame || !maskCanvasRef.current) return;

    if (!hasMask) {
      showNotification('Please brush over the subtitles or captions you want removed first.', 'error');
      return;
    }

    setIsCleaning(true);
    showNotification('Reconstructing background texture & lighting...', 'info');

    try {
      const instruction =
        cleanupActionType === 'subtitles'
          ? 'Reconstruct the background behind removed video subtitles and captions naturally, matching surrounding lighting and textures.'
          : 'Seamlessly remove unwanted stickers and overlays, synthesizing clean photographic background.';

      const result = await executeInpainting(
        currentFrame.dataUrl,
        maskCanvasRef.current,
        settings.apiKey,
        settings.imageModel,
        instruction
      );

      setCleanedPreviewUrl(result.cleanedUrl);
      showNotification(result.message, 'success');
    } catch (err: any) {
      showNotification(`Cleanup failed: ${err.message}`, 'error');
    } finally {
      setIsCleaning(false);
    }
  };

  // Save cleaned frame
  const handleSaveResult = async () => {
    if (!currentFrame || !cleanedPreviewUrl) return;
    const maskDataUrl = maskCanvasRef.current?.toDataURL('image/png');
    await handleSaveCleanedFrame(currentFrame.id, cleanedPreviewUrl, maskDataUrl);
  };

  if (!currentFrame) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-zinc-800/80 border border-zinc-700 flex items-center justify-center text-zinc-400 mx-auto">
          <Wand2 className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-white">No Frame Selected</h2>
        <p className="text-zinc-400 text-sm max-w-md mx-auto">
          Select a frame from the Frame Gallery to start cleaning up subtitles, captions, and overlays.
        </p>
        <button
          onClick={() => setActiveTab('frame-gallery')}
          className="px-6 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-medium text-sm transition cursor-pointer"
        >
          View Frame Gallery
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-in fade-in duration-300">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#202232]">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-purple-500/10 text-purple-400 border border-purple-500/20 uppercase tracking-wide">
              AI Text & Caption Removal Studio
            </span>
            <span className="text-xs text-zinc-400 font-mono">
              Frame #{currentFrame.frameNumber} ({currentFrame.formattedTime})
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white mt-1">Background Inpainting & Cleanup</h1>
        </div>

        {/* Top Action Buttons */}
        <div className="flex items-center gap-2.5">
          {cleanedPreviewUrl && (
            <button
              onClick={handleSaveResult}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs shadow-md shadow-emerald-600/20 transition cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              Save Cleaned Frame
            </button>
          )}

          <button
            onClick={() => {
              setActiveExportFrame(currentFrame);
              setActiveTab('export-studio');
            }}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1c1d2e] hover:bg-purple-600 text-zinc-200 hover:text-white border border-[#2e3047] hover:border-purple-500 text-xs font-semibold transition cursor-pointer"
          >
            <span>Proceed to 4:5 Export</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Studio Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left / Center Canvas Workspace (8 cols) */}
        <div className="lg:col-span-8 space-y-4">
          <div
            ref={containerRef}
            className="relative rounded-2xl bg-black/90 border border-[#222434] shadow-2xl overflow-hidden flex items-center justify-center min-h-[500px] max-h-[700px] select-none"
          >
            {/* Split Comparison View when cleaned preview is available */}
            {cleanedPreviewUrl ? (
              <div
                className="relative w-full h-full flex items-center justify-center overflow-hidden"
                onMouseMove={(e) => {
                  if (!isDraggingSlider || !containerRef.current) return;
                  const rect = containerRef.current.getBoundingClientRect();
                  const pos = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
                  setCompareSliderPos(pos);
                }}
                onMouseUp={() => setIsDraggingSlider(false)}
              >
                {/* Cleaned Image (Base) */}
                <img
                  src={cleanedPreviewUrl}
                  alt="Cleaned frame"
                  className="max-h-[680px] w-auto object-contain pointer-events-none"
                />

                {/* Original Image (Clipped by slider position) */}
                <div
                  className="absolute inset-0 overflow-hidden flex items-center justify-center pointer-events-none"
                  style={{ clipPath: `polygon(0 0, ${compareSliderPos}% 0, ${compareSliderPos}% 100%, 0 100%)` }}
                >
                  <img
                    src={currentFrame.dataUrl}
                    alt="Original frame"
                    className="max-h-[680px] w-auto object-contain"
                  />
                </div>

                {/* Vertical Split Divider Bar */}
                <div
                  className="absolute top-0 bottom-0 w-1 bg-white cursor-ew-resize shadow-2xl flex items-center justify-center z-20 group"
                  style={{ left: `${compareSliderPos}%` }}
                  onMouseDown={() => setIsDraggingSlider(true)}
                >
                  <div className="w-8 h-8 rounded-full bg-white text-zinc-900 shadow-xl flex items-center justify-center text-xs font-bold -translate-x-0.5 border border-zinc-300 group-hover:scale-110 transition">
                    <SplitSquareVertical className="w-4 h-4" />
                  </div>
                </div>

                {/* Labels */}
                <span className="absolute top-4 left-4 font-mono text-xs font-semibold px-2.5 py-1 rounded-md bg-black/75 text-zinc-300 border border-white/10 backdrop-blur-md pointer-events-none">
                  Original Frame
                </span>
                <span className="absolute top-4 right-4 font-mono text-xs font-semibold px-2.5 py-1 rounded-md bg-purple-900/80 text-purple-200 border border-purple-500/30 backdrop-blur-md pointer-events-none">
                  Reconstructed Clean
                </span>
              </div>
            ) : (
              /* Drawing / Masking Canvas Mode */
              <div className="relative inline-block cursor-crosshair">
                {/* Original Image Canvas */}
                <canvas ref={imageCanvasRef} className="max-h-[680px] w-auto object-contain block" />

                {/* Interactive Mask Overlay Canvas */}
                <canvas
                  ref={maskCanvasRef}
                  onMouseDown={startDrawing}
                  onMouseUp={stopDrawing}
                  onMouseLeave={stopDrawing}
                  onMouseMove={draw}
                  className="absolute inset-0 w-full h-full block"
                />
              </div>
            )}
          </div>

          {/* Interactive Toolbar below Canvas */}
          <div className="bg-[#141520] border border-[#222434] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setIsEraser(false)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  !isEraser
                    ? 'bg-purple-600 text-white shadow-md'
                    : 'bg-[#1a1b28] text-zinc-400 hover:text-white border border-[#27293d]'
                }`}
              >
                <Paintbrush className="w-3.5 h-3.5" />
                <span>Mask Brush</span>
              </button>

              <button
                onClick={() => setIsEraser(true)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  isEraser
                    ? 'bg-purple-600 text-white shadow-md'
                    : 'bg-[#1a1b28] text-zinc-400 hover:text-white border border-[#27293d]'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>Eraser</span>
              </button>

              <div className="flex items-center gap-1 border-l border-[#27293d] pl-2 ml-1">
                <button
                  onClick={handleUndo}
                  disabled={historyIndex <= 0}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-40 transition cursor-pointer"
                  title="Undo brush stroke"
                >
                  <Undo2 className="w-4 h-4" />
                </button>
                <button
                  onClick={handleRedo}
                  disabled={historyIndex >= history.length - 1}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-40 transition cursor-pointer"
                  title="Redo brush stroke"
                >
                  <Redo2 className="w-4 h-4" />
                </button>
                <button
                  onClick={clearMask}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 transition cursor-pointer ml-1"
                  title="Clear all painted mask"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Brush Size Slider */}
            <div className="flex items-center gap-3">
              <span className="text-xs text-zinc-400 whitespace-nowrap">Brush Size:</span>
              <input
                type="range"
                min="10"
                max="120"
                value={brushSize}
                onChange={(e) => setBrushSize(parseInt(e.target.value))}
                className="w-28 sm:w-36 accent-purple-500 cursor-pointer h-1.5 bg-zinc-800 rounded appearance-none"
              />
              <span className="text-xs font-mono text-purple-400 w-8">{brushSize}px</span>
            </div>
          </div>
        </div>

        {/* Right Sidebar: Cleanup Controls & AI Actions (4 cols) */}
        <div className="lg:col-span-4 space-y-5">
          {/* Action Card */}
          <div className="bg-[#141520] border border-[#222434] rounded-2xl p-5 space-y-5 shadow-xl">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Wand2 className="w-4 h-4 text-purple-400" />
                Cleanup Action
              </h3>
              <p className="text-xs text-zinc-400 mt-1">
                Select target overlay type to reconstruct background texture naturally.
              </p>
            </div>

            {/* Target Category */}
            <div className="space-y-2">
              <label className="text-xs font-medium text-zinc-300">Target to Remove:</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'subtitles', label: 'Subtitles & Captions' },
                  { id: 'stickers', label: 'Stickers & Emojis' },
                  { id: 'handles', label: 'Social Handles / Watermarks' },
                  { id: 'objects', label: 'Unwanted Objects' },
                ].map((act) => (
                  <button
                    key={act.id}
                    onClick={() => setCleanupActionType(act.id)}
                    className={`p-2.5 rounded-xl border text-left text-xs font-medium transition cursor-pointer ${
                      cleanupActionType === act.id
                        ? 'bg-purple-950/30 border-purple-500 text-purple-200'
                        : 'bg-[#181926] border-[#25273b] text-zinc-400 hover:border-zinc-700'
                    }`}
                  >
                    {act.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Smart Detection Buttons */}
            <div className="space-y-2 pt-2 border-t border-[#222434]">
              <label className="text-xs font-medium text-zinc-300">Quick Mask Presets:</label>
              <div className="flex flex-col gap-2">
                <button
                  onClick={handleAutoDetectCaptions}
                  className="w-full py-2.5 px-3 rounded-xl bg-[#1c1d2e] hover:bg-[#25273b] border border-[#2e3047] text-zinc-200 hover:text-white text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                  Auto-Detect Text Boxes with Gemini
                </button>
                <button
                  onClick={handleSelectBottomSubtitlesPreset}
                  className="w-full py-2.5 px-3 rounded-xl bg-[#181926] hover:bg-[#202235] border border-[#25273b] text-zinc-400 hover:text-zinc-200 text-xs font-medium flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Type className="w-3.5 h-3.5 text-zinc-400" />
                  Highlight Lower Subtitle Banner
                </button>
              </div>
            </div>

            {/* Quality & Preservation Notice */}
            <div className="bg-[#12131d] rounded-xl p-3 border border-[#25273b] space-y-1.5 text-[11px] text-zinc-400">
              <div className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Smart Detail Protection</span>
              </div>
              <p>
                ReelFrame AI will reconstruct the background texture naturally. Original product packaging, logos,
                clothing, and facial details are preserved.
              </p>
            </div>

            {/* Primary Action Button */}
            <button
              onClick={handleRunCleanup}
              disabled={isCleaning}
              className={`w-full py-3.5 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 shadow-lg transition duration-200 cursor-pointer ${
                isCleaning
                  ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                  : 'bg-purple-600 hover:bg-purple-500 text-white shadow-purple-600/30 hover:shadow-purple-600/50'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              <span>{isCleaning ? 'Reconstructing Background...' : 'Run AI Inpainting'}</span>
            </button>
          </div>

          {/* Frame Switcher Quick Bar */}
          <div className="bg-[#141520] border border-[#222434] rounded-2xl p-4 space-y-3">
            <h4 className="text-xs font-bold text-zinc-300 uppercase tracking-wider">Select Another Frame:</h4>
            <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
              {frames.slice(0, 10).map((f) => (
                <button
                  key={f.id}
                  onClick={() => setActiveCleanupFrame(f)}
                  className={`w-14 h-20 rounded-lg overflow-hidden shrink-0 border transition cursor-pointer ${
                    currentFrame.id === f.id
                      ? 'border-purple-500 ring-2 ring-purple-500/50 scale-105'
                      : 'border-[#282a3c] hover:border-zinc-500 opacity-70 hover:opacity-100'
                  }`}
                >
                  <img src={f.dataUrl} alt={`Frame ${f.frameNumber}`} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
