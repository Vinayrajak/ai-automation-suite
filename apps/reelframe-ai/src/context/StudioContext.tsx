import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import {
  Project,
  ExtractedFrame,
  AppSettings,
  ActiveTab,
  ProcessingState,
  ExtractionSettings,
} from '../types';
import {
  loadSettings,
  saveSettings as persistSettings,
  getAllProjects,
  getProject,
  saveProject,
  deleteProject as removeProject,
  getProjectFrames,
  saveFrames,
  deleteFrames as removeFrames,
  storeVideoBlob,
  getVideoBlob,
} from '../services/storage';
import { getVideoMetadata, extractVideoFrames } from '../services/videoEngine';
import { analyzeFrameWithGemini } from '../services/geminiService';
import { createAndDownloadBulkZip } from '../services/exportService';

interface StudioContextType {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  projects: Project[];
  currentProject: Project | null;
  videoBlob: Blob | null;
  frames: ExtractedFrame[];
  settings: AppSettings;
  updateSettings: (newSettings: Partial<AppSettings>) => void;
  processingState: ProcessingState;
  cancelCurrentProcessing: () => void;
  selectedFrameIds: Set<string>;
  toggleFrameSelection: (id: string) => void;
  selectAllFrames: () => void;
  deselectAllFrames: () => void;
  selectFramesByCondition: (condition: (f: ExtractedFrame) => boolean) => void;
  activeCleanupFrame: ExtractedFrame | null;
  setActiveCleanupFrame: (frame: ExtractedFrame | null) => void;
  activeExportFrame: ExtractedFrame | null;
  setActiveExportFrame: (frame: ExtractedFrame | null) => void;
  handleCreateProjectFromVideo: (file: File) => Promise<Project>;
  handleLoadProject: (projectId: string) => Promise<void>;
  handleDeleteProject: (projectId: string) => Promise<void>;
  handleStartExtraction: (settings: ExtractionSettings) => Promise<void>;
  handleAnalyzeFrames: (frameIds?: string[]) => Promise<void>;
  handleSaveCleanedFrame: (frameId: string, cleanedDataUrl: string, maskDataUrl?: string) => Promise<void>;
  handleDeleteSelectedFrames: (frameIds?: string[]) => Promise<void>;
  handleUpdateFrameCrop: (frameId: string, cropSettings: ExtractedFrame['cropSettings']) => Promise<void>;
  handleBulkZipExport: (selectedOnly?: boolean) => Promise<void>;
  notification: { message: string; type: 'success' | 'error' | 'info' } | null;
  showNotification: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const StudioContext = createContext<StudioContextType | undefined>(undefined);

export const StudioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [projects, setProjects] = useState<Project[]>([]);
  const [currentProject, setCurrentProject] = useState<Project | null>(null);
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
  const [frames, setFrames] = useState<ExtractedFrame[]>([]);
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  const [selectedFrameIds, setSelectedFrameIds] = useState<Set<string>>(new Set());
  const [activeCleanupFrame, setActiveCleanupFrame] = useState<ExtractedFrame | null>(null);
  const [activeExportFrame, setActiveExportFrame] = useState<ExtractedFrame | null>(null);
  const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  const [processingState, setProcessingState] = useState<ProcessingState>({
    isProcessing: false,
    stage: 'Idle',
    progress: 0,
    canCancel: false,
  });

  const abortControllerRef = useRef<AbortController | null>(null);

  // Load projects on startup
  useEffect(() => {
    async function init() {
      try {
        const loadedProjects = await getAllProjects();
        setProjects(loadedProjects);
        if (loadedProjects.length > 0 && !currentProject) {
          // Keep dashboard as starting point, but don't force select yet
        }
      } catch (e) {
        console.error('Failed to initialize projects from database', e);
      }
    }
    init();
  }, []);

