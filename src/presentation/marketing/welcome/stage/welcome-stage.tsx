import React, { useEffect, useRef, useState } from 'react';
import { StageCanvas } from './StageCanvas';
import { startStageScheduler } from './scheduler';

/**
 * Lazy-loaded OGL stage entry point (emits `assets/welcome-stage-*.js`).
 * Renders both StageCanvas (z=1) and ImpactOverlay (z=35) directly under
 * `.obs-page.wx-root` so neither is trapped inside <main>'s z-10 context.
 */
export const WelcomeStageHost: React.FC = () => {
  const stageRef = useRef<HTMLCanvasElement | null>(null);
  const impactRef = useRef<HTMLCanvasElement | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const stageCanvas = stageRef.current;
    const impactCanvas = impactRef.current;
    if (!stageCanvas || !impactCanvas) return;

    const rootElement = (stageCanvas.closest('.wx-root') as HTMLElement | null) ?? document.documentElement;
    const handle = startStageScheduler({
      stageCanvas,
      impactCanvas,
      rootElement,
      onReadyChange: setReady,
    });

    return () => {
      handle.dispose();
    };
  }, []);

  return (
    <>
      <StageCanvas canvasRef={stageRef} ready={ready} />
      <canvas
        ref={impactRef}
        data-wx-impact="true"
        aria-hidden="true"
        className="wx-impact-canvas"
      />
    </>
  );
};

export default WelcomeStageHost;
