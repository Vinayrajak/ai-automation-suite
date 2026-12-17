import React from 'react';
import {
  AbsoluteFill,
  OffthreadVideo,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

export interface CaptionWord {
  text: string;
  start: number;
  end: number;
  highlight?: boolean;
  italic?: boolean;
}

export interface CaptionChunk {
  start: number;
  end: number;
  words: CaptionWord[];
}

export interface CatrinReelProps {
  videoFile?: string;
  captionChunks?: CaptionChunk[];
  width?: number;
  height?: number;
  fps?: number;
  durationInFrames?: number;
}

const TRANSITION_TIMES = [6.8, 23.6, 36.6, 55.5];

const RibbedGlassTransition: React.FC<{ timeSec: number; fps: number }> = ({ timeSec, fps }) => {
  const frame = useCurrentFrame();
  const center = timeSec * fps;
  const dist = Math.abs(frame - center);
  const halfWin = 8;
  if (dist > halfWin) return null;

  const intensity = interpolate(dist, [0, halfWin], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const sweepX = interpolate(frame - (center - halfWin), [0, halfWin * 2], [-30, 130]);

  return (
    <AbsoluteFill style={{ pointerEvents: 'none', opacity: intensity }}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
        }}
      >
        {Array.from({ length: 18 }, (_, i) => (
          <div
            key={i}
            style={{
              flex: 1,
              height: '100%',
              backdropFilter: `blur(${8 * intensity}px) brightness(${1 + 0.18 * intensity})`,
              WebkitBackdropFilter: `blur(${8 * intensity}px) brightness(${1 + 0.18 * intensity})`,
              borderRight: '1px solid rgba(255,255,255,0.14)',
              background:
                i % 2 === 0
                  ? 'rgba(255,255,255,0.04)'
                  : 'rgba(10,14,22,0.10)',
            }}
          />
        ))}
      </div>
      <div
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: `${sweepX}%`,
          width: '28%',
          background:
            'linear-gradient(90deg, transparent, rgba(215, 233, 12, 0.22), rgba(255,255,255,0.28), transparent)',
          transform: 'skewX(-12deg)',
        }}
      />
    </AbsoluteFill>
  );
};

const RecViewfinderOverlay: React.FC<{ active: boolean; label: string }> = ({ active, label }) => {
  const frame = useCurrentFrame();
  if (!active) return null;
  const blink = Math.floor(frame / 15) % 2 === 0 ? 1 : 0.35;

  const cornerStyle = (top?: number, bottom?: number, left?: number, right?: number): React.CSSProperties => ({
    position: 'absolute',
    top,
    bottom,
    left,
    right,
    width: 44,
    height: 44,
    borderColor: 'rgba(255, 255, 255, 0.72)',
    borderStyle: 'solid',
    borderWidth: 0,
    ...(top !== undefined ? { borderTopWidth: 3 } : {}),
    ...(bottom !== undefined ? { borderBottomWidth: 3 } : {}),
    ...(left !== undefined ? { borderLeftWidth: 3 } : {}),
    ...(right !== undefined ? { borderRightWidth: 3 } : {}),
  });

  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div style={cornerStyle(72, undefined, 48, undefined)} />
      <div style={cornerStyle(72, undefined, undefined, 48)} />
      <div style={cornerStyle(undefined, 110, 48, undefined)} />
      <div style={cornerStyle(undefined, 110, undefined, 48)} />

      <div
        style={{
          position: 'absolute',
          top: 84,
          left: 74,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '6px 14px',
          borderRadius: 999,
          background: 'rgba(10, 12, 18, 0.56)',
          backdropFilter: 'blur(8px)',
        }}
      >
        <div
          style={{
            width: 11,
            height: 11,
            borderRadius: '50%',
            backgroundColor: '#EF4444',
            boxShadow: '0 0 12px #EF4444',
            opacity: blink,
          }}
        />
        <span
          style={{
            color: '#F8FAFC',
            fontFamily: 'Segoe UI, Inter, sans-serif',
            fontSize: 18,
            fontWeight: 700,
            letterSpacing: '0.16em',
          }}
        >
          REC • {label}
        </span>
      </div>
    </AbsoluteFill>
  );
};

