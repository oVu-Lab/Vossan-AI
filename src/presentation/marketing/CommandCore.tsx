import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useSoundSettings } from '../design-system/sound';
import { welcomeAudioPort } from './welcome/audioPort';
import { welcomeClock } from './welcome/clock';
import { HERO_CHIP_SEEDS, PIECE_LABEL, type Piece, type WindowId } from './welcome/demoSeed';
import { getHeroBoardSnapshot, sendHeroCommand, subscribeHeroBoard } from './welcome/heroSessionState';
import { requestStageActivation, useStageView } from './welcome/stageBridge';

export interface CommandCoreProps {
  poweredOn?: boolean;
}

const runButtonLabel = (status: string, kind: string): string =>
  status === 'running' ? 'Pause' : status === 'paused' ? 'Resume' : kind === 'check' ? 'Check' : `${kind === 'run' ? 'Run' : 'Practice'} 3s`;

export const CommandCore: React.FC<CommandCoreProps> = ({ poweredOn = true }) => {
  const anchorRef = useRef<HTMLCanvasElement>(null);
  const hintedRef = useRef(false);
  const snap = useSyncExternalStore(subscribeHeroBoard, getHeroBoardSnapshot, getHeroBoardSnapshot);
  const [isOpen, setIsOpen] = useState(false);
  const [soundHint, setSoundHint] = useState(false);
  const { soundEnabled, toggleSound } = useSoundSettings();

  useStageView('heroTrack', anchorRef);

  useEffect(() => () => welcomeAudioPort.dispose(), []);

  useEffect(() => {
    const el = anchorRef.current;
    if (!el) return;
    let cancelled = false;
    let obs: MutationObserver | undefined;
    void import('./welcome/fallback/posterFrames')
      .then((m) => {
        if (cancelled) return;
        const root = document.documentElement;
        const draw = () => m.drawCorePosterFrame(el, root.classList.contains('dark'), isOpen);
        draw();
        obs = new MutationObserver(draw);
        obs.observe(root, { attributes: true, attributeFilter: ['class'] });
      })
      .catch(() => { /* CSS poster remains */ });
    return () => { cancelled = true; obs?.disconnect(); };
  }, [isOpen]);

  const running = snap.status === 'running' || snap.status === 'paused';
  const arm = (e: React.SyntheticEvent) => welcomeAudioPort.arm(e.nativeEvent);

  const onBoardClick = (e: React.MouseEvent<HTMLFieldSetElement>) => {
    const t = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-piece],button[data-window],button[data-edit]');
    if (!t) return;
    requestStageActivation();
    const d = t.dataset;
    if (!hintedRef.current && !soundEnabled && !window.matchMedia?.('(prefers-reduced-motion:reduce)').matches) {
      hintedRef.current = true;
      setSoundHint(true);
      setTimeout(() => setSoundHint(false), 480);
    }
    if (d.piece) {
      if (e.nativeEvent.isTrusted && !running) welcomeAudioPort.tap(welcomeClock.now());
      sendHeroCommand({ type: 'piece', piece: d.piece as Piece });
    } else if (d.window) sendHeroCommand({ type: 'window', windowId: d.window as WindowId });
    else if (d.edit) {
      if (d.edit === 'run') void import('./welcome/fx/welcome-fx').catch(() => {});
      sendHeroCommand({ type: d.edit as 'snap' | 'swap' | 'undo' | 'run' | 'reset' });
    }
  };

  return (
    <fieldset
      data-testid="welcome-command-core"
      data-vault-open={isOpen ? 'true' : 'false'}
      onPointerDown={arm}
      onKeyDown={arm}
      onClick={onBoardClick}
      className={`wx-board ${poweredOn ? 'opacity-100' : 'opacity-0'}`}
    >
      <legend className="sr-only">Make Room 25-minute study plan board</legend>

      <div className="wx-board-head">
        <div className="wx-board-tools">
          <button
            type="button"
            data-testid="hero-sound-cue"
            data-sound-hint={soundHint ? 'true' : undefined}
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? 'Sound on' : 'Sound off'}
            onClick={(e) => {
              if (soundEnabled) welcomeAudioPort.mute();
              else { arm(e); welcomeAudioPort.markExternalCue(welcomeClock.now()); }
              toggleSound();
            }}
            className="wx-board-btn"
          >
            {soundEnabled ? 'SFX ON' : 'SFX OFF'}
          </button>
          <button
            type="button"
            data-testid="armor-vault-trigger"
            aria-expanded={isOpen}
            onClick={() => { requestStageActivation(); setIsOpen((v) => !v); }}
            className="wx-board-btn"
          >
            {isOpen ? 'Close view' : 'Preview'}
          </button>
        </div>

        <output data-testid="armor-vault-readout" aria-live="off" className="wx-board-readout">
          {isOpen ? `${snap.level * 500 + snap.inLevel} XP · ${snap.xpPct}%` : `LV ${snap.level} · ${snap.inLevel}/500 · ${snap.rank}`}
        </output>

        <div className="wx-board-tools">
          <button type="button" data-edit="snap" aria-pressed={snap.mode === 'snap'} className="wx-board-btn">
            Snap
          </button>
          <button type="button" data-edit="swap" className="wx-board-btn">
            Swap
          </button>
          <button type="button" data-edit="reset" className="wx-board-btn">
            Reset
          </button>
        </div>
      </div>

      <div className="wx-windows" data-early={snap.cut === 2 ? 'true' : 'false'}>
        <canvas
          ref={anchorRef}
          data-testid="monolith-canvas"
          data-webgl-core="true"
          aria-hidden="true"
          className="wx-board-canvas"
        />
        {(['a', 'b'] as const).map((id) => {
          const list = id === 'a' ? snap.a : snap.b;
          const cap = id === 'a' ? snap.cut : 5 - snap.cut;
          const used = list.reduce((n, p) => n + (p === 'F' ? 2 : 1), 0);
          return (
            <button
              key={id}
              type="button"
              data-window={id}
              aria-pressed={snap.active === id}
              aria-label={`${id === 'a' ? 'Before' : 'After'} call window, ${used} of ${cap} slots used`}
              className={`wx-win wx-win-${id}`}
            >
              <span className="wx-win-meta">{cap * 5}m · {used}/{cap}</span>
              <span className="wx-win-slots">
                {list.length ? list.map((p) => PIECE_LABEL[p]).join(' → ') : 'Empty'}
              </span>
            </button>
          );
        })}
      </div>

      <div className="wx-board-status" aria-live="polite">
        <span className="wx-status-primary">{snap.headline}</span>
        <span className="wx-status-secondary">{snap.subline}</span>
      </div>

      <div className="wx-keybed">
        {HERO_CHIP_SEEDS.map((chip) => {
          const active = snap.a.includes(chip.piece) || snap.b.includes(chip.piece);
          return (
            <button
              key={chip.piece}
              type="button"
              data-testid={`core-satellite-${chip.suffix}`}
              data-piece={chip.piece}
              data-active={active ? 'true' : 'false'}
              aria-pressed={active}
              className={`wx-chip${active ? ' is-placed' : ''}`}
            >
              <span
                aria-hidden="true"
                data-testid={`core-switch-led-${chip.suffix}`}
                className="wx-chip-led"
              />
              <span className="wx-chip-label">{PIECE_LABEL[chip.piece]}</span>
              <span className="wx-chip-mins">{chip.mins}</span>
            </button>
          );
        })}
        <button type="button" data-edit="undo" disabled={!running && !snap.canUndo} className="wx-board-btn wx-btn-undo">
          {running ? 'Cancel' : 'Undo'}
        </button>
        <button type="button" data-edit="run" className="wx-board-btn wx-btn-run">
          {runButtonLabel(snap.status, snap.runKind)}
        </button>
      </div>
    </fieldset>
  );
};

export default CommandCore;
