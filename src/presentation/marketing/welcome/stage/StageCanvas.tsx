import React from 'react';

export interface StageCanvasProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  ready: boolean;
}

export const StageCanvas: React.FC<StageCanvasProps> = ({ canvasRef, ready }) => (
  <canvas
    ref={canvasRef}
    data-testid="obsidian-prism-backdrop"
    data-obsidian-backdrop="true"
    data-stage-ready={ready ? 'true' : 'false'}
    aria-hidden="true"
    className="wx-stage-canvas"
  />
);
