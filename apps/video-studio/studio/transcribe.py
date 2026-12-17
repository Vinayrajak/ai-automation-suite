"""Local Whisper speech transcription -> SRT, styled ASS subtitles, and word-level JSON."""

from __future__ import annotations

import argparse
import json
import subprocess
import tempfile
from pathlib import Path
from typing import Any

import soundfile as sf
from faster_whisper import WhisperModel


def _fmt_srt_time(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000)))
    h = ms_total // 3_600_000
    m = (ms_total % 3_600_000) // 60_000
    s = (ms_total % 60_000) // 1000
    ms = ms_total % 1000
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def _fmt_ass_time(seconds: float) -> str:
    cs_total = max(0, int(round(seconds * 100)))
    h = cs_total // 360_000
    m = (cs_total % 360_000) // 6000
    s = (cs_total % 6000) // 100
    cs = cs_total % 100
    return f"{h:d}:{m:02d}:{s:02d}.{cs:02d}"


def _decode_audio_16k(input_path: Path) -> Any:
    """Decode any audio/video file to 16kHz mono float32 numpy array via FFmpeg."""
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        tmp_wav = Path(tmp.name)
    try:
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-i",
                str(input_path),
                "-vn",
                "-ac",
                "1",
                "-ar",
                "16000",
                "-f",
                "wav",
                str(tmp_wav),
            ],
            check=True,
            capture_output=True,
            text=True,
        )
        audio_np, _ = sf.read(str(tmp_wav), dtype="float32")
        return audio_np
    finally:
        tmp_wav.unlink(missing_ok=True)


def transcribe_media(
    input_path: Path,
    out_dir: Path,
    model_size: str = "base",
    compute_type: str = "int8",
    language: str | None = None,
    width: int = 1920,
    height: int = 1080,
) -> dict[str, Any]:
    """Transcribe speech using local faster-whisper and emit .json, .srt, and .ass files."""
    out_dir.mkdir(parents=True, exist_ok=True)
    audio_np = _decode_audio_16k(input_path)
    try:
        model = WhisperModel(model_size, device="cuda", compute_type=compute_type)
        segments_iter, info = model.transcribe(
            audio_np,
            language=language,
            word_timestamps=True,
            vad_filter=True,
        )
        segments = list(segments_iter)
    except Exception:
        model = WhisperModel(model_size, device="cpu", compute_type="int8")
        segments_iter, info = model.transcribe(
            audio_np,
            language=language,
            word_timestamps=True,
            vad_filter=True,
        )
        segments = list(segments_iter)

    parsed_segments: list[dict[str, Any]] = []
    for seg in segments:
        words = [
            {
                "word": w.word,
                "start": round(float(w.start), 3),
                "end": round(float(w.end), 3),
            }
            for w in (seg.words or [])
        ]
        parsed_segments.append({
            "id": seg.id,
            "start": round(float(seg.start), 3),
            "end": round(float(seg.end), 3),
            "text": seg.text.strip(),
            "words": words,
        })
    segments = parsed_segments

    stem = input_path.stem
    json_path = out_dir / f"{stem}_transcript.json"
    srt_path = out_dir / f"{stem}.srt"
    ass_path = out_dir / f"{stem}.ass"

    payload = {
        "source": str(input_path),
        "language": info.language,
        "language_probability": round(float(info.language_probability), 3),
        "duration_sec": round(float(info.duration), 2),
        "segments": segments,
    }
    json_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    # Write SRT
    srt_lines: list[str] = []
    for i, seg in enumerate(segments, start=1):
        srt_lines.append(str(i))
        srt_lines.append(f"{_fmt_srt_time(seg['start'])} --> {_fmt_srt_time(seg['end'])}")
        srt_lines.append(seg["text"])
        srt_lines.append("")
    srt_path.write_text("\n".join(srt_lines), encoding="utf-8")

    # Write styled ASS (bold modern cinema subtitle with karaoke highlight when words available)
    font_size = max(36, int(height * 0.048))
    margin_v = max(40, int(height * 0.085))
    ass_lines = [
        "[Script Info]",
        "ScriptType: v4.00+",
        f"PlayResX: {width}",
        f"PlayResY: {height}",
        "WrapStyle: 0",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
        "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, "
        "Alignment, MarginL, MarginR, MarginV, Encoding",
        f"Style: Cinema,Segoe UI,{font_size},&H00FFFFFF,&H0000D4FF,&H00101014,&H64000000,"
        f"-1,0,0,0,100,100,0.5,0,1,3,1.5,2,60,60,{margin_v},1",
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    for seg in segments:
        start_s = _fmt_ass_time(seg["start"])
        end_s = _fmt_ass_time(seg["end"])
        if seg["words"]:
            karaoke_parts = []
            for w in seg["words"]:
                dur_cs = max(5, int(round((w["end"] - w["start"]) * 100)))
                karaoke_parts.append(f"{{\\kf{dur_cs}}}{w['word']}")
            line_text = "".join(karaoke_parts).strip()
        else:
            line_text = seg["text"]
        ass_lines.append(f"Dialogue: 0,{start_s},{end_s},Cinema,,0,0,0,,{line_text}")

    ass_path.write_text("\n".join(ass_lines), encoding="utf-8")

    return {
        "json": str(json_path),
        "srt": str(srt_path),
        "ass": str(ass_path),
        "segment_count": len(segments),
        "language": info.language,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Transcribe audio/video locally with faster-whisper")
    parser.add_argument("input", type=Path)
    parser.add_argument("--out-dir", type=Path, required=True)
    parser.add_argument("--model", default="base")
    parser.add_argument("--language", default=None)
    parser.add_argument("--width", type=int, default=1920)
    parser.add_argument("--height", type=int, default=1080)
    args = parser.parse_args()
    res = transcribe_media(
        args.input,
        args.out_dir,
        model_size=args.model,
        language=args.language,
        width=args.width,
        height=args.height,
    )
    print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
