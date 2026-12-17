import React, { useRef, useState } from 'react';
import {
  UploadCloud,
  Film,
  Video,
  Grid,
  Sparkles,
  Maximize2,
  Trash2,
  Clock,
  HardDrive,
  ArrowRight,
  Play,
  Layers,
  FileCheck2,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { formatDuration, formatFileSize } from '../services/videoEngine';

export const DashboardView: React.FC = () => {
  const {
    projects,
    currentProject,
    frames,
    handleCreateProjectFromVideo,
    handleLoadProject,
    handleDeleteProject,
    setActiveTab,
    showNotification,
  } = useStudio();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Compute aggregate studio stats
  const totalProjects = projects.length;
  const totalFrames = projects.reduce((acc, p) => acc + (p.frameCount || 0), 0);
  const totalCleaned = projects.reduce(
    (acc, p) =>
      acc +
      Math.max(
        p.cleanedCount || 0,
        currentProject?.id === p.id ? frames.filter((f) => f.isCleaned).length : 0
      ),
    0
  );

  const handleFileSelect = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];

    // Validate video file
    if (!file.type.startsWith('video/') && !file.name.match(/\.(mp4|mov|webm|avi|m4v|mkv)$/i)) {
      showNotification('Please select a valid video file (MP4, MOV, WEBM, AVI)', 'error');
      return;
    }

    try {
      await handleCreateProjectFromVideo(file);
    } catch (e) {
      console.error(e);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    handleFileSelect(e.dataTransfer.files);
  };

  // Helper to generate a demo canvas video for quick testing if the user has no video file handy
  const handleGenerateSampleVideo = async () => {
    try {
      showNotification('Generating sample demo reel for quick testing...', 'info');
      // Create a 3-second animated canvas and record to webm blob
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1920;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const stream = canvas.captureStream(30);
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.start();

      let frame = 0;
      const totalFrames = 90; // 3 seconds at 30fps

      const drawFrame = () => {
        if (frame >= totalFrames) {
          recorder.stop();
          return;
        }

        // Draw modern UGC / Reel demo scene
        ctx.fillStyle = '#0f1017';
        ctx.fillRect(0, 0, 1080, 1920);

        // Animated gradient background
        const grad = ctx.createLinearGradient(0, 0, 1080, 1920);
        grad.addColorStop(0, '#1e1b4b');
        grad.addColorStop(0.5, '#312e81');
        grad.addColorStop(1, '#0f172a');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 1080, 1920);

        // Product Showcase Circle
        const bounce = Math.sin((frame / 15)) * 40;
        ctx.beginPath();
        ctx.arc(540, 800 + bounce, 240, 0, Math.PI * 2);
        ctx.fillStyle = '#8b5cf6';
        ctx.fill();

        // Product bottle silhouette / graphic
        ctx.fillStyle = '#ffffff';
        ctx.roundRect(470, 680 + bounce, 140, 260, 30);
        ctx.fill();
        ctx.fillStyle = '#c084fc';
        ctx.fillRect(495, 630 + bounce, 90, 60);

        // Simulated Social Media Subtitles & Captions to test cleanup
        ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.roundRect(140, 1420, 800, 140, 24);
        ctx.fill();

        ctx.font = 'bold 44px sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.fillText('⚡ NEW VIRAL DROPS NOW! ⚡', 540, 1485);
        ctx.font = '32px sans-serif';
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText('Tap link in bio for 40% OFF summer sale', 540, 1535);

        // Sticker badge
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(880, 400, 80, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = 'bold 32px sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.fillText('HOT', 880, 410);

        frame++;
        requestAnimationFrame(drawFrame);
      };

      drawFrame();

      recorder.onstop = async () => {
        const blob = new Blob(chunks, { type: 'video/webm' });
        const sampleFile = new File([blob], 'Viral_Product_Reel_Sample.webm', { type: 'video/webm' });
        await handleCreateProjectFromVideo(sampleFile);
      };
    } catch (e: any) {
      showNotification(`Sample generation failed: ${e.message}`, 'error');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-in fade-in duration-300">
      {/* Top Studio Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#181928] via-[#141520] to-[#0c0d12] border border-[#27293d] p-8 md:p-10 shadow-2xl">
        <div className="absolute top-0 right-0 -mr-20 -mt-20 w-96 h-96 bg-purple-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 max-w-3xl space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-300 text-xs font-semibold tracking-wide uppercase">
            <Sparkles className="w-3.5 h-3.5 text-purple-400" />
            Local-First Video-to-Image Studio
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white">
            Extract, Clean & Export{' '}
            <span className="bg-gradient-to-r from-purple-400 via-indigo-300 to-white bg-clip-text text-transparent">
              High-Converting UGC Frames
            </span>
          </h1>
          <p className="text-zinc-400 text-sm sm:text-base leading-relaxed">
            Turn TikToks, Instagram Reels, and UGC product videos into clean, studio-grade 4:5 image ads.
            Frame-by-frame scene analysis, AI quality scoring, caption removal, and strict 1080×1350 portrait export.
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-2.5 px-6 py-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-semibold text-sm shadow-lg shadow-purple-600/30 hover:shadow-purple-600/50 transition duration-200 cursor-pointer"
            >
              <UploadCloud className="w-4 h-4" />
              Upload Video
            </button>
            <button
              onClick={handleGenerateSampleVideo}
              className="flex items-center gap-2 px-4 py-3 rounded-xl bg-[#202235] hover:bg-[#282a42] border border-[#31334e] text-zinc-300 hover:text-white font-medium text-sm transition duration-200 cursor-pointer"
            >
              <Play className="w-4 h-4 text-purple-400" />
              Try Demo Reel
            </button>
          </div>
        </div>
      </div>

      {/* Aggregate Stats Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#141520] border border-[#222434] rounded-2xl p-5 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 shrink-0">
            <Film className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-zinc-400 uppercase tracking-wider">Processed Videos</p>
            <h3 className="text-2xl font-bold text-white mt-0.5">{totalProjects}</h3>
          </div>
        </div>

        <div className="bg-[#141520] border border-[#222434] rounded-2xl p-5 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 shrink-0">
            <Layers className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-zinc-400 uppercase tracking-wider">Frames Extracted</p>
            <h3 className="text-2xl font-bold text-white mt-0.5">{totalFrames}</h3>
          </div>
        </div>

        <div className="bg-[#141520] border border-[#222434] rounded-2xl p-5 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-zinc-400 uppercase tracking-wider">Cleaned Images</p>
            <h3 className="text-2xl font-bold text-white mt-0.5">{totalCleaned}</h3>
          </div>
        </div>

        <div className="bg-[#141520] border border-[#222434] rounded-2xl p-5 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shrink-0">
            <Maximize2 className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-zinc-400 uppercase tracking-wider">Target Resolution</p>
            <h3 className="text-xl font-bold text-white mt-0.5">1080 × 1350 (4:5)</h3>
          </div>
        </div>
      </div>

      {/* Drag & Drop Upload Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`border-2 border-dashed rounded-3xl p-10 text-center transition-all duration-200 cursor-pointer ${
          isDragging
            ? 'border-purple-500 bg-purple-950/20 scale-[0.99]'
            : 'border-[#2c2e42] hover:border-purple-500/50 bg-[#12131d]/60 hover:bg-[#151624]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm,video/avi,video/*"
          className="hidden"
          onChange={(e) => handleFileSelect(e.target.files)}
        />
        <div className="w-16 h-16 rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 mx-auto mb-4">
          <UploadCloud className="w-8 h-8" />
        </div>
        <h3 className="text-lg font-semibold text-white">Drag and drop your reel or video here</h3>
        <p className="text-sm text-zinc-400 mt-1 max-w-md mx-auto">
          Supports MP4, MOV, WEBM, and AVI reels. Video is processed locally in your browser for 100% privacy and speed.
        </p>
        <div className="flex items-center justify-center gap-2 mt-4 text-xs font-mono text-zinc-300">
          <span className="px-2 py-1 rounded bg-[#1c1d2c] border border-[#2d2f44]">MP4</span>
          <span className="px-2 py-1 rounded bg-[#1c1d2c] border border-[#2d2f44]">MOV</span>
          <span className="px-2 py-1 rounded bg-[#1c1d2c] border border-[#2d2f44]">WEBM</span>
          <span className="px-2 py-1 rounded bg-[#1c1d2c] border border-[#2d2f44]">AVI</span>
        </div>
      </div>

      {/* Recent Projects Section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Film className="w-5 h-5 text-purple-400" />
            Recent Video Projects
          </h2>
          {projects.length > 0 && (
            <span className="text-xs text-zinc-400">{projects.length} project{projects.length !== 1 ? 's' : ''} stored locally</span>
          )}
        </div>

        {projects.length === 0 ? (
          <div className="bg-[#141520] border border-[#222434] rounded-2xl p-8 text-center space-y-3">
            <Video className="w-10 h-10 text-zinc-600 mx-auto" />
            <p className="text-zinc-400 text-sm">No videos imported yet. Drop a reel above or try the demo video!</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {projects.map((proj) => (
              <div
                key={proj.id}
                className="bg-[#141520] hover:bg-[#181928] border border-[#222434] hover:border-purple-500/40 rounded-2xl p-5 transition duration-200 group flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 shrink-0">
                      <Film className="w-5 h-5" />
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (confirm(`Delete project "${proj.name}"?`)) {
                          handleDeleteProject(proj.id);
                        }
                      }}
                      className="text-zinc-500 hover:text-red-400 p-1.5 rounded-lg hover:bg-red-500/10 transition cursor-pointer"
                      title="Delete project"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <h3 className="font-semibold text-white text-base truncate" title={proj.name}>
                    {proj.name}
                  </h3>

                  {proj.videoMetadata && (
                    <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400 mt-2">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {formatDuration(proj.videoMetadata.duration)}
                      </span>
                      <span>
                        {proj.videoMetadata.width}×{proj.videoMetadata.height}
                      </span>
                      <span className="flex items-center gap-1">
                        <HardDrive className="w-3.5 h-3.5" />
                        {formatFileSize(proj.videoMetadata.fileSize)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="pt-4 mt-4 border-t border-[#202232] flex items-center justify-between">
                  <span className="text-xs font-mono text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded">
                    {proj.frameCount} frames extracted
                  </span>
                  <button
                    onClick={() => handleLoadProject(proj.id)}
                    className="flex items-center gap-1.5 text-xs font-semibold text-purple-400 hover:text-purple-300 group-hover:translate-x-0.5 transition cursor-pointer"
                  >
                    Open Studio
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
