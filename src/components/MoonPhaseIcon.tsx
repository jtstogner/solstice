import React from 'react';

interface MoonPhaseIconProps {
  phase: number; // 0..1 from SunCalc
  size?: number;
  title?: string;
  x?: number;
  y?: number;
}

export const MoonPhaseIcon: React.FC<MoonPhaseIconProps> = ({
  phase,
  size = 28,
  title,
  x,
  y,
}) => {
  const p = ((phase % 1) + 1) % 1;
  const r = 13;
  const cx = 16;
  const cy = 16;

  const isNew = p < 0.015 || p > 0.985;
  const isFull = Math.abs(p - 0.5) < 0.015;

  let litPath = '';
  if (!isNew && !isFull) {
    const rx = Math.max(0.01, r * Math.abs(Math.cos(2 * Math.PI * p)));
    if (p < 0.5) {
      // Waxing: right side illuminated
      const innerSweep = p < 0.25 ? 0 : 1;
      litPath = `M ${cx} ${cy - r} A ${r} ${r} 0 0 1 ${cx} ${cy + r} A ${rx} ${r} 0 0 ${innerSweep} ${cx} ${cy - r} Z`;
    } else {
      // Waning: left side illuminated
      const innerSweep = p < 0.75 ? 0 : 1;
      litPath = `M ${cx} ${cy - r} A ${r} ${r} 0 0 0 ${cx} ${cy + r} A ${rx} ${r} 0 0 ${innerSweep} ${cx} ${cy - r} Z`;
    }
  }

  return (
    <svg
      x={x}
      y={y}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-label={title ?? 'Moon phase'}
      role="img"
      style={{ flexShrink: 0 }}
    >
      {title ? <title>{title}</title> : null}
      <circle cx={cx} cy={cy} r={r} fill="#182034" stroke="#475569" strokeWidth="1.2" />
      {isFull ? <circle cx={cx} cy={cy} r={r - 0.2} fill="#e2e8f0" /> : null}
      {litPath ? <path d={litPath} fill="#e2e8f0" /> : null}
      <circle cx={12} cy={12} r={1.8} fill="rgba(148, 163, 184, 0.18)" />
      <circle cx={20} cy={18} r={2.2} fill="rgba(148, 163, 184, 0.15)" />
      <circle cx={14} cy={21} r={1.2} fill="rgba(148, 163, 184, 0.16)" />
    </svg>
  );
};
