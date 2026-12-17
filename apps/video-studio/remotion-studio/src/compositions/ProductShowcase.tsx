import React from 'react';
import {
  AbsoluteFill,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {
  AtmosphericBackdrop,
  GlassMetricCard,
  KineticHeadline,
  ProceduralParticleCanvas,
} from '../components/CinematicPrimitives';

export interface ProductShowcaseProps {
  brandName?: string;
  productName?: string;
  tagline?: string;
  accentColor?: string;
  width?: number;
  height?: number;
  fps?: number;
  durationInFrames?: number;
}

const WatchHardwareSVG: React.FC<{
  accent: string;
  sweepingAngle: number;
  pulsePhase: number;
  sheenOffset: number;
}> = ({ accent, sweepingAngle, pulsePhase, sheenOffset }) => {
  const ticks = Array.from({ length: 60 }, (_, i) => i);
  return (
    <svg width="460" height="560" viewBox="0 0 460 560" style={{ overflow: 'visible' }}>
      <defs>
        <linearGradient id="titaniumStrap" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#0F172A" />
          <stop offset="28%" stopColor="#334155" />
          <stop offset="50%" stopColor="#64748B" />
          <stop offset="72%" stopColor="#334155" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id="bezelMetal" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#94A3B8" />
          <stop offset="35%" stopColor="#1E293B" />
          <stop offset="68%" stopColor="#475569" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
        <radialGradient id="dialGlass" cx="50%" cy="42%" r="60%">
          <stop offset="0%" stopColor="#0F1F3D" />
          <stop offset="65%" stopColor="#050B16" />
          <stop offset="100%" stopColor="#020409" />
        </radialGradient>
        <linearGradient id="glassSheen" x1="0" y1="0" x2="1" y2="1">
          <stop offset={`${Math.max(0, sheenOffset - 22)}%`} stopColor="rgba(255,255,255,0)" />
          <stop offset={`${sheenOffset}%`} stopColor="rgba(255,255,255,0.22)" />
          <stop offset={`${Math.min(100, sheenOffset + 22)}%`} stopColor="rgba(255,255,255,0)" />
        </linearGradient>
        <filter id="glowAccent" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Top and Bottom Titanium Links */}
      <rect x="148" y="18" width="164" height="122" rx="18" fill="url(#titaniumStrap)" />
      <rect x="156" y="42" width="148" height="4" fill="rgba(255,255,255,0.12)" />
      <rect x="156" y="76" width="148" height="4" fill="rgba(255,255,255,0.1)" />

      <rect x="148" y="420" width="164" height="122" rx="18" fill="url(#titaniumStrap)" />
      <rect x="156" y="454" width="148" height="4" fill="rgba(255,255,255,0.1)" />
      <rect x="156" y="488" width="148" height="4" fill="rgba(255,255,255,0.12)" />

      {/* Side Crown & Action Button */}
      <rect x="394" y="252" width="18" height="56" rx="6" fill="#64748B" />
      <rect x="390" y="210" width="12" height="28" rx="4" fill={accent} opacity="0.85" />

      {/* Outer Titanium Case + Bezel */}
      <circle cx="230" cy="280" r="168" fill="url(#bezelMetal)" />
      <circle cx="230" cy="280" r="154" fill="#090F1C" stroke="#475569" strokeWidth="2" />
      <circle cx="230" cy="280" r="144" fill="url(#dialGlass)" />

      {/* Precision Minute/Second Ticks */}
      {ticks.map((t) => {
        const angle = (t * 6 * Math.PI) / 180;
        const isMajor = t % 5 === 0;
        const r1 = isMajor ? 124 : 131;
        const r2 = 138;
        const x1 = 230 + Math.sin(angle) * r1;
        const y1 = 280 - Math.cos(angle) * r1;
        const x2 = 230 + Math.sin(angle) * r2;
        const y2 = 280 - Math.cos(angle) * r2;
        return (
          <line
            key={t}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={isMajor ? accent : 'rgba(148,163,184,0.45)'}
            strokeWidth={isMajor ? 2.6 : 1.2}
            strokeLinecap="round"
          />
        );
      })}

      {/* Rotating Telemetry Arc */}
      <g transform={`rotate(${sweepingAngle * 0.4} 230 280)`}>
        <circle
          cx="230"
          cy="280"
          r="108"
          fill="none"
          stroke={accent}
          strokeWidth="3.5"
          strokeDasharray="190 500"
          strokeLinecap="round"
          filter="url(#glowAccent)"
          opacity="0.88"
        />
      </g>

      {/* Inner Digital Chronograph Ring */}
      <circle cx="230" cy="280" r="82" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="1.5" />
      <circle
        cx="230"
        cy="280"
        r={58 + Math.sin(pulsePhase) * 4}
        fill="none"
        stroke={accent}
        strokeWidth="1.2"
        opacity="0.35"
      />

      {/* Digital Readout on Watch Face */}
      <text
        x="230"
        y="252"
        textAnchor="middle"
        fill="#F8FAFC"
        fontSize="36"
        fontWeight="800"
        fontFamily="Segoe UI, Inter, sans-serif"
        letterSpacing="-1"
      >
        10:09
      </text>
      <text
        x="230"
        y="314"
        textAnchor="middle"
        fill={accent}
        fontSize="13"
        fontWeight="700"
        fontFamily="Segoe UI, Inter, sans-serif"
        letterSpacing="3"
      >
        TITANIUM X
      </text>

      {/* Sweeping Chronograph Hand */}
      <g transform={`rotate(${sweepingAngle} 230 280)`}>
        <line
          x1="230"
          y1="296"
          x2="230"
          y2="150"
          stroke={accent}
          strokeWidth="2.4"
          strokeLinecap="round"
          filter="url(#glowAccent)"
        />
        <circle cx="230" cy="280" r="4.5" fill={accent} stroke="#050B16" strokeWidth="1.5" />
      </g>

      {/* Sapphire Specular Reflection Sweep */}
      <circle cx="230" cy="280" r="144" fill="url(#glassSheen)" />
    </svg>
  );
};

