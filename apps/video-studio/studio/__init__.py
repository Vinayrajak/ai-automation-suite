"""Autonomous AI Video Studio Python core package."""

from .config import (
    ASPECT_PRESETS,
    EDITED_CLIPS_DIR,
    FINAL_VIDEOS_DIR,
    GENERATED_VIDEOS_DIR,
    OUTPUT_DIR,
    PROJECT_FILES_DIR,
    RAW_DIR,
    REFERENCE_DIR,
    REMOTION_ROOT,
    STUDIO_ROOT,
    THUMBNAILS_DIR,
    WORKSPACE_ROOT,
    ensure_studio_dirs,
    get_h264_encoder_args,
    get_project_dir,
    resolve_resolution,
)

__all__ = [
    "ASPECT_PRESETS",
    "EDITED_CLIPS_DIR",
    "FINAL_VIDEOS_DIR",
    "GENERATED_VIDEOS_DIR",
    "OUTPUT_DIR",
    "PROJECT_FILES_DIR",
    "RAW_DIR",
    "REFERENCE_DIR",
    "REMOTION_ROOT",
    "STUDIO_ROOT",
    "THUMBNAILS_DIR",
    "WORKSPACE_ROOT",
    "ensure_studio_dirs",
    "get_h264_encoder_args",
    "get_project_dir",
    "resolve_resolution",
]
