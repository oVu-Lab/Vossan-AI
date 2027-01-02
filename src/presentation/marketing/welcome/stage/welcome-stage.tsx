import React, { useEffect, useRef, useState } from 'react';
import { StageCanvas } from './StageCanvas';
import { startStageScheduler } from './scheduler';

export default function WelcomeStageHost() {
  const stageRef = useRef<HTMLCanvasElement | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const stageCanvas = stageRef.current;
    const rootElement = stageCanvas?.closest<HTMLElement>('.wx-root');
    if (!stageCanvas || !rootElement) return;
    const handle = startStageScheduler({ stageCanvas, rootElement, onReadyChange: setReady });
    return handle.dispose;
  }, []);

  return <StageCanvas canvasRef={stageRef} ready={ready} />;
}
