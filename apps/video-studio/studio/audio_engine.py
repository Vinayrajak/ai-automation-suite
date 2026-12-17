"""Procedural cinematic sound design & FFmpeg audio mixing/ducking engine."""

from __future__ import annotations

import math
import subprocess
from pathlib import Path
from typing import Iterable

import numpy as np
import soundfile as sf

SR = 48000


def _adsr_envelope(n: int, attack: float = 0.05, release: float = 0.25) -> np.ndarray:
    env = np.ones(n, dtype=np.float32)
    a_s = min(n, max(1, int(attack * SR)))
    r_s = min(n, max(1, int(release * SR)))
    env[:a_s] = np.linspace(0.0, 1.0, a_s, dtype=np.float32)
    env[-r_s:] *= np.linspace(1.0, 0.0, r_s, dtype=np.float32)
    return env


def _soft_clip(audio: np.ndarray, drive: float = 1.2) -> np.ndarray:
    return np.tanh(audio * drive).astype(np.float32)


def synth_ambient_bed(
    duration_sec: float,
    root_hz: float = 55.0,
    chord_ratios: tuple[float, ...] = (1.0, 1.5, 1.875, 2.25, 3.0),
    pulse_bpm: float = 108.0,
    mood: str = "cinematic_tech",
) -> np.ndarray:
    """Synthesize a rich stereo cinematic music bed with sub-bass, detuned pad, and subtle pulse."""
    n = int(round(duration_sec * SR))
    t = np.arange(n, dtype=np.float32) / SR
    stereo = np.zeros((n, 2), dtype=np.float32)

    # 1. Warm sub-bass with slow swell
    sub_mod = 0.72 + 0.28 * np.sin(2.0 * math.pi * 0.12 * t)
    sub = np.sin(2.0 * math.pi * root_hz * t) * 0.34 * sub_mod
    sub += np.sin(2.0 * math.pi * (root_hz * 2.0) * t) * 0.10 * sub_mod
    stereo[:, 0] += sub
    stereo[:, 1] += sub

    # 2. Detuned harmonic pad (stereo spread)
    for idx, ratio in enumerate(chord_ratios):
        freq = root_hz * 2.0 * ratio
        detune = 1.0 + (0.0022 * (1 if idx % 2 == 0 else -1))
        lfo = 0.5 + 0.5 * np.sin(2.0 * math.pi * (0.08 + idx * 0.03) * t + idx)
        amp = (0.11 / max(1.0, math.sqrt(ratio))) * (0.65 + 0.35 * lfo)
        # Soft triangle-like harmonics (fundamental + gentle 2nd/3rd)
        wave_l = np.sin(2.0 * math.pi * freq * t) + 0.18 * np.sin(4.0 * math.pi * freq * t)
        wave_r = np.sin(2.0 * math.pi * (freq * detune) * t + 0.4) + 0.18 * np.sin(4.0 * math.pi * (freq * detune) * t)
        pan = 0.35 + 0.3 * ((idx % 3) / 2.0)
        stereo[:, 0] += wave_l * amp * (1.0 - pan * 0.35)
        stereo[:, 1] += wave_r * amp * (0.65 + pan * 0.35)

    # 3. Rhythmic cinematic pulse / arpeggiated shimmer
    beat_sec = 60.0 / max(40.0, pulse_bpm)
    step_sec = beat_sec / 2.0
    arp_notes = [root_hz * 4.0 * r for r in (1.0, 1.5, 1.875, 2.25)]
    if mood == "uplifting_brand":
        arp_notes = [root_hz * 4.0 * r for r in (1.0, 1.25, 1.5, 2.0)]

    cur_t = 0.0
    step_i = 0
    while cur_t < duration_sec - 0.1:
        start_idx = int(cur_t * SR)
        note_len = min(n - start_idx, int(0.36 * SR))
        if note_len > 64:
            nt = np.arange(note_len, dtype=np.float32) / SR
            f = arp_notes[step_i % len(arp_notes)]
            pluck_env = np.exp(-nt * 9.5) * (1.0 - np.exp(-nt * 180.0))
            tone = (np.sin(2.0 * math.pi * f * nt) + 0.25 * np.sin(4.0 * math.pi * f * nt)) * pluck_env * 0.085
            if step_i % 2 == 0:
                stereo[start_idx:start_idx + note_len, 0] += tone * 0.85
                stereo[start_idx:start_idx + note_len, 1] += tone * 0.55
            else:
                stereo[start_idx:start_idx + note_len, 0] += tone * 0.55
                stereo[start_idx:start_idx + note_len, 1] += tone * 0.85
        cur_t += step_sec
        step_i += 1

    env = _adsr_envelope(n, attack=0.6, release=1.1)
    stereo *= env[:, None]
    return _soft_clip(stereo, drive=1.05)


def add_sub_impact(stereo: np.ndarray, time_sec: float, strength: float = 0.55) -> None:
    """Layer a deep cinema sub-drop impact at time_sec (in-place)."""
    start = int(round(time_sec * SR))
    dur = int(0.85 * SR)
    if start >= len(stereo) or start < 0:
        return
    end = min(len(stereo), start + dur)
    m = end - start
    t = np.arange(m, dtype=np.float32) / SR
    freq = 95.0 * np.exp(-t * 4.8) + 32.0
    phase = 2.0 * math.pi * np.cumsum(freq) / SR
    env = np.exp(-t * 5.2) * (1.0 - np.exp(-t * 250.0))
    hit = np.sin(phase) * env * strength
    stereo[start:end, 0] += hit
    stereo[start:end, 1] += hit


