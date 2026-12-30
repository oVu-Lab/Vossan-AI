import React from 'react';

export interface StageCanvasProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  ready: boolean;
}

export const StageCanvas: React.FC<StageCanvasProps> = ({ canvasRef, ready }) => (
  <div className="wx-stage-host" aria-hidden="true" data-testid="obsidian-prism-backdrop" data-obsidian-backdrop="true">
    <canvas ref={canvasRef} data-testid="monolith-canvas"
      data-stage-ready={ready ? 'true' : 'false'} className="wx-stage-canvas" />
  </div>
);
