import React, { useEffect } from 'react';
import { WORLD_SIZES, WORLD_SIZE_MAP, WorldPreset, WorldSizeId } from '../engine/types';
import { EonTerraLogo, PresetPreviewIcon } from './PixelIcons';

interface TitleOverlayProps {
  selectedPreset: WorldPreset;
  selectedSize: WorldSizeId;
  onSelectPreset: (preset: WorldPreset) => void;
  onSelectSize: (size: WorldSizeId) => void;
  onStart: () => void;
}

const PRESETS: Array<{ id: WorldPreset; label: string }> = [
  { id: 'continent', label: 'Continente' },
  { id: 'archipelago', label: 'Archipiélago' },
  { id: 'ring', label: 'Anillo' },
];

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  selectedPreset,
  selectedSize,
  onSelectPreset,
  onSelectSize,
  onStart,
}) => {
  const activeSizeSpec = WORLD_SIZE_MAP[selectedSize];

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

      <div className="relative z-10 flex w-full max-w-[468px] flex-col items-center text-center">
        <EonTerraLogo className="w-[300px] sm:w-[340px] h-auto drop-shadow-[0_6px_0_rgba(6,10,18,0.85)]" />

        <div className="pixel-panel mt-5 w-full p-4">
          <div className="mb-2 flex items-center justify-between text-xs text-[#9eb2cb]">
            <span>Tamaño del mundo</span>
            <span className="font-mono-num text-[#f8d264]">
              {activeSizeSpec.width} × {activeSizeSpec.height} tiles
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 mb-3.5">
            {WORLD_SIZES.map((sz) => {
              const active = selectedSize === sz.id;
              return (
                <button
                  key={sz.id}
                  type="button"
                  onClick={() => onSelectSize(sz.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 px-2 py-2 cursor-pointer ${
                    active ? 'pixel-btn-active text-[#f8d264]' : 'pixel-btn text-[#c8d5e6]'
                  }`}
                >
                  <span className="font-pixel text-[10px] whitespace-nowrap">{sz.label}</span>
                  <span className="font-mono-num text-[10px] text-[#8fa5c2]">
                    {sz.width}×{sz.height}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mb-2 flex items-center justify-between text-xs text-[#9eb2cb]">
            <span>Forma del mundo</span>
            <span className="text-[11px] text-[#7c92ad]">{activeSizeSpec.desc}</span>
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
