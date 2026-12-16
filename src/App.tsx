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
    enemiesAlive: 3,
    isSniper: false,
    combatLog: 'Click screen to lock aim. WASD to drive, Click to fire.',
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
          <div className="loading-subtitle">BT-5 Light Tank Skirmish</div>

          <div className="loading-bar-wrap">
            <div className="loading-bar-fill" style={{ width: `${hud.loadProgress}%` }} />
          </div>

          <div style={{ color: '#e2e8f0', fontWeight: 600 }}>
            {hud.loadStage} ({hud.loadProgress}%)
          </div>

          <div className="loading-tip">
            <strong>Tactical Tip:</strong> Angle your BT-5 hull 30° toward enemy fire to bounce AP shells, and press <strong>Shift</strong> for 45mm gunner optics.
          </div>
        </div>
      )}

      {!hud.isLoading && (
        <>
          {hud.isSniper && <div className="sniper-overlay" />}
          <div className="crosshair" />

          <div className="hud">
            <div className="top-bar">
              <div className="panel">
                <h2 style={{ color: '#f97316', letterSpacing: '1px' }}>CLOUD OF TANKS</h2>
                <p style={{ fontSize: '0.85rem', color: '#94a3b8' }}>
                  WASD: Drive | Mouse: Aim | Click: Fire | Shift: Sniper Zoom | 1/2: Ammo
                </p>
              </div>
              <div className="panel">
                <strong>ENEMIES REMAINING: {hud.enemiesAlive}</strong>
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
            {hud.victory ? 'VICTORY - SECTOR CLEARED' : 'TANK DESTROYED'}
          </h1>
          <button className="action-btn" onClick={handleRestart}>
            PLAY AGAIN
          </button>
        </div>
      )}
    </>
  );
}
