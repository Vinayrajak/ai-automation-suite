"""FFmpeg production engine: editing, grading, transitions, compositing, GPU/CPU render, and verification."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any, Sequence

from .config import get_h264_encoder_args, resolve_resolution
from .scan_assets import probe_media

COLOR_GRADES: dict[str, str] = {
    "none": "null",
    "clean_commercial": "eq=contrast=1.06:brightness=0.02:saturation=1.10,unsharp=5:5:0.45:5:5:0.0",
    "teal_orange": (
        "eq=contrast=1.10:saturation=1.14,"
        "colorbalance=rs=-0.06:gs=-0.01:bs=0.08:rm=0.05:gm=0.0:bm=-0.04:rh=0.07:gh=0.02:bh=-0.06"
    ),
    "noir_contrast": "eq=contrast=1.22:brightness=-0.03:saturation=0.55,vignette=PI/4.5",
    "warm_golden": (
        "eq=contrast=1.07:saturation=1.12,"
        "colorbalance=rs=0.05:gs=0.02:bs=-0.06:rh=0.08:gh=0.04:bh=-0.07"
    ),
    "cyber_neon": (
        "eq=contrast=1.16:saturation=1.28,"
        "colorbalance=rs=-0.04:gs=0.02:bs=0.10:rh=0.06:gh=-0.03:bh=0.09"
    ),
    "matte_film": (
        "curves=all='0/0.05 0.25/0.24 0.75/0.77 1/0.94',"
        "eq=saturation=0.92,vignette=PI/5"
    ),
}


def run_ffmpeg(args: list[str]) -> subprocess.CompletedProcess[str]:
    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *args]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"FFmpeg failed ({res.returncode}):\nCMD: {' '.join(cmd)}\nERR: {res.stderr}")
    return res


def fit_aspect_filter(width: int, height: int, mode: str = "crop_fill") -> str:
    """Return FFmpeg video filter chain to adapt any input resolution to width x height."""
    if mode == "blur_pad":
        return (
            f"split[bg][fg];"
            f"[bg]scale={width}:{height}:force_original_aspect_ratio=increase,"
            f"crop={width}:{height},boxblur=24:4,eq=brightness=-0.18[bgb];"
            f"[fg]scale={width}:{height}:force_original_aspect_ratio=decrease[fgb];"
            f"[bgb][fgb]overlay=(W-w)/2:(H-h)/2,setsar=1"
        )
    if mode == "letterbox":
        return (
            f"scale={width}:{height}:force_original_aspect_ratio=decrease,"
            f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1"
        )
    # Default: crisp crop-to-fill
    return (
        f"scale={width}:{height}:force_original_aspect_ratio=increase,"
        f"crop={width}:{height},setsar=1"
    )


def process_clip(
    input_path: Path,
    output_path: Path,
    start_sec: float = 0.0,
    duration_sec: float | None = None,
    aspect_or_res: str = "16:9",
    fit_mode: str = "crop_fill",
    fps: int = 30,
    speed: float = 1.0,
    grade: str = "clean_commercial",
    zoom_in: float = 0.0,
    mute: bool = False,
    prefer_gpu: bool = True,
) -> Path:
    """Trim, speed-ramp, resize, zoom, grade, and normalize a single video clip."""
    w, h = resolve_resolution(aspect_or_res)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    info = probe_media(input_path)
    has_audio = "audio" in info and not mute

    v_filters: list[str] = [fit_aspect_filter(w, h, mode=fit_mode)]
    if zoom_in > 0.0:
        # Smooth sub-pixel animated zoom without integer zoompan jitter by scaling up slightly then cropping
        dur_hint = duration_sec or max(1.0, float(info.get("duration_sec", 4.0)) - start_sec)
        total_f = max(2, int(round(dur_hint * fps / max(0.25, speed))))
        v_filters.append(
            f"scale=w='iw*(1+{zoom_in:.4f}*on/{total_f})':h=-2:eval=frame,crop={w}:{h}"
        )

    if abs(speed - 1.0) > 1e-3:
        pts_factor = 1.0 / speed
        if speed < 0.75:
            # Optical-flow-like motion interpolation for smooth slow-motion
            v_filters.append(f"setpts={pts_factor:.4f}*PTS,minterpolate=fps={fps}:mi_mode=mci:mc_mode=aobmc:vsbmc=1")
        else:
            v_filters.append(f"setpts={pts_factor:.4f}*PTS")

    if grade in COLOR_GRADES and grade != "none":
        v_filters.append(COLOR_GRADES[grade])
    v_filters.append(f"fps={fps},format=yuv420p")

    args: list[str] = []
    if start_sec > 0:
        args += ["-ss", f"{start_sec:.3f}"]
    args += ["-i", str(input_path)]
    if duration_sec is not None:
        args += ["-t", f"{duration_sec:.3f}"]

    args += ["-vf", ",".join(v_filters)]
    args += get_h264_encoder_args(prefer_gpu=prefer_gpu)

    if has_audio:
        # Chain atempo filters safely within [0.5, 2.0]
        atempo_filters: list[str] = []
        rem = speed
        while rem > 2.0:
            atempo_filters.append("atempo=2.0")
            rem /= 2.0
        while rem < 0.5:
            atempo_filters.append("atempo=0.5")
            rem /= 0.5
        atempo_filters.append(f"atempo={rem:.4f}")
        args += ["-af", ",".join(atempo_filters), "-c:a", "aac", "-b:a", "192k"]
    else:
        args += ["-an"]

    args += ["-movflags", "+faststart", str(output_path)]
    run_ffmpeg(args)
    return output_path


def concat_with_xfade(
    clips: Sequence[Path],
    output_path: Path,
    transition: str = "fade",
    transition_dur: float = 0.5,
    prefer_gpu: bool = True,
) -> Path:
    """Stitch multiple normalized clips with smooth FFmpeg xfade + audio acrossfade transitions."""
    if not clips:
        raise ValueError("No clips provided for concat_with_xfade")
    output_path.parent.mkdir(parents=True, exist_ok=True)
    if len(clips) == 1:
        args = ["-i", str(clips[0]), *get_h264_encoder_args(prefer_gpu=prefer_gpu), "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(output_path)]
        run_ffmpeg(args)
        return output_path

    metas = [probe_media(c) for c in clips]
    durations = [float(m.get("duration_sec", 0.0)) for m in metas]
    all_have_audio = all("audio" in m for m in metas)

    inputs: list[str] = []
    for c in clips:
        inputs += ["-i", str(c)]

    vf_parts: list[str] = []
    af_parts: list[str] = []
    offset = max(0.0, durations[0] - transition_dur)
    last_v = "[0:v]"
    last_a = "[0:a]"

    for i in range(1, len(clips)):
        out_v = f"[v{i}]" if i < len(clips) - 1 else "[vout]"
        vf_parts.append(f"{last_v}[{i}:v]xfade=transition={transition}:duration={transition_dur:.3f}:offset={offset:.3f}{out_v}")
        last_v = out_v

        if all_have_audio:
            out_a = f"[a{i}]" if i < len(clips) - 1 else "[aout]"
            af_parts.append(f"{last_a}[{i}:a]acrossfade=d={transition_dur:.3f}:c1=tri:c2=tri{out_a}")
            last_a = out_a

        offset += max(0.0, durations[i] - transition_dur)

    filter_complex = ";".join(vf_parts + af_parts)
    args = [
        *inputs,
        "-filter_complex",
        filter_complex,
        "-map",
        "[vout]",
    ]
    if all_have_audio:
        args += ["-map", "[aout]", "-c:a", "aac", "-b:a", "192k"]
    else:
        args += ["-an"]

    args += [*get_h264_encoder_args(prefer_gpu=prefer_gpu), "-movflags", "+faststart", str(output_path)]
    run_ffmpeg(args)
    return output_path


def finalize_video(
    video_path: Path,
    output_path: Path,
    audio_path: Path | None = None,
    subtitles_path: Path | None = None,
    grade: str = "none",
    cinema_bars: bool = False,
    prefer_gpu: bool = True,
) -> Path:
    """Attach mixed audio, optional ASS/SRT subtitles, color grade, and encode final MP4."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    args: list[str] = ["-i", str(video_path)]
    if audio_path is not None:
        args += ["-i", str(audio_path)]

    vf_chain: list[str] = []
    if grade in COLOR_GRADES and grade != "none":
        vf_chain.append(COLOR_GRADES[grade])
    if cinema_bars:
        vf_chain.append("drawbox=x=0:y=0:w=iw:h=ih*0.085:color=black:t=fill,drawbox=x=0:y=ih*0.915:w=iw:h=ih*0.085:color=black:t=fill")
    if subtitles_path is not None:
        escaped = str(subtitles_path).replace("\\", "/").replace(":", "\\:")
        vf_chain.append(f"subtitles='{escaped}'")

    if vf_chain:
        args += ["-vf", ",".join(vf_chain)]
        args += get_h264_encoder_args(prefer_gpu=prefer_gpu)
    elif audio_path is not None:
        args += ["-c:v", "copy"]
    else:
        args += get_h264_encoder_args(prefer_gpu=prefer_gpu)

    if audio_path is not None:
        args += ["-map", "0:v:0", "-map", "1:a:0", "-c:a", "aac", "-b:a", "192k", "-shortest"]
    else:
        args += ["-c:a", "aac", "-b:a", "192k"]

    args += ["-movflags", "+faststart", str(output_path)]
    run_ffmpeg(args)
    return output_path