const GlassCard: React.FC<{
  startSec: number;
  endSec: number;
  top: number;
  align?: 'center' | 'left' | 'right';
  tint?: 'dark' | 'alert' | 'lime';
  children: React.ReactNode;
}> = ({ startSec, endSec, top, align = 'center', tint = 'dark', children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  if (t < startSec || t > endSec) return null;

  const enter = spring({
    frame: frame - Math.round(startSec * fps),
    fps,
    config: { damping: 16, stiffness: 150, mass: 0.7 },
  });
  const exit = interpolate(t, [endSec - 0.25, endSec], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const borderColor =
    tint === 'alert'
      ? 'rgba(239, 68, 68, 0.55)'
      : tint === 'lime'
      ? 'rgba(215, 233, 12, 0.65)'
      : 'rgba(255, 255, 255, 0.22)';
  const bg =
    tint === 'alert'
      ? 'rgba(34, 10, 14, 0.72)'
      : 'rgba(12, 15, 22, 0.72)';

  const posStyle: React.CSSProperties =
    align === 'center'
      ? { left: '50%', transform: `translate(-50%, ${interpolate(enter, [0, 1], [24, 0])}px)` }
      : align === 'left'
      ? { left: 56, transform: `translateX(${interpolate(enter, [0, 1], [-36, 0])}px)` }
      : { right: 56, transform: `translateX(${interpolate(enter, [0, 1], [36, 0])}px)` };

  return (
    <div
      style={{
        position: 'absolute',
        top,
        ...posStyle,
        opacity: enter * exit,
        padding: '16px 26px',
        borderRadius: 20,
        background: bg,
        border: `1.5px solid ${borderColor}`,
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
        boxShadow:
          tint === 'alert'
            ? '0 16px 40px rgba(220, 38, 38, 0.22)'
            : '0 16px 44px rgba(0, 0, 0, 0.45)',
        pointerEvents: 'none',
      }}
    >
      {children}
    </div>
  );
};

export const CatrinEditorialReel: React.FC<CatrinReelProps> = ({
  videoFile = 'ref-match-edit/catrin_graded.mp4',
  captionChunks = [],
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;

  // Smooth dynamic camera zoom/punch-ins synced to narrative beats
  let zoom = 1.02;
  if (t < 3.2) {
    zoom = interpolate(t, [0, 3.2], [1.0, 1.08], { extrapolateRight: 'clamp' });
  } else if (t < 6.8) {
    zoom = interpolate(t, [3.2, 3.6, 6.8], [1.08, 1.13, 1.05], { extrapolateRight: 'clamp' });
  } else if (t < 14.4) {
    zoom = interpolate(t, [6.8, 14.4], [1.03, 1.11], { extrapolateRight: 'clamp' });
  } else if (t < 23.6) {
    zoom = interpolate(t, [14.4, 18.0, 23.6], [1.02, 1.07, 1.03], { extrapolateRight: 'clamp' });
  } else if (t < 33.4) {
    zoom = interpolate(t, [23.6, 28.4, 33.4], [1.02, 1.09, 1.04], { extrapolateRight: 'clamp' });
  } else if (t < 44.4) {
    zoom = interpolate(t, [33.4, 44.4], [1.02, 1.07], { extrapolateRight: 'clamp' });
  } else if (t < 55.5) {
    zoom = interpolate(t, [44.4, 55.5], [1.03, 1.08], { extrapolateRight: 'clamp' });
  } else {
    zoom = interpolate(t, [55.5, 68.07], [1.02, 1.10], { extrapolateRight: 'clamp' });
  }

  // Active caption chunk
  const activeChunk = captionChunks.find((c) => t >= c.start && t <= c.end);

  // Luminous halo ring intensity during "skeptical -> it works" reveal (24.6s - 28.4s)
  const haloOpacity =
    t >= 24.6 && t <= 28.4
      ? interpolate(t, [24.6, 25.1, 27.9, 28.4], [0, 0.85, 0.85, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 0;

  return (
    <AbsoluteFill style={{ backgroundColor: '#05070C', overflow: 'hidden' }}>
      {/* Graded Video Layer with Dynamic Camera Motion */}
      <AbsoluteFill
        style={{
          transform: `scale(${zoom})`,
          transformOrigin: '50% 42%',
        }}
      >
        <OffthreadVideo
          src={staticFile(videoFile)}
          muted
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
          }}
        />
      </AbsoluteFill>

      {/* Subtle bottom legibility gradient */}
      <AbsoluteFill
        style={{
          background:
            'linear-gradient(to bottom, rgba(0,0,0,0.22) 0%, transparent 22%, transparent 64%, rgba(4,6,11,0.72) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* Ref-3 Luminous Halo Ring on "It works" beat */}
      {haloOpacity > 0 && (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '27%',
            width: 470,
            height: 470,
            transform: `translate(-50%, -50%) scale(${1 + 0.03 * Math.sin(frame * 0.2)})`,
            borderRadius: '50%',
            border: '3px solid rgba(215, 233, 12, 0.72)',
            boxShadow: '0 0 42px rgba(215, 233, 12, 0.45), inset 0 0 28px rgba(215, 233, 12, 0.25)',
            opacity: haloOpacity,
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Ref-3 Viewfinder REC Frame for Lifestyle B-Roll & Overnight Application Demo */}
      <RecViewfinderOverlay
        active={t >= 6.9 && t <= 14.1}
        label="DAILY GRIND"
      />
      <RecViewfinderOverlay
        active={t >= 36.8 && t <= 44.1}
        label="NIGHTLY ROUTINE"
      />

      {/* OPENING SCROLL-STOPPER HOOK (0.0s - 3.15s, Ref-3 + Ref-4 Editorial Style) */}
      {t < 3.15 && (() => {
        const hookIn = spring({
          frame,
          fps,
          config: { damping: 14, stiffness: 180, mass: 0.6 },
        });
        const hookOut = interpolate(t, [2.75, 3.15], [1, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        const barWidth = interpolate(t, [0.25, 0.85], [0, 100], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        return (
          <div
            style={{
              position: 'absolute',
              top: 135,
              left: 48,
              right: 48,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              opacity: hookIn * hookOut,
              transform: `translateY(${interpolate(hookIn, [0, 1], [-28, 0])}px) scale(${interpolate(hookIn, [0, 1], [0.92, 1])})`,
              pointerEvents: 'none',
            }}
          >
            <div
              style={{
                padding: '7px 18px',
                borderRadius: 999,
                backgroundColor: '#D7E90C',
                color: '#05070C',
                fontFamily: 'Segoe UI, Inter, sans-serif',
                fontSize: 18,
                fontWeight: 900,
                letterSpacing: '0.18em',
                marginBottom: 14,
                boxShadow: '0 8px 26px rgba(215, 233, 12, 0.42)',
              }}
            >
              THE POST-GYM SECRET
            </div>
            <div
              style={{
                padding: '16px 28px',
                borderRadius: 22,
                background: 'rgba(6, 9, 15, 0.72)',
                border: '1.5px solid rgba(255, 255, 255, 0.18)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                boxShadow: '0 18px 46px rgba(0,0,0,0.55)',
              }}
            >
              <div
                style={{
                  fontFamily: 'Segoe UI, Inter, sans-serif',
                  fontSize: 52,
                  fontWeight: 900,
                  lineHeight: 1.02,
                  letterSpacing: '-0.03em',
                  color: '#FFFFFF',
                }}
              >
                LOVE THE SWEAT.
              </div>
              <div
                style={{
                  position: 'relative',
                  display: 'inline-block',
                  marginTop: 4,
                  fontFamily: 'Georgia, Times New Roman, serif',
                  fontStyle: 'italic',
                  fontSize: 44,
                  fontWeight: 700,
                  color: '#D7E90C',
                }}
              >
                Hate the smell?
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    bottom: -2,
                    height: 4,
                    width: `${barWidth}%`,
                    backgroundColor: '#D7E90C',
                    borderRadius: 2,
                  }}
                />
              </div>
            </div>
          </div>
        );
      })()}

      {/* Hook Warning Card (Ref-3 Dark Crimson Glass Pill) */}
      <GlassCard startSec={3.4} endSec={6.7} top={210} align="center" tint="alert">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 26, color: '#F87171' }}>⚠</span>
          <span
            style={{
              fontFamily: 'Segoe UI, Inter, sans-serif',
              fontSize: 28,
              fontWeight: 700,
              color: '#F8FAFC',
              letterSpacing: '-0.01em',
            }}
          >
            Smelling like a sweaty workout?
          </span>
        </div>
      </GlassCard>

      {/* Mid-Roll Skepticism Pattern-Interrupt Hook (23.6s - 26.8s) */}
      <GlassCard startSec={23.6} endSec={26.8} top={145} align="center" tint="lime">
        <div style={{ textAlign: 'center' }}>
          <span
            style={{
              fontFamily: 'Segoe UI, Inter, sans-serif',
              fontSize: 28,
              fontWeight: 900,
              color: '#FFFFFF',
              letterSpacing: '-0.01em',
            }}
          >
            WAIT...{' '}
          </span>
          <span
            style={{
              fontFamily: 'Georgia, serif',
              fontStyle: 'italic',
              fontSize: 30,
              fontWeight: 700,
              color: '#D7E90C',
            }}
          >
            does it actually work?
          </span>
        </div>
      </GlassCard>

      {/* Curiosity Hook before Routine Reveal (31.8s - 33.8s) */}
      <GlassCard startSec={31.8} endSec={33.8} top={175} align="center" tint="dark">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontFamily: 'Segoe UI, sans-serif', fontSize: 26, fontWeight: 900, color: '#FFFFFF' }}>
            HERE&apos;S THE
          </span>
          <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: 28, fontWeight: 700, color: '#D7E90C' }}>
            overnight trick →
          </span>
        </div>
      </GlassCard>

      {/* Hero Stat Retention Hook (40.8s - 44.3s) */}
      <GlassCard startSec={40.8} endSec={44.3} top={210} align="right" tint="lime">
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontFamily: 'Segoe UI, sans-serif', fontSize: 36, fontWeight: 900, color: '#D7E90C', lineHeight: 1 }}>
            10 DAYS
          </div>
          <div style={{ fontFamily: 'Segoe UI, sans-serif', fontSize: 15, fontWeight: 800, letterSpacing: '0.14em', color: '#F8FAFC', marginTop: 4 }}>
            ZERO DAILY REAPPLY
          </div>
        </div>
      </GlassCard>

      {/* Problem vs Desire Card during Ski-Erg Cutaway (Ref-1 & Ref-3 style) */}
      <GlassCard startSec={18.3} endSec={23.3} top={220} align="center" tint="dark">
        <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
          <span style={{ fontFamily: 'Segoe UI, sans-serif', fontSize: 26, fontWeight: 700, color: '#D7E90C' }}>
            ✓ Sweat Naturally
          </span>
          <span style={{ color: 'rgba(255,255,255,0.28)', fontSize: 24 }}>|</span>
          <span style={{ fontFamily: 'Segoe UI, sans-serif', fontSize: 26, fontWeight: 700, color: '#F87171' }}>
            ✕ Zero Odor
          </span>
        </div>
      </GlassCard>

      {/* Product Reveal Spec Badge (Ref-4 Editorial Serif + Lime Accent) */}
      <GlassCard startSec={28.3} endSec={31.6} top={190} align="center" tint="lime">
        <div style={{ textAlign: 'center' }}>
          <div
            style={{
              fontFamily: 'Segoe UI, Inter, sans-serif',
              fontSize: 18,
              fontWeight: 800,
              letterSpacing: '0.22em',
              color: '#D7E90C',
              marginBottom: 4,
            }}
          >
            SKYNZ • HERBAL FORMULA
          </div>
          <div
            style={{
              fontFamily: 'Georgia, serif',
              fontStyle: 'italic',
              fontSize: 30,
              fontWeight: 700,
              color: '#F8FAFC',
            }}
          >
            Single-Sachet Deodorant Cream
          </div>
        </div>
      </GlassCard>

      {/* 3-Step Routine Glass Checklist during Bathroom Demo */}
      <GlassCard startSec={34.0} endSec={44.0} top={210} align="left" tint="dark">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontFamily: 'Segoe UI, sans-serif', fontSize: 16, fontWeight: 800, letterSpacing: '0.2em', color: '#D7E90C' }}>
            HOW IT WORKS
          </div>
          {[
            { num: '01', text: 'Apply before bed', activeAt: 33.7 },
            { num: '02', text: 'Morning shower', activeAt: 37.0 },
            { num: '03', text: 'Fresh up to 10 days', activeAt: 41.0 },
          ].map((step) => {
            const lit = t >= step.activeAt;
            return (
              <div
                key={step.num}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  opacity: lit ? 1 : 0.45,
                }}
              >
                <span
                  style={{
                    fontFamily: 'Segoe UI, sans-serif',
                    fontSize: 20,
                    fontWeight: 800,
                    color: lit ? '#05070C' : '#94A3B8',
                    background: lit ? '#D7E90C' : 'rgba(255,255,255,0.12)',
                    borderRadius: 8,
                    padding: '2px 9px',
                  }}
                >
                  {step.num}
                </span>
                <span style={{ fontFamily: 'Segoe UI, sans-serif', fontSize: 25, fontWeight: 700, color: '#F8FAFC' }}>
                  {step.text}
                </span>
              </div>
            );
          })}
        </div>
      </GlassCard>

      {/* Key Benefits Checklist Card (Ref-1 Have / Don't Have Aesthetic) */}
      <GlassCard startSec={44.8} endSec={55.2} top={200} align="center" tint="dark">
        <div style={{ display: 'flex', gap: 26, alignItems: 'center' }}>
          {[
            { icon: '✕', label: 'Daily Reapply', color: '#F87171' },
            { icon: '✓', label: 'Normal Sweat', color: '#D7E90C' },
            { icon: '✓', label: 'Targets Odor', color: '#D7E90C' },
          ].map((item) => (
            <div key={item.label} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ color: item.color, fontSize: 24, fontWeight: 900 }}>{item.icon}</span>
              <span style={{ color: '#F8FAFC', fontFamily: 'Segoe UI, sans-serif', fontSize: 22, fontWeight: 700 }}>
                {item.label}
              </span>
            </div>
          ))}
        </div>
      </GlassCard>

      {/* Closing Editorial Badge */}
      <GlassCard startSec={64.6} endSec={68.07} top={210} align="center" tint="lime">
        <div style={{ textAlign: 'center' }}>
          <div
            style={{
              fontFamily: 'Segoe UI, sans-serif',
              fontSize: 32,
              fontWeight: 900,
              color: '#F8FAFC',
              letterSpacing: '-0.02em',
            }}
          >
            UP TO <span style={{ color: '#D7E90C' }}>10 DAYS</span> FRESH
          </div>
          <div
            style={{
              fontFamily: 'Georgia, serif',
              fontStyle: 'italic',
              fontSize: 22,
              color: '#CBD5E1',
              marginTop: 2,
            }}
          >
            skynz Herbal Deodorant Cream
          </div>
        </div>
      </GlassCard>

      {/* Word-by-Word Kinetic Multi-Font Captions (Ref-3 + Ref-4 Aesthetic) */}
      {activeChunk && (() => {
        const chunkProg = spring({
          frame: frame - Math.round(activeChunk.start * fps),
          fps,
          config: { damping: 16, stiffness: 190, mass: 0.55 },
        });
        const yShift = interpolate(chunkProg, [0, 1], [18, 0]);

        return (
          <div
            style={{
              position: 'absolute',
              left: 56,
              right: 56,
              bottom: 245,
              display: 'flex',
              justifyContent: 'center',
              flexWrap: 'wrap',
              gap: '10px 22px',
              transform: `translateY(${yShift}px)`,
              opacity: chunkProg,
              pointerEvents: 'none',
            }}
          >
            {activeChunk.words.map((w, idx) => {
              const isSpoken = t >= w.start && t <= w.end + 0.08;
              const pop = isSpoken ? 1.07 : 1.0;
              return (
                <span
                  key={`${activeChunk.start}-${idx}`}
                  style={{
                    display: 'inline-block',
                    fontFamily: w.italic
                      ? 'Georgia, Times New Roman, serif'
                      : 'Segoe UI, Inter, system-ui, sans-serif',
                    fontStyle: w.italic ? 'italic' : 'normal',
                    fontWeight: w.italic ? 700 : 900,
                    fontSize: w.highlight ? 62 : 56,
                    lineHeight: 1.08,
                    letterSpacing: w.italic ? '0em' : '-0.025em',
                    color: w.highlight ? '#D7E90C' : '#FFFFFF',
                    transform: `scale(${pop})`,
                    textShadow: w.highlight
                      ? '0 6px 26px rgba(215, 233, 12, 0.45), 0 4px 16px rgba(0,0,0,0.92)'
                      : '0 4px 18px rgba(0,0,0,0.92), 0 2px 6px rgba(0,0,0,0.85)',
                  }}
                >
                  {w.text}
                </span>
              );
            })}
          </div>
        );
      })()}

      {/* Ref-3 Ribbed-Glass Vertical Scanline Transitions */}
      {TRANSITION_TIMES.map((ts) => (
        <RibbedGlassTransition key={ts} timeSec={ts} fps={fps} />
      ))}
    </AbsoluteFill>
  );
};