  const showNotification = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setNotification({ message, type });
    setTimeout(() => {
      setNotification((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  };

  const updateSettings = (newSettings: Partial<AppSettings>) => {
    const updated = { ...settings, ...newSettings };
    setSettings(updated);
    persistSettings(updated);
    showNotification('Settings updated successfully', 'success');
  };

  const cancelCurrentProcessing = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setProcessingState((prev) => ({
        ...prev,
        stage: 'Cancelling...',
        details: 'User requested cancellation',
        cancelRequested: true,
      }));
    }
  };

  // Frame selection toggles
  const toggleFrameSelection = (id: string) => {
    setSelectedFrameIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllFrames = () => {
    setSelectedFrameIds(new Set(frames.map((f) => f.id)));
  };

  const deselectAllFrames = () => {
    setSelectedFrameIds(new Set());
  };

  const selectFramesByCondition = (condition: (f: ExtractedFrame) => boolean) => {
    const matching = frames.filter(condition).map((f) => f.id);
    setSelectedFrameIds(new Set(matching));
  };

  // Create project from an uploaded video file
  const handleCreateProjectFromVideo = async (file: File): Promise<Project> => {
    setProcessingState({
      isProcessing: true,
      stage: 'Reading video metadata',
      progress: 10,
      details: `Loading ${file.name}...`,
      canCancel: false,
    });

    try {
      const metadata = await getVideoMetadata(file);
      const projectId = `proj_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const cleanName = file.name.replace(/\.[^/.]+$/, '');

      const newProject: Project = {
        id: projectId,
        name: cleanName,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        videoMetadata: metadata,
        extractionSettings: {
          mode: 'interval',
          interval: 0.5,
          sceneThreshold: 0.22,
          autoAnalyzeWithAI: settings.autoAnalyzeNewFrames,
        },
        frameCount: 0,
        cleanedCount: 0,
        exportedCount: 0,
      };

      // Store project and video blob in IndexedDB
      await saveProject(newProject);
      await storeVideoBlob(projectId, file, file.type || 'video/mp4');

      setProjects((prev) => [newProject, ...prev]);
      setCurrentProject(newProject);
      setVideoBlob(file);
      setFrames([]);
      setSelectedFrameIds(new Set());

      setProcessingState({ isProcessing: false, stage: 'Ready', progress: 100, canCancel: false });
      showNotification(`Video loaded: ${file.name}`, 'success');
      setActiveTab('video-studio');
      return newProject;
    } catch (err: any) {
      setProcessingState({ isProcessing: false, stage: 'Error', progress: 0, canCancel: false });
      showNotification(`Failed to load video: ${err.message}`, 'error');
      throw err;
    }
  };

  // Load existing project
  const handleLoadProject = async (projectId: string) => {
    try {
      const proj = await getProject(projectId);
      if (!proj) throw new Error('Project not found in database');

      const blob = await getVideoBlob(projectId);
      const projFrames = await getProjectFrames(projectId);

      // Recreate video blob URL if blob exists
      if (blob && proj.videoMetadata) {
        proj.videoMetadata.blobUrl = URL.createObjectURL(blob);
      }

      setCurrentProject(proj);
      setVideoBlob(blob);
      setFrames(projFrames);
      setSelectedFrameIds(new Set(projFrames.map((f) => f.id)));
      if (projFrames.length > 0) {
        setActiveCleanupFrame(projFrames[0]);
        setActiveExportFrame(projFrames[0]);
      }

      showNotification(`Loaded project: ${proj.name}`, 'info');
      setActiveTab(projFrames.length > 0 ? 'frame-gallery' : 'video-studio');
    } catch (err: any) {
      showNotification(`Failed to load project: ${err.message}`, 'error');
    }
  };

  // Delete project
  const handleDeleteProject = async (projectId: string) => {
    try {
      await removeProject(projectId);
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
      if (currentProject?.id === projectId) {
        setCurrentProject(null);
        setVideoBlob(null);
        setFrames([]);
        setSelectedFrameIds(new Set());
        setActiveTab('dashboard');
      }
      showNotification('Project deleted', 'info');
    } catch (err: any) {
      showNotification(`Delete failed: ${err.message}`, 'error');
    }
  };

  // Run extraction
  const handleStartExtraction = async (extractionSettings: ExtractionSettings) => {
    if (!currentProject || !videoBlob) {
      showNotification('No video loaded. Upload a video first.', 'error');
      return;
    }

    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    setProcessingState({
      isProcessing: true,
      stage: 'Starting Frame Extraction',
      progress: 0,
      details: 'Initializing video buffer...',
      canCancel: true,
    });

    try {
      const extracted = await extractVideoFrames(
        videoBlob,
        currentProject.id,
        extractionSettings,
        (progress) => {
          setProcessingState({
            isProcessing: true,
            stage: progress.stage === 'analyzing_scenes' ? 'Detecting Scenes' : 'Extracting Video Frames',
            progress: progress.percentage,
            details: progress.details,
            canCancel: true,
          });
        },
        abortController.signal
      );

      // Save extracted frames into IndexedDB
      await saveFrames(extracted);
      setFrames(extracted);
      setSelectedFrameIds(new Set(extracted.map((f) => f.id)));

      // Update project record
      const updatedProject = {
        ...currentProject,
        frameCount: extracted.length,
        extractionSettings,
        updatedAt: Date.now(),
      };
      await saveProject(updatedProject);
      setCurrentProject(updatedProject);
      setProjects((prev) => prev.map((p) => (p.id === updatedProject.id ? updatedProject : p)));

      if (extracted.length > 0) {
        setActiveCleanupFrame(extracted[0]);
        setActiveExportFrame(extracted[0]);
      }

      setProcessingState({ isProcessing: false, stage: 'Complete', progress: 100, canCancel: false });
      showNotification(`Extracted ${extracted.length} high-resolution frames!`, 'success');
      setActiveTab('frame-gallery');

      // Auto-analyze with AI if enabled
      if (extractionSettings.autoAnalyzeWithAI && settings.apiKey) {
        handleAnalyzeFrames(extracted.map((f) => f.id));
      }
    } catch (err: any) {
      setProcessingState({ isProcessing: false, stage: 'Error', progress: 0, canCancel: false });
      if (err.message?.includes('cancelled')) {
        showNotification('Extraction cancelled by user', 'info');
      } else {
        showNotification(`Extraction error: ${err.message}`, 'error');
      }
    } finally {
      abortControllerRef.current = null;
    }
  };

  // Run Gemini Multimodal Vision analysis on selected or all frames
  const handleAnalyzeFrames = async (frameIds?: string[]) => {
    if (!settings.apiKey) {
      showNotification('Google Gemini API Key is missing. Please set it in Settings.', 'error');
      setActiveTab('settings');
      return;
    }

    const targetIds = frameIds || (selectedFrameIds.size > 0 ? Array.from(selectedFrameIds) : frames.map((f) => f.id));
    if (targetIds.length === 0) {
      showNotification('No frames selected for analysis', 'info');
      return;
    }

    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    setProcessingState({
      isProcessing: true,
      stage: 'Analysing frames with Gemini Vision',
      progress: 0,
      details: `Preparing ${targetIds.length} frames for AI analysis...`,
      canCancel: true,
    });

    try {
      const updatedFramesList = [...frames];

      for (let i = 0; i < targetIds.length; i++) {
        if (abortController.signal.aborted) break;

        const id = targetIds[i];
        const frameIdx = updatedFramesList.findIndex((f) => f.id === id);
        if (frameIdx === -1) continue;

        const frame = updatedFramesList[frameIdx];

        setProcessingState({
          isProcessing: true,
          stage: 'Analysing frames with Gemini Vision',
          progress: Math.round(((i + 1) / targetIds.length) * 100),
          details: `Analyzing Frame ${frame.frameNumber} (${i + 1}/${targetIds.length})...`,
          canCancel: true,
        });

        try {
          const analysis = await analyzeFrameWithGemini(frame.dataUrl, settings.apiKey, settings.geminiModel);
          const updatedFrame = { ...frame, aiAnalysis: analysis };
          updatedFramesList[frameIdx] = updatedFrame;
          // Incrementally save
          await saveFrames([updatedFrame]);
          setFrames([...updatedFramesList]);
        } catch (err: any) {
          console.warn(`Frame ${frame.frameNumber} analysis failed:`, err);
        }
      }

      setProcessingState({ isProcessing: false, stage: 'Complete', progress: 100, canCancel: false });
      showNotification('Gemini Vision analysis completed successfully!', 'success');
    } catch (err: any) {
      setProcessingState({ isProcessing: false, stage: 'Error', progress: 0, canCancel: false });
      showNotification(`AI analysis failed: ${err.message}`, 'error');
    } finally {
      abortControllerRef.current = null;
    }
  };

  // Save cleaned frame from inpainting
  const handleSaveCleanedFrame = async (frameId: string, cleanedDataUrl: string, maskDataUrl?: string) => {
    const updated = frames.map((f) => {
      if (f.id === frameId) {
        return {
          ...f,
          isCleaned: true,
          cleanedDataUrl,
          cleanMaskDataUrl: maskDataUrl,
        };
      }
      return f;
    });

    const targetFrame = updated.find((f) => f.id === frameId);
    if (targetFrame) {
      await saveFrames([targetFrame]);
      setFrames(updated);
      setActiveCleanupFrame(targetFrame);
      if (activeExportFrame?.id === frameId) {
        setActiveExportFrame(targetFrame);
      }

      // Update cleaned count in project record
      if (currentProject) {
        const cleanedCount = updated.filter((f) => f.isCleaned).length;
        const updatedProject = { ...currentProject, cleanedCount, updatedAt: Date.now() };
        await saveProject(updatedProject);
        setCurrentProject(updatedProject);
        setProjects((prev) => prev.map((p) => (p.id === updatedProject.id ? updatedProject : p)));
      }

      showNotification('Cleaned frame saved successfully!', 'success');
    }
  };

  // Delete selected frames
  const handleDeleteSelectedFrames = async (frameIds?: string[]) => {
    const idsToDelete = frameIds || Array.from(selectedFrameIds);
    if (idsToDelete.length === 0) return;

    await removeFrames(idsToDelete);
    const remaining = frames.filter((f) => !idsToDelete.includes(f.id));
    setFrames(remaining);
    setSelectedFrameIds(new Set());

    if (currentProject) {
      const updated = { ...currentProject, frameCount: remaining.length };
      await saveProject(updated);
      setCurrentProject(updated);
    }
    showNotification(`Deleted ${idsToDelete.length} frames`, 'info');
  };

  // Update crop settings for 4:5 export
  const handleUpdateFrameCrop = async (frameId: string, cropSettings: ExtractedFrame['cropSettings']) => {
    const updated = frames.map((f) => (f.id === frameId ? { ...f, cropSettings } : f));
    setFrames(updated);
    const target = updated.find((f) => f.id === frameId);
    if (target) {
      await saveFrames([target]);
      if (activeExportFrame?.id === frameId) {
        setActiveExportFrame(target);
      }
    }
  };

  // Bulk ZIP Export
  const handleBulkZipExport = async (selectedOnly = true) => {
    const exportQueue = selectedOnly
      ? frames.filter((f) => selectedFrameIds.has(f.id))
      : frames;

    if (exportQueue.length === 0) {
      showNotification('No frames selected for export', 'error');
      return;
    }

    setProcessingState({
      isProcessing: true,
      stage: 'Preparing 4:5 images & ZIP package',
      progress: 0,
      details: `Packaging ${exportQueue.length} frames...`,
      canCancel: false,
    });

    try {
      await createAndDownloadBulkZip(
        currentProject?.name || 'ReelFrame',
        exportQueue,
        settings.exportFormat,
        settings.exportQuality,
        (progress) => {
          setProcessingState({
            isProcessing: true,
            stage: 'Generating 4:5 Final Images',
            progress: progress.percent,
            details: progress.currentFilename,
            canCancel: false,
          });
        }
      );

      setProcessingState({ isProcessing: false, stage: 'Complete', progress: 100, canCancel: false });
      showNotification(`Successfully exported ${exportQueue.length} frames in ZIP archive!`, 'success');
    } catch (err: any) {
      setProcessingState({ isProcessing: false, stage: 'Error', progress: 0, canCancel: false });
      showNotification(`Export failed: ${err.message}`, 'error');
    }
  };

  return (
    <StudioContext.Provider
      value={{
        activeTab,
        setActiveTab,
        projects,
        currentProject,
        videoBlob,
        frames,
        settings,
        updateSettings,
        processingState,
        cancelCurrentProcessing,
        selectedFrameIds,
        toggleFrameSelection,
        selectAllFrames,
        deselectAllFrames,
        selectFramesByCondition,
        activeCleanupFrame,
        setActiveCleanupFrame,
        activeExportFrame,
        setActiveExportFrame,
        handleCreateProjectFromVideo,
        handleLoadProject,
        handleDeleteProject,
        handleStartExtraction,
        handleAnalyzeFrames,
        handleSaveCleanedFrame,
        handleDeleteSelectedFrames,
        handleUpdateFrameCrop,
        handleBulkZipExport,
        notification,
        showNotification,
      }}
    >
      {children}
    </StudioContext.Provider>
  );
};

export const useStudio = () => {
  const context = useContext(StudioContext);
  if (!context) throw new Error('useStudio must be used within a StudioProvider');
  return context;
};
