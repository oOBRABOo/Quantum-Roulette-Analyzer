import React from 'react';
import { getRouletteColor } from '@qra/shared';

export function RouletteBall({ number }: { number: number }) {
  const color = getRouletteColor(number);
  const palette = color === 'red'
    ? 'linear-gradient(135deg, #ff5c71, #a11933)'
    : color === 'black'
      ? 'linear-gradient(135deg, #20293f, #05070d)'
      : 'linear-gradient(135deg, #3ce5b5, #09785b)';

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: 34,
        height: 34,
        padding: '0 10px',
        borderRadius: 999,
        color: 'white',
        fontSize: 12,
        fontWeight: 800,
        background: palette,
        border: '1px solid rgba(255,255,255,.08)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,.08), 0 10px 22px rgba(0,0,0,.22)'
      }}
    >
      {number}
    </span>
  );
}
