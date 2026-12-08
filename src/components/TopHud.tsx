import React from 'react';
import {
  AlertTriangle,
  Cog,
  EyeOff,
  Globe,
  Navigation,
  Pause,
  Play,
  Save,
  ScrollText,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { HudSnapshot, SimSpeed, WorldBannerEvent } from '../engine/types';

export type TopPopoverId = 'none' | 'new_world' | 'laws' | 'chronicle' | 'save_load';

interface TopHudProps {
  hud: HudSnapshot;
  speed: SimSpeed;
  muted: boolean;
  activePopover: TopPopoverId;
  unreadChronicleCount: number;
  bannerEvent: WorldBannerEvent | null;
  onChangeSpeed: (speed: SimSpeed) => void;
  onTogglePopover: (popover: Exclude<TopPopoverId, 'none'>) => void;
  onFocusEvent: (x: number, y: number, accent: string) => void;
  onToggleMute: () => void;
  onToggleCinemaMode: () => void;
}

const SPEED_OPTIONS: Array<{ value: SimSpeed; label: string; title: string }> = [
  { value: 0, label: 'Pausa', title: 'Pausar simulación (P)' },
  { value: 1, label: '1x', title: 'Velocidad normal' },
  { value: 2, label: '2x', title: 'Velocidad rápida' },
  { value: 5, label: '5x', title: 'Velocidad ultra rápida' },
];

export const TopHud: React.FC<TopHudProps> = React.memo(
  ({
    hud,
    speed,
    muted,
    activePopover,
    unreadChronicleCount,
    bannerEvent,
    onChangeSpeed,
    onTogglePopover,
    onFocusEvent,
    onToggleMute,
    onToggleCinemaMode,
  }) => {
    return (
      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-col items-center p-2.5 gap-1.5">
        <div className="flex w-full items-center justify-between gap-2">
          {/* Left: Slim speed + Year / Population / Kingdoms readout */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto pixel-panel flex items-center gap-1.5 px-2 py-1"
          >
            <div className="flex items-center gap-1" role="group" aria-label="Velocidad">
              {SPEED_OPTIONS.map((opt) => {
                const active = speed === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    title={opt.title}
                    aria-pressed={active}
                    onClick={() => onChangeSpeed(opt.value)}
                    className={`flex h-7 items-center justify-center gap-1 px-1.5 text-[11px] font-pixel whitespace-nowrap shrink-0 cursor-pointer ${
                      active ? 'pixel-btn-active text-[#f8d264]' : 'pixel-btn text-[#c8d5e6]'
                    }`}
                  >
                    {opt.value === 0 ? (
                      <Pause className="h-3 w-3" />
                    ) : opt.value === 1 ? (
                      <Play className="h-2.5 w-2.5" />
                    ) : null}
                    <span className={opt.value === 0 ? 'hidden sm:inline' : ''}>
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="h-4 w-[2px] bg-[#0c111a]" aria-hidden="true" />

            {/* Unboxed tabular-nums stats */}
            <div className="flex items-center gap-1.5 px-1 text-[11px] text-[#d6e1ee] whitespace-nowrap">
              <span className="font-mono-num">
                <span className="text-[#8a9bb3] mr-1">Año</span>
                <strong className="text-[#f8d264] font-bold">{hud.year}</strong>
              </span>
              <span className="text-[#4a5b73]" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-num">
                <span className="text-[#8a9bb3] mr-1">Pob</span>
                <strong className="text-[#7dd3fc] font-bold">{hud.totalPopulation}</strong>
              </span>
              {hud.kingdomCount > 0 && (
                <>
                  <span className="hidden sm:inline text-[#4a5b73]" aria-hidden="true">
                    ·
                  </span>
                  <span className="hidden sm:inline font-mono-num">
                    <span className="text-[#8a9bb3] mr-1">Reinos</span>
                    <strong className="text-[#a3e635] font-bold">{hud.kingdomCount}</strong>
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Right: Compact icon triggers for floating popovers, sound & Cinema Mode */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto pixel-panel flex items-center gap-1 px-1.5 py-1"
          >
            <button
              type="button"
              data-popover-trigger="true"
              onClick={() => onTogglePopover('new_world')}
              aria-expanded={activePopover === 'new_world'}
              aria-label="Nuevo Mundo"
              title="Nuevo Mundo (tamaño y forma)"
              className={`flex h-7 w-7 items-center justify-center shrink-0 cursor-pointer ${
                activePopover === 'new_world'
                  ? 'pixel-btn-active text-[#f8d264]'
                  : 'pixel-btn text-[#86efac]'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              data-popover-trigger="true"
              onClick={() => onTogglePopover('laws')}
              aria-expanded={activePopover === 'laws'}
              aria-label="Reglas del Cosmos"
              title="Reglas del Cosmos (L)"
              className={`flex h-7 w-7 items-center justify-center shrink-0 cursor-pointer ${
                activePopover === 'laws'
                  ? 'pixel-btn-active text-[#f8d264]'
                  : 'pixel-btn text-[#e2c675]'
              }`}
            >
              <Cog className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              data-popover-trigger="true"
              onClick={() => onTogglePopover('chronicle')}
              aria-expanded={activePopover === 'chronicle'}
              aria-label="Crónica del Mundo"
              title="Crónica del Mundo"
              className={`relative flex h-7 w-7 items-center justify-center shrink-0 cursor-pointer ${
                activePopover === 'chronicle'
                  ? 'pixel-btn-active text-[#f8d264]'
                  : 'pixel-btn text-[#d6e1ee]'
              }`}
            >
              <ScrollText className="h-3.5 w-3.5" />
              {unreadChronicleCount > 0 && activePopover !== 'chronicle' && (
                <span className="pointer-events-none absolute -top-1 -right-1 flex h-3.5 min-w-[14px] items-center justify-center border border-[#090d14] bg-[#ef4444] px-0.5 font-mono-num text-[8px] font-bold leading-none text-white">
                  {unreadChronicleCount > 9 ? '9+' : unreadChronicleCount}
                </span>
              )}
            </button>

            <button
              type="button"
              data-popover-trigger="true"
              onClick={() => onTogglePopover('save_load')}
              aria-expanded={activePopover === 'save_load'}
              aria-label="Guardar, cargar y vista"
              title="Guardar / Cargar / Vista"
              className={`flex h-7 w-7 items-center justify-center shrink-0 cursor-pointer ${
                activePopover === 'save_load'
                  ? 'pixel-btn-active text-[#f8d264]'
                  : 'pixel-btn text-[#7dd3fc]'
              }`}
            >
              <Save className="h-3.5 w-3.5" />
            </button>

            <div className="mx-0.5 h-4 w-[2px] bg-[#0c111a]" aria-hidden="true" />

            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? 'Activar sonido 8-bit' : 'Silenciar sonido 8-bit'}
              aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
              className="pixel-btn flex h-7 w-7 items-center justify-center shrink-0 cursor-pointer"
            >
              {muted ? (
                <VolumeX className="h-3.5 w-3.5 text-[#8c9db5]" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-[#8cd465]" />
              )}
            </button>

            <button
              type="button"
              onClick={onToggleCinemaMode}
              title="Modo Cine: ocultar interfaz (H)"
              aria-label="Modo Cine: ocultar interfaz"
              className="pixel-btn flex h-7 w-7 items-center justify-center text-[#c8d5e6] hover:text-[#f8d264] shrink-0 cursor-pointer"
            >
              <EyeOff className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Transient World Event / Disaster Banner with "Ir al evento" */}
        {bannerEvent &&
          (bannerEvent.x !== undefined && bannerEvent.y !== undefined ? (
            <button
              key={bannerEvent.id}
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => onFocusEvent(bannerEvent.x!, bannerEvent.y!, bannerEvent.accent)}
              title="Haz clic para mover la cámara al lugar del evento"
              className={`pointer-events-auto pixel-panel group flex items-center gap-2 px-3 py-1 text-left text-[11px] text-[#f1f5f9] hover:bg-[#1e293d] transition-colors cursor-pointer ${
                bannerEvent.isDisaster ? 'border-[#f59e0b]' : ''
              }`}
            >
              {bannerEvent.isDisaster ? (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#f59e0b]" />
              ) : (
                <span
                  className="h-2 w-2 shrink-0 border border-[#090d14]"
                  style={{ backgroundColor: bannerEvent.accent }}
                  aria-hidden="true"
                />
              )}
              <span className="font-pixel leading-snug">
                <span className="text-[#f8d264] mr-1">Año {bannerEvent.year}:</span>
                <span>{bannerEvent.text}</span>
              </span>
              <span className="ml-1 flex items-center gap-1 border-l border-[#2c3a52] pl-2 font-pixel text-[10px] text-[#7dd3fc] group-hover:text-[#f8d264] whitespace-nowrap shrink-0">
                <Navigation className="h-3 w-3" />
                <span>Ir</span>
              </span>
            </button>
          ) : (
            <div
              key={bannerEvent.id}
              className="pixel-panel px-3 py-1 flex items-center gap-2 text-[11px] font-pixel text-[#f1f5f9]"
            >
              <span
                className="h-2 w-2 shrink-0 border border-[#090d14]"
                style={{ backgroundColor: bannerEvent.accent }}
                aria-hidden="true"
              />
              <span>
                Año {bannerEvent.year}: {bannerEvent.text}
              </span>
            </div>
          ))}
      </div>
    );
  }
);

TopHud.displayName = 'TopHud';