export const ProductShowcase: React.FC<ProductShowcaseProps> = ({
  brandName = 'AURA LABS',
  productName = 'CHRONO X',
  tagline = 'Crafted in Silence. Built for Velocity.',
  accentColor = '#38BDF8',
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Global animated watch parameters
  const sweepingAngle = frame * 3.6;
  const pulsePhase = frame * 0.14;
  const sheenOffset = (frame * 1.4) % 140 - 20;

  return (
    <AbsoluteFill style={{ backgroundColor: '#04070E', overflow: 'hidden' }}>
      <AtmosphericBackdrop accent={accentColor} showGrid />
      <ProceduralParticleCanvas count={64} color={accentColor} speed={1.2} />

      {/* SCENE 1: 0s - 3.5s (Frames 0 - 106) Atmospheric Teaser & Macro Dial Reveal */}
      <Sequence from={0} durationInFrames={106}>
        {(() => {
          const f = frame;
          const enter = spring({ frame: f, fps, config: { damping: 18, stiffness: 90 } });
          const exitFade = interpolate(f, [90, 106], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          const scale = interpolate(f, [0, 106], [1.28, 1.04]) * interpolate(enter, [0, 1], [0.9, 1]);
          const rotY = interpolate(f, [0, 106], [-24, 6]);

          return (
            <AbsoluteFill style={{ opacity: exitFade }}>
              <div
                style={{
                  position: 'absolute',
                  right: '8%',
                  top: '50%',
                  opacity: interpolate(f, [0, 10], [0.35, 1], { extrapolateRight: 'clamp' }),
                  transform: `translateY(-50%) perspective(1100px) rotateY(${rotY}deg) scale(${scale})`,
                  filter: 'drop-shadow(0 30px 70px rgba(56, 189, 248, 0.25))',
                }}
              >
                <WatchHardwareSVG
                  accent={accentColor}
                  sweepingAngle={sweepingAngle}
                  pulsePhase={pulsePhase}
                  sheenOffset={sheenOffset}
                />
              </div>

              <div
                style={{
                  position: 'absolute',
                  left: '8%',
                  top: '30%',
                  width: '46%',
                }}
              >
                <div
                  style={{
                    fontFamily: 'Segoe UI, Inter, sans-serif',
                    fontSize: 18,
                    fontWeight: 700,
                    letterSpacing: '0.28em',
                    color: accentColor,
                    marginBottom: 18,
                    opacity: interpolate(f, [6, 22], [0, 1], { extrapolateRight: 'clamp' }),
                  }}
                >
                  {brandName} PRESENTS
                </div>
                <KineticHeadline
                  lines={['ENGINEERED', 'BEYOND TIME']}
                  startFrame={10}
                  fontSize={88}
                  accentColor={accentColor}
                  accentWordIndex={2}
                />
                <div
                  style={{
                    marginTop: 26,
                    fontFamily: 'Segoe UI, Inter, sans-serif',
                    fontSize: 24,
                    color: '#94A3B8',
                    maxWidth: 520,
                    lineHeight: 1.45,
                    opacity: interpolate(f, [26, 46], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
                  }}
                >
                  Grade-5 aerospace titanium meets optical biometric telemetry.
                </div>
              </div>
            </AbsoluteFill>
          );
        })()}
      </Sequence>

      {/* SCENE 2: 3.1s - 7.5s (Frames 92 - 226) 3D Perspective Orbit + Craft Callouts */}
      <Sequence from={92} durationInFrames={134}>
        {(() => {
          const lf = frame - 92;
          const enter = interpolate(lf, [0, 14], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          const exit = interpolate(lf, [118, 134], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          const rotY = interpolate(lf, [0, 120], [24, -22]);
          const rotX = interpolate(Math.sin(lf * 0.04), [-1, 1], [-8, 10]);
          const lineProg = spring({ frame: lf - 18, fps, config: { damping: 16, stiffness: 120 } });

          return (
            <AbsoluteFill style={{ opacity: Math.min(enter, exit) }}>
              {/* Centered 3D Watch */}
              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  transform: `translate(-50%, -50%) perspective(1200px) rotateY(${rotY}deg) rotateX(${rotX}deg) scale(1.06)`,
                  filter: 'drop-shadow(0 35px 80px rgba(0,0,0,0.65))',
                }}
              >
                <WatchHardwareSVG
                  accent={accentColor}
                  sweepingAngle={sweepingAngle}
                  pulsePhase={pulsePhase}
                  sheenOffset={sheenOffset}
                />
              </div>

              {/* Left Technical Callout */}
              <div
                style={{
                  position: 'absolute',
                  left: '8%',
                  top: '28%',
                  opacity: lineProg,
                  transform: `translateX(${interpolate(lineProg, [0, 1], [-40, 0])}px)`,
                }}
              >
                <div style={{ color: accentColor, fontSize: 15, fontWeight: 700, letterSpacing: '0.2em', fontFamily: 'Segoe UI, sans-serif' }}>
                  01 / OPTICS
                </div>
                <div style={{ color: '#F8FAFC', fontSize: 34, fontWeight: 800, fontFamily: 'Segoe UI, sans-serif', marginTop: 6 }}>
                  Sapphire Crystal
                </div>
                <div style={{ color: '#94A3B8', fontSize: 18, fontFamily: 'Segoe UI, sans-serif', marginTop: 6, maxWidth: 320 }}>
                  Anti-reflective dual-domed shield rated to 2,400 nits.
                </div>
                <div style={{ width: 220 * lineProg, height: 2, background: `linear-gradient(90deg, ${accentColor}, transparent)`, marginTop: 14 }} />
              </div>

              {/* Right Technical Callout + Live ECG Wave */}
              <div
                style={{
                  position: 'absolute',
                  right: '7%',
                  bottom: '22%',
                  textAlign: 'right',
                  opacity: lineProg,
                  transform: `translateX(${interpolate(lineProg, [0, 1], [40, 0])}px)`,
                }}
              >
                <div style={{ color: accentColor, fontSize: 15, fontWeight: 700, letterSpacing: '0.2em', fontFamily: 'Segoe UI, sans-serif' }}>
                  02 / ARCHITECTURE
                </div>
                <div style={{ color: '#F8FAFC', fontSize: 34, fontWeight: 800, fontFamily: 'Segoe UI, sans-serif', marginTop: 6 }}>
                  Titanium Unibody
                </div>
                <div style={{ color: '#94A3B8', fontSize: 18, fontFamily: 'Segoe UI, sans-serif', marginTop: 6, maxWidth: 340 }}>
                  CNC-milled micro-blasted shell at just 38 grams.
                </div>
                {/* Animated Telemetry Pulse SVG */}
                <svg width="260" height="44" viewBox="0 0 260 44" style={{ marginTop: 14 }}>
                  <polyline
                    fill="none"
                    stroke={accentColor}
                    strokeWidth="2.5"
                    strokeDasharray="340"
                    strokeDashoffset={interpolate(lf, [14, 90], [340, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })}
                    points="0,24 55,24 72,24 85,8 98,38 112,14 124,24 180,24 195,12 208,34 222,24 260,24"
                  />
                </svg>
              </div>
            </AbsoluteFill>
          );
        })()}
      </Sequence>

      {/* SCENE 3: 7.0s - 11.4s (Frames 212 - 342) Performance Metrics & Telemetry */}
      <Sequence from={212} durationInFrames={130}>
        {(() => {
          const lf = frame - 212;
          const enter = interpolate(lf, [0, 14], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          const exit = interpolate(lf, [114, 130], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

          return (
            <AbsoluteFill style={{ opacity: Math.min(enter, exit) }}>
              <div style={{ position: 'absolute', left: '8%', top: '18%', width: '50%' }}>
                <div style={{ color: accentColor, fontSize: 16, fontWeight: 700, letterSpacing: '0.24em', fontFamily: 'Segoe UI, sans-serif', marginBottom: 14 }}>
                  REAL-TIME TELEMETRY
                </div>
                <KineticHeadline
                  lines={['BUILT FOR', 'ENDURANCE']}
                  startFrame={4}
                  fontSize={74}
                  accentColor={accentColor}
                  accentWordIndex={2}
                />

                <div style={{ display: 'flex', gap: 24, marginTop: 44, flexWrap: 'wrap' }}>
                  <GlassMetricCard label="Battery Life" value={14} suffix="DAYS" startFrame={16} accent={accentColor} />
                  <GlassMetricCard label="Water Depth" value={100} suffix="M" startFrame={24} accent={accentColor} />
                  <GlassMetricCard label="Body Weight" value={38} suffix="G" startFrame={32} accent={accentColor} />
                </div>
              </div>

              <div
                style={{
                  position: 'absolute',
                  right: '7%',
                  top: '50%',
                  transform: `translateY(-50%) scale(0.95) perspective(1000px) rotateY(-14deg)`,
                }}
              >
                <WatchHardwareSVG
                  accent={accentColor}
                  sweepingAngle={sweepingAngle}
                  pulsePhase={pulsePhase}
                  sheenOffset={sheenOffset}
                />
              </div>
            </AbsoluteFill>
          );
        })()}
      </Sequence>

      {/* SCENE 4: 10.9s - 15.0s (Frames 328 - 450) Cinematic Finale & Brand Lockup */}
      <Sequence from={328} durationInFrames={122}>
        {(() => {
          const lf = frame - 328;
          const sceneEnter = interpolate(lf, [0, 14], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          const logoProg = spring({ frame: lf - 4, fps, config: { damping: 16, stiffness: 100 } });
          const ctaProg = spring({ frame: lf - 28, fps, config: { damping: 15, stiffness: 120 } });
          const flareScale = interpolate(lf, [0, 50], [0.4, 1.35], { extrapolateRight: 'clamp' });

          return (
            <AbsoluteFill
              style={{
                justifyContent: 'center',
                alignItems: 'center',
                flexDirection: 'column',
                opacity: sceneEnter,
              }}
            >
              {/* Volumetric center flare */}
              <div
                style={{
                  position: 'absolute',
                  width: 680,
                  height: 680,
                  borderRadius: '50%',
                  background: `radial-gradient(circle, ${accentColor}30 0%, transparent 68%)`,
                  transform: `scale(${flareScale})`,
                  filter: 'blur(28px)',
                }}
              />

              {/* Procedural SVG Emblem Draw-On */}
              <svg width="110" height="110" viewBox="0 0 110 110" style={{ marginBottom: 24, opacity: logoProg }}>
                <circle
                  cx="55"
                  cy="55"
                  r="44"
                  fill="none"
                  stroke={accentColor}
                  strokeWidth="3.5"
                  strokeDasharray="280"
                  strokeDashoffset={interpolate(lf, [0, 28], [280, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })}
                />
                <polygon
                  points="55,24 78,74 55,62 32,74"
                  fill="none"
                  stroke="#F8FAFC"
                  strokeWidth="3"
                  strokeLinejoin="round"
                  strokeDasharray="220"
                  strokeDashoffset={interpolate(lf, [8, 36], [220, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })}
                />
              </svg>

              <KineticHeadline
                lines={[`${brandName.split(' ')[0]} ${productName}`]}
                startFrame={8}
                fontSize={94}
                accentColor={accentColor}
                accentWordIndex={1}
                align="center"
              />

              <div
                style={{
                  marginTop: 18,
                  fontFamily: 'Segoe UI, Inter, sans-serif',
                  fontSize: 28,
                  color: '#CBD5E1',
                  letterSpacing: '0.04em',
                  opacity: interpolate(lf, [20, 42], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
                }}
              >
                {tagline}
              </div>

              <div
                style={{
                  marginTop: 44,
                  padding: '18px 46px',
                  borderRadius: 999,
                  background: `linear-gradient(90deg, ${accentColor}, #6366F1)`,
                  color: '#030712',
                  fontFamily: 'Segoe UI, Inter, sans-serif',
                  fontSize: 20,
                  fontWeight: 800,
                  letterSpacing: '0.18em',
                  boxShadow: `0 12px 44px ${accentColor}66`,
                  transform: `scale(${ctaProg})`,
                  opacity: ctaProg,
                }}
              >
                EXPERIENCE PRECISION
              </div>
            </AbsoluteFill>
          );
        })()}
      </Sequence>
    </AbsoluteFill>
  );
};
