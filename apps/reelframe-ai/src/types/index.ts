export interface VideoMetadata {
  name: string;
  duration: number; // in seconds
  width: number;
  height: number;
  fps?: number;
  fileSize: number; // in bytes
  fileType: string;
  blobUrl?: string;
  lastModified?: number;
}

export interface FrameAIAnalysis {
  score: number; // 1 - 100
  sceneDescription: string;
  hasFace: boolean;
  faceQuality?: 'Excellent' | 'Good' | 'Average' | 'Poor' | 'Not Detected';
  hasProduct: boolean;
  productDescription?: string;
  pose?: string;
  cameraAngle?: string;
  lighting?: 'Professional' | 'Good' | 'Natural' | 'Harsh' | 'Dim' | 'Uneven';
  background?: string;
  composition?: string;
  hasTextOverlay: boolean;
  detectedCaptions: string[];
  textOverlayType?: 'subtitle' | 'social_caption' | 'sticker' | 'product_packaging' | 'environment_text' | 'brand_logo' | 'none';
  textRemovalSuggested: boolean;
  isUsable: boolean;
  blurLevel: 'Sharp' | 'Slight Motion' | 'Moderate Blur' | 'Heavy Blur';
  watermarksDetected?: boolean;
  marketingRecommendation?: string;
  tags: string[];
}

export interface ExtractedFrame {
  id: string;
  projectId: string;
  frameNumber: number;
  timestamp: number; // in seconds
  formattedTime: string;
  dataUrl: string; // original frame base64
  width: number;
  height: number;
  isSelected: boolean;
  isSceneChange?: boolean;
  aiAnalysis?: FrameAIAnalysis;
  isAnalyzing?: boolean;
  isCleaned?: boolean;
  cleanedDataUrl?: string;
  cleanMaskDataUrl?: string;
  cropSettings?: {
    mode: 'fill' | 'fit' | 'custom';
    zoom: number;
    panX: number; // percentage offset -50 to 50
    panY: number; // percentage offset -50 to 50
    backgroundColor?: string;
    blurBackground?: boolean;
  };
  export4x5DataUrl?: string;
  createdAt: number;
}

export interface Project {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  videoMetadata?: VideoMetadata;
  extractionSettings: ExtractionSettings;
  frameCount: number;
  cleanedCount: number;
  exportedCount: number;
}

export interface ExtractionSettings {
  mode: 'interval' | 'scene';
  interval: number; // 0.25, 0.5, 1, 2, or custom seconds
  sceneThreshold: number; // 0.1 to 0.5 (sensitivity)
  maxFrames?: number;
  autoAnalyzeWithAI: boolean;
}

export interface AppSettings {
  apiKey: string;
  geminiModel: string;
  imageModel: string;
  exportFormat: 'jpg' | 'png';
  exportQuality: number; // 0.8 - 1.0
  autoAnalyzeNewFrames: boolean;
  blurBackgroundOnFit: boolean;
  fitBackgroundColor: string;
}

export type ActiveTab = 'dashboard' | 'video-studio' | 'frame-gallery' | 'image-cleanup' | 'export-studio' | 'settings';

export interface ProcessingState {
  isProcessing: boolean;
  stage: string;
  progress: number; // 0 - 100
  details?: string;
  canCancel: boolean;
  cancelRequested?: boolean;
}
