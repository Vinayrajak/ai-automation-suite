"""Core paths, aspect-ratio presets, and GPU/CPU encoder configuration for VIDEO-STUDIO."""

from __future__ import annotations

import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path

WORKSPACE_ROOT = Path(__file__).resolve().parent.parent
STUDIO_ROOT = WORKSPACE_ROOT / "VIDEO-STUDIO"

RAW_DIR = STUDIO_ROOT / "RAW"
RAW_VIDEOS_DIR = RAW_DIR / "Videos"
RAW_IMAGES_DIR = RAW_DIR / "Images"
RAW_AUDIO_DIR = RAW_DIR / "Audio"

REFERENCE_DIR = STUDIO_ROOT / "REFERENCE"
REFERENCE_VIDEOS_DIR = REFERENCE_DIR / "Videos"
REFERENCE_IMAGES_DIR = REFERENCE_DIR / "Images"
REFERENCE_STYLES_DIR = REFERENCE_DIR / "Styles"
REFERENCE_EXAMPLES_DIR = REFERENCE_DIR / "Examples"

OUTPUT_DIR = STUDIO_ROOT / "OUTPUT"
FINAL_VIDEOS_DIR = OUTPUT_DIR / "Final-Videos"
GENERATED_VIDEOS_DIR = OUTPUT_DIR / "Generated-Videos"
EDITED_CLIPS_DIR = OUTPUT_DIR / "Edited-Clips"
THUMBNAILS_DIR = OUTPUT_DIR / "Thumbnails"
PROJECT_FILES_DIR = OUTPUT_DIR / "Project-Files"

REMOTION_ROOT = WORKSPACE_ROOT / "remotion-studio"

VIDEO_EXTS = {".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v", ".mts", ".m2ts"}
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tiff", ".tif", ".svg"}
AUDIO_EXTS = {".mp3", ".wav", ".aac", ".flac", ".ogg", ".m4a", ".opus"}

ASPECT_PRESETS: dict[str, tuple[int, int]] = {
    "16:9": (1920, 1080),
    "1080p": (1920, 1080),
    "4k": (3840, 2160),
    "9:16": (1080, 1920),
    "vertical": (1080, 1920),
    "reels": (1080, 1920),
    "shorts": (1080, 1920),
    "1:1": (1080, 1080),
    "square": (1080, 1080),
    "4:5": (1080, 1350),
    "portrait": (1080, 1350),
    "21:9": (2560, 1080),
    "cinema": (1920, 804),
}


@dataclass(frozen=True)
class RenderProfile:
    width: int = 1920
    height: int = 1080
    fps: int = 30
    video_codec: str = "h264_nvenc"
    audio_codec: str = "aac"
    audio_bitrate: str = "192k"
    crf_or_cq: int = 19


def ensure_studio_dirs() -> None:
    """Create all standard VIDEO-STUDIO directories without touching existing files."""
    for d in (
        RAW_VIDEOS_DIR,
        RAW_IMAGES_DIR,
        RAW_AUDIO_DIR,
        REFERENCE_VIDEOS_DIR,
        REFERENCE_IMAGES_DIR,
        REFERENCE_STYLES_DIR,
        REFERENCE_EXAMPLES_DIR,
        FINAL_VIDEOS_DIR,
        GENERATED_VIDEOS_DIR,
        EDITED_CLIPS_DIR,
        THUMBNAILS_DIR,
        PROJECT_FILES_DIR,
    ):
        d.mkdir(parents=True, exist_ok=True)


def get_project_dir(slug: str) -> Path:
    """Return (and create) a dedicated working folder inside OUTPUT/Project-Files."""
    safe = "".join(c if c.isalnum() or c in "-_" else "-" for c in slug.strip()).strip("-")
    if not safe:
        safe = "untitled-project"
    path = PROJECT_FILES_DIR / safe
    path.mkdir(parents=True, exist_ok=True)
    return path


def resolve_resolution(aspect_or_res: str) -> tuple[int, int]:
    """Resolve an aspect preset ('16:9', '9:16') or 'WxH' string into even dimensions."""
    key = aspect_or_res.strip().lower()
    if key in ASPECT_PRESETS:
        return ASPECT_PRESETS[key]
    if "x" in key:
        w_str, h_str = key.split("x", 1)
        w, h = int(w_str), int(h_str)
        # H.264 yuv420p requires even dimensions
        return (w - (w % 2), h - (h % 2))
    return ASPECT_PRESETS["16:9"]


def check_nvenc_available() -> bool:
    """Probe whether FFmpeg h264_nvenc actually encodes on the current GPU/driver."""
    if not shutil.which("ffmpeg"):
        return False
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=black:s=256x144:d=0.1",
        "-c:v",
        "h264_nvenc",
        "-f",
        "null",
        "-",
    ]
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=15)
        return res.returncode == 0
    except Exception:
        return False


def get_h264_encoder_args(prefer_gpu: bool = True, quality: int = 19) -> list[str]:
    """Return FFmpeg video encoding flags using GPU NVENC when available, else libx264."""
    if prefer_gpu and check_nvenc_available():
        return [
            "-c:v",
            "h264_nvenc",
            "-preset",
            "p5",
            "-tune",
            "hq",
            "-rc",
            "vbr",
            "-cq",
            str(quality),
            "-b:v",
            "0",
            "-pix_fmt",
            "yuv420p",
        ]
    return [
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        str(quality),
        "-pix_fmt",
        "yuv420p",
    ]
