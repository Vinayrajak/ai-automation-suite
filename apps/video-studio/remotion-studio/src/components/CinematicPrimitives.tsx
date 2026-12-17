import React, { useEffect, useRef } from 'react';
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

export const AtmosphericBackdrop: React.FC<{
  primary?: string;
  secondary?: string;
  accent?: string;
  showGrid?: boolean;
}> = ({
  primary = '#070B14',
  secondary = '#0F1D36',
  accent = '#38BDF8',
  showGrid = true,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames, width, height } = useVideoConfig();
  const t = frame / Math.max(1, durationInFrames);

  const orb1X = interpolate(t, [0, 1], [18, 72]);
  const orb1Y = interpolate(Math.sin(t * Math.PI * 2), [-1, 1], [22, 42]);
  const orb2X = interpolate(t, [0, 1], [82, 28]);
  const orb2Y = interpolate(Math.cos(t * Math.PI * 2), [-1, 1], [68, 48]);
  const gridShift = (frame * 1.4) % 80;

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at ${orb1X}% ${orb1Y}%, ${secondary} 0%, ${primary} 58%, #03050A 100%)`,
        overflow: 'hidden',
      }}
    >
      {/* Secondary ambient light bloom */}
      <div
        style={{
          position: 'absolute',
          left: `${orb2X}%`,
          top: `${orb2Y}%`,
          width: width * 0.65,
          height: width * 0.65,
          transform: 'translate(-50%, -50%)',
          borderRadius: '50%',
          background: `radial-gradient(circle, ${accent}22 0%, ${accent}08 42%, transparent 72%)`,
          filter: 'blur(36px)',
        }}
      />

      {/* Optional 3D perspective studio floor grid */}
      {showGrid && (
        <div
          style={{
            position: 'absolute',
            left: '-20%',
            right: '-20%',
            bottom: '-18%',
            height: height * 0.65,
            perspective: 700,
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              width: '100%',
              height: '100%',
              transform: 'rotateX(72deg)',
              transformOrigin: '50% 0%',
              backgroundImage: `
                linear-gradient(to right, ${accent}1F 1px, transparent 1px),
                linear-gradient(to bottom, ${accent}1F 1px, transparent 1px)
              `,
              backgroundSize: '80px 80px',
              backgroundPosition: `0px ${gridShift}px`,
              maskImage: 'linear-gradient(to bottom, transparent 0%, black 35%, transparent 95%)',
              WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 35%, transparent 95%)',
            }}
          />
        </div>
      )}

      {/* Subtle cinematic vignette */}
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse at center, transparent 52%, rgba(2, 4, 9, 0.72) 100%)',
          pointerEvents: 'none',
        }}
      />
    </AbsoluteFill>
  );
};

/**
 * Deterministic frame-accurate Canvas particle & light-streak field.
 * Driven purely by current frame so renders are 100% reproducible.
 */
export const ProceduralParticleCanvas: React.FC<{
  count?: number;
  color?: string;
  speed?: number;
}> = ({ count = 56, color = '#7DD3FC', speed = 1.0 }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, width, height);

    for (let i = 0; i < count; i++) {
      // Deterministic pseudo-random seed per particle
      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const s2 = Math.sin(i * 78.233) * 24634.6345;
      const rx = s1 - Math.floor(s1);
      const ry = s2 - Math.floor(s2);
      const depth = 0.35 + ((i * 7) % 10) * 0.08;

      const x = ((rx * width + frame * speed * depth * 1.1) % (width + 80)) - 40;
      const y =
        ((ry * height - frame * speed * depth * 0.65 + height * 4) % (height + 80)) - 40;
      const radius = 1.2 + depth * 2.2;
      const alpha = 0.14 + 0.35 * Math.abs(Math.sin(frame * 0.04 + i));

      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha;
      ctx.fill();

      // Faint specular trail for foreground particles
      if (depth > 0.85) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - 14 * depth, y + 8 * depth);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.globalAlpha = alpha * 0.45;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }, [frame, width, height, count, color, speed]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
    />
  );
};

export const KineticHeadline: React.FC<{
  lines: string[];
  startFrame?: number;
  fontSize?: number;
  color?: string;
  accentColor?: string;
  accentWordIndex?: number;
  align?: 'left' | 'center';
}> = ({
  lines,
  startFrame = 0,
  fontSize = 84,
  color = '#F8FAFC',
  accentColor = '#38BDF8',
  accentWordIndex = -1,
  align = 'left',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  let wordCounter = 0;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: align === 'center' ? 'center' : 'flex-start',
        gap: fontSize * 0.12,
      }}
    >
      {lines.map((line, lineIdx) => {
        const words = line.split(' ');
        return (
          <div
            key={lineIdx}
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: align === 'center' ? 'center' : 'flex-start',
              gap: fontSize * 0.28,
              overflow: 'hidden',
              paddingBottom: 6,
            }}
          >
            {words.map((word, wIdx) => {
              const currentIdx = wordCounter++;
              const delay = startFrame + currentIdx * 4;
              const prog = spring({
                frame: frame - delay,
                fps,
                config: { damping: 16, stiffness: 150, mass: 0.7 },
              });
              const translateY = interpolate(prog, [0, 1], [fontSize * 0.85, 0]);
              const opacity = interpolate(prog, [0, 0.45, 1], [0, 0.85, 1]);
              const isAccent = currentIdx === accentWordIndex;

              return (
                <span
                  key={`${lineIdx}-${wIdx}`}
                  style={{
                    display: 'inline-block',
                    fontFamily: 'Segoe UI, Inter, system-ui, sans-serif',
                    fontWeight: 800,
                    fontSize,
                    lineHeight: 1.04,
                    letterSpacing: '-0.03em',
                    color: isAccent ? accentColor : color,
                    transform: `translateY(${translateY}px)`,
                    opacity,
                    textShadow: isAccent ? `0 0 36px ${accentColor}55` : '0 8px 30px rgba(0,0,0,0.45)',
                  }}
                >
                  {word}
                </span>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};

export const GlassMetricCard: React.FC<{
  label: string;
  value: number;
  suffix?: string;
  startFrame?: number;
  accent?: string;
}> = ({ label, value, suffix = '', startFrame = 0, accent = '#38BDF8' }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const prog = spring({
    frame: frame - startFrame,
    fps,
    config: { damping: 18, stiffness: 120 },
  });
  const displayVal = Math.round(interpolate(prog, [0, 1], [0, value]));
  const slideY = interpolate(prog, [0, 1], [32, 0]);

  return (
    <div
      style={{
        padding: '22px 28px',
        borderRadius: 18,
        background: 'rgba(15, 23, 42, 0.68)',
        border: `1px solid ${accent}44`,
        boxShadow: `0 18px 48px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.12)`,
        backdropFilter: 'blur(12px)',
        transform: `translateY(${slideY}px)`,
        opacity: prog,
        minWidth: 220,
      }}
    >
      <div
        style={{
          fontFamily: 'Segoe UI, Inter, system-ui, sans-serif',
          fontSize: 15,
          fontWeight: 600,
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
          color: '#94A3B8',
          marginBottom: 8,
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontFamily: 'Segoe UI, Inter, system-ui, sans-serif',
          fontSize: 48,
          fontWeight: 800,
          color: '#F8FAFC',
          letterSpacing: '-0.02em',
        }}
      >
        {displayVal}
        <span style={{ color: accent, fontSize: 32, marginLeft: 4 }}>{suffix}</span>
      </div>
    </div>
  );
};
