#!/usr/bin/env python3
"""
Programmatic multi-scene SVG frame renderer & multi-track stereo WAV music/SFX synthesizer
for INFINITE REELS categorized video channels.
Uses Python 3 stdlib only (math, struct, wave, random, json, os, sys, html).
"""

import html
import json
import math
import os
import random
import struct
import sys
import wave


def esc(text: str) -> str:
    return html.escape(str(text), quote=True)


def clamp(v: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return max(lo, min(hi, v))


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * clamp(t)


def ease_out(t: float) -> float:
    t = clamp(t)
    return 1.0 - (1.0 - t) ** 3


# ==============================================================================
# 1. MULTI-TRACK STEREO MUSIC & SFX SYNTHESIZER
# ==============================================================================

SAMPLE_RATE = 44100


def note_freq(midi: int) -> float:
    return 440.0 * (2.0 ** ((midi - 69) / 12.0))


PRESET_CONFIGS = {
    "study-lofi": {
        "chords": [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65]],
        "melody": [76, 74, 72, 71, 72, 74, 76, 79, 76, 74, 72, 69, 71, 72, 74, 72],
        "bass": [48, 45, 41, 43],
        "wave": "sine_warm",
        "drum": "boom_bap",
        "gain": 0.42,
    },
    "cartoon-arcade": {
        "chords": [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67]],
        "melody": [72, 76, 79, 84, 79, 76, 74, 77, 79, 83, 84, 79, 76, 74, 72, 79],
        "bass": [48, 53, 55, 48],
        "wave": "bounce_lead",
        "drum": "upbeat",
        "gain": 0.45,
    },
    "synthwave-song": {
        "chords": [[57, 60, 64, 69], [53, 57, 60, 65], [60, 64, 67, 72], [55, 59, 62, 67]],
        "melody": [69, 72, 76, 81, 79, 76, 72, 74, 76, 79, 84, 83, 79, 76, 74, 72],
        "bass": [45, 41, 48, 43],
        "wave": "saw_synth",
        "drum": "four_on_floor",
        "gain": 0.72,
    },
    "chillhop-song": {
        "chords": [[62, 65, 69, 72], [55, 59, 62, 65], [60, 64, 67, 71], [57, 60, 64, 67]],
        "melody": [74, 77, 81, 79, 77, 74, 72, 74, 76, 79, 77, 74, 72, 69, 72, 74],
        "bass": [50, 43, 48, 45],
        "wave": "sine_warm",
        "drum": "boom_bap",
        "gain": 0.68,
    },
    "indie-pop-song": {
        "chords": [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]],
        "melody": [76, 79, 84, 83, 79, 76, 79, 74, 72, 76, 79, 77, 76, 74, 72, 76],
        "bass": [48, 43, 45, 41],
        "wave": "pluck_pop",
        "drum": "four_on_floor",
        "gain": 0.72,
    },
    "chiptune-song": {
        "chords": [[64, 67, 71], [60, 64, 67], [62, 66, 69], [59, 62, 66]],
        "melody": [76, 79, 83, 88, 86, 83, 79, 83, 81, 79, 76, 74, 76, 79, 83, 88],
        "bass": [52, 48, 50, 47],
        "wave": "square_8bit",
        "drum": "upbeat",
        "gain": 0.68,
    },
    "ambient-ocean": {
        "chords": [[57, 60, 64, 69], [53, 57, 60, 64], [55, 59, 62, 67], [52, 55, 59, 64]],
        "melody": [76, 79, 81, 76, 74, 72, 76, 79, 81, 84, 79, 76, 74, 71, 72, 76],
        "bass": [45, 41, 43, 40],
        "wave": "bell_pad",
        "drum": "soft_pulse",
        "gain": 0.55,
    },
    "edm-drop": {
        "chords": [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]],
        "melody": [81, 81, 84, 81, 79, 76, 79, 81, 84, 84, 88, 84, 83, 79, 76, 79],
        "bass": [45, 41, 48, 43],
        "wave": "saw_synth",
        "drum": "four_on_floor",
        "gain": 0.76,
    },
    "tech-pulse": {
        "chords": [[62, 65, 69], [60, 64, 67], [58, 62, 65], [60, 64, 67]],
        "melody": [74, 77, 81, 74, 72, 76, 79, 72, 70, 74, 77, 70, 72, 76, 79, 81],
        "bass": [50, 48, 46, 48],
        "wave": "pluck_pop",
        "drum": "four_on_floor",
        "gain": 0.45,
    },
    "acoustic-kitchen": {
        "chords": [[60, 64, 67, 71], [57, 60, 64, 69], [53, 57, 60, 64], [55, 59, 62, 67]],
        "melody": [72, 76, 79, 76, 74, 72, 69, 72, 76, 77, 79, 77, 76, 74, 72, 71],
        "bass": [48, 45, 41, 43],
        "wave": "pluck_pop",
        "drum": "boom_bap",
        "gain": 0.48,
    },
}


