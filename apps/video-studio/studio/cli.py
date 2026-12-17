"""Unified CLI for Autonomous AI Video Studio local tools."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from .analyze_video import analyze_image_style, analyze_video_file, chroma_key_image, remove_background_grabcut
from .audio_engine import build_cinematic_soundtrack, mix_audio_tracks
from .config import ensure_studio_dirs, get_project_dir
from .ffmpeg_engine import concat_with_xfade, extract_thumbnail, finalize_video, process_clip, verify_render
from .scan_assets import scan_studio
from .transcribe import transcribe_media


def main() -> None:
    ensure_studio_dirs()
    parser = argparse.ArgumentParser(description="VIDEO-STUDIO local production CLI")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_scan = sub.add_parser("scan", help="Scan RAW and REFERENCE directories")
    p_scan.add_argument("--out", type=Path, default=None)

    p_av = sub.add_parser("analyze-video", help="Analyze video shots, pacing, palette, and contact sheet")
    p_av.add_argument("input", type=Path)
    p_av.add_argument("--project", default="_analysis")
    p_av.add_argument("--fps", type=float, default=2.0)

    p_ai = sub.add_parser("analyze-image", help="Analyze image palette and lighting")
    p_ai.add_argument("input", type=Path)

    p_bg = sub.add_parser("remove-bg", help="Remove image background via GrabCut or chroma key")
    p_bg.add_argument("input", type=Path)
    p_bg.add_argument("output", type=Path)
    p_bg.add_argument("--mode", choices=["grabcut", "greenscreen", "bluescreen"], default="grabcut")

    p_tr = sub.add_parser("transcribe", help="Transcribe speech via local faster-whisper")
    p_tr.add_argument("input", type=Path)
    p_tr.add_argument("--project", default="_transcripts")
    p_tr.add_argument("--model", default="base")
    p_tr.add_argument("--width", type=int, default=1920)
    p_tr.add_argument("--height", type=int, default=1080)

    p_au = sub.add_parser("synth-audio", help="Synthesize synced procedural cinema soundtrack")
    p_au.add_argument("output", type=Path)
    p_au.add_argument("--duration", type=float, required=True)
    p_au.add_argument("--hits", default="", help="Comma-separated timestamps in seconds")
    p_au.add_argument("--whooshes", default="", help="Comma-separated timestamps in seconds")
    p_au.add_argument("--chimes", default="", help="Comma-separated timestamps in seconds")
    p_au.add_argument("--bpm", type=float, default=110.0)
    p_au.add_argument("--mood", default="cinematic_tech")

    p_mix = sub.add_parser("mix-audio", help="Mix music + optional voiceover with ducking")
    p_mix.add_argument("output", type=Path)
    p_mix.add_argument("--music", type=Path, required=True)
    p_mix.add_argument("--voice", type=Path, default=None)
    p_mix.add_argument("--duration", type=float, default=None)
    p_mix.add_argument("--music-volume", type=float, default=0.35)

    p_clip = sub.add_parser("process-clip", help="Trim, grade, speed-ramp, and resize clip")
    p_clip.add_argument("input", type=Path)
    p_clip.add_argument("output", type=Path)
    p_clip.add_argument("--start", type=float, default=0.0)
    p_clip.add_argument("--duration", type=float, default=None)
    p_clip.add_argument("--aspect", default="16:9")
    p_clip.add_argument("--fit", choices=["crop_fill", "blur_pad", "letterbox"], default="crop_fill")
    p_clip.add_argument("--fps", type=int, default=30)
    p_clip.add_argument("--speed", type=float, default=1.0)
    p_clip.add_argument("--grade", default="clean_commercial")
    p_clip.add_argument("--zoom", type=float, default=0.0)
    p_clip.add_argument("--mute", action="store_true")

    p_cat = sub.add_parser("concat", help="Stitch clips with xfade transitions")
    p_cat.add_argument("output", type=Path)
    p_cat.add_argument("clips", nargs="+", type=Path)
    p_cat.add_argument("--transition", default="fade")
    p_cat.add_argument("--tdur", type=float, default=0.5)

    p_fin = sub.add_parser("finalize", help="Attach audio/subtitles/grade and render MP4")
    p_fin.add_argument("video", type=Path)
    p_fin.add_argument("output", type=Path)
    p_fin.add_argument("--audio", type=Path, default=None)
    p_fin.add_argument("--subs", type=Path, default=None)
    p_fin.add_argument("--grade", default="none")
    p_fin.add_argument("--cinema-bars", action="store_true")

    p_ver = sub.add_parser("verify", help="Verify rendered MP4 and extract thumbnail + frame strip")
    p_ver.add_argument("video", type=Path)
    p_ver.add_argument("--thumb", type=Path, default=None)
    p_ver.add_argument("--check-dir", type=Path, default=None)

    args = parser.parse_args()

    if args.cmd == "scan":
        res = scan_studio()
        txt = json.dumps(res, indent=2)
        if args.out:
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(txt, encoding="utf-8")
        print(txt)
    elif args.cmd == "analyze-video":
        res = analyze_video_file(args.input, get_project_dir(args.project), sample_fps=args.fps)
        print(json.dumps(res, indent=2))
    elif args.cmd == "analyze-image":
        print(json.dumps(analyze_image_style(args.input), indent=2))
    elif args.cmd == "remove-bg":
        if args.mode == "greenscreen":
            out = chroma_key_image(args.input, args.output, (35, 90))
        elif args.mode == "bluescreen":
            out = chroma_key_image(args.input, args.output, (95, 135))
        else:
            out = remove_background_grabcut(args.input, args.output)
        print(json.dumps({"output": str(out)}, indent=2))
    elif args.cmd == "transcribe":
        res = transcribe_media(
            args.input,
            get_project_dir(args.project),
            model_size=args.model,
            width=args.width,
            height=args.height,
        )
        print(json.dumps(res, indent=2))
    elif args.cmd == "synth-audio":
        parse_t = lambda s: [float(x) for x in s.split(",") if x.strip()]
        out = build_cinematic_soundtrack(
            args.output,
            duration_sec=args.duration,
            hit_times=parse_t(args.hits),
            whoosh_times=parse_t(args.whooshes),
            chime_times=parse_t(args.chimes),
            pulse_bpm=args.bpm,
            mood=args.mood,
        )
        print(json.dumps({"audio": str(out)}, indent=2))
    elif args.cmd == "mix-audio":
        out = mix_audio_tracks(
            args.output,
            music_path=args.music,
            voice_path=args.voice,
            duration_sec=args.duration,
            music_volume=args.music_volume,
        )
        print(json.dumps({"audio": str(out)}, indent=2))
    elif args.cmd == "process-clip":
        out = process_clip(
            args.input,
            args.output,
            start_sec=args.start,
            duration_sec=args.duration,
            aspect_or_res=args.aspect,
            fit_mode=args.fit,
            fps=args.fps,
            speed=args.speed,
            grade=args.grade,
            zoom_in=args.zoom,
            mute=args.mute,
        )
        print(json.dumps({"clip": str(out)}, indent=2))
    elif args.cmd == "concat":
        out = concat_with_xfade(args.clips, args.output, transition=args.transition, transition_dur=args.tdur)
        print(json.dumps({"video": str(out)}, indent=2))
    elif args.cmd == "finalize":
        out = finalize_video(
            args.video,
            args.output,
            audio_path=args.audio,
            subtitles_path=args.subs,
            grade=args.grade,
            cinema_bars=args.cinema_bars,
        )
        print(json.dumps({"video": str(out)}, indent=2))
    elif args.cmd == "verify":
        res = verify_render(args.video, check_dir=args.check_dir)
        if args.thumb:
            res["thumbnail"] = str(extract_thumbnail(args.video, args.thumb))
        print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
