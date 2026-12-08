import React from 'react';
import {
  Camera,
  Cloud,
  Crosshair,
  Flag,
  FolderOpen,
  Minus,
  Pause,
  Play,
  Plus,
  Save,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { HudSnapshot, SimSpeed, TILE_NAMES, WorldBannerEvent } from '../engine/types';

interface TopHudProps {
  hud: HudSnapshot;
  speed: SimSpeed;
  muted: boolean;
  showBorders: boolean;
  showClouds: boolean;
  hasSave: boolean;
  bannerEvent: WorldBannerEvent | null;
  onChangeSpeed: (speed: SimSpeed) => void;
  onToggleBorders: () => void;
  onToggleClouds: () => void;
  onSaveWorld: () => void;
  onLoadWorld: () => void;
  onScreenshot: () => void;
  onToggleMute: () => void;
  onRecenter: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
}

const SPEED_OPTIONS: Array<{ value: SimSpeed; label: string; title: string }> = [
  { value: 0, label: 'Pausa', title: 'Pausar simulación (P)' },
  { value: 1, label: '1x', title: 'Velocidad normal' },
  { value: 2, label: '2x', title: 'Velocidad rápida' },
  { value: 5, label: '5x', title: 'Velocidad ultra rápida' },
];

export const TopHud: React.FC<TopHudProps> = ({
  hud,
  speed,
  muted,
  showBorders,
  showClouds,
  hasSave,
  bannerEvent,
  onChangeSpeed,
  onToggleBorders,
  onToggleClouds,
  onSaveWorld,
  onLoadWorld,
  onScreenshot,
  onToggleMute,
  onRecenter,
  onZoomIn,
  onZoomOut,
}) => {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-col items-center p-3 gap-2">
      <div className="flex w-full items-start justify-between gap-2">
        {/* Left: Compact speed + Year / FPS / Population bar */}
        <div className="pointer-events-auto pixel-panel flex flex-wrap items-center gap-2 px-2.5 py-1.5">
          <div className="flex items-center gap-1" role="group" aria-label="Velocidad de simulación">
            {SPEED_OPTIONS.map((opt) => {
              const active = speed === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  title={opt.title}
                  onClick={() => onChangeSpeed(opt.value)}
                  className={`flex h-8 items-center justify-center gap-1 px-2 text-xs font-pixel whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'pixel-btn-active text-[#f8d264]' : 'pixel-btn text-[#c8d5e6]'
                  }`}
                >
                  {opt.value === 0 ? (
                    <Pause className="h-3.5 w-3.5" />
                  ) : opt.value === 1 ? (
                    <Play className="h-3 w-3" />
                  ) : null}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          <div className="h-5 w-[2px] bg-[#0c111a]" aria-hidden="true" />

          {/* Unboxed tabular-nums metrics */}
          <div className="flex items-center gap-2 px-1 text-xs text-[#d6e1ee] whitespace-nowrap">
            <span className="font-mono-num">
              <span className="text-[#8a9bb3] mr-1">Año</span>
              <strong className="text-[#f8d264] font-bold">{hud.year}</strong>
            </span>
            <span className="text-[#4a5b73]" aria-hidden="true">
              ·
            </span>
            <span className="font-mono-num">
              <strong className="text-[#e6edf5] font-bold">{hud.fps}</strong>
              <span className="text-[#8a9bb3] ml-1">FPS</span>
            </span>
            {hud.totalPopulation > 0 && (
              <>
                <span className="text-[#4a5b73]" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono-num">
                  <span className="text-[#8a9bb3] mr-1">Pob</span>
                  <strong className="text-[#7dd3fc] font-bold">{hud.totalPopulation}</strong>
                </span>
              </>
            )}
            {hud.hoverTile !== null && (
              <>
                <span className="hidden xl:inline text-[#4a5b73]" aria-hidden="true">
                  ·
                </span>
                <span className="hidden xl:inline text-[#b7c7db]">
                  {hud.hoverKingdomName
                    ? `${hud.hoverKingdomName} (${TILE_NAMES[hud.hoverTile]})`
                    : TILE_NAMES[hud.hoverTile]}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Right: Borders, Clouds, Save/Load, PNG Export, Zoom, Recenter & Mute */}
        <div className="pointer-events-auto pixel-panel flex items-center gap-1 px-2 py-1.5">
          {/* Map overlay toggles */}
          <button
            type="button"
            onClick={onToggleBorders}
            title="Mostrar u ocultar fronteras y nombres de reinos (B)"
            aria-pressed={showBorders}
            className={`flex h-8 items-center gap-1.5 px-2 text-xs whitespace-nowrap shrink-0 cursor-pointer ${
              showBorders ? 'pixel-btn-active text-[#f8d264]' : 'pixel-btn text-[#9bb0c9]'
            }`}
          >
            <Flag className="h-3.5 w-3.5" />
            <span className="hidden lg:inline font-medium">Fronteras</span>
          </button>

          <button
            type="button"
            onClick={onToggleClouds}
            title="Mostrar u ocultar nubes (C)"
            aria-pressed={showClouds}
            className={`flex h-8 items-center gap-1.5 px-2 text-xs whitespace-nowrap shrink-0 cursor-pointer ${
              showClouds ? 'pixel-btn-active text-[#bae6fd]' : 'pixel-btn text-[#9bb0c9]'
            }`}
          >
            <Cloud className="h-3.5 w-3.5" />
            <span className="hidden xl:inline font-medium">Nubes</span>
          </button>

          <div className="mx-0.5 h-5 w-[2px] bg-[#0c111a]" aria-hidden="true" />

          {/* Save / Load / PNG Screenshot */}
          <button
            type="button"
            onClick={onSaveWorld}
            title="Guardar mundo en el navegador"
            aria-label="Guardar mundo"
            className="pixel-btn flex h-8 items-center gap-1 px-2 text-xs text-[#d6e1ee] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5 text-[#86efac]" />
            <span className="hidden xl:inline font-medium">Guardar</span>
          </button>

          <button
            type="button"
            onClick={onLoadWorld}
            disabled={!hasSave}
            title={hasSave ? 'Cargar mundo guardado' : 'Aún no hay un mundo guardado'}
            aria-label="Cargar mundo"
            className={`pixel-btn flex h-8 items-center gap-1 px-2 text-xs whitespace-nowrap shrink-0 ${
              hasSave
                ? 'text-[#d6e1ee] cursor-pointer'
                : 'text-[#5b6b82] opacity-50 cursor-not-allowed'
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5 text-[#f8d264]" />
            <span className="hidden xl:inline font-medium">Cargar</span>
          </button>

          <button
            type="button"
            onClick={onScreenshot}
            title="Descargar captura PNG del mapa"
            aria-label="Descargar captura PNG del mapa"
            className="pixel-btn flex h-8 w-8 items-center justify-center text-[#d6e1ee] shrink-0 cursor-pointer"
          >
            <Camera className="h-3.5 w-3.5 text-[#7dd3fc]" />
          </button>

          <div className="mx-0.5 h-5 w-[2px] bg-[#0c111a]" aria-hidden="true" />

          {/* Camera Zoom & Recenter */}
          <button
            type="button"
            onClick={onZoomOut}
            title="Alejar cámara"
            aria-label="Alejar cámara"
            className="pixel-btn hidden sm:flex h-8 w-8 items-center justify-center text-[#c8d5e6] cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="font-mono-num hidden md:inline w-10 text-center text-[11px] text-[#9eb1c9] select-none">
            {hud.zoomPercent}%
          </span>
          <button
            type="button"
            onClick={onZoomIn}
            title="Acercar cámara"
            aria-label="Acercar cámara"
            className="pixel-btn hidden sm:flex h-8 w-8 items-center justify-center text-[#c8d5e6] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onRecenter}
            title="Centrar mapa (R)"
            aria-label="Centrar mapa"
            className="pixel-btn flex h-8 w-8 items-center justify-center text-[#f8d264] cursor-pointer"
          >
            <Crosshair className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            title={muted ? 'Activar sonido 8-bit' : 'Silenciar sonido 8-bit'}
            aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
            className="pixel-btn flex h-8 w-8 items-center justify-center text-[#c8d5e6] cursor-pointer"
          >
            {muted ? (
              <VolumeX className="h-4 w-4 text-[#8c9db5]" />
            ) : (
              <Volume2 className="h-4 w-4 text-[#8cd465]" />
            )}
          </button>
        </div>
      </div>

      {/* Transient World History Event Banner */}
      {bannerEvent && (
        <div
          key={bannerEvent.id}
          className="pixel-panel px-3.5 py-1.5 flex items-center gap-2 text-xs font-pixel text-[#f1f5f9]"
        >
          <span
            className="h-2.5 w-2.5 shrink-0 border border-[#090d14]"
            style={{ backgroundColor: bannerEvent.accent }}
            aria-hidden="true"
          />
          <span>
            Año {bannerEvent.year}: {bannerEvent.text}
          </span>
        </div>
      )}
    </div>
  );
};
