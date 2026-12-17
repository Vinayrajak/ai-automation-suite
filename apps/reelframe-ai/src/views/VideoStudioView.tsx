import React, { useState, useRef, useEffect } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Sparkles,
  Layers,
  Settings2,
  Film,
  Clock,
  HardDrive,
  Activity,
  CheckCircle,
  ArrowRight,
  Sliders,
  Zap,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { formatDuration, formatFileSize } from '../services/videoEngine';
import { ExtractionSettings } from '../types';

export const VideoStudioView: React.FC = () => {
  const {
    currentProject,
    videoBlob,
    handleStartExtraction,
    frames,
    setActiveTab,
    processingState,
    settings,
  } = useStudio();

  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  // Extraction options
  const [extractMode, setExtractMode] = useState<'interval' | 'scene'>('interval');
  const [selectedInterval, setSelectedInterval] = useState<number>(0.5);
  const [customInterval, setCustomInterval] = useState<string>('0.75');
  const [sceneSensitivity, setSceneSensitivity] = useState<number>(0.22);
  const [autoAnalyze, setAutoAnalyze] = useState<boolean>(settings.autoAnalyzeNewFrames);

  const videoUrl = currentProject?.videoMetadata?.blobUrl || (videoBlob ? URL.createObjectURL(videoBlob) : '');

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (isPlaying) {
      videoRef.current.pause();
    } else {
      videoRef.current.play();
    }
    setIsPlaying(!isPlaying);
  };

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const target = parseFloat(e.target.value);
    if (videoRef.current) {
      videoRef.current.currentTime = target;
      setCurrentTime(target);
    }
  };

  const onLoadedMetadata = () => {
    if (videoRef.current) {
      setDuration(videoRef.current.duration);
    }
  };

  const handleRunExtraction = async () => {
    const intervalValue =
      extractMode === 'scene'
        ? 0.35
        : selectedInterval === -1
        ? parseFloat(customInterval) || 1.0
        : selectedInterval;

    const extractionConfig: ExtractionSettings = {
      mode: extractMode,
      interval: intervalValue,
      sceneThreshold: sceneSensitivity,
      autoAnalyzeWithAI: autoAnalyze,
    };

    await handleStartExtraction(extractionConfig);
  };

  if (!currentProject || !videoUrl) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-zinc-800/80 border border-zinc-700 flex items-center justify-center text-zinc-400 mx-auto">
          <Film className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-white">No Video Loaded</h2>
        <p className="text-zinc-400 text-sm max-w-md mx-auto">
          Upload a reel, TikTok, or UGC video from the dashboard to start analyzing and extracting frames.
        </p>
        <button
          onClick={() => setActiveTab('dashboard')}
          className="px-6 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-medium text-sm transition cursor-pointer"
        >
          Go to Dashboard
        </button>
      </div>
    );
  }

  const meta = currentProject.videoMetadata;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-in fade-in duration-300">
      {/* Header and Project Info */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#202232]">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-purple-500/10 text-purple-400 border border-purple-500/20 uppercase tracking-wide">
              Video Studio
            </span>
            <span className="text-xs text-zinc-400 font-mono">
              {meta ? `${meta.width}×${meta.height}` : ''}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white mt-1">{currentProject.name}</h1>
        </div>

        {frames.length > 0 && (
          <button
            onClick={() => setActiveTab('frame-gallery')}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1c1d2e] hover:bg-purple-600/20 border border-purple-500/30 text-purple-300 font-medium text-xs transition cursor-pointer self-start sm:self-auto"
          >
            <span>View {frames.length} Extracted Frames</span>
            <ArrowRight className="w-4 h-4 text-purple-400" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Video Player and Timeline (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="relative rounded-2xl overflow-hidden bg-black border border-[#222434] shadow-2xl flex items-center justify-center max-h-[580px] group">
            <video
              ref={videoRef}
              src={videoUrl}
              onTimeUpdate={handleTimeUpdate}
              onLoadedMetadata={onLoadedMetadata}
              onEnded={() => setIsPlaying(false)}
              className="w-full h-auto max-h-[580px] object-contain cursor-pointer"
              onClick={togglePlay}
              playsInline
            />

            {/* Center Big Play Button Overlay when paused */}
            {!isPlaying && (
              <button
                onClick={togglePlay}
                className="absolute w-16 h-16 rounded-full bg-purple-600/90 text-white flex items-center justify-center shadow-xl hover:scale-105 transition cursor-pointer backdrop-blur-sm"
              >
                <Play className="w-8 h-8 translate-x-0.5 fill-white" />
              </button>
            )}
          </div>

          {/* Timeline & Player Controls */}
          <div className="bg-[#141520] border border-[#222434] rounded-2xl p-4 space-y-3">
            {/* Scrubber Range Bar */}
            <div className="space-y-1">
              <input
                type="range"
                min="0"
                max={duration || meta?.duration || 100}
                step="0.01"
                value={currentTime}
                onChange={handleSeek}
                className="w-full accent-purple-500 cursor-pointer h-2 bg-zinc-800 rounded-lg appearance-none"
              />
              <div className="flex justify-between text-xs font-mono text-zinc-400">
                <span>{formatDuration(currentTime)}</span>
                <span>{formatDuration(duration || meta?.duration || 0)}</span>
              </div>
            </div>

            {/* Playback Controls & Metadata */}
            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-2">
                <button
                  onClick={togglePlay}
                  className="w-9 h-9 rounded-lg bg-purple-600 hover:bg-purple-500 text-white flex items-center justify-center shadow-md transition cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 fill-white translate-x-0.5" />}
                </button>
                <button
                  onClick={() => {
                    if (videoRef.current) {
                      videoRef.current.currentTime = 0;
                      setCurrentTime(0);
                    }
                  }}
                  className="w-9 h-9 rounded-lg bg-[#1c1d2c] hover:bg-[#25273b] text-zinc-400 hover:text-white flex items-center justify-center transition cursor-pointer"
                  title="Rewind to start"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>

              {meta && (
                <div className="flex items-center gap-3 text-xs text-zinc-400">
                  <span className="flex items-center gap-1 font-mono">
                    <Activity className="w-3.5 h-3.5 text-purple-400" />
                    {meta.fps || 30} FPS
                  </span>
                  <span className="flex items-center gap-1 font-mono">
                    <HardDrive className="w-3.5 h-3.5 text-zinc-400" />
                    {formatFileSize(meta.fileSize)}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Frame Extraction Controls (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-[#141520] border border-[#222434] rounded-2xl p-6 space-y-6 shadow-xl">
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Layers className="w-5 h-5 text-purple-400" />
                Frame Extraction Mode
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                Choose how frames should be captured from this video clip.
              </p>
            </div>

            {/* Mode Tabs */}
            <div className="grid grid-cols-2 gap-2 bg-[#0d0e14] p-1 rounded-xl border border-[#222434]">
              <button
                onClick={() => setExtractMode('interval')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${
                  extractMode === 'interval'
                    ? 'bg-purple-600 text-white shadow'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Clock className="w-4 h-4" />
                Time Interval
              </button>
              <button
                onClick={() => setExtractMode('scene')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${
                  extractMode === 'scene'
                    ? 'bg-purple-600 text-white shadow'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Zap className="w-4 h-4" />
                Smart Scene AI
              </button>
            </div>

            {/* Interval Mode Options */}
            {extractMode === 'interval' ? (
              <div className="space-y-3">
                <label className="text-xs font-medium text-zinc-300">Extraction Cadence</label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: 'Every 0.25s (Ultra High)', val: 0.25 },
                    { label: 'Every 0.5s (Balanced)', val: 0.5 },
                    { label: 'Every 1.0s (Paced)', val: 1.0 },
                    { label: 'Every 2.0s (Overview)', val: 2.0 },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      onClick={() => setSelectedInterval(opt.val)}
                      className={`p-3 rounded-xl border text-left text-xs font-medium transition cursor-pointer ${
                        selectedInterval === opt.val
                          ? 'bg-purple-950/30 border-purple-500 text-purple-200 shadow-sm'
                          : 'bg-[#181926] border-[#25273b] text-zinc-400 hover:border-zinc-700'
                      }`}
                    >
                      <div className="font-semibold text-white">{opt.val}s</div>
                      <div className="text-[10px] text-zinc-400">{opt.label.split(' ')[1]}</div>
                    </button>
                  ))}
                </div>

                {/* Custom Interval Option */}
                <div className="pt-2">
                  <div
                    onClick={() => setSelectedInterval(-1)}
                    className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer ${
                      selectedInterval === -1
                        ? 'bg-purple-950/30 border-purple-500'
                        : 'bg-[#181926] border-[#25273b]'
                    }`}
                  >
                    <input
                      type="radio"
                      checked={selectedInterval === -1}
                      onChange={() => setSelectedInterval(-1)}
                      className="accent-purple-500"
                    />
                    <div className="flex-1 flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-zinc-300">Custom Interval:</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          step="0.1"
                          min="0.1"
                          max="10"
                          value={customInterval}
                          onChange={(e) => {
                            setCustomInterval(e.target.value);
                            setSelectedInterval(-1);
                          }}
                          className="w-16 bg-[#0f1017] border border-[#2d2f44] rounded px-2 py-1 text-xs text-white font-mono text-center focus:outline-none focus:border-purple-500"
                        />
                        <span className="text-xs text-zinc-400">sec</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* Smart Scene Mode Options */
              <div className="space-y-4 bg-[#181926] p-4 rounded-xl border border-[#25273b]">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-zinc-300">Scene Sensitivity</span>
                    <span className="font-mono text-purple-400 font-semibold">
                      {sceneSensitivity < 0.18 ? 'High (More Frames)' : sceneSensitivity > 0.28 ? 'Low (Key Transitions)' : 'Balanced'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.12"
                    max="0.38"
                    step="0.02"
                    value={sceneSensitivity}
                    onChange={(e) => setSceneSensitivity(parseFloat(e.target.value))}
                    className="w-full accent-purple-500 cursor-pointer h-2 bg-zinc-800 rounded appearance-none"
                  />
                  <p className="text-[11px] text-zinc-400 pt-1">
                    Detects significant subject movements, camera angle changes, facial transitions, and skips redundant duplicates.
                  </p>
                </div>
              </div>
            )}

            {/* Auto-Analyze With Gemini Option */}
            <div className="pt-2 border-t border-[#222434] space-y-3">
              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoAnalyze}
                  onChange={(e) => setAutoAnalyze(e.target.checked)}
                  className="mt-0.5 accent-purple-500 w-4 h-4 rounded cursor-pointer"
                />
                <div>
                  <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                    Auto-Analyze with Gemini Vision
                  </span>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Calculates 1-100 quality scores, detects faces, products, poses, and flags artificial captions automatically.
                  </p>
                </div>
              </label>
            </div>

            {/* Action Button */}
            <button
              onClick={handleRunExtraction}
              disabled={processingState.isProcessing}
              className={`w-full py-3.5 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 shadow-lg transition duration-200 cursor-pointer ${
                processingState.isProcessing
                  ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                  : 'bg-purple-600 hover:bg-purple-500 text-white shadow-purple-600/30 hover:shadow-purple-600/50'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span>{processingState.isProcessing ? 'Processing Video...' : 'Extract Video Frames'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