def extract_thumbnail(video_path: Path, out_image: Path, at_sec: float | None = None) -> Path:
    """Extract a crisp 1080p thumbnail frame from the rendered video."""
    out_image.parent.mkdir(parents=True, exist_ok=True)
    if at_sec is None:
        meta = probe_media(video_path)
        at_sec = max(0.2, float(meta.get("duration_sec", 2.0)) * 0.45)
    run_ffmpeg([
        "-ss",
        f"{at_sec:.3f}",
        "-i",
        str(video_path),
        "-frames:v",
        "1",
        "-q:v",
        "2",
        str(out_image),
    ])
    return out_image


def verify_render(video_path: Path, check_dir: Path | None = None) -> dict[str, Any]:
    """Verify final MP4 metadata, stream integrity, and save a 6-frame verification strip."""
    if not video_path.exists():
        raise FileNotFoundError(f"Rendered video missing: {video_path}")
    info = probe_media(video_path)
    v = info.get("video", {})
    a = info.get("audio", {})
    dur = float(info.get("duration_sec", 0.0))

    strip_path: Path | None = None
    if check_dir is not None and dur > 0.2:
        check_dir.mkdir(parents=True, exist_ok=True)
        strip_path = check_dir / f"{video_path.stem}_verify_strip.jpg"
        # Sample 6 evenly spaced frames into one horizontal verification image
        fps_sample = 6.0 / max(1.0, dur)
        run_ffmpeg([
            "-i",
            str(video_path),
            "-vf",
            f"fps={fps_sample:.4f},scale=320:-2,tile=6x1",
            "-frames:v",
            "1",
            str(strip_path),
        ])

    return {
        "file": str(video_path),
        "exists": True,
        "size_mb": round(video_path.stat().st_size / (1024 * 1024), 2),
        "duration_sec": dur,
        "resolution": f"{v.get('width')}x{v.get('height')}",
        "fps": v.get("fps"),
        "video_codec": v.get("codec"),
        "audio_codec": a.get("codec") if a else None,
        "verify_strip": str(strip_path) if strip_path else None,
    }
