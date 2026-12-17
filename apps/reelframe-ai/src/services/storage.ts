import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { Project, ExtractedFrame, AppSettings } from '../types';

interface ReelFrameDB extends DBSchema {
  projects: {
    key: string;
    value: Project;
    indexes: { 'by-date': number };
  };
  frames: {
    key: string;
    value: ExtractedFrame;
    indexes: { 'by-project': string; 'by-score': number };
  };
  videoBlobs: {
    key: string;
    value: { projectId: string; blob: Blob; mimeType: string };
  };
}

const DB_NAME = 'reelframe_studio_db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<ReelFrameDB>> | null = null;

function getDB(): Promise<IDBPDatabase<ReelFrameDB>> {
  if (!dbPromise) {
    dbPromise = openDB<ReelFrameDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('projects')) {
          const projectStore = db.createObjectStore('projects', { keyPath: 'id' });
          projectStore.createIndex('by-date', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('frames')) {
          const frameStore = db.createObjectStore('frames', { keyPath: 'id' });
          frameStore.createIndex('by-project', 'projectId');
          frameStore.createIndex('by-score', 'aiAnalysis.score');
        }
        if (!db.objectStoreNames.contains('videoBlobs')) {
          db.createObjectStore('videoBlobs', { keyPath: 'projectId' });
        }
      },
    });
  }
  return dbPromise;
}

// ==================== APP SETTINGS ====================
const SETTINGS_KEY = 'reelframe_app_settings';

export const DEFAULT_SETTINGS: AppSettings = {
  apiKey: import.meta.env.VITE_GOOGLE_API_KEY || '',
  geminiModel: import.meta.env.VITE_GEMINI_MODEL || 'gemini-3.8-flash',
  imageModel: import.meta.env.VITE_IMAGE_MODEL || 'imagen-3.0-generate-002',
  exportFormat: 'jpg',
  exportQuality: 0.95,
  autoAnalyzeNewFrames: false,
  blurBackgroundOnFit: true,
  fitBackgroundColor: '#0c0d12',
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_SETTINGS, ...parsed };
    }
  } catch (e) {
    console.error('Failed to parse settings from localStorage', e);
  }
  return DEFAULT_SETTINGS;
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {
    console.error('Failed to save settings to localStorage', e);
  }
}

// ==================== PROJECTS ====================
export async function getAllProjects(): Promise<Project[]> {
  const db = await getDB();
  const projects = await db.getAllFromIndex('projects', 'by-date');
  return projects.reverse(); // Newest first
}

export async function getProject(id: string): Promise<Project | undefined> {
  const db = await getDB();
  return db.get('projects', id);
}

export async function saveProject(project: Project): Promise<void> {
  const db = await getDB();
  project.updatedAt = Date.now();
  await db.put('projects', project);
}

export async function deleteProject(id: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['projects', 'frames', 'videoBlobs'], 'readwrite');
  await tx.objectStore('projects').delete(id);
  
  // Delete all frames belonging to this project
  const frameStore = tx.objectStore('frames');
  const index = frameStore.index('by-project');
  let cursor = await index.openCursor(IDBKeyRange.only(id));
  while (cursor) {
    await cursor.delete();
    cursor = await cursor.continue();
  }
  
  await tx.objectStore('videoBlobs').delete(id);
  await tx.done;
}

// ==================== FRAMES ====================
export async function getProjectFrames(projectId: string): Promise<ExtractedFrame[]> {
  const db = await getDB();
  const frames = await db.getAllFromIndex('frames', 'by-project', projectId);
  return frames.sort((a, b) => a.frameNumber - b.frameNumber);
}

export async function saveFrame(frame: ExtractedFrame): Promise<void> {
  const db = await getDB();
  await db.put('frames', frame);
}

export async function saveFrames(frames: ExtractedFrame[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('frames', 'readwrite');
  for (const frame of frames) {
    await tx.store.put(frame);
  }
  await tx.done;
}

export async function deleteFrame(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('frames', id);
}

export async function deleteFrames(ids: string[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('frames', 'readwrite');
  for (const id of ids) {
    await tx.store.delete(id);
  }
  await tx.done;
}

// ==================== VIDEO BLOBS ====================
export async function storeVideoBlob(projectId: string, blob: Blob, mimeType: string): Promise<void> {
  const db = await getDB();
  await db.put('videoBlobs', { projectId, blob, mimeType });
}

export async function getVideoBlob(projectId: string): Promise<Blob | null> {
  const db = await getDB();
  const record = await db.get('videoBlobs', projectId);
  return record ? record.blob : null;
}
