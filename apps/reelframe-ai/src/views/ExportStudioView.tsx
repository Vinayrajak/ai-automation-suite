import React, { useState, useEffect, useRef } from 'react';
import {
  Maximize2,
  Download,
  Archive,
  Layers,
  Sparkles,
  Sliders,
  ZoomIn,
  Move,
  CheckCircle2,
  FolderArchive,
  FileCheck,
  RefreshCw,
  Image as ImageIcon,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { renderTo4x5Canvas, TARGET_4X5_WIDTH, TARGET_4X5_HEIGHT, downloadImage } from '../services/exportService';
import { ExtractedFrame } from '../types';

export const ExportStudioView: React.FC = () => {
  const {
    frames,
    selectedFrameIds,
    activeExportFrame,
    setActiveExportFrame,
    handleUpdateFrameCrop,
    handleBulkZipExport,
    settings,
    updateSettings,
    processingState,
    currentProject,
    setActiveTab,
    showNotification,
  } = useStudio();

  const currentFrame = activeExportFrame || (frames.length > 0 ? frames[0] : null);

  // Local interactive crop/reposition states
  const [cropMode, setCropMode] = useState<'fill' | 'fit' | 'custom'>(
    currentFrame?.cropSettings?.mode || 'fill'
  );
  const [zoom, setZoom] = useState<number>(currentFrame?.cropSettings?.zoom || 1.0);
  const [panX, setPanX] = useState<number>(currentFrame?.cropSettings?.panX || 0);
  const [panY, setPanY] = useState<number>(currentFrame?.cropSettings?.panY || 0);
  const [blurBackground, setBlurBackground] = useState<boolean>(
    currentFrame?.cropSettings?.blurBackground ?? settings.blurBackgroundOnFit
  );

  const [preview4x5Url, setPreview4x5Url] = useState<string>('');
  const [isExportingSingle, setIsExportingSingle] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Re-sync when active frame changes
  useEffect(() => {
    if (currentFrame) {
      setCropMode(currentFrame.cropSettings?.mode || 'fill');
      setZoom(currentFrame.cropSettings?.zoom || 1.0);
      setPanX(currentFrame.cropSettings?.panX || 0);
      setPanY(currentFrame.cropSettings?.panY || 0);
      setBlurBackground(currentFrame.cropSettings?.blurBackground ?? settings.blurBackgroundOnFit);
    }
  }, [currentFrame?.id]);

  // Live render 4:5 preview whenever parameters change
  useEffect(() => {
    let isCancelled = false;

    async function updatePreview() {
      if (!currentFrame) return;
      const sourceImage = (currentFrame.isCleaned && currentFrame.cleanedDataUrl)
        ? currentFrame.cleanedDataUrl
        : currentFrame.dataUrl;

      try {
        const rendered = await renderTo4x5Canvas(sourceImage, {
          mode: cropMode,
          zoom,
          panX,
          panY,
          blurBackground,
          backgroundColor: settings.fitBackgroundColor,
          format: settings.exportFormat,
          quality: settings.exportQuality,
        });
        if (!isCancelled) {
          setPreview4x5Url(rendered);
        }
      } catch (e) {
        console.error('Failed to render 4:5 preview', e);
      }
    }

    updatePreview();
    return () => {
      isCancelled = true;
    };
  }, [currentFrame?.id, cropMode, zoom, panX, panY, blurBackground, settings.exportFormat, settings.exportQuality]);

  // Save current adjustments to frame
  const handleApplyToFrame = async () => {
    if (!currentFrame) return;
    await handleUpdateFrameCrop(currentFrame.id, {
      mode: cropMode,
      zoom,
      panX,
      panY,
      blurBackground,
      backgroundColor: settings.fitBackgroundColor,
    });
    showNotification('4:5 settings saved for Frame #' + currentFrame.frameNumber, 'success');
  };

  const handleResetCrop = () => {
    setCropMode('fill');
    setZoom(1.0);
    setPanX(0);
    setPanY(0);
    setBlurBackground(true);
  };

  const handleDownloadSingle4x5 = async () => {
    if (!preview4x5Url || !currentFrame) return;
    setIsExportingSingle(true);
    const ext = settings.exportFormat;
    const filename = `${currentProject?.name || 'ReelFrame'}_Frame_${String(currentFrame.frameNumber).padStart(3, '0')}_4x5.${ext}`;
    downloadImage(preview4x5Url, filename);
    setIsExportingSingle(false);
    showNotification(`Downloaded 4:5 image: ${filename}`, 'success');
  };

  if (!currentFrame) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-zinc-800/80 border border-zinc-700 flex items-center justify-center text-zinc-400 mx-auto">
          <Maximize2 className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-white">No Frames to Export</h2>
        <p className="text-zinc-400 text-sm max-w-md mx-auto">
          Extract video frames first before entering the 4:5 Export Studio.
        </p>
        <button
          onClick={() => setActiveTab('video-studio')}
          className="px-6 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-medium text-sm transition cursor-pointer"
        >
          Go to Video Studio
        </button>
      </div>
    );
  }

  const exportQueueCount = selectedFrameIds.size > 0 ? selectedFrameIds.size : frames.length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-in fade-in duration-300">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#202232]">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-purple-500/10 text-purple-400 border border-purple-500/20 uppercase tracking-wide">
              Strict 4:5 Portrait Export Studio
            </span>
            <span className="text-xs text-purple-300 font-mono font-semibold">
              1080 × 1350 px
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white mt-1">High-Resolution UGC & Ad Export</h1>
        </div>

        {/* Bulk ZIP Export Trigger Button */}
        <button
          onClick={() => handleBulkZipExport(selectedFrameIds.size > 0)}
          disabled={processingState.isProcessing}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs shadow-lg shadow-purple-600/30 transition cursor-pointer disabled:opacity-50"
        >
          <FolderArchive className="w-4 h-4" />
          <span>Export All to Organized ZIP ({exportQueueCount} Frames)</span>
        </button>
      </div>

      {/* Main Studio Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left / Center: Interactive 4:5 Canvas Viewport (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="relative rounded-2xl bg-[#0a0b0f] border border-[#222434] shadow-2xl p-4 flex items-center justify-center min-h-[580px] max-h-[700px]">
            {/* 4:5 Target Aspect Box (1080 x 1350) */}
            <div className="relative aspect-[4/5] max-h-[640px] w-auto h-full rounded-xl overflow-hidden shadow-2xl border-2 border-purple-500/50 bg-black flex items-center justify-center">
              {preview4x5Url ? (
                <img
                  src={preview4x5Url}
                  alt="4:5 Portrait Preview"
                  className="w-full h-full object-contain pointer-events-none select-none"
                />
              ) : (
                <div className="text-zinc-500 text-xs">Rendering 4:5 preview...</div>
              )}

              {/* 4:5 Dimension Tag */}
              <div className="absolute top-3 left-3 bg-black/80 backdrop-blur-md px-2.5 py-1 rounded-md text-[11px] font-mono font-bold text-purple-300 border border-purple-500/30">
                4:5 • 1080 × 1350 px
              </div>

              {currentFrame.isCleaned && (
                <div className="absolute top-3 right-3 bg-emerald-950/80 backdrop-blur-md px-2.5 py-1 rounded-md text-[10px] font-bold text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  Cleaned Image Used
                </div>
              )}
            </div>
          </div>

          {/* Quick Single Download and Save Button */}
          <div className="bg-[#141520] border border-[#222434] rounded-2xl p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <button
                onClick={handleResetCrop}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1a1b28] hover:bg-[#222436] text-zinc-300 text-xs font-medium border border-[#282a3c] transition cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                onClick={handleApplyToFrame}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1c1d2e] hover:bg-purple-600/30 text-purple-300 text-xs font-semibold border border-purple-500/30 transition cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400" />
                <span>Save to Frame #{currentFrame.frameNumber}</span>
              </button>
            </div>

            <button
              onClick={handleDownloadSingle4x5}
              disabled={isExportingSingle}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs shadow-md shadow-purple-600/20 transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download 1080×1350 ({settings.exportFormat.toUpperCase()})</span>
            </button>
          </div>
        </div>

        {/* Right Sidebar: 4:5 Crop & Bulk Settings (5 cols) */}
        <div className="lg:col-span-5 space-y-5">
          {/* 4:5 Composition Settings Card */}
          <div className="bg-[#141520] border border-[#222434] rounded-2xl p-5 space-y-5 shadow-xl">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Maximize2 className="w-4 h-4 text-purple-400" />
                4:5 Framing Mode
              </h3>
              <p className="text-xs text-zinc-400 mt-1">
                Strict portrait proportion for Instagram reels, feeds, TikTok, and Meta image ads.
              </p>
            </div>

            {/* Mode Selector */}
            <div className="grid grid-cols-2 gap-2 bg-[#0d0e14] p-1 rounded-xl border border-[#222434]">
              <button
                onClick={() => setCropMode('fill')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  cropMode === 'fill'
                    ? 'bg-purple-600 text-white shadow'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span>Fill (Crop to 4:5)</span>
              </button>
              <button
                onClick={() => setCropMode('fit')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  cropMode === 'fit'
                    ? 'bg-purple-600 text-white shadow'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span>Fit (Preserve Full Subject)</span>
              </button>
            </div>

            {/* Fit Mode Options */}
            {cropMode === 'fit' && (
              <div className="p-3 rounded-xl bg-[#181926] border border-[#25273b] space-y-2">
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span className="text-zinc-300 font-medium">Ambient Blurred Background:</span>
                  <input
                    type="checkbox"
                    checked={blurBackground}
                    onChange={(e) => setBlurBackground(e.target.checked)}
                    className="accent-purple-500 w-4 h-4 rounded"
                  />
                </label>
                <p className="text-[11px] text-zinc-400">
                  Extends colors and ambient lighting to fill 4:5 without stretching or distorting subject.
                </p>
              </div>
            )}

            {/* Sliders for Zoom & Pan */}
            <div className="space-y-4 pt-2 border-t border-[#222434]">
              {/* Zoom Slider */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300 font-medium flex items-center gap-1.5">
                    <ZoomIn className="w-3.5 h-3.5 text-zinc-400" />
                    Zoom Scale:
                  </span>
                  <span className="font-mono text-purple-400 font-semibold">{Math.round(zoom * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0.8"
                  max="2.2"
                  step="0.05"
                  value={zoom}
                  onChange={(e) => setZoom(parseFloat(e.target.value))}
                  className="w-full accent-purple-500 cursor-pointer h-1.5 bg-zinc-800 rounded appearance-none"
                />
              </div>

              {/* Pan Horizontal (X) */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300 font-medium flex items-center gap-1.5">
                    <Move className="w-3.5 h-3.5 text-zinc-400" />
                    Reposition Horizontal (Pan X):
                  </span>
                  <span className="font-mono text-purple-400 font-semibold">{panX}%</span>
                </div>
                <input
                  type="range"
                  min="-40"
                  max="40"
                  step="1"
                  value={panX}
                  onChange={(e) => setPanX(parseInt(e.target.value))}
                  className="w-full accent-purple-500 cursor-pointer h-1.5 bg-zinc-800 rounded appearance-none"
                />
              </div>

              {/* Pan Vertical (Y) */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300 font-medium flex items-center gap-1.5">
                    <Move className="w-3.5 h-3.5 text-zinc-400" />
                    Reposition Vertical (Pan Y):
                  </span>
                  <span className="font-mono text-purple-400 font-semibold">{panY}%</span>
                </div>
                <input
                  type="range"
                  min="-40"
                  max="40"
                  step="1"
                  value={panY}
                  onChange={(e) => setPanY(parseInt(e.target.value))}
                  className="w-full accent-purple-500 cursor-pointer h-1.5 bg-zinc-800 rounded appearance-none"
                />
              </div>
            </div>
          </div>

          {/* Bulk Export & Folder Architecture Card */}
          <div className="bg-[#141520] border border-[#222434] rounded-2xl p-5 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <FolderArchive className="w-4 h-4 text-purple-400" />
              Automated ZIP Organization
            </h3>

            {/* Folder Layout Preview */}
            <div className="bg-[#0f1017] rounded-xl p-3 border border-[#25273b] font-mono text-xs text-zinc-300 space-y-1.5">
              <div className="text-purple-400 font-semibold flex items-center gap-1">
                <span>📁 {currentProject?.name || 'ReelFrame'}_ReelFrame_Export.zip</span>
              </div>
              <div className="pl-4 text-zinc-400">├── 📁 Original Frames/ ({exportQueueCount} files)</div>
              <div className="pl-4 text-zinc-400">├── 📁 Cleaned Frames/ (Inpainted)</div>
              <div className="pl-4 text-emerald-400 font-semibold">
                └── 📁 4x5 Final Images/ (Strict 1080×1350)
              </div>
            </div>

            {/* Export Format & Quality Options */}
            <div className="grid grid-cols-2 gap-3 text-xs pt-2">
              <div>
                <label className="text-zinc-400 block mb-1 font-medium">Export Format:</label>
                <select
                  value={settings.exportFormat}
                  onChange={(e) => updateSettings({ exportFormat: e.target.value as 'jpg' | 'png' })}
                  className="w-full bg-[#181926] border border-[#282a3c] rounded-lg px-2.5 py-1.5 text-zinc-200 cursor-pointer focus:outline-none focus:border-purple-500"
                >
                  <option value="jpg">JPG (Recommended)</option>
                  <option value="png">PNG (Lossless)</option>
                </select>
              </div>

              <div>
                <label className="text-zinc-400 block mb-1 font-medium">JPG Quality:</label>
                <select
                  value={settings.exportQuality}
                  onChange={(e) => updateSettings({ exportQuality: parseFloat(e.target.value) })}
                  className="w-full bg-[#181926] border border-[#282a3c] rounded-lg px-2.5 py-1.5 text-zinc-200 cursor-pointer focus:outline-none focus:border-purple-500"
                >
                  <option value="1.0">100% Maximum</option>
                  <option value="0.95">95% High Quality</option>
                  <option value="0.85">85% Optimized</option>
                </select>
              </div>
            </div>

            {/* Big Bulk Download Button */}
            <button
              onClick={() => handleBulkZipExport(selectedFrameIds.size > 0)}
              disabled={processingState.isProcessing}
              className="w-full py-3.5 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-purple-600/30 transition duration-200 cursor-pointer disabled:opacity-50"
            >
              <FolderArchive className="w-4 h-4" />
              <span>Download ZIP Package</span>
            </button>
          </div>

          {/* Quick Frame Switcher */}
          <div className="bg-[#141520] border border-[#222434] rounded-2xl p-4 space-y-3">
            <h4 className="text-xs font-bold text-zinc-300 uppercase tracking-wider">Frames in Queue:</h4>
            <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
              {frames.slice(0, 10).map((f) => (
                <button
                  key={f.id}
                  onClick={() => setActiveExportFrame(f)}
                  className={`w-14 h-20 rounded-lg overflow-hidden shrink-0 border transition cursor-pointer ${
                    currentFrame.id === f.id
                      ? 'border-purple-500 ring-2 ring-purple-500/50 scale-105'
                      : 'border-[#282a3c] hover:border-zinc-500 opacity-70 hover:opacity-100'
                  }`}
                >
                  <img
                    src={f.cleanedDataUrl || f.dataUrl}
                    alt={`Frame ${f.frameNumber}`}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
