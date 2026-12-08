import React, { useEffect } from 'react';
import { WorldPreset } from '../engine/types';
import { PresetPreviewIcon, TerraBoxLogo } from './PixelIcons';

interface TitleOverlayProps {
  selectedPreset: WorldPreset;
  onSelectPreset: (preset: WorldPreset) => void;
  onStart: () => void;
}

const PRESETS: Array<{ id: WorldPreset; label: string }> = [
  { id: 'continent', label: 'Continente' },
  { id: 'archipelago', label: 'Archipiélago' },
  { id: 'ring', label: 'Anillo' },
];

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  selectedPreset,
  onSelectPreset,
  onStart,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onStart();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStart]);

  return (
    <div className="fixed inset-0 z-30 flex flex-col items-center justify-center px-4">
      {/* Measured contrast scrim over live animated world (no backdrop-filter) */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(8, 16, 28, 0.72) 0%, rgba(8, 16, 28, 0.35) 58%, rgba(6, 12, 22, 0.62) 100%)',
        }}
      />

      <div className="relative z-10 flex w-full max-w-[460px] flex-col items-center text-center">
        <TerraBoxLogo className="w-[300px] sm:w-[340px] h-auto drop-shadow-[0_6px_0_rgba(6,10,18,0.85)]" />

        <div className="pixel-panel mt-5 w-full p-4">
          <div className="mb-2.5 flex items-center justify-between text-xs text-[#9eb2cb]">
            <span>Forma del mundo</span>
            <span className="font-mono-num text-[#7c92ad]">200 × 140 tiles</span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {PRESETS.map((preset) => {
              const active = selectedPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectPreset(preset.id)}
                  className={`flex flex-col items-center gap-1.5 p-2 cursor-pointer ${
                    active ? 'pixel-btn-active text-[#f8d264]' : 'pixel-btn text-[#c8d5e6]'
                  }`}
                >
                  <div className="border-2 border-[#090d14] bg-[#0d1624]">
                    <PresetPreviewIcon preset={preset.id} className="h-8 w-12 block" />
                  </div>
                  <span className="font-pixel text-[10px] whitespace-nowrap">{preset.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onStart}
            className="pixel-btn-primary mt-4 flex h-12 w-full items-center justify-center font-pixel text-sm tracking-wide cursor-pointer"
          >
            Entrar al Mundo
          </button>
        </div>

        <p className="mt-4 text-xs text-[#d6e3f2] drop-shadow-[0_2px_0_rgba(6,10,18,0.95)]">
          Rueda: Zoom · Clic Der. / Espacio / WASD: Mover · Clic Izq.: Pintar
        </p>
      </div>
    </div>
  );
};
