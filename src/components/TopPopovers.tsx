import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Cloud,
  Crosshair,
  Download,
  Flag,
  FolderOpen,
  Globe,
  Save,
  X,
} from 'lucide-react';
import { WORLD_SIZES, WorldPreset, WorldSizeId } from '../engine/types';
import { PresetPreviewIcon } from './PixelIcons';

const PRESET_OPTIONS: Array<{ id: WorldPreset; label: string; desc: string }> = [
  { id: 'continent', label: 'Continente', desc: 'Gran masa central y cordilleras' },
  { id: 'archipelago', label: 'Archipiélago', desc: 'Islas variadas y estrechos' },
  { id: 'ring', label: 'Anillo', desc: 'Atolón circular con laguna' },
];

interface NewWorldPopoverProps {
  currentPreset: WorldPreset;
  currentSize: WorldSizeId;
  onGenerateWorld: (preset: WorldPreset, size: WorldSizeId) => void;
  onClose: () => void;
}

export const NewWorldPopover: React.FC<NewWorldPopoverProps> = React.memo(
  ({ currentPreset, currentSize, onGenerateWorld, onClose }) => {
    const [pendingSize, setPendingSize] = useState<WorldSizeId>(currentSize);
    const panelRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
      setPendingSize(currentSize);
    }, [currentSize]);

    useEffect(() => {
      const handlePointerDown = (e: PointerEvent) => {
        const target = e.target as HTMLElement | null;
        if (!target) return;
        if (target.closest('[data-popover-trigger="true"]')) return;
        if (panelRef.current && !panelRef.current.contains(target)) {
          onClose();
        }
      };
      window.addEventListener('pointerdown', handlePointerDown);
      return () => window.removeEventListener('pointerdown', handlePointerDown);
    }, [onClose]);

    return (
      <aside
        ref={panelRef}
        role="dialog"
        aria-label="Generar nuevo mundo"
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto pixel-panel fixed top-14 right-3 z-30 w-[308px] sm:w-[336px] text-[#e6edf5]"
      >
        <div className="flex items-center justify-between gap-2 border-b-2 border-[#090d14] bg-[#1a2333] px-3 py-2">
          <div className="flex items-center gap-2 min-w-0">
            <Globe className="h-4 w-4 shrink-0 text-[#f8d264]" />
            <h2 className="font-pixel text-xs text-[#f8d264] whitespace-nowrap">
              Nuevo Mundo
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar menú de nuevo mundo"
            title="Cerrar (Esc)"
            className="pixel-btn flex h-6 w-6 items-center justify-center text-[#9db0c9] hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="p-3">
          {/* 1. World Size Selector */}
          <div className="mb-3">
            <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-[#9cb0c9]">
              <span>1. Tamaño del mapa</span>
              <span className="font-mono-num text-[#7c94b3]">
                {WORLD_SIZES.find((s) => s.id === pendingSize)?.desc}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {WORLD_SIZES.map((sz) => {
                const active = pendingSize === sz.id;
                return (
                  <button
                    key={sz.id}
                    type="button"
                    onClick={() => setPendingSize(sz.id)}
                    className={`flex flex-col items-center justify-center gap-0.5 px-1.5 py-1.5 cursor-pointer ${
                      active ? 'pixel-btn-active text-[#f8d264]' : 'pixel-btn text-[#c8d5e6]'
                    }`}
                  >
                    <span className="font-pixel text-[9px] whitespace-nowrap">{sz.label}</span>
                    <span className="font-mono-num text-[9px] text-[#8ea5c2]">
                      {sz.width}×{sz.height}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. World Shape Presets */}
          <div className="mb-1.5 text-[10px] font-semibold text-[#9cb0c9]">
            2. Elige forma para generar
          </div>
          <div className="flex flex-col gap-1.5">
            {PRESET_OPTIONS.map((opt) => {
              const isCurrent = currentPreset === opt.id && currentSize === pendingSize;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onGenerateWorld(opt.id, pendingSize);
                    onClose();
                  }}
                  className={`flex w-full items-center gap-2.5 px-2.5 py-2 text-left cursor-pointer ${
                    isCurrent ? 'pixel-btn-active' : 'pixel-btn'
                  }`}
                >
                  <div className="shrink-0 border-2 border-[#090d14] bg-[#0e1826]">
                    <PresetPreviewIcon preset={opt.id} className="h-7 w-10 block" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-pixel text-[11px] text-[#f0f5fa] leading-tight">
                      {opt.label}
                    </div>
                    <div className="text-[11px] text-[#9bb0c9] truncate mt-0.5">
                      {opt.id === 'continent' && pendingSize !== 'normal'
                        ? 'Múltiples continentes, mares y cordilleras'
                        : opt.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </aside>
    );
  }
);

NewWorldPopover.displayName = 'NewWorldPopover';

interface SaveLoadPopoverProps {
  hasSave: boolean;
  showBorders: boolean;
  showClouds: boolean;
  canInstallPWA?: boolean;
  onInstallPWA?: () => void;
  onSaveWorld: () => void;
  onLoadWorld: () => void;
  onScreenshot: () => void;
  onToggleBorders: () => void;
  onToggleClouds: () => void;
  onRecenter: () => void;
  onClose: () => void;
}

export const SaveLoadPopover: React.FC<SaveLoadPopoverProps> = React.memo(
  ({
    hasSave,
    showBorders,
    showClouds,
    canInstallPWA,
    onInstallPWA,
    onSaveWorld,
    onLoadWorld,
    onScreenshot,
    onToggleBorders,
    onToggleClouds,
    onRecenter,
    onClose,
  }) => {
    const panelRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
      const handlePointerDown = (e: PointerEvent) => {
        const target = e.target as HTMLElement | null;
        if (!target) return;
        if (target.closest('[data-popover-trigger="true"]')) return;
        if (panelRef.current && !panelRef.current.contains(target)) {
          onClose();
        }
      };
      window.addEventListener('pointerdown', handlePointerDown);
      return () => window.removeEventListener('pointerdown', handlePointerDown);
    }, [onClose]);

    return (
      <aside
        ref={panelRef}
        role="dialog"
        aria-label="Guardar, cargar y vista"
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto pixel-panel fixed top-14 right-3 z-30 w-[256px] text-[#e6edf5]"
      >
        <div className="flex items-center justify-between gap-2 border-b-2 border-[#090d14] bg-[#1a2333] px-3 py-2">
          <div className="flex items-center gap-2 min-w-0">
            <Save className="h-3.5 w-3.5 shrink-0 text-[#86efac]" />
            <h2 className="font-pixel text-xs text-[#f8d264] whitespace-nowrap">
              Archivo y Vista
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar menú de archivo"
            title="Cerrar (Esc)"
            className="pixel-btn flex h-6 w-6 items-center justify-center text-[#9db0c9] hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="p-2.5 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => {
              onSaveWorld();
              onClose();
            }}
            className="pixel-btn flex h-8 w-full items-center gap-2.5 px-2.5 text-xs text-[#e2ecf8] cursor-pointer"
          >
            <Save className="h-3.5 w-3.5 shrink-0 text-[#86efac]" />
            <span className="font-medium">Guardar mundo</span>
          </button>

          <button
            type="button"
            disabled={!hasSave}
            onClick={() => {
              onLoadWorld();
              onClose();
            }}
            className={`pixel-btn flex h-8 w-full items-center gap-2.5 px-2.5 text-xs ${
              hasSave
                ? 'text-[#e2ecf8] cursor-pointer'
                : 'text-[#5b6b82] opacity-50 cursor-not-allowed'
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#f8d264]" />
            <span className="font-medium">
              {hasSave ? 'Cargar mundo guardado' : 'Sin mundo guardado'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onScreenshot();
              onClose();
            }}
            className="pixel-btn flex h-8 w-full items-center gap-2.5 px-2.5 text-xs text-[#e2ecf8] cursor-pointer"
          >
            <Camera className="h-3.5 w-3.5 shrink-0 text-[#7dd3fc]" />
            <span className="font-medium">Descargar captura PNG</span>
          </button>

          <div className="my-1 h-[2px] w-full bg-[#0c111a]" aria-hidden="true" />

          <button
            type="button"
            aria-pressed={showBorders}
            onClick={onToggleBorders}
            className={`flex h-8 w-full items-center justify-between px-2.5 text-xs cursor-pointer ${
              showBorders ? 'pixel-btn-active text-[#f8d264]' : 'pixel-btn text-[#9bb0c9]'
            }`}
          >
            <span className="flex items-center gap-2">
              <Flag className="h-3.5 w-3.5 shrink-0" />
              <span>Fronteras (B)</span>
            </span>
            <span className="font-pixel text-[9px]">{showBorders ? 'SÍ' : 'NO'}</span>
          </button>

          <button
            type="button"
            aria-pressed={showClouds}
            onClick={onToggleClouds}
            className={`flex h-8 w-full items-center justify-between px-2.5 text-xs cursor-pointer ${
              showClouds ? 'pixel-btn-active text-[#bae6fd]' : 'pixel-btn text-[#9bb0c9]'
            }`}
          >
            <span className="flex items-center gap-2">
              <Cloud className="h-3.5 w-3.5 shrink-0" />
              <span>Nubes (C)</span>
            </span>
            <span className="font-pixel text-[9px]">{showClouds ? 'SÍ' : 'NO'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onRecenter();
              onClose();
            }}
            className="pixel-btn flex h-8 w-full items-center gap-2.5 px-2.5 text-xs text-[#e2ecf8] cursor-pointer"
          >
            <Crosshair className="h-3.5 w-3.5 shrink-0 text-[#f8d264]" />
            <span className="font-medium">Centrar mapa (R)</span>
          </button>

          {canInstallPWA && onInstallPWA && (
            <>
              <div className="my-1 h-[2px] w-full bg-[#0c111a]" aria-hidden="true" />
              <button
                type="button"
                onClick={() => {
                  onInstallPWA();
                  onClose();
                }}
                className="pixel-btn-primary flex h-8 w-full items-center justify-center gap-2 px-2.5 text-xs font-pixel cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                <span>Instalar App</span>
              </button>
            </>
          )}
        </div>
      </aside>
    );
  }
);

SaveLoadPopover.displayName = 'SaveLoadPopover';
