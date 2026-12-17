import { useEffect, useRef, useState } from 'react';
import { GameEngine } from './GameEngine';
import { HudState } from './types';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [hud, setHud] = useState<HudState>({
    isLoading: true,
    loadProgress: 5,
    loadStage: 'Booting Babylon.js 3D Engine...',
    hp: 100,
    maxHp: 100,
    reloadProgress: 1,
    shellType: 'AP',
    blueTickets: 1000,
    redTickets: 1000,
    zones: [
      { id: 'A', owner: 'NEUTRAL', progress: 0 },
      { id: 'B', owner: 'NEUTRAL', progress: 0 },
      { id: 'C', owner: 'NEUTRAL', progress: 0 }
    ],
    blueAlive: 4,
    redAlive: 4,
    isSniper: false,
    barrelScreenX: 0,
    barrelScreenY: 0,
    combatLog: 'Capture Zones A, B, and C! Click screen to lock aim.',
    gameOver: false,
    victory: false
  });

  useEffect(() => {
    if (!canvasRef.current) return;
    const game = new GameEngine(canvasRef.current, (newState) => {
      setHud((prev) => ({ ...prev, ...newState }));
    });
    engineRef.current = game;
    game.init();

    return () => {
      game.dispose();
    };
  }, []);

  const handleRestart = () => {
    window.location.reload();
  };
  return (
    <>
      <canvas ref={canvasRef} />

      {hud.isLoading && (
        <div className="loading-screen">
          <div className="loading-title">CLOUD OF TANKS</div>
          <div className="loading-subtitle">Domination Mode — Blue vs. Red BT-5 Division</div>

          <div className="loading-bar-wrap">
            <div className="loading-bar-fill" style={{ width: `${hud.loadProgress}%` }} />
          </div>

          <div style={{ color: '#e2e8f0', fontWeight: 600 }}>
            {hud.loadStage} ({hud.loadProgress}%)
          </div>

          <div className="loading-tip">
            <strong>Domination Rules:</strong> Drive into glowing rings <strong>A, B, or C</strong> to capture them and bleed enemy tickets.
          </div>
        </div>
      )}

      {!hud.isLoading && (
        <>
          {hud.isSniper && <div className="sniper-overlay" />}
          <div className="crosshair" />
          <div
            className={`gun-circle ${hud.reloadProgress >= 1 ? 'ready' : ''}`}
            style={{ left: `${hud.barrelScreenX}px`, top: `${hud.barrelScreenY}px` }}
          />

          <div className="hud">
            <div className="top-bar">
              <div className="panel">
                <h2 style={{ color: '#f97316', letterSpacing: '1px' }}>CLOUD OF TANKS</h2>
                <p style={{ fontSize: '0.82rem', color: '#94a3b8' }}>
                  WASD: Drive | Mouse: Aim | Click: Fire | Shift: Optics | 1/2: Ammo
                </p>
              </div>

              <div className="panel" style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ color: '#60a5fa', fontWeight: 800 }}>BLUE: {hud.blueTickets}</div>
                  <div style={{ fontSize: '0.78rem', color: '#93c5fd' }}>Tanks: {hud.blueAlive}</div>
                </div>

                <div style={{ display: 'flex', gap: '8px' }}>
                  {hud.zones.map((z) => {
                    const bg =
                      z.owner === 'BLUE' ? '#2563eb' : z.owner === 'RED' ? '#dc2626' : '#334155';
                    return (
                      <div
                        key={z.id}
                        style={{
                          width: '36px',
                          height: '36px',
                          borderRadius: '6px',
                          background: bg,
                          border: '2px solid #e2e8f0',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 900,
                          fontSize: '1.05rem'
                        }}
                      >
                        {z.id}
                      </div>
                    );
                  })}
                </div>

                <div>
                  <div style={{ color: '#f87171', fontWeight: 800 }}>RED: {hud.redTickets}</div>
                  <div style={{ fontSize: '0.78rem', color: '#fca5a5' }}>Tanks: {hud.redAlive}</div>
                </div>
              </div>
            </div>

            <div style={{ textAlign: 'center' }} className="log-box">
              {hud.combatLog}
            </div>

            <div className="bottom-bar">
              <div className="panel">
                <div>ARMOR INTEGRITY: {Math.max(0, Math.round(hud.hp))} / {hud.maxHp}</div>
                <div className="hp-bar-bg">
                  <div
                    className="hp-bar-fill"
                    style={{
                      width: `${Math.max(0, (hud.hp / hud.maxHp) * 100)}%`,
                      background: hud.hp < 35 ? '#ef4444' : '#22c55e'
                    }}
                  />
                </div>
              </div>

              <div className="panel">
                <div style={{ marginBottom: '6px' }}>
                  BREECH: {hud.reloadProgress >= 1 ? 'READY' : `RELOADING (${Math.round(hud.reloadProgress * 100)}%)`}
                </div>
                <span className={`shell-btn ${hud.shellType === 'AP' ? 'active' : ''}`}>[1] AP (High Pen)</span>
                <span className={`shell-btn ${hud.shellType === 'HE' ? 'active' : ''}`}>[2] HE (Splash)</span>
              </div>
            </div>
          </div>
        </>
      )}

      {(hud.gameOver || hud.victory) && (
        <div className="overlay-screen">
          <h1 style={{ fontSize: '3rem', color: hud.victory ? '#4ade80' : '#ef4444' }}>
            {hud.victory ? 'VICTORY — BLUE TEAM WINS' : 'DEFEAT — RED TEAM WINS'}
          </h1>
          <button className="action-btn" onClick={handleRestart}>
            PLAY AGAIN
          </button>
        </div>
      )}
    </>
  );
}
