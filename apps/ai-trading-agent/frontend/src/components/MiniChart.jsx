import React from 'react'

export default function MiniChart({ data = [], xKey = 'date', yKey = 'close', color = '#3b82f6', height = 190, labelPrefix = '₹' }) {
  if (!data || data.length < 2) {
    return <div className="muted" style={{ padding: 24, textAlign: 'center' }}>No chart data available</div>
  }

  const values = data.map((d) => Number(d[yKey] ?? 0))
  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min || 1
  const width = 680
  const padX = 12
  const padY = 18

  const pts = data.map((d, i) => {
    const x = padX + (i / (data.length - 1)) * (width - padX * 2)
    const y = padY + (1 - (Number(d[yKey]) - min) / range) * (height - padY * 2)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')

  const areaPts = `${padX},${height - padY} ${pts} ${width - padX},${height - padY}`

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        <defs>
          <linearGradient id={`grad-${yKey}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.28" />
            <stop offset="100%" stopColor={color} stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <polygon fill={`url(#grad-${yKey})`} points={areaPts} />
        <polyline fill="none" stroke={color} strokeWidth="2.4" points={pts} />
      </svg>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: '#93a3c4', marginTop: 4 }}>
        <span>{data[0]?.[xKey]}</span>
        <span>Min: {labelPrefix}{min.toFixed(2)} | Max: {labelPrefix}{max.toFixed(2)}</span>
        <span>{data[data.length - 1]?.[xKey]}</span>
      </div>
    </div>
  )
}
