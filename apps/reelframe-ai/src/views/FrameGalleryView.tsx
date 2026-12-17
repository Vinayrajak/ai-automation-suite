import React, { useState, useMemo } from 'react';
import {
  Grid,
  Sparkles,
  Filter,
  ArrowUpDown,
  CheckSquare,
  Square,
  Trash2,
  Download,
  Wand2,
  Eye,
  Maximize2,
  Smile,
  Package,
  Type,
  AlertTriangle,
  X,
  ExternalLink,
  Tag,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { ExtractedFrame } from '../types';
import { downloadImage } from '../services/exportService';

type SortOption = 'timestamp_asc' | 'timestamp_desc' | 'score_desc' | 'score_asc';
type FilterOption = 'all' | 'clean' | 'has_text' | 'has_face' | 'has_product' | 'high_score';

export const FrameGalleryView: React.FC = () => {
  const {
    frames,
    selectedFrameIds,
    toggleFrameSelection,
    selectAllFrames,
    deselectAllFrames,
    handleAnalyzeFrames,
    handleDeleteSelectedFrames,
    setActiveCleanupFrame,
    setActiveExportFrame,
    setActiveTab,
    processingState,
    currentProject,
    settings,
  } = useStudio();

  const [sortOption, setSortOption] = useState<SortOption>('score_desc');
  const [filterOption, setFilterOption] = useState<FilterOption>('all');
  const [previewModalFrame, setPreviewModalFrame] = useState<ExtractedFrame | null>(null);

  // Filter and sort computation
  const filteredAndSortedFrames = useMemo(() => {
    let result = [...frames];

    // Filter
    if (filterOption === 'clean') {
      result = result.filter((f) => f.isCleaned || (f.aiAnalysis && !f.aiAnalysis.hasTextOverlay));
    } else if (filterOption === 'has_text') {
      result = result.filter((f) => f.aiAnalysis?.hasTextOverlay);
    } else if (filterOption === 'has_face') {
      result = result.filter((f) => f.aiAnalysis?.hasFace);
    } else if (filterOption === 'has_product') {
      result = result.filter((f) => f.aiAnalysis?.hasProduct);
    } else if (filterOption === 'high_score') {
      result = result.filter((f) => (f.aiAnalysis?.score || 0) >= 80);
    }

    // Sort
    result.sort((a, b) => {
      if (sortOption === 'score_desc') {
        const scoreA = a.aiAnalysis?.score ?? 0;
        const scoreB = b.aiAnalysis?.score ?? 0;
        return scoreB - scoreA;
      }
      if (sortOption === 'score_asc') {
        const scoreA = a.aiAnalysis?.score ?? 0;
        const scoreB = b.aiAnalysis?.score ?? 0;
        return scoreA - scoreB;
      }
      if (sortOption === 'timestamp_desc') {
        return b.timestamp - a.timestamp;
      }
      return a.timestamp - b.timestamp;
    });

    return result;
  }, [frames, filterOption, sortOption]);

  const handleOpenCleanup = (frame: ExtractedFrame) => {
    setActiveCleanupFrame(frame);
    setActiveTab('image-cleanup');
  };

  const handleOpenExport = (frame: ExtractedFrame) => {
    setActiveExportFrame(frame);
    setActiveTab('export-studio');
  };

  const handleDownloadSingle = (frame: ExtractedFrame) => {
    const filename = `${currentProject?.name || 'ReelFrame'}_Frame_${String(frame.frameNumber).padStart(3, '0')}.jpg`;
    downloadImage(frame.cleanedDataUrl || frame.dataUrl, filename);
  };

  if (frames.length === 0) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-zinc-800/80 border border-zinc-700 flex items-center justify-center text-zinc-400 mx-auto">
          <Grid className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-white">No Frames Extracted Yet</h2>
        <p className="text-zinc-400 text-sm max-w-md mx-auto">
          Extract frames from your uploaded video in Video Studio before exploring the frame gallery.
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

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-in fade-in duration-300">
      {/* Top Header & Bulk Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#202232]">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-purple-500/10 text-purple-400 border border-purple-500/20 uppercase tracking-wide">
              Frame Gallery
            </span>
            <span className="text-xs text-zinc-400 font-mono">
              {frames.length} total extracted • {selectedFrameIds.size} selected
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white mt-1">UGC Frame Selection & Scoring</h1>
        </div>

        {/* Bulk Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => handleAnalyzeFrames(selectedFrameIds.size > 0 ? Array.from(selectedFrameIds) : undefined)}
            disabled={processingState.isProcessing}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-semibold text-xs shadow-md shadow-purple-600/20 transition cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {selectedFrameIds.size > 0
                ? `Analyze Selected (${selectedFrameIds.size})`
                : 'Analyze All with Gemini'}
            </span>
          </button>

          {selectedFrameIds.size > 0 && (
            <>
              <button
                onClick={() => setActiveTab('export-studio')}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1c1d2e] hover:bg-[#25273b] border border-[#2e3047] text-zinc-200 text-xs font-medium transition cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5 text-purple-400" />
                <span>Export Selected</span>
              </button>
              <button
                onClick={() => handleDeleteSelectedFrames()}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-950/40 hover:bg-red-900/50 border border-red-500/30 text-red-300 text-xs font-medium transition cursor-pointer"
                title="Delete selected frames"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filter and Sort Toolbar */}
      <div className="bg-[#141520] border border-[#222434] rounded-2xl p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        {/* Selection & Filters */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Select All / Deselect All */}
          <div className="flex items-center border-r border-[#222434] pr-3 mr-1">
            {selectedFrameIds.size === frames.length ? (
              <button
                onClick={deselectAllFrames}
                className="flex items-center gap-1.5 text-xs text-purple-400 hover:text-purple-300 font-medium cursor-pointer"
              >
                <CheckSquare className="w-4 h-4" />
                <span>Deselect All</span>
              </button>
            ) : (
              <button
                onClick={selectAllFrames}
                className="flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white font-medium cursor-pointer"
              >
                <Square className="w-4 h-4" />
                <span>Select All</span>
              </button>
            )}
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: 'All Frames' },
              { id: 'high_score', label: 'Score ≥ 80' },
              { id: 'has_face', label: 'Faces' },
              { id: 'has_product', label: 'Products' },
              { id: 'has_text', label: 'With Captions' },
              { id: 'clean', label: 'Cleaned / No Text' },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setFilterOption(f.id as FilterOption)}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                  filterOption === f.id
                    ? 'bg-purple-600 text-white shadow'
                    : 'bg-[#1a1b28] text-zinc-400 hover:text-zinc-200 border border-[#27283c]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Sort Dropdown */}
        <div className="flex items-center gap-2 shrink-0">
          <ArrowUpDown className="w-3.5 h-3.5 text-zinc-400" />
          <span className="text-xs text-zinc-400">Sort:</span>
          <select
            value={sortOption}
            onChange={(e) => setSortOption(e.target.value as SortOption)}
            className="bg-[#1a1b28] border border-[#27283c] rounded-lg px-2.5 py-1 text-xs text-zinc-200 focus:outline-none focus:border-purple-500 cursor-pointer"
          >
            <option value="score_desc">AI Score: Highest First</option>
            <option value="score_asc">AI Score: Lowest First</option>
            <option value="timestamp_asc">Timeline: Earliest First</option>
            <option value="timestamp_desc">Timeline: Latest First</option>
          </select>
        </div>
      </div>

      {/* Frame Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
        {filteredAndSortedFrames.map((frame) => {
          const isSelected = selectedFrameIds.has(frame.id);
          const ai = frame.aiAnalysis;
          const score = ai?.score;

          return (
            <div
              key={frame.id}
              className={`group bg-[#141520] rounded-2xl overflow-hidden border transition-all duration-200 flex flex-col justify-between ${
                isSelected
                  ? 'border-purple-500 shadow-lg shadow-purple-500/10 ring-1 ring-purple-500/50'
                  : 'border-[#222434] hover:border-zinc-600'
              }`}
            >
              {/* Image Preview Container */}
              <div className="relative aspect-[9/16] bg-black overflow-hidden flex items-center justify-center">
                <img
                  src={frame.cleanedDataUrl || frame.dataUrl}
                  alt={`Frame ${frame.frameNumber}`}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-102"
                  loading="lazy"
                />

                {/* Top Overlay Badges */}
                <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between pointer-events-none">
                  {/* Selection Checkbox */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFrameSelection(frame.id);
                    }}
                    className="pointer-events-auto w-6 h-6 rounded-md bg-black/60 backdrop-blur-md border border-white/20 flex items-center justify-center cursor-pointer hover:bg-black/90 transition"
                  >
                    {isSelected ? (
                      <CheckSquare className="w-4 h-4 text-purple-400" />
                    ) : (
                      <Square className="w-4 h-4 text-white/70" />
                    )}
                  </button>

                  {/* AI Score Badge */}
                  {score !== undefined ? (
                    <div
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold font-mono shadow-md backdrop-blur-md flex items-center gap-1 ${
                        score >= 80
                          ? 'bg-emerald-500/90 text-white'
                          : score >= 60
                          ? 'bg-amber-500/90 text-white'
                          : 'bg-zinc-700/90 text-zinc-200'
                      }`}
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>{score}</span>
                    </div>
                  ) : (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-black/60 text-zinc-400 backdrop-blur-md">
                      Unanalyzed
                    </span>
                  )}
                </div>

                {/* Bottom Overlay Info (Timestamp & Cleaned indicator) */}
                <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between pointer-events-none">
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-black/70 text-zinc-200 backdrop-blur-md">
                    {frame.formattedTime}
                  </span>

                  {frame.isCleaned && (
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-purple-600/90 text-white backdrop-blur-md flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      Cleaned
                    </span>
                  )}
                </div>

                {/* Hover Quick Action Buttons */}
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center gap-2 p-4 pointer-events-none group-hover:pointer-events-auto">
                  <button
                    onClick={() => setPreviewModalFrame(frame)}
                    className="p-2.5 rounded-xl bg-[#141520]/90 hover:bg-purple-600 text-white shadow-xl transition cursor-pointer backdrop-blur-md"
                    title="Deep AI Inspection"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleOpenCleanup(frame)}
                    className="p-2.5 rounded-xl bg-[#141520]/90 hover:bg-purple-600 text-white shadow-xl transition cursor-pointer backdrop-blur-md"
                    title="Clean Subtitles & Captions"
                  >
                    <Wand2 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleOpenExport(frame)}
                    className="p-2.5 rounded-xl bg-[#141520]/90 hover:bg-purple-600 text-white shadow-xl transition cursor-pointer backdrop-blur-md"
                    title="Export 4:5 Portrait"
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Card Metadata Footer */}
              <div className="p-3.5 space-y-2.5">
                {/* Visual Indicators */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {ai?.hasFace && (
                    <span className="px-1.5 py-0.5 rounded bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center gap-1">
                      <Smile className="w-3 h-3" />
                      Face
                    </span>
                  )}
                  {ai?.hasProduct && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center gap-1">
                      <Package className="w-3 h-3" />
                      Product
                    </span>
                  )}
                  {ai?.hasTextOverlay && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center gap-1">
                      <Type className="w-3 h-3" />
                      Captions
                    </span>
                  )}
                  {frame.isSceneChange && (
                    <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 text-[10px]">
                      Scene Cut
                    </span>
                  )}
                </div>

                {/* AI Scene Description or Prompt */}
                <p className="text-xs text-zinc-300 line-clamp-2 leading-relaxed min-h-[32px]">
                  {ai?.sceneDescription || 'Pending Gemini multimodal analysis for quality and scene breakdown.'}
                </p>

                {/* Action Buttons Row */}
                <div className="pt-2 border-t border-[#202232] flex items-center justify-between gap-1">
                  <button
                    onClick={() => handleOpenCleanup(frame)}
                    className="text-xs font-semibold text-purple-400 hover:text-purple-300 flex items-center gap-1 cursor-pointer"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>Clean</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleDownloadSingle(frame)}
                      className="p-1 text-zinc-400 hover:text-white transition cursor-pointer"
                      title="Download image"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setPreviewModalFrame(frame)}
                      className="text-xs text-zinc-400 hover:text-white transition cursor-pointer"
                      title="View Details"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Frame Inspection & Details Modal */}
      {previewModalFrame && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-200">
          <div className="bg-[#141520] border border-[#282a3c] rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-2xl flex flex-col md:flex-row overflow-hidden">
            {/* Left: Big Preview Image */}
            <div className="md:w-1/2 bg-black flex items-center justify-center relative p-4">
              <img
                src={previewModalFrame.cleanedDataUrl || previewModalFrame.dataUrl}
                alt="Frame inspection"
                className="max-h-[70vh] w-auto object-contain rounded-xl"
              />
              <span className="absolute bottom-4 left-4 font-mono text-xs px-2.5 py-1 rounded bg-black/70 text-zinc-300">
                Timestamp: {previewModalFrame.formattedTime}
              </span>
            </div>

            {/* Right: Detailed Gemini AI Breakdown */}
            <div className="md:w-1/2 p-6 space-y-5 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-xl font-bold text-white flex items-center gap-2">
                      Frame #{previewModalFrame.frameNumber}
                      {previewModalFrame.aiAnalysis?.score && (
                        <span className="text-sm font-mono px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-400 border border-purple-500/30">
                          Score: {previewModalFrame.aiAnalysis.score}/100
                        </span>
                      )}
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Native Resolution: {previewModalFrame.width} × {previewModalFrame.height}
                    </p>
                  </div>
                  <button
                    onClick={() => setPreviewModalFrame(null)}
                    className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {previewModalFrame.aiAnalysis ? (
                  <div className="space-y-3 text-xs">
                    <div>
                      <span className="font-semibold text-zinc-400 block mb-1">Scene Description</span>
                      <p className="text-zinc-200 bg-[#1c1d2e] p-2.5 rounded-xl border border-[#2a2c40]">
                        {previewModalFrame.aiAnalysis.sceneDescription}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="bg-[#181926] p-2.5 rounded-xl border border-[#25273b]">
                        <span className="text-zinc-400 block text-[11px]">Face Quality</span>
                        <span className="font-semibold text-white">
                          {previewModalFrame.aiAnalysis.faceQuality || 'Not Detected'}
                        </span>
                      </div>
                      <div className="bg-[#181926] p-2.5 rounded-xl border border-[#25273b]">
                        <span className="text-zinc-400 block text-[11px]">Lighting</span>
                        <span className="font-semibold text-white">
                          {previewModalFrame.aiAnalysis.lighting || 'Standard'}
                        </span>
                      </div>
                      <div className="bg-[#181926] p-2.5 rounded-xl border border-[#25273b]">
                        <span className="text-zinc-400 block text-[11px]">Sharpness / Blur</span>
                        <span className="font-semibold text-white">
                          {previewModalFrame.aiAnalysis.blurLevel || 'Sharp'}
                        </span>
                      </div>
                      <div className="bg-[#181926] p-2.5 rounded-xl border border-[#25273b]">
                        <span className="text-zinc-400 block text-[11px]">Camera Angle</span>
                        <span className="font-semibold text-white">
                          {previewModalFrame.aiAnalysis.cameraAngle || 'Medium'}
                        </span>
                      </div>
                    </div>

                    {previewModalFrame.aiAnalysis.marketingRecommendation && (
                      <div className="bg-purple-950/20 border border-purple-500/20 p-2.5 rounded-xl">
                        <span className="text-purple-300 font-semibold block text-[11px] mb-0.5">
                          UGC / Ad Creative Recommendation
                        </span>
                        <p className="text-zinc-300">{previewModalFrame.aiAnalysis.marketingRecommendation}</p>
                      </div>
                    )}

                    {previewModalFrame.aiAnalysis.tags && previewModalFrame.aiAnalysis.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {previewModalFrame.aiAnalysis.tags.map((tag, idx) => (
                          <span
                            key={idx}
                            className="px-2 py-0.5 rounded-md bg-[#1f2030] text-zinc-300 border border-[#2f3148] text-[10px]"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-[#181926] border border-[#27293d] text-center space-y-2">
                    <p className="text-xs text-zinc-400">This frame has not been analyzed with Gemini Vision yet.</p>
                    <button
                      onClick={() => handleAnalyzeFrames([previewModalFrame.id])}
                      className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-medium text-xs transition cursor-pointer"
                    >
                      Run Gemini Analysis
                    </button>
                  </div>
                )}
              </div>

              {/* Modal Actions */}
              <div className="pt-4 border-t border-[#222434] flex items-center justify-between gap-3">
                <button
                  onClick={() => {
                    handleDownloadSingle(previewModalFrame);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#1f2030] hover:bg-[#282a40] text-zinc-200 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      setPreviewModalFrame(null);
                      handleOpenCleanup(previewModalFrame);
                    }}
                    className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    Clean Image
                  </button>
                  <button
                    onClick={() => {
                      setPreviewModalFrame(null);
                      handleOpenExport(previewModalFrame);
                    }}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    Export 4:5
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
