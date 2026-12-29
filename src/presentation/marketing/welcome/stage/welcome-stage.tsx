import React, { useEffect, useRef, useState } from 'react';
import { ImpactOverlay, type FloatingCallout } from './ImpactOverlay';
import { StageCanvas } from './StageCanvas';
import { startStageScheduler } from './scheduler';

/**
 * Lazy-loaded single-context WebGL2 stage entry point (emits `assets/welcome-stage-*.js`).
 * Renders ONE StageCanvas (z=1) and the DOM-only ImpactOverlay (z=35).
 */
export const WelcomeStageHost: React.FC = () => {
  const stageRef = useRef<HTMLCanvasElement | null>(null);
  const [ready, setReady] = useState(false);
  const [callout] = useState<FloatingCallout | null>(null);

  useEffect(() => {
    const stageCanvas = stageRef.current;
    if (!stageCanvas) return;

    const rootElement = (stageCanvas.closest('.wx-root') as HTMLElement | null) ?? document.documentElement;
    const handle = startStageScheduler({
      stageCanvas,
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
      <ImpactOverlay callout={callout} />
    </>
  );
};

export default WelcomeStageHost;
