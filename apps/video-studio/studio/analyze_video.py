"""OpenCV video & reference analyzer: scene cuts, contact sheets, palette, motion, and background removal."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from .config import get_project_dir


def _extract_palette(frame_bgr: np.ndarray, k: int = 5) -> list[dict[str, Any]]:
    """Quantize frame into k dominant colors using OpenCV k-means."""
    small = cv2.resize(frame_bgr, (160, 90), interpolation=cv2.INTER_AREA)
    rgb = cv2.cvtColor(small, cv2.COLOR_BGR2RGB).reshape((-1, 3)).astype(np.float32)
    criteria = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 15, 1.0)
    _, labels, centers = cv2.kmeans(rgb, k, None, criteria, 3, cv2.KMEANS_PP_CENTERS)
    counts = np.bincount(labels.flatten(), minlength=k)
    total = float(counts.sum()) or 1.0
    order = np.argsort(-counts)
    palette = []
    for idx in order:
        r, g, b = [int(round(c)) for c in centers[idx]]
        palette.append({
            "hex": f"#{r:02x}{g:02x}{b:02x}",
            "rgb": [r, g, b],
            "share": round(float(counts[idx]) / total, 3),
        })
    return palette


def _frame_metrics(frame_bgr: np.ndarray) -> dict[str, float]:
    """Compute brightness, contrast, saturation, color temperature bias, and edge sharpness."""
    hsv = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2HSV)
    gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
    b, g, r = cv2.split(frame_bgr.astype(np.float32))
    lap_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    return {
        "brightness": round(float(gray.mean()) / 255.0, 3),
        "contrast": round(float(gray.std()) / 128.0, 3),
        "saturation": round(float(hsv[:, :, 1].mean()) / 255.0, 3),
        "warmth_rb_diff": round(float((r.mean() - b.mean()) / 255.0), 3),
        "sharpness": round(lap_var, 1),
    }


def analyze_image_style(image_path: Path) -> dict[str, Any]:
    """Analyze a reference or raw image for color palette, lighting, contrast, and framing."""
    img = cv2.imread(str(image_path))
    if img is None:
        raise FileNotFoundError(f"Could not read image: {image_path}")
    h, w = img.shape[:2]
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    edges = cv2.Canny(gray, 80, 180)
    thirds_h = [h // 3, (2 * h) // 3]
    thirds_w = [w // 3, (2 * w) // 3]
    band = max(4, min(h, w) // 30)
    center_energy = float(edges[thirds_h[0]:thirds_h[1], thirds_w[0]:thirds_w[1]].mean())
    edge_density = float(edges.mean()) / 255.0

    # Derive recommended FFmpeg grading parameters from image warmth/contrast
    metrics = _frame_metrics(img)
    return {
        "path": str(image_path),
        "width": w,
        "height": h,
        "aspect_ratio": round(w / max(1, h), 3),
        "palette": _extract_palette(img, k=6),
        "metrics": metrics,
        "composition": {
            "edge_density": round(edge_density, 4),
            "center_third_energy": round(center_energy / 255.0, 4),
            "rule_of_thirds_band_px": band,
        },
        "suggested_mood": (
            "dark_cinematic"
            if metrics["brightness"] < 0.32
            else ("high_key_bright" if metrics["brightness"] > 0.68 else "balanced_editorial")
        ),
    }


def analyze_video_file(
    video_path: Path,
    out_dir: Path,
    sample_fps: float = 2.0,
    max_sheet_frames: int = 12,
    scene_threshold: float = 0.32,
) -> dict[str, Any]:
    """Detect scene cuts, motion rhythm, lighting/color palette, and save an annotated contact sheet."""
    out_dir.mkdir(parents=True, exist_ok=True)
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise FileNotFoundError(f"Could not open video: {video_path}")

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
    duration = total_frames / fps if fps > 0 else 0.0

    step = max(1, int(round(fps / max(0.2, sample_fps))))
    prev_hist = None
    prev_gray = None
    samples: list[dict[str, Any]] = []
    scene_cuts: list[float] = [0.0]

    idx = 0
    while True:
        ret, frame = cap.read()
        if not ret:
            break
        if idx % step == 0:
            t_sec = round(idx / fps, 2)
            small = cv2.resize(frame, (320, 180), interpolation=cv2.INTER_AREA)
            gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
            hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
            hist = cv2.calcHist([hsv], [0, 1], None, [24, 16], [0, 180, 0, 256])
            cv2.normalize(hist, hist)

            hist_diff = 0.0
            motion_score = 0.0
            if prev_hist is not None and prev_gray is not None:
                hist_diff = float(cv2.compareHist(prev_hist, hist, cv2.HISTCMP_BHATTACHARYYA))
                motion_score = float(np.abs(gray.astype(np.float32) - prev_gray.astype(np.float32)).mean()) / 255.0
                if hist_diff >= scene_threshold and (t_sec - scene_cuts[-1]) >= 0.6:
                    scene_cuts.append(t_sec)

            m = _frame_metrics(small)
            samples.append({
                "time_sec": t_sec,
                "frame_idx": idx,
                "hist_diff": round(hist_diff, 3),
                "motion": round(motion_score, 4),
                **m,
            })
            prev_hist = hist
            prev_gray = gray
        idx += 1

    # Build keyframe timestamps (include scene starts + evenly spaced fills up to max_sheet_frames)
    key_times = list(scene_cuts)
    if len(key_times) < max_sheet_frames and duration > 0.2:
        even = np.linspace(0.0, max(0.0, duration - 0.1), max_sheet_frames)
        for t in even:
            t_r = round(float(t), 2)
            if all(abs(t_r - kt) > (duration / (max_sheet_frames * 2.2)) for kt in key_times):
                key_times.append(t_r)
            if len(key_times) >= max_sheet_frames:
                break
    key_times = sorted(key_times)[:max_sheet_frames]

    thumbs: list[np.ndarray] = []
    key_palettes: list[dict[str, Any]] = []
    thumb_w, thumb_h = 480, 270
    for kt in key_times:
        cap.set(cv2.CAP_PROP_POS_MSEC, kt * 1000.0)
        ok, frame = cap.read()
        if not ok:
            continue
        if len(key_palettes) < 4:
            key_palettes.append({"time_sec": kt, "palette": _extract_palette(frame, k=4)})
        # Letterbox/fit into 480x270 preserving aspect
        fh, fw = frame.shape[:2]
        scale = min(thumb_w / fw, thumb_h / fh)
        nw, nh = max(1, int(fw * scale)), max(1, int(fh * scale))
        resized = cv2.resize(frame, (nw, nh), interpolation=cv2.INTER_AREA)
        canvas = np.zeros((thumb_h, thumb_w, 3), dtype=np.uint8)
        ox, oy = (thumb_w - nw) // 2, (thumb_h - nh) // 2
        canvas[oy:oy + nh, ox:ox + nw] = resized
        cv2.rectangle(canvas, (6, 6), (138, 34), (15, 15, 20), -1)
        cv2.putText(
            canvas,
            f"t={kt:.2f}s",
            (14, 26),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.62,
            (240, 245, 255),
            2,
            cv2.LINE_AA,
        )
        thumbs.append(canvas)

    cap.release()

    safe_stem = video_path.stem[:64].rstrip(" .-_")
    sheet_path = out_dir / f"{safe_stem}_contact_sheet.jpg"
    if thumbs:
        cols = min(3, len(thumbs))
        rows = (len(thumbs) + cols - 1) // cols
        while len(thumbs) < rows * cols:
            thumbs.append(np.zeros((thumb_h, thumb_w, 3), dtype=np.uint8))
        grid_rows = [np.hstack(thumbs[r * cols:(r + 1) * cols]) for r in range(rows)]
        sheet = np.vstack(grid_rows)
        cv2.imwrite(str(sheet_path), sheet, [cv2.IMWRITE_JPEG_QUALITY, 90])

    avg_motion = round(float(np.mean([s["motion"] for s in samples])) if samples else 0.0, 4)
    avg_brightness = round(float(np.mean([s["brightness"] for s in samples])) if samples else 0.0, 3)
    avg_saturation = round(float(np.mean([s["saturation"] for s in samples])) if samples else 0.0, 3)

    scenes = []
    for i, start in enumerate(scene_cuts):
        end = scene_cuts[i + 1] if i + 1 < len(scene_cuts) else round(duration, 2)
        seg_samples = [s for s in samples if start <= s["time_sec"] <= end]
        seg_motion = round(float(np.mean([s["motion"] for s in seg_samples])) if seg_samples else avg_motion, 4)
        scenes.append({
            "scene_index": i + 1,
            "start_sec": start,
            "end_sec": end,
            "duration_sec": round(max(0.0, end - start), 2),
            "motion_intensity": seg_motion,
            "pacing": "high_energy" if seg_motion > 0.06 else ("moderate" if seg_motion > 0.02 else "calm_static"),
        })

    report = {
        "path": str(video_path),
        "width": width,
        "height": height,
        "fps": round(fps, 3),
        "duration_sec": round(duration, 2),
        "scene_count": len(scenes),
        "scenes": scenes,
        "avg_motion": avg_motion,
        "avg_brightness": avg_brightness,
        "avg_saturation": avg_saturation,
        "key_palettes": key_palettes,
        "contact_sheet": str(sheet_path) if thumbs else None,
    }
    report_path = out_dir / f"{safe_stem}_analysis.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


def remove_background_grabcut(
    image_path: Path,
    out_png: Path,
    margin_ratio: float = 0.06,
    feather_px: int = 3,
) -> Path:
    """Isolate foreground subject from an image into a transparent RGBA PNG using OpenCV GrabCut."""
    img = cv2.imread(str(image_path))
    if img is None:
        raise FileNotFoundError(f"Could not read image: {image_path}")
    h, w = img.shape[:2]
    mx = max(2, int(w * margin_ratio))
    my = max(2, int(h * margin_ratio))
    rect = (mx, my, max(1, w - 2 * mx), max(1, h - 2 * my))

    mask = np.zeros((h, w), np.uint8)
    bg_model = np.zeros((1, 65), np.float64)
    fg_model = np.zeros((1, 65), np.float64)
    cv2.grabCut(img, mask, rect, bg_model, fg_model, 5, cv2.GC_INIT_WITH_RECT)

    fg_mask = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    if feather_px > 0:
        k = feather_px * 2 + 1
        fg_mask = cv2.GaussianBlur(fg_mask, (k, k), 0)

    b, g, r = cv2.split(img)
    rgba = cv2.merge((b, g, r, fg_mask))
    out_png.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out_png), rgba)
    return out_png


def chroma_key_image(
    image_path: Path,
    out_png: Path,
    target_hue_range: tuple[int, int] = (35, 90),
    min_sat: int = 50,
    min_val: int = 40,
) -> Path:
    """Remove green/blue screen background from an image using HSV chroma keying + edge despill."""
    img = cv2.imread(str(image_path))
    if img is None:
        raise FileNotFoundError(f"Could not read image: {image_path}")
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    lower = np.array([target_hue_range[0], min_sat, min_val])
    upper = np.array([target_hue_range[1], 255, 255])
    bg_mask = cv2.inRange(hsv, lower, upper)
    fg_mask = cv2.bitwise_not(bg_mask)
    fg_mask = cv2.GaussianBlur(fg_mask, (5, 5), 0)
    b, g, r = cv2.split(img)
    rgba = cv2.merge((b, g, r, fg_mask))
    out_png.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out_png), rgba)
    return out_png


def main() -> None:
    parser = argparse.ArgumentParser(description="Analyze video/image or remove background using OpenCV")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_vid = sub.add_parser("video", help="Analyze video shots, pacing, colors, and contact sheet")
    p_vid.add_argument("input", type=Path)
    p_vid.add_argument("--project", type=str, default="_analysis")
    p_vid.add_argument("--fps", type=float, default=2.0)

    p_img = sub.add_parser("image", help="Analyze image palette, lighting, and composition")
    p_img.add_argument("input", type=Path)

    p_bg = sub.add_parser("remove-bg", help="Extract foreground subject to transparent PNG")
    p_bg.add_argument("input", type=Path)
    p_bg.add_argument("output", type=Path)
    p_bg.add_argument("--mode", choices=["grabcut", "greenscreen", "bluescreen"], default="grabcut")

    args = parser.parse_args()
    if args.cmd == "video":
        out_dir = get_project_dir(args.project)
        res = analyze_video_file(args.input, out_dir, sample_fps=args.fps)
        print(json.dumps(res, indent=2))
    elif args.cmd == "image":
        res = analyze_image_style(args.input)
        print(json.dumps(res, indent=2))
    elif args.cmd == "remove-bg":
        if args.mode == "greenscreen":
            out = chroma_key_image(args.input, args.output, target_hue_range=(35, 90))
        elif args.mode == "bluescreen":
            out = chroma_key_image(args.input, args.output, target_hue_range=(95, 135))
        else:
            out = remove_background_grabcut(args.input, args.output)
        print(json.dumps({"output": str(out)}, indent=2))


if __name__ == "__main__":
    main()
