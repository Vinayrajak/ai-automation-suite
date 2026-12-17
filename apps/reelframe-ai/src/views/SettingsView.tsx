import React, { useState } from 'react';
import {
  Settings,
  Key,
  Eye,
  EyeOff,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  Save,
  Trash2,
  Cpu,
  Layers,
  ShieldAlert,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { testGeminiApiKey } from '../services/geminiService';

export const SettingsView: React.FC = () => {
  const { settings, updateSettings, showNotification } = useStudio();

  const [inputKey, setInputKey] = useState<string>(settings.apiKey);
  const [showKey, setShowKey] = useState<boolean>(false);
  const [geminiModel, setGeminiModel] = useState<string>(settings.geminiModel);
  const [imageModel, setImageModel] = useState<string>(settings.imageModel);

  // Connection testing state
  const [isTesting, setIsTesting] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  const handleTestKey = async () => {
    if (!inputKey.trim()) {
      setTestResult({ success: false, message: 'Please enter an API key first.' });
      return;
    }
    setIsTesting(true);
    setTestResult(null);
    try {
      const result = await testGeminiApiKey(inputKey, geminiModel);
      setTestResult(result);
      if (result.success) {
        showNotification(result.message, 'success');
      } else {
        showNotification(result.message, 'error');
      }
    } catch (e: any) {
      setTestResult({ success: false, message: e.message || 'Connection test failed.' });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = () => {
    updateSettings({
      apiKey: inputKey.trim(),
      geminiModel,
      imageModel,
    });
    showNotification('Settings saved to local storage.', 'success');
  };

  const handleClearKey = () => {
    setInputKey('');
    setTestResult(null);
    updateSettings({ apiKey: '' });
    showNotification('API key removed from local storage.', 'info');
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-in fade-in duration-300">
      {/* Header */}
      <div className="pb-4 border-b border-[#202232]">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold px-2 py-0.5 rounded bg-purple-500/10 text-purple-400 border border-purple-500/20 uppercase tracking-wide">
            Preferences & AI Credentials
          </span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white mt-1">ReelFrame AI Settings</h1>
        <p className="text-zinc-400 text-sm mt-1">
          Configure your Google Gemini API credentials, vision models, and local studio defaults.
        </p>
      </div>

      {/* Google Gemini API Key Section */}
      <div className="bg-[#141520] border border-[#222434] rounded-2xl p-6 sm:p-8 space-y-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Key className="w-5 h-5 text-purple-400" />
              Google Gemini API Key
            </h2>
            <p className="text-xs text-zinc-400">
              Required for automated UGC quality scoring, face/product detection, caption recognition, and background reconstruction.
            </p>
          </div>

          <a
            href="https://aistudio.google.com/app/apikey"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 text-xs text-purple-400 hover:text-purple-300 font-semibold transition shrink-0"
          >
            <span>Get Google API Key</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {/* Input Field with Show/Hide Toggle */}
        <div className="space-y-2">
          <label className="text-xs font-semibold text-zinc-300">API Key</label>
          <div className="relative">
            <input
              type={showKey ? 'text' : 'password'}
              value={inputKey}
              onChange={(e) => {
                setInputKey(e.target.value);
                setTestResult(null);
              }}
              placeholder="AIzaSy..."
              className="w-full bg-[#0d0e14] border border-[#27293d] focus:border-purple-500 rounded-xl px-4 py-3 text-sm text-white font-mono placeholder:text-zinc-600 focus:outline-none pr-12 transition"
            />
            <button
              type="button"
              onClick={() => setShowKey(!showKey)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200 transition cursor-pointer"
              title={showKey ? 'Hide key' : 'Show key'}
            >
              {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Action Buttons: Test, Save, Clear */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleTestKey}
            disabled={isTesting || !inputKey.trim()}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1c1d2e] hover:bg-[#25273b] border border-[#2e3047] text-zinc-200 hover:text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50"
          >
            {isTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-purple-400" />}
            <span>{isTesting ? 'Testing Connection...' : 'Test API Key'}</span>
          </button>

          <button
            onClick={handleSave}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-md shadow-purple-600/20 transition cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Settings</span>
          </button>

          {inputKey && (
            <button
              onClick={handleClearKey}
              className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-red-950/30 hover:bg-red-900/40 border border-red-500/20 text-red-300 text-xs font-medium transition cursor-pointer ml-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Key</span>
            </button>
          )}
        </div>

        {/* Live Test Status Feedback */}
        {testResult && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-medium flex items-center gap-2.5 animate-in fade-in duration-200 ${
              testResult.success
                ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300'
                : 'bg-red-950/30 border-red-500/30 text-red-300'
            }`}
          >
            {testResult.success ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 text-red-400 shrink-0" />
            )}
            <span>{testResult.message}</span>
          </div>
        )}

        {/* Security Warning Notice */}
        <div className="p-4 rounded-xl bg-amber-950/20 border border-amber-500/20 flex items-start gap-3 text-xs text-amber-200/90 leading-relaxed">
          <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <span className="font-semibold text-amber-300 block">Local Personal Use Notice</span>
            <p>
              Your API key is saved solely within your browser’s local storage on this computer and never sent to any
              third-party server. Browser-side keys are designed for personal local use. If deploying ReelFrame AI to a
              public domain, always proxy calls through a backend API to prevent client exposure.
            </p>
          </div>
        </div>
      </div>

      {/* Model Selection Section */}
      <div className="bg-[#141520] border border-[#222434] rounded-2xl p-6 sm:p-8 space-y-6 shadow-xl">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Cpu className="w-5 h-5 text-purple-400" />
            Model Configuration
          </h2>
          <p className="text-xs text-zinc-400">
            Select the multimodal vision model for frame analysis and the image synthesis engine.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Gemini Multimodal Vision Model */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-zinc-300">Multimodal Vision Model</label>
            <select
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
              className="w-full bg-[#0d0e14] border border-[#27293d] rounded-xl px-3.5 py-2.5 text-xs text-zinc-200 focus:outline-none focus:border-purple-500 cursor-pointer"
            >
              <option value="gemini-3.8-flash">gemini-3.8-flash (Recommended: Fast & Balanced)</option>
              <option value="gemini-4-argon">gemini-4-argon (Efficient Frontier Reasoning)</option>
              <option value="gemini-4-carbon">gemini-4-carbon (Maximum Frontier Reasoning)</option>
              <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Ultra Fast High-Throughput)</option>
            </select>
            <p className="text-[11px] text-zinc-400">
              Evaluates sharpness, faces, lighting, and ad usability for extracted frames.
            </p>
          </div>

          {/* Image Inpainting & Synthesis Model */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-zinc-300">Image Inpainting & Synthesis Model</label>
            <select
              value={imageModel}
              onChange={(e) => setImageModel(e.target.value)}
              className="w-full bg-[#0d0e14] border border-[#27293d] rounded-xl px-3.5 py-2.5 text-xs text-zinc-200 focus:outline-none focus:border-purple-500 cursor-pointer"
            >
              <option value="imagen-3.0-generate-002">imagen-3.0-generate-002 (Google Photorealistic Imagen)</option>
              <option value="gemini-3-pro-image">gemini-3-pro-image (Nano Banana Pro High-Quality)</option>
              <option value="gemini-nano-banana-2.1">gemini-nano-banana-2.1 (Nano Banana 2.1 Default)</option>
            </select>
            <p className="text-[11px] text-zinc-400">
              Used when running cloud inpainting. Client-side texture synthesis acts as a seamless instant fallback.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