def add_whoosh(stereo: np.ndarray, center_sec: float, duration_sec: float = 0.55, strength: float = 0.22) -> None:
    """Layer a filtered noise riser/whoosh centered on a scene transition."""
    half = duration_sec / 2.0
    start = max(0, int(round((center_sec - half) * SR)))
    end = min(len(stereo), int(round((center_sec + half) * SR)))
    m = end - start
    if m < 128:
        return
    rng = np.random.default_rng(int(center_sec * 1000) + 17)
    noise = rng.normal(0.0, 1.0, m).astype(np.float32)
    # Simple moving-average smoothing whose window narrows toward the center for a sweep feel
    win = 19
    kernel = np.ones(win, dtype=np.float32) / win
    lp = np.convolve(noise, kernel, mode="same")
    bp = lp - np.convolve(lp, np.ones(65, dtype=np.float32) / 65.0, mode="same")
    u = np.linspace(-1.0, 1.0, m, dtype=np.float32)
    env = np.exp(-3.5 * (u ** 2)) * strength
    stereo[start:end, 0] += bp * env * 0.9
    stereo[start:end, 1] += bp * env * 1.1


def add_chime(stereo: np.ndarray, time_sec: float, freq_hz: float = 880.0, strength: float = 0.16) -> None:
    """Layer a crisp glass/harmonic chime for logo or CTA reveals."""
    start = int(round(time_sec * SR))
    dur = int(1.4 * SR)
    if start >= len(stereo) or start < 0:
        return
    end = min(len(stereo), start + dur)
    m = end - start
    t = np.arange(m, dtype=np.float32) / SR
    env = np.exp(-t * 3.4) * (1.0 - np.exp(-t * 300.0))
    tone = (
        np.sin(2.0 * math.pi * freq_hz * t)
        + 0.4 * np.sin(2.0 * math.pi * (freq_hz * 1.5) * t)
        + 0.18 * np.sin(2.0 * math.pi * (freq_hz * 2.0) * t)
    ) * env * strength
    stereo[start:end, 0] += tone * 0.95
    stereo[start:end, 1] += tone * 1.05


def build_cinematic_soundtrack(
    out_wav: Path,
    duration_sec: float,
    hit_times: Iterable[float] = (),
    whoosh_times: Iterable[float] = (),
    chime_times: Iterable[float] = (),
    root_hz: float = 55.0,
    pulse_bpm: float = 110.0,
    mood: str = "cinematic_tech",
) -> Path:
    """Generate and normalize a complete synced stereo WAV soundtrack."""
    stereo = synth_ambient_bed(
        duration_sec=duration_sec,
        root_hz=root_hz,
        pulse_bpm=pulse_bpm,
        mood=mood,
    )
    for t in hit_times:
        add_sub_impact(stereo, t)
    for t in whoosh_times:
        add_whoosh(stereo, t)
    for t in chime_times:
        add_chime(stereo, t)

    peak = float(np.max(np.abs(stereo))) or 1.0
    if peak > 0.89:
        stereo = stereo * (0.89 / peak)

    out_wav.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(out_wav), stereo, SR, subtype="PCM_16")
    return out_wav


def mix_audio_tracks(
    out_audio: Path,
    music_path: Path,
    voice_path: Path | None = None,
    duration_sec: float | None = None,
    music_volume: float = 0.22,
) -> Path:
    """Mix background music with optional voiceover using FFmpeg sidechain ducking."""
    out_audio.parent.mkdir(parents=True, exist_ok=True)
    if voice_path is None:
        cmd = ["ffmpeg", "-y", "-i", str(music_path)]
        if duration_sec is not None:
            cmd += ["-t", f"{duration_sec:.3f}"]
        cmd += ["-af", "loudnorm=I=-14:TP=-1.5:LRA=9", "-ar", str(SR), "-ac", "2", "-c:a", "aac", "-b:a", "192k", str(out_audio)]
        subprocess.run(cmd, check=True, capture_output=True, text=True)
        return out_audio

    filter_complex = (
        f"[0:a]aresample={SR},volume={music_volume}[bgm];"
        f"[1:a]aresample={SR},asplit=2[vox_sc][vox_mix];"
        "[bgm][vox_sc]sidechaincompress=threshold=0.025:ratio=6:attack=30:release=320[ducked];"
        "[vox_mix][ducked]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=9[outa]"
    )
    cmd = ["ffmpeg", "-y", "-i", str(music_path), "-i", str(voice_path), "-filter_complex", filter_complex, "-map", "[outa]"]
    if duration_sec is not None:
        cmd += ["-t", f"{duration_sec:.3f}"]
    cmd += ["-ar", str(SR), "-ac", "2", "-c:a", "aac", "-b:a", "192k", str(out_audio)]
    subprocess.run(cmd, check=True, capture_output=True, text=True)
    return out_audio