def synthesize_audio_wav(out_wav: str, preset_name: str, bpm: int, duration_sec: float, visual_mode: str) -> None:
    cfg = PRESET_CONFIGS.get(preset_name, PRESET_CONFIGS["study-lofi"])
    total_samples = int(SAMPLE_RATE * duration_sec)
    buf_l = [0.0] * total_samples
    buf_r = [0.0] * total_samples

    beat_sec = 60.0 / max(60, bpm)
    step_sec = beat_sec / 2.0  # eighth notes
    rng = random.Random(42 + sum(ord(c) for c in preset_name))

    def add_sample(idx: int, l_val: float, r_val: float) -> None:
        if 0 <= idx < total_samples:
            buf_l[idx] += l_val
            buf_r[idx] += r_val

    # 1) Pad / Chord progression across 4 bars (each chord = duration/4)
    chords = cfg["chords"]
    chord_dur = duration_sec / len(chords)
    for c_idx, chord in enumerate(chords):
        start_s = int(c_idx * chord_dur * SAMPLE_RATE)
        end_s = min(total_samples, int((c_idx + 1) * chord_dur * SAMPLE_RATE))
        fade_len = int(0.08 * SAMPLE_RATE)
        for n_idx, midi in enumerate(chord):
            f = note_freq(midi)
            pan = -0.35 if n_idx % 2 == 0 else 0.35
            gain_l = 0.08 * (1.0 - max(0.0, pan))
            gain_r = 0.08 * (1.0 + min(0.0, pan) + (pan if pan > 0 else 0.0))
            phase_inc = 2.0 * math.pi * f / SAMPLE_RATE
            phase = 0.0
            for i in range(start_s, end_s):
                rel = i - start_s
                rem = end_s - i
                env = min(1.0, rel / max(1, fade_len)) * min(1.0, rem / max(1, fade_len))
                sig = math.sin(phase) + 0.32 * math.sin(phase * 2.0) + 0.14 * math.sin(phase * 3.0)
                if cfg["wave"] == "saw_synth":
                    sig = 0.6 * ((phase % (2 * math.pi)) / math.pi - 1.0) + 0.4 * math.sin(phase)
                buf_l[i] += sig * env * gain_l
                buf_r[i] += sig * env * gain_r
                phase += phase_inc

    # 2) Driving Bassline (eighth/quarter bounce)
    bass_notes = cfg["bass"]
    num_beats = int(duration_sec / beat_sec) + 1
    for b in range(num_beats):
        t0 = b * beat_sec
        midi = bass_notes[(b // 4) % len(bass_notes)]
        f = note_freq(midi)
        s0 = int(t0 * SAMPLE_RATE)
        len_s = int(min(beat_sec * 0.85, duration_sec - t0) * SAMPLE_RATE)
        for i in range(max(0, len_s)):
            t = i / SAMPLE_RATE
            env = math.exp(-t * 4.5) * min(1.0, i / 120.0)
            sig = math.sin(2.0 * math.pi * f * t) + 0.35 * math.sin(4.0 * math.pi * f * t)
            add_sample(s0 + i, sig * env * 0.22, sig * env * 0.22)

    # 3) Lead / Arpeggio Melody
    melody = cfg["melody"]
    num_steps = int(duration_sec / step_sec)
    wave_type = cfg["wave"]
    for st in range(num_steps):
        t0 = st * step_sec
        midi = melody[st % len(melody)]
        f = note_freq(midi)
        s0 = int(t0 * SAMPLE_RATE)
        dur = step_sec * 0.92
        len_s = int(min(dur, duration_sec - t0) * SAMPLE_RATE)
        pan = math.sin(st * 0.7) * 0.28
        for i in range(max(0, len_s)):
            t = i / SAMPLE_RATE
            atk = min(1.0, i / 150.0)
            dec = math.exp(-t * (6.0 if wave_type in ("pluck_pop", "bell_pad") else 3.2))
            env = atk * dec
            ph = 2.0 * math.pi * f * t
            if wave_type == "square_8bit":
                sig = 0.55 if math.sin(ph) >= 0 else -0.55
            elif wave_type == "saw_synth":
                sig = 0.5 * ((ph % (2 * math.pi)) / math.pi - 1.0) + 0.3 * math.sin(ph * 2.0)
            elif wave_type == "bell_pad":
                sig = math.sin(ph) + 0.4 * math.sin(ph * 2.0) * math.exp(-t * 8.0)
            elif wave_type == "bounce_lead":
                glide = f * (1.0 + 0.08 * math.exp(-t * 25.0))
                sig = math.sin(2.0 * math.pi * glide * t) + 0.3 * math.sin(4.0 * math.pi * glide * t)
            else:
                sig = math.sin(ph) + 0.25 * math.sin(ph * 2.0)
            amp = 0.16 * env
            add_sample(s0 + i, sig * amp * (1.0 - pan * 0.5), sig * amp * (1.0 + pan * 0.5))

    # 4) Drum Kit (Kick + Snare + Closed Hi-Hat)
    drum_mode = cfg["drum"]
    for st in range(num_steps):
        t0 = st * step_sec
        s0 = int(t0 * SAMPLE_RATE)
        is_kick = (st % 2 == 0) if drum_mode == "four_on_floor" else (st % 4 == 0 or st % 8 == 3)
        is_snare = (st % 4 == 2) if drum_mode != "soft_pulse" else False
        is_hat = True if drum_mode in ("four_on_floor", "upbeat", "boom_bap") else (st % 2 == 1)

        if is_kick:
            k_len = int(0.18 * SAMPLE_RATE)
            ph = 0.0
            for i in range(k_len):
                t = i / SAMPLE_RATE
                freq = 145.0 * math.exp(-t * 28.0) + 46.0
                ph += 2.0 * math.pi * freq / SAMPLE_RATE
                env = math.exp(-t * 14.0) * min(1.0, i / 40.0)
                val = math.sin(ph) * env * 0.34
                add_sample(s0 + i, val, val)

        if is_snare:
            sn_len = int(0.14 * SAMPLE_RATE)
            for i in range(sn_len):
                t = i / SAMPLE_RATE
                noise = rng.uniform(-1.0, 1.0)
                tone = math.sin(2.0 * math.pi * 190.0 * t) * math.exp(-t * 24.0)
                env = math.exp(-t * 22.0)
                val = (noise * 0.6 + tone * 0.4) * env * 0.20
                add_sample(s0 + i, val, val)

        if is_hat:
            h_len = int(0.045 * SAMPLE_RATE)
            prev_n = 0.0
            for i in range(h_len):
                t = i / SAMPLE_RATE
                n = rng.uniform(-1.0, 1.0)
                hp = n - prev_n * 0.85
                prev_n = n
                env = math.exp(-t * 65.0)
                val = hp * env * 0.06
                add_sample(s0 + i, val * 0.9, val * 1.1)

    # 5) Category-specific Cartoon / Sci-Fi / Cooking SFX cues at scene transitions (t=0.3s, 4.0s, 8.2s)
    sfx_times = [0.35, 4.05, 8.2]
    if visual_mode.startswith("cartoon-"):
        for idx_s, ts in enumerate(sfx_times):
            s0 = int(ts * SAMPLE_RATE)
            s_len = int(0.32 * SAMPLE_RATE)
            ph = 0.0
            for i in range(s_len):
                t = i / SAMPLE_RATE
                if idx_s % 2 == 0:
                    # Cartoon BOING upward spring
                    freq = 280.0 + 520.0 * (t / 0.32) + 80.0 * math.sin(t * 45.0)
                else:
                    # Cartoon WHOOSH / Sparkle chirp
                    freq = 920.0 - 540.0 * (t / 0.32)
                ph += 2.0 * math.pi * freq / SAMPLE_RATE
                env = math.sin(math.pi * (t / 0.32)) * 0.22
                add_sample(s0 + i, math.sin(ph) * env, math.sin(ph) * env)
    elif visual_mode.startswith("study-") or visual_mode.startswith("tech-"):
        for ts in sfx_times:
            s0 = int(ts * SAMPLE_RATE)
            s_len = int(0.25 * SAMPLE_RATE)
            for i in range(s_len):
                t = i / SAMPLE_RATE
                # Crisp chime cue on new diagram step
                sig = math.sin(2 * math.pi * 880 * t) + 0.5 * math.sin(2 * math.pi * 1320 * t)
                env = math.exp(-t * 14.0) * 0.14
                add_sample(s0 + i, sig * env, sig * env)

    # Master normalize + soft clip + fade in/out
    master_gain = cfg["gain"]
    fade_samples = int(0.15 * SAMPLE_RATE)
    pcm = bytearray(total_samples * 4)
    for i in range(total_samples):
        fade = 1.0
        if i < fade_samples:
            fade = i / max(1, fade_samples)
        elif i > total_samples - fade_samples:
            fade = (total_samples - i) / max(1, fade_samples)
        l = math.tanh(buf_l[i] * master_gain * fade)
        r = math.tanh(buf_r[i] * master_gain * fade)
        li = int(max(-32767, min(32767, l * 32767)))
        ri = int(max(-32767, min(32767, r * 32767)))
        struct.pack_into("<hh", pcm, i * 4, li, ri)

    with wave.open(out_wav, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(pcm)


# ==============================================================================
# 2. MULTI-SCENE ANIMATED VECTOR ARTWORK RENDERER (360x640 virtual canvas)
# ==============================================================================

def render_scene_graphics(mode: str, scene_idx: int, scene_t: float, global_t: float, bpm: int, accent: str, highlight: str) -> str:
    """
    Returns rich SVG elements inside a 360x640 viewport for the given visual mode,
    scene index (0, 1, 2), and normalized local scene time (0..1).
    """
    beat_phase = (global_t * (bpm / 60.0)) % 1.0
    pulse = 1.0 + 0.08 * math.sin(beat_phase * 2.0 * math.pi)
    bob = math.sin(global_t * 4.2) * 8.0

    # --- STUDY & SCIENCE ---
    if mode == "study-earth-layers":
        if scene_idx == 0:
            rot = global_t * 35
            return f"""
              <circle cx="180" cy="310" r="118" fill="#0ea5e9" stroke="#38bdf8" stroke-width="4"/>
              <path d="M110,260 Q145,235 170,275 T210,320 Q165,360 120,335 Z" fill="#22c55e" opacity="0.9"/>
              <path d="M210,245 Q255,250 265,295 Q240,320 220,290 Z" fill="#22c55e" opacity="0.88"/>
              <ellipse cx="180" cy="310" rx="132" ry="38" fill="none" stroke="#7dd3fc" stroke-width="2" stroke-dasharray="6 6" transform="rotate({rot % 360:.1f} 180 310)" opacity="0.65"/>
              <text x="180" y="470" text-anchor="middle" fill="#e0f2fe" font-size="16" font-weight="bold">PLANET EARTH · R = 6,371 KM</text>
            """
        if scene_idx == 1:
            cut_open = ease_out(scene_t) * 18
            return f"""
              <circle cx="180" cy="310" r="120" fill="#1e293b" stroke="#64748b" stroke-width="5"/>
              <circle cx="180" cy="310" r="108" fill="#ea580c"/>
              <circle cx="180" cy="310" r="68" fill="#f59e0b"/>
              <circle cx="180" cy="310" r="{34 + math.sin(global_t*6)*3:.1f}" fill="#fef08a"/>
              <path d="M180,310 L180,188 A122,122 0 0,1 285,372 Z" fill="#0b132b" opacity="0.82"/>
              <line x1="180" y1="310" x2="{265 + cut_open:.1f}" y2="235" stroke="#ffffff" stroke-width="2" stroke-dasharray="4 4"/>
              <text x="278" y="226" fill="#94a3b8" font-size="13" font-weight="bold">CRUST</text>
              <line x1="220" y1="280" x2="275" y2="270" stroke="#fb923c" stroke-width="2"/>
              <text x="280" y="274" fill="#fb923c" font-size="13" font-weight="bold">MANTLE</text>
              <line x1="195" y1="315" x2="272" y2="338" stroke="#fde047" stroke-width="2"/>
              <text x="276" y="342" fill="#fde047" font-size="13" font-weight="bold">CORE</text>
            """
        wave_shift = (global_t * 90) % 120
        return f"""
          <ellipse cx="180" cy="310" rx="158" ry="120" fill="none" stroke="#38bdf8" stroke-width="3" opacity="0.75"/>
          <ellipse cx="180" cy="310" rx="135" ry="92" fill="none" stroke="#818cf8" stroke-width="2.5" opacity="0.8"/>
          <circle cx="180" cy="310" r="56" fill="#0ea5e9"/>
          <circle cx="180" cy="310" r="24" fill="#fde047"/>
          <circle cx="{20 + wave_shift:.1f}" cy="240" r="6" fill="#facc15"/>
          <circle cx="{40 + wave_shift:.1f}" cy="370" r="5" fill="#fb923c"/>
          <text x="180" y="472" text-anchor="middle" fill="#7dd3fc" font-size="15" font-weight="bold">MAGNETIC SHIELD DEFLECTS SOLAR WIND</text>
        """

    if mode == "study-gravity-orbit":
        angle = global_t * 1.9
        mx = 180 + math.cos(angle) * 112
        my = 310 + math.sin(angle) * 112
        gx = 180 + math.cos(angle) * 62
        gy = 310 + math.sin(angle) * 62
        tx = mx - math.sin(angle) * 54
        ty = my + math.cos(angle) * 54
        return f"""
          <circle cx="180" cy="310" r="112" fill="none" stroke="#475569" stroke-width="2" stroke-dasharray="6 6"/>
          <circle cx="180" cy="310" r="46" fill="#0ea5e9" stroke="#38bdf8" stroke-width="3"/>
          <path d="M155,295 Q180,280 202,310 Q175,335 155,315 Z" fill="#22c55e"/>
          <line x1="{mx:.1f}" y1="{my:.1f}" x2="{gx:.1f}" y2="{gy:.1f}" stroke="#f43f5e" stroke-width="4" stroke-linecap="round"/>
          <line x1="{mx:.1f}" y1="{my:.1f}" x2="{tx:.1f}" y2="{ty:.1f}" stroke="#facc15" stroke-width="4" stroke-linecap="round"/>
          <circle cx="{mx:.1f}" cy="{my:.1f}" r="18" fill="#e2e8f0" stroke="#94a3b8" stroke-width="2"/>
          <text x="180" y="465" text-anchor="middle" fill="#facc15" font-size="14" font-weight="bold">SIDEWAYS SPEED + GRAVITY = ORBIT</text>
        """

    if mode == "study-solar-panel":
        e_shift = (global_t * 140) % 180
        return f"""
          <circle cx="72" cy="185" r="{34 * pulse:.1f}" fill="#fbbf24"/>
          <line x1="95" y1="215" x2="175" y2="295" stroke="#fde047" stroke-width="4" stroke-dasharray="10 8"/>
          <line x1="115" y1="200" x2="215" y2="295" stroke="#fde047" stroke-width="4" stroke-dasharray="10 8"/>
          <polygon points="80,350 280,295 305,345 105,400" fill="#1e3a8a" stroke="#38bdf8" stroke-width="3"/>
          <line x1="140" y1="333" x2="165" y2="383" stroke="#60a5fa" stroke-width="2"/>
          <line x1="210" y1="314" x2="235" y2="364" stroke="#60a5fa" stroke-width="2"/>
          <path d="M205,375 L205,435 L290,435 L290,395" fill="none" stroke="#22d3ee" stroke-width="4"/>
          <circle cx="{205 + min(85, e_shift * 0.5):.1f}" cy="435" r="7" fill="#34d399"/>
          <rect x="268" y="355" width="44" height="44" rx="6" fill="#0f172a" stroke="#facc15" stroke-width="3"/>
          <text x="290" y="384" text-anchor="middle" fill="#facc15" font-size="22" font-weight="bold">⚡</text>
        """

    if mode == "study-water-cycle":
        rise = (global_t * 60) % 70
        drop_y = (global_t * 130) % 95
        return f"""
          <circle cx="290" cy="185" r="30" fill="#fbbf24"/>
          <rect x="25" y="405" width="165" height="55" rx="12" fill="#0284c7"/>
          <polygon points="205,460 275,305 340,460" fill="#334155"/>
          <polygon points="258,342 275,305 292,342" fill="#e2e8f0"/>
          <path d="M70,{395 - rise:.1f} Q82,{380 - rise:.1f} 70,{365 - rise:.1f}" fill="none" stroke="#7dd3fc" stroke-width="4" stroke-linecap="round"/>
          <path d="M125,{395 - rise:.1f} Q137,{380 - rise:.1f} 125,{365 - rise:.1f}" fill="none" stroke="#7dd3fc" stroke-width="4" stroke-linecap="round"/>
          <g transform="translate({40 + scene_idx * 35}, 0)">
            <circle cx="145" cy="230" r="32" fill="#cbd5e1"/>
            <circle cx="180" cy="222" r="36" fill="#e2e8f0"/>
            <circle cx="215" cy="232" r="30" fill="#cbd5e1"/>
          </g>
          <line x1="230" y1="{270 + drop_y:.1f}" x2="224" y2="{288 + drop_y:.1f}" stroke="#38bdf8" stroke-width="4" stroke-linecap="round"/>
          <line x1="265" y1="{260 + ((drop_y + 35) % 95):.1f}" x2="259" y2="{278 + ((drop_y + 35) % 95):.1f}" stroke="#38bdf8" stroke-width="4" stroke-linecap="round"/>
        """

    if mode in ("study-tectonic-plates", "study-photosynthesis"):
        if mode == "study-tectonic-plates":
            push = scene_idx * 10 + math.sin(global_t * 5) * 4
            return f"""
              <rect x="25" y="345" width="310" height="90" rx="12" fill="#dc2626"/>
              <rect x="{30 + push:.1f}" y="285" width="142" height="65" rx="8" fill="#64748b" stroke="#cbd5e1" stroke-width="3"/>
              <rect x="{188 - push:.1f}" y="275" width="142" height="75" rx="8" fill="#475569" stroke="#cbd5e1" stroke-width="3"/>
              <polygon points="155,285 180,{238 - scene_idx*12} 205,285" fill="#94a3b8"/>
              <circle cx="180" cy="285" r="{18 + (global_t*60)%45:.1f}" fill="none" stroke="#facc15" stroke-width="3" opacity="0.65"/>
            """
        # Photosynthesis
        b_y = (global_t * 80) % 70
        return f"""
          <circle cx="72" cy="182" r="{28 * pulse:.1f}" fill="#fde047"/>
          <path d="M90,395 C90,260 220,210 285,220 C285,340 190,415 90,395 Z" fill="#16a34a" stroke="#4ade80" stroke-width="4"/>
          <line x1="90" y1="395" x2="255" y2="245" stroke="#bbf7d0" stroke-width="4"/>
          <circle cx="240" cy="{250 - b_y:.1f}" r="9" fill="#38bdf8" opacity="0.85"/>
          <circle cx="268" cy="{275 - b_y:.1f}" r="7" fill="#38bdf8" opacity="0.85"/>
          <text x="252" y="198" fill="#7dd3fc" font-size="14" font-weight="bold">O₂ OUT</text>
          <text x="84" y="260" fill="#fde047" font-size="13" font-weight="bold">SUN + CO₂</text>
        """

    # --- ENTERTAINMENT & CARTOONS ---
    if mode == "cartoon-astro-cat":
        if scene_idx == 0:
            y = 355 - ease_out(scene_t) * 115 + bob * 0.4
            return f"""
              <ellipse cx="180" cy="{y + 78:.1f}" rx="18" ry="{28 + math.sin(global_t*20)*8:.1f}" fill="#facc15"/>
              <ellipse cx="180" cy="{y + 72:.1f}" rx="11" ry="20" fill="#f97316"/>
              <rect x="148" y="{y - 10:.1f}" width="64" height="82" rx="30" fill="#ef4444" stroke="#ffffff" stroke-width="3"/>
              <polygon points="148,{y+45:.1f} 124,{y+75:.1f} 148,{y+72:.1f}" fill="#fb923c"/>
              <polygon points="212,{y+45:.1f} 236,{y+75:.1f} 212,{y+72:.1f}" fill="#fb923c"/>
              <circle cx="180" cy="{y + 18:.1f}" r="26" fill="#0f172a" stroke="#93c5fd" stroke-width="3"/>
              <!-- Cartoon Cat Face -->
              <polygon points="164,{y+8:.1f} 170,{y-4:.1f} 176,{y+8:.1f}" fill="#fb923c"/>
              <polygon points="184,{y+8:.1f} 190,{y-4:.1f} 196,{y+8:.1f}" fill="#fb923c"/>
              <circle cx="180" cy="{y+20:.1f}" r="16" fill="#fb923c"/>
              <circle cx="174" cy="{y+17:.1f}" r="3.5" fill="#111"/>
              <circle cx="186" cy="{y+17:.1f}" r="3.5" fill="#111"/>
              <polygon points="177,{y+23:.1f} 183,{y+23:.1f} 180,{y+27:.1f}" fill="#f43f5e"/>
            """
        if scene_idx == 1:
            x_dodge = 180 + math.sin(global_t * 6.5) * 68
            m_y = 160 + ((scene_t * 280) % 280)
            return f"""
              <circle cx="95" cy="{m_y:.1f}" r="26" fill="#7e22ce" stroke="#c084fc" stroke-width="3"/>
              <circle cx="265" cy="{440 - m_y * 0.6:.1f}" r="22" fill="#6b21a8" stroke="#c084fc" stroke-width="3"/>
              <g transform="translate({x_dodge - 180:.1f}, 0)">
                <rect x="155" y="295" width="50" height="72" rx="24" fill="#ef4444" stroke="#fff" stroke-width="3"/>
                <circle cx="180" cy="322" r="18" fill="#fb923c"/>
                <circle cx="174" cy="320" r="3" fill="#000"/>
                <circle cx="186" cy="320" r="3" fill="#000"/>
              </g>
              <text x="180" y="205" text-anchor="middle" fill="#fde047" font-size="22" font-weight="bold">WHOOSH!!</text>
            """
        # Cheese Moon Landing
        return f"""
          <polygon points="55,415 305,415 265,305 95,305" fill="#facc15" stroke="#ca8a04" stroke-width="4"/>
          <circle cx="135" cy="365" r="14" fill="#eab308"/>
          <circle cx="220" cy="350" r="18" fill="#eab308"/>
          <circle cx="180" cy="388" r="11" fill="#eab308"/>
          <g transform="translate(0, {bob * 0.8:.1f})">
            <circle cx="180" cy="260" r="34" fill="#fb923c" stroke="#fff" stroke-width="3"/>
            <polygon points="152,240 162,210 174,235" fill="#fb923c"/>
            <polygon points="186,235 198,210 208,240" fill="#fb923c"/>
            <circle cx="169" cy="255" r="5" fill="#111"/>
            <circle cx="191" cy="255" r="5" fill="#111"/>
            <path d="M168,270 Q180,283 192,270" fill="none" stroke="#111" stroke-width="3" stroke-linecap="round"/>
          </g>
          <text x="180" y="195" text-anchor="middle" fill="#fef08a" font-size="22" font-weight="bold">MEOW! YUM!</text>
        """

    if mode.startswith("cartoon-"):
        # Expressive animated cartoon character scenes tailored by mode
        spin = (scene_t * 360) if scene_idx == 1 else 0
        jump_y = 325 - abs(math.sin(global_t * 5.2)) * 55
        char_color = accent
        eye_happy = scene_idx == 2
        return f"""
          <path d="M30,415 Q180,{375 if scene_idx==1 else 415} 330,415" fill="none" stroke="{highlight}" stroke-width="5"/>
          <g transform="translate(180, {jump_y:.1f}) rotate({spin:.1f})">
            <rect x="-38" y="-38" width="76" height="72" rx="26" fill="{char_color}" stroke="#ffffff" stroke-width="4"/>
            <circle cx="-14" cy="-8" r="7" fill="#ffffff"/>
            <circle cx="14" cy="-8" r="7" fill="#ffffff"/>
            <circle cx="-13" cy="-8" r="3.5" fill="#09090b"/>
            <circle cx="15" cy="-8" r="3.5" fill="#09090b"/>
            {('<path d="M-16,12 Q0,28 16,12" fill="none" stroke="#09090b" stroke-width="4" stroke-linecap="round"/>' if eye_happy else '<ellipse cx="0" cy="14" rx="9" ry="7" fill="#09090b"/>')}
            <line x1="-18" y1="-38" x2="-24" y2="-56" stroke="#ffffff" stroke-width="4" stroke-linecap="round"/>
            <circle cx="-25" cy="-58" r="6" fill="{highlight}"/>
          </g>
          <text x="180" y="205" text-anchor="middle" fill="{highlight}" font-size="24" font-weight="bold">
            {('READY!' if scene_idx==0 else ('BOING! FLIP!' if scene_idx==1 else 'VICTORY! ★'))}
          </text>
        """

    # --- MUSIC & SONGS ---
    if mode.startswith("music-"):
        rot = (global_t * 140) % 360
        bars = []
        for b in range(14):
            bx = 42 + b * 20
            bh = 26 + abs(math.sin(global_t * 6.5 + b * 0.65)) * (88 if scene_idx == 1 else 62)
            bars.append(
                f'<rect x="{bx}" y="{430 - bh:.1f}" width="12" height="{bh:.1f}" rx="6" fill="{accent if b%2==0 else highlight}"/>'
            )
        bars_svg = "".join(bars)
        return f"""
          <circle cx="180" cy="260" r="{84 * pulse:.1f}" fill="#09090b" stroke="{accent}" stroke-width="5"/>
          <circle cx="180" cy="260" r="64" fill="none" stroke="#334155" stroke-width="2"/>
          <circle cx="180" cy="260" r="44" fill="none" stroke="#475569" stroke-width="2"/>
          <circle cx="180" cy="260" r="26" fill="{highlight}"/>
          <circle cx="180" cy="260" r="7" fill="#09090b"/>
          <line x1="180" y1="260" x2="{180 + math.cos(math.radians(rot))*68:.1f}" y2="{260 + math.sin(math.radians(rot))*68:.1f}" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>
          {bars_svg}
        """

    # --- TECH & ENGINEERING ---
    if mode.startswith("tech-"):
        piston_y = 260 + math.sin(global_t * 9.0) * 38
        gear_rot = (global_t * 110) % 360
        spark = scene_idx == 1 and int(global_t * 8) % 2 == 0
        return f"""
          <rect x="115" y="195" width="130" height="175" rx="14" fill="#1e293b" stroke="{accent}" stroke-width="4"/>
          <rect x="130" y="{piston_y:.1f}" width="100" height="44" rx="8" fill="#94a3b8" stroke="#e2e8f0" stroke-width="2"/>
          <line x1="180" y1="{piston_y+44:.1f}" x2="180" y2="395" stroke="{highlight}" stroke-width="8" stroke-linecap="round"/>
          <circle cx="180" cy="405" r="28" fill="none" stroke="{accent}" stroke-width="5" stroke-dasharray="12 6" transform="rotate({gear_rot:.1f} 180 405)"/>
          {('<circle cx="180" cy="222" r="22" fill="#facc15" opacity="0.9"/>' if spark else '')}
        """

    # --- NATURE & EARTH ---
    if mode.startswith("nature-"):
        sway = math.sin(global_t * 3.5) * 14
        return f"""
          <circle cx="180" cy="{285 + bob*0.8:.1f}" r="{48 * pulse:.1f}" fill="{accent}" opacity="0.85"/>
          <ellipse cx="180" cy="{292 + bob*0.8:.1f}" rx="56" ry="28" fill="{highlight}" opacity="0.55"/>
          <path d="M150,{305 + bob*0.8:.1f} Q{135 + sway:.1f},365 155,425" fill="none" stroke="{accent}" stroke-width="5" stroke-linecap="round"/>
          <path d="M180,{305 + bob*0.8:.1f} Q{180 - sway:.1f},370 182,435" fill="none" stroke="{highlight}" stroke-width="5" stroke-linecap="round"/>
          <path d="M210,{305 + bob*0.8:.1f} Q{225 + sway:.1f},365 205,425" fill="none" stroke="{accent}" stroke-width="5" stroke-linecap="round"/>
        """

    # --- FOOD & CULTURE ---
    steam_y = (global_t * 55) % 45
    return f"""
      <path d="M90,340 Q180,430 270,340 Z" fill="#1e293b" stroke="{accent}" stroke-width="4"/>
      <ellipse cx="180" cy="340" rx="90" ry="20" fill="#ea580c"/>
      <ellipse cx="180" cy="340" rx="68" ry="12" fill="{highlight}"/>
      <path d="M140,{305 - steam_y:.1f} Q155,{285 - steam_y:.1f} 140,{265 - steam_y:.1f}" fill="none" stroke="#fde68a" stroke-width="4" stroke-linecap="round" opacity="0.75"/>
      <path d="M185,{300 - steam_y:.1f} Q200,{280 - steam_y:.1f} 185,{260 - steam_y:.1f}" fill="none" stroke="#fde68a" stroke-width="4" stroke-linecap="round" opacity="0.75"/>
      <path d="M225,{308 - steam_y:.1f} Q240,{288 - steam_y:.1f} 225,{268 - steam_y:.1f}" fill="none" stroke="#fde68a" stroke-width="4" stroke-linecap="round" opacity="0.75"/>
    """


def build_svg_frame(spec: dict, global_t: float, width: int, height: int) -> str:
    duration = float(spec.get("duration", 12.0))
    scene_len = duration / 3.0
    scene_idx = min(2, max(0, int(global_t / scene_len)))
    scene_t = clamp((global_t - scene_idx * scene_len) / scene_len)

    bg, accent, highlight = spec["palette"]
    category = spec["category"]
    topic = spec["topic"]
    subtitle = spec["subtitle"]
    scene_label = spec["scenes"][scene_idx]
    fact_label = spec["keyFacts"][scene_idx]
    bpm = int(spec["bpm"])
    mode = spec["visualMode"]

    # Animated star/particle field background
    dots = []
    for i in range(14):
        dx = ((i * 53 + 29) % 340) + 10
        dy = ((i * 89 + int(global_t * (18 + (i % 4) * 8))) % 600) + 20
        r = 1.8 + (i % 3) * 1.1
        dots.append(f'<circle cx="{dx}" cy="{dy}" r="{r:.1f}" fill="{highlight}" opacity="0.22"/>')
    dots_svg = "".join(dots)

    scene_body = render_scene_graphics(mode, scene_idx, scene_t, global_t, bpm, accent, highlight)
    progress_w = clamp(global_t / duration) * 304.0

    # Scene progress pill dots
    step_bars = []
    for s in range(3):
        fill = accent if s == scene_idx else ("#64748b" if s < scene_idx else "#1e293b")
        step_bars.append(f'<rect x="{28 + s*104}" y="38" width="96" height="5" rx="2.5" fill="{fill}"/>')

    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 360 640">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="{bg}"/>
      <stop offset="55%" stop-color="#09090b"/>
      <stop offset="100%" stop-color="#050507"/>
    </linearGradient>
    <radialGradient id="glowGrad" cx="50%" cy="48%" r="52%">
      <stop offset="0%" stop-color="{accent}" stop-opacity="0.26"/>
      <stop offset="100%" stop-color="{bg}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="360" height="640" fill="url(#bgGrad)"/>
  <rect width="360" height="640" fill="url(#glowGrad)"/>
  {dots_svg}
  {''.join(step_bars)}

  <text x="28" y="68" fill="{highlight}" font-family="sans-serif" font-size="12" font-weight="bold" letter-spacing="1">{esc(category.upper())}</text>
  <text x="28" y="96" fill="#ffffff" font-family="sans-serif" font-size="21" font-weight="bold">{esc(topic[:28])}</text>
  <text x="28" y="118" fill="#cbd5e1" font-family="sans-serif" font-size="12">{esc(subtitle[:44])}</text>

  <!-- Active Scene Badge -->
  <rect x="28" y="132" width="304" height="30" rx="10" fill="#ffffff" fill-opacity="0.08" stroke="{accent}" stroke-opacity="0.45"/>
  <text x="180" y="152" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="13" font-weight="bold">{esc(scene_label)}</text>

  <!-- Main Animated Stage -->
  {scene_body}

  <!-- Fact / Lyric Banner -->
  <rect x="28" y="492" width="304" height="44" rx="12" fill="{accent}" fill-opacity="0.16" stroke="{accent}" stroke-width="1.5"/>
  <text x="180" y="519" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="14" font-weight="bold">{esc(fact_label[:36])}</text>

  <!-- Mini Playback Progress Bar -->
  <rect x="28" y="550" width="304" height="4" rx="2" fill="#ffffff" fill-opacity="0.15"/>
  <rect x="28" y="550" width="{progress_w:.1f}" height="4" rx="2" fill="{highlight}"/>
</svg>"""


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit(1)
    cmd = sys.argv[1]
    spec = json.loads(sys.stdin.read())

    if cmd == "audio":
        out_wav = sys.argv[2]
        synthesize_audio_wav(
            out_wav,
            spec["musicPreset"],
            int(spec["bpm"]),
            float(spec.get("duration", 12.0)),
            spec["visualMode"],
        )
    elif cmd == "frames":
        out_dir = sys.argv[2]
        width = int(sys.argv[3])
        height = int(sys.argv[4])
        fps = int(sys.argv[5])
        duration = float(spec.get("duration", 12.0))
        total_frames = int(round(duration * fps))
        os.makedirs(out_dir, exist_ok=True)
        for i in range(total_frames):
            t = i / fps
            svg = build_svg_frame(spec, t, width, height)
            with open(os.path.join(out_dir, f"f_{i:04d}.svg"), "w", encoding="utf-8") as fh:
                fh.write(svg)
    elif cmd == "poster":
        svg = build_svg_frame(spec, 4.8, 360, 640)
        sys.stdout.write(svg)


if __name__ == "__main__":
    main()
