import React from 'react';
import {
  Film,
  Video,
  Grid,
  Sparkles,
  Maximize2,
  Settings,
  FolderOpen,
  LayoutDashboard,
  CheckCircle2,
  AlertCircle,
  XCircle,
  Loader2,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { ActiveTab } from '../types';

export const Navbar: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    currentProject,
    projects,
    handleLoadProject,
    settings,
    processingState,
    cancelCurrentProcessing,
    notification,
  } = useStudio();

  const navItems: { id: ActiveTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'video-studio', label: 'Video Studio', icon: <Video className="w-4 h-4" /> },
    { id: 'frame-gallery', label: 'Frame Gallery', icon: <Grid className="w-4 h-4" /> },
    { id: 'image-cleanup', label: 'AI Cleanup', icon: <Sparkles className="w-4 h-4 text-purple-400" /> },
    { id: 'export-studio', label: '4:5 Export', icon: <Maximize2 className="w-4 h-4" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  const hasApiKey = Boolean(settings.apiKey && settings.apiKey.trim().length > 5);

  return (
    <header className="sticky top-0 z-50 bg-[#0f1017]/90 backdrop-blur-md border-b border-[#202232]">
      {/* Top Main Navigation Bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Brand / Logo */}
        <div className="flex items-center gap-6">
          <button
            onClick={() => setActiveTab('dashboard')}
            className="flex items-center gap-2.5 group cursor-pointer text-left focus:outline-none"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-600 via-indigo-600 to-purple-800 flex items-center justify-center shadow-lg shadow-purple-600/25 group-hover:shadow-purple-600/40 transition-all duration-300">
              <Film className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-lg tracking-tight bg-gradient-to-r from-white via-zinc-100 to-zinc-400 bg-clip-text text-transparent">
                  ReelFrame
                </span>
                <span className="text-[10px] font-semibold tracking-wider uppercase px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-400 border border-purple-500/30">
                  AI STUDIO
                </span>
              </div>
              <p className="text-[10px] text-zinc-400 -mt-0.5 hidden sm:block">Video-to-Image UGC & Ad Studio</p>
            </div>
          </button>

          {/* Active Project Selector */}
          {currentProject && (
            <div className="hidden md:flex items-center gap-2 bg-[#171824] border border-[#27293d] rounded-lg px-2.5 py-1 text-xs text-zinc-300">
              <FolderOpen className="w-3.5 h-3.5 text-purple-400" />
              <select
                value={currentProject.id}
                onChange={(e) => handleLoadProject(e.target.value)}
                className="bg-transparent border-none text-zinc-200 text-xs focus:ring-0 focus:outline-none cursor-pointer max-w-[140px] truncate"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id} className="bg-[#171824] text-zinc-200">
                    {p.name}
                  </option>
                ))}
              </select>
              {currentProject.frameCount > 0 && (
                <span className="text-[10px] text-purple-400 bg-purple-500/10 px-1.5 py-0.5 rounded-full font-mono">
                  {currentProject.frameCount} frames
                </span>
              )}
            </div>
          )}
        </div>

        {/* Main Tab Navigation */}
        <nav className="flex items-center gap-1 bg-[#141520] p-1 rounded-xl border border-[#222434]">
          {navItems.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-all duration-200 cursor-pointer ${
                  isActive
                    ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-[#1d1f30]'
                }`}
              >
                {tab.icon}
                <span className="hidden lg:inline">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Tools / Status */}
        <div className="flex items-center gap-3">
          {/* Gemini Key Pill */}
          <button
            onClick={() => setActiveTab('settings')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer transition-all ${
              hasApiKey
                ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-400 hover:bg-emerald-950/50'
                : 'bg-amber-950/30 border-amber-500/30 text-amber-400 hover:bg-amber-950/50'
            }`}
          >
            {hasApiKey ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Gemini AI Ready</span>
              </>
            ) : (
              <>
                <AlertCircle className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Set Gemini Key</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Live Global Progress Bar & Notification Bar */}
      {processingState.isProcessing && (
        <div className="bg-[#171826] border-t border-purple-500/20 px-4 py-2 flex items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <Loader2 className="w-4 h-4 text-purple-400 animate-spin shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between mb-1">
                <span className="font-semibold text-zinc-200 truncate">{processingState.stage}</span>
                <span className="font-mono text-purple-400 ml-2">{processingState.progress}%</span>
              </div>
              <div className="w-full bg-zinc-800 rounded-full h-1.5 overflow-hidden">
                <div
                  className="bg-gradient-to-r from-purple-500 to-indigo-500 h-1.5 rounded-full transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(5, processingState.progress))}%` }}
                />
              </div>
              {processingState.details && (
                <p className="text-[11px] text-zinc-400 truncate mt-0.5">{processingState.details}</p>
              )}
            </div>
          </div>

          {processingState.canCancel && (
            <button
              onClick={cancelCurrentProcessing}
              disabled={processingState.cancelRequested}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-red-950/50 border border-red-500/30 text-red-400 hover:bg-red-900/50 text-xs font-medium cursor-pointer shrink-0 transition"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>{processingState.cancelRequested ? 'Cancelling...' : 'Cancel'}</span>
            </button>
          )}
        </div>
      )}

      {/* Floating Toast Notification */}
      {notification && (
        <div className="fixed bottom-6 right-6 z-50 animate-in fade-in slide-in-from-bottom-3 duration-200">
          <div
            className={`flex items-center gap-2.5 px-4 py-2.5 rounded-xl shadow-2xl border text-xs font-medium backdrop-blur-lg ${
              notification.type === 'success'
                ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-200 shadow-emerald-950/50'
                : notification.type === 'error'
                ? 'bg-red-950/90 border-red-500/40 text-red-200 shadow-red-950/50'
                : 'bg-zinc-900/95 border-purple-500/40 text-zinc-200 shadow-black/80'
            }`}
          >
            {notification.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
            {notification.type === 'error' && <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />}
            {notification.type === 'info' && <Sparkles className="w-4 h-4 text-purple-400 shrink-0" />}
            <span>{notification.message}</span>
          </div>
        </div>
      )}
    </header>
  );
};
