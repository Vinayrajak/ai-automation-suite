"""Read-only scanner for VIDEO-STUDIO/RAW and VIDEO-STUDIO/REFERENCE assets."""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path
from typing import Any

from PIL import Image

from .config import (
    AUDIO_EXTS,
    IMAGE_EXTS,
    RAW_DIR,
    REFERENCE_DIR,
    VIDEO_EXTS,
    ensure_studio_dirs,
)


def probe_media(path: Path) -> dict[str, Any]:
    """Inspect a video or audio file via ffprobe without modifying it."""
    cmd = [
        "ffprobe",
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        str(path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=20)
    if res.returncode != 0:
        return {"error": res.stderr.strip() or "ffprobe failed"}
    data = json.loads(res.stdout)
    fmt = data.get("format", {})
    streams = data.get("streams", [])
    v_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
    a_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)

    info: dict[str, Any] = {
        "duration_sec": round(float(fmt.get("duration", 0.0)), 3),
        "size_bytes": int(fmt.get("size", path.stat().st_size)),
        "format": fmt.get("format_name"),
    }
    if v_stream:
        fps_raw = v_stream.get("avg_frame_rate", "0/1")
        try:
            num, den = fps_raw.split("/")
            fps = round(float(num) / float(den), 3) if float(den) else 0.0
        except Exception:
            fps = 0.0
        info["video"] = {
            "codec": v_stream.get("codec_name"),
            "width": v_stream.get("width"),
            "height": v_stream.get("height"),
            "fps": fps,
            "pix_fmt": v_stream.get("pix_fmt"),
        }
    if a_stream:
        info["audio"] = {
            "codec": a_stream.get("codec_name"),
            "sample_rate": int(a_stream.get("sample_rate", 0)),
            "channels": int(a_stream.get("channels", 0)),
        }
    return info


def inspect_image(path: Path) -> dict[str, Any]:
    """Read image metadata cleanly."""
    if path.suffix.lower() == ".svg":
        return {"format": "svg", "size_bytes": path.stat().st_size}
    with Image.open(path) as img:
        return {
            "format": img.format,
            "width": img.width,
            "height": img.height,
            "mode": img.mode,
            "size_bytes": path.stat().st_size,
        }


def _scan_tree(root: Path) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    if not root.exists():
        return items
    for p in sorted(root.rglob("*")):
        if not p.is_file():
            continue
        ext = p.suffix.lower()
        rel = str(p.relative_to(root))
        entry: dict[str, Any] = {
            "name": p.name,
            "relative_path": rel.replace("\\", "/"),
            "absolute_path": str(p),
            "subfolder": p.parent.name,
            "extension": ext,
        }
        if ext in VIDEO_EXTS:
            entry["kind"] = "video"
            entry["meta"] = probe_media(p)
        elif ext in AUDIO_EXTS:
            entry["kind"] = "audio"
            entry["meta"] = probe_media(p)
        elif ext in IMAGE_EXTS:
            entry["kind"] = "image"
            entry["meta"] = inspect_image(p)
        else:
            entry["kind"] = "other"
            entry["meta"] = {"size_bytes": p.stat().st_size}
        items.append(entry)
    return items


def scan_studio() -> dict[str, Any]:
    """Return full inventory of RAW and REFERENCE directories."""
    ensure_studio_dirs()
    raw_items = _scan_tree(RAW_DIR)
    ref_items = _scan_tree(REFERENCE_DIR)
    return {
        "raw": {
            "count": len(raw_items),
            "videos": [x for x in raw_items if x["kind"] == "video"],
            "images": [x for x in raw_items if x["kind"] == "image"],
            "audio": [x for x in raw_items if x["kind"] == "audio"],
            "other": [x for x in raw_items if x["kind"] == "other"],
        },
        "reference": {
            "count": len(ref_items),
            "videos": [x for x in ref_items if x["kind"] == "video"],
            "images": [x for x in ref_items if x["kind"] == "image"],
            "audio": [x for x in ref_items if x["kind"] == "audio"],
            "other": [x for x in ref_items if x["kind"] == "other"],
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Scan VIDEO-STUDIO/RAW and REFERENCE assets")
    parser.add_argument("--out", type=str, default="", help="Optional path to write JSON manifest")
    args = parser.parse_args()
    manifest = scan_studio()
    text = json.dumps(manifest, indent=2)
    if args.out:
        Path(args.out).write_text(text, encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
