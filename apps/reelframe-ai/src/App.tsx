import React from 'react';
import { StudioProvider, useStudio } from './context/StudioContext';
import { Navbar } from './components/Navbar';
import { DashboardView } from './views/DashboardView';
import { VideoStudioView } from './views/VideoStudioView';
import { FrameGalleryView } from './views/FrameGalleryView';
import { ImageCleanupView } from './views/ImageCleanupView';
import { ExportStudioView } from './views/ExportStudioView';
import { SettingsView } from './views/SettingsView';
import { ShieldCheck, Film, Sparkles } from 'lucide-react';

const StudioContent: React.FC = () => {
  const { activeTab } = useStudio();

  return (
    <div className="min-h-screen flex flex-col bg-[#0c0d12] text-[#f1f2f6]">
      <Navbar />

      <main className="flex-1 pb-16">
        {activeTab === 'dashboard' && <DashboardView />}
        {activeTab === 'video-studio' && <VideoStudioView />}
        {activeTab === 'frame-gallery' && <FrameGalleryView />}
        {activeTab === 'image-cleanup' && <ImageCleanupView />}
        {activeTab === 'export-studio' && <ExportStudioView />}
        {activeTab === 'settings' && <SettingsView />}
      </main>

      {/* Studio Footer */}
      <footer className="border-t border-[#1a1b28] bg-[#090a0f] py-6 px-4 sm:px-8 text-xs text-zinc-300">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-5 h-5 rounded-md bg-purple-600/30 flex items-center justify-center text-purple-400">
              <Film className="w-3 h-3" />
            </div>
            <span className="font-semibold text-zinc-300">ReelFrame AI</span>
            <span>— Video-to-Image UGC & Ad Studio</span>
          </div>

          <div className="flex items-center gap-4 text-[11px] text-zinc-300">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              100% Local Video Processing
            </span>
            <span>•</span>
            <span className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-purple-400" />
              Google Gemini Multimodal Vision
            </span>
            <span>•</span>
            <span>Strict 1080×1350 (4:5)</span>
          </div>
        </div>
      </footer>
    </div>
  );
};

export function App() {
  return (
    <StudioProvider>
      <StudioContent />
    </StudioProvider>
  );
}

export default App;
