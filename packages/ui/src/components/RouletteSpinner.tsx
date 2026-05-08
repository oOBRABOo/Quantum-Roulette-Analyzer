import React from 'react';
import { EURO_WHEEL, getRouletteColor } from '@qra/shared';

interface RouletteSpinnerProps {
  winningNumber?: number | null;
  recentNumbers?: number[];
  spinKey?: string | number;
}

export function RouletteSpinner({ winningNumber, recentNumbers = [], spinKey }: RouletteSpinnerProps) {
  const radius = 142;
  const size = 360;
  const center = size / 2;
  const ordered = EURO_WHEEL;
  const active = typeof winningNumber === 'number' ? winningNumber : recentNumbers[0];

  return (
    <div className="roulette-panel card-soft">
      <div className="row space-between" style={{ marginBottom: 12 }}>
        <div>
          <div className="eyebrow">Animação da roleta</div>
          <div className="muted">Leitura visual da mesa com destaque do último número capturado.</div>
        </div>
        <div className="roulette-last-number">
          <span className="label">Último giro</span>
          <strong>{typeof active === 'number' ? active : '-'}</strong>
        </div>
      </div>

      <div className="roulette-stage">
        <div className="roulette-glow" />
        <div className="roulette-pointer" />
        <div className="roulette-wheel" key={String(spinKey ?? active ?? 'idle')}>
          {ordered.map((num, index) => {
            const angle = (index / ordered.length) * Math.PI * 2 - Math.PI / 2;
            const x = center + radius * Math.cos(angle);
            const y = center + radius * Math.sin(angle);
            const color = getRouletteColor(num);
            const isActive = num === active;

            return (
              <div
                key={`${num}-${index}`}
                className={`roulette-pocket ${color}${isActive ? ' active' : ''}`}
                style={{ left: x, top: y, transform: 'translate(-50%, -50%)' }}
              >
                {num}
              </div>
            );
          })}
          <div className="roulette-core">
            <span>QRA</span>
          </div>
        </div>
      </div>

      <div className="roulette-recent-strip">
        <div className="label" style={{ marginBottom: 8 }}>Últimos números detectados</div>
        <div className="roulette-recent-chips">
          {recentNumbers.slice(0, 12).map((num, index) => (
            <span key={`${num}-${index}`} className={`roulette-chip ${getRouletteColor(num)}${num === active && index === 0 ? ' active' : ''}`}>
              {num}
            </span>
          ))}
          {!recentNumbers.length ? <span className="muted">Aguardando histórico recente...</span> : null}
        </div>
      </div>
    </div>
  );
}
