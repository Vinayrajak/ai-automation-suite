# Autonomous AI Video Studio (`VIDEO-STUDIO`)

A local, code-driven video production system operated entirely through **Antigravity / Claude chat** — without external video generation APIs or web dashboards.

## Folder Structure

```text
VIDEO-STUDIO/
├── RAW/
│   ├── Videos/          # Original footage (read-only)
│   ├── Images/          # Original photos/logos/graphics (read-only)
│   └── Audio/           # Original voiceovers/music/SFX (read-only)
├── REFERENCE/
│   ├── Videos/          # Style/pacing reference videos (read-only)
│   ├── Images/          # Moodboard/color/composition references (read-only)
│   ├── Styles/          # Brand style guides or color palettes
│   └── Examples/        # Example cuts
└── OUTPUT/
    ├── Final-Videos/    # Ready-to-deliver MP4 videos (1080p/30fps H.264 + AAC)
    ├── Generated-Videos/# Programmatic Remotion/Canvas/SVG renders
    ├── Edited-Clips/    # Processed/graded intermediate video clips
    ├── Thumbnails/      # High-res frame thumbnails
    └── Project-Files/   # Per-project scripts, audio mixes, transcripts, analysis
```

## Local Production Stack

- **Remotion + React + TypeScript + SVG + Canvas + CSS 3D** (`remotion-studio/`): Programmatic motion graphics, 3D-perspective product visuals, kinetic typography, infographics, and scene storytelling.
- **FFmpeg** (`studio/ffmpeg_engine.py`): GPU-accelerated (`h264_nvenc`) with automatic CPU (`libx264`) fallback, color grading, `xfade` transitions, speed ramps/slow-mo, Ken Burns zoom/pan, aspect-ratio conversion, and subtitle burn-in.
- **OpenCV** (`studio/analyze_video.py`): Scene-cut detection, motion rhythm & brightness metrics, k-means color palette extraction, annotated keyframe contact sheets, and GrabCut / chroma-key background removal.
- **Local Whisper** (`studio/transcribe.py`): `faster-whisper` speech transcription to `.json`, `.srt`, and animated karaoke `.ass` subtitles.
- **Procedural Audio Engine** (`studio/audio_engine.py`): Synthesizes synced stereo soundtracks (pads, sub-bass, pulses, whooshes, impacts, chimes) and mixes/ducks voiceovers with FFmpeg `sidechaincompress`.

## Using in Chat

Drop optional assets into `VIDEO-STUDIO/RAW/` or `VIDEO-STUDIO/REFERENCE/`, then ask in Antigravity / Claude chat:
- *"Create a cinematic 30-second product advertisement."*
- *"Edit the raw clips in RAW/Videos into a fast-paced 9:16 reel with animated captions."*
- *"Recreate the pacing and color grading of REFERENCE/Videos/style.mp4 using my raw footage."*
- *"Make the opening more cinematic and change the accent color to amber."*
