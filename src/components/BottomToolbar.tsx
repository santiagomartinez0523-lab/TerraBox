import React, { useEffect, useRef, useState } from 'react';
import {
  BRUSH_SIZES,
  BrushSizeId,
  CIV_TOOLS,
  CREATURE_TOOLS,
  NATURE_TOOLS,
  TERRAIN_TOOLS,
  ToolbarTab,
  ToolId,
  WorldPreset,
} from '../engine/types';
import { PresetPreviewIcon, ToolPixelIcon, WorldGlobeIcon } from './PixelIcons';

interface BottomToolbarProps {
  activeTab: ToolbarTab;
  activeTool: ToolId;
  activeBrushSize: BrushSizeId;
  currentPreset: WorldPreset;
  onSelectTab: (tab: ToolbarTab) => void;
  onSelectTool: (tool: ToolId) => void;
  onSelectBrushSize: (size: BrushSizeId) => void;
  onGenerateWorld: (preset: WorldPreset) => void;
}

const PRESET_OPTIONS: Array<{ id: WorldPreset; label: string; desc: string }> = [
  { id: 'continent', label: 'Continente', desc: 'Gran masa central y cordilleras' },
  { id: 'archipelago', label: 'Archipiélago', desc: 'Islas variadas y estrechos' },
  { id: 'ring', label: 'Anillo', desc: 'Atolón circular con laguna' },
];

export const BottomToolbar: React.FC<BottomToolbarProps> = ({
  activeTab,
  activeTool,
  activeBrushSize,
  currentPreset,
  onSelectTab,
  onSelectTool,
  onSelectBrushSize,
  onGenerateWorld,
}) => {
  const [worldMenuOpen, setWorldMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!worldMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        (!triggerRef.current || !triggerRef.current.contains(target))
      ) {
        setWorldMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [worldMenuOpen]);

  const visibleTools =
    activeTab === 'terrain'
      ? TERRAIN_TOOLS
      : activeTab === 'nature'
      ? NATURE_TOOLS
      : activeTab === 'civ'
      ? CIV_TOOLS
      : CREATURE_TOOLS;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center px-3 pb-3">
      <div className="pointer-events-auto relative flex max-w-full flex-col items-center">
        {/* Upward "Nuevo Mundo" preset selector popover */}
        {worldMenuOpen && (
          <div
            ref={menuRef}
            className="pixel-panel mb-2.5 w-[310px] sm:w-[348px] p-3"
            role="dialog"
            aria-label="Generar nuevo mundo"
          >
            <div className="mb-2.5 flex items-center justify-between border-b-2 border-[#0c111a] pb-2">
              <span className="font-pixel text-xs text-[#f8d264]">Nuevo Mundo</span>
              <span className="text-[11px] text-[#8a9cb5]">Elige forma del mapa</span>
            </div>

            <div className="flex flex-col gap-1.5">
              {PRESET_OPTIONS.map((opt) => {
                const isCurrent = currentPreset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onGenerateWorld(opt.id);
                      setWorldMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 px-2.5 py-2 text-left cursor-pointer ${
                      isCurrent ? 'pixel-btn-active' : 'pixel-btn'
                    }`}
                  >
                    <div className="shrink-0 border-2 border-[#090d14] bg-[#0e1826]">
                      <PresetPreviewIcon preset={opt.id} className="h-8 w-11 block" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-pixel text-xs text-[#f0f5fa] leading-tight">
                        {opt.label}
                      </div>
                      <div className="text-[11px] text-[#9bb0c9] truncate mt-0.5">
                        {opt.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* WorldBox-style category tabs seated cleanly above the main dock */}
        <div
          className="flex items-end gap-1.5 self-start ml-2 -mb-[2px] relative z-10 max-w-[calc(100vw-32px)] overflow-x-auto"
          role="tablist"
          aria-label="Categorías de poderes"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'terrain'}
            onClick={() => onSelectTab('terrain')}
            className={`px-3 py-1.5 font-pixel text-[11px] whitespace-nowrap shrink-0 cursor-pointer border-2 border-b-0 ${
              activeTab === 'terrain'
                ? 'bg-[#161d29] border-[#090d14] text-[#f8d264] shadow-[inset_0_2px_0_0_#f4b942]'
                : 'bg-[#111722] border-[#090d14] text-[#8ea1ba] hover:text-[#d5e0ee] hover:bg-[#192231]'
            }`}
          >
            Terreno
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'nature'}
            onClick={() => onSelectTab('nature')}
            className={`px-3 py-1.5 font-pixel text-[11px] whitespace-nowrap shrink-0 cursor-pointer border-2 border-b-0 ${
              activeTab === 'nature'
                ? 'bg-[#161d29] border-[#090d14] text-[#ff9f43] shadow-[inset_0_2px_0_0_#ff7b24]'
                : 'bg-[#111722] border-[#090d14] text-[#8ea1ba] hover:text-[#d5e0ee] hover:bg-[#192231]'
            }`}
          >
            Naturaleza y Desastres
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'civ'}
            onClick={() => onSelectTab('civ')}
            className={`px-3 py-1.5 font-pixel text-[11px] whitespace-nowrap shrink-0 cursor-pointer border-2 border-b-0 ${
              activeTab === 'civ'
                ? 'bg-[#161d29] border-[#090d14] text-[#7dd3fc] shadow-[inset_0_2px_0_0_#38bdf8]'
                : 'bg-[#111722] border-[#090d14] text-[#8ea1ba] hover:text-[#d5e0ee] hover:bg-[#192231]'
            }`}
          >
            Civilizaciones
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'creatures'}
            onClick={() => onSelectTab('creatures')}
            className={`px-3 py-1.5 font-pixel text-[11px] whitespace-nowrap shrink-0 cursor-pointer border-2 border-b-0 ${
              activeTab === 'creatures'
                ? 'bg-[#161d29] border-[#090d14] text-[#a3e635] shadow-[inset_0_2px_0_0_#84cc16]'
                : 'bg-[#111722] border-[#090d14] text-[#8ea1ba] hover:text-[#d5e0ee] hover:bg-[#192231]'
            }`}
          >
            Criaturas y Monstruos
          </button>
        </div>

        {/* Main WorldBox-style floating retro dock */}
        <div className="pixel-panel flex max-w-[calc(100vw-24px)] items-center gap-2 overflow-x-auto px-2.5 py-2">
          {/* Active category tools */}
          <div
            className="flex items-center gap-1.5 shrink-0"
            role="group"
            aria-label={
              activeTab === 'terrain'
                ? 'Herramientas de terreno'
                : activeTab === 'nature'
                ? 'Naturaleza y desastres'
                : activeTab === 'civ'
                ? 'Civilizaciones y diplomacia'
                : 'Criaturas y monstruos'
            }
          >
            {visibleTools.map((tool) => {
              const active = activeTool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => onSelectTool(tool.id)}
                  title={`${tool.label} (${tool.hotkey}) — ${tool.hint}`}
                  className={`group relative flex h-[54px] min-w-[62px] flex-col items-center justify-center gap-1 px-1.5 cursor-pointer shrink-0 ${
                    active ? 'pixel-btn-active' : 'pixel-btn'
                  }`}
                >
                  <span className="absolute top-0.5 right-1 font-mono-num text-[9px] text-[#7c90ab]">
                    {tool.hotkey}
                  </span>
                  <ToolPixelIcon tool={tool.id} className="h-6 w-6 pixelated" />
                  <span
                    className={`text-[10px] leading-none font-semibold whitespace-nowrap ${
                      active ? 'text-[#f8d264]' : 'text-[#cad6e6]'
                    }`}
                  >
                    {tool.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="h-10 w-[2px] shrink-0 bg-[#0c111a]" aria-hidden="true" />

          {/* Brush / Group size selector */}
          <div className="flex flex-col gap-1 shrink-0" role="group" aria-label="Tamaño de pincel">
            <span className="text-[10px] font-semibold text-[#899db8] leading-none px-0.5">
              {activeTab === 'civ' || activeTab === 'creatures'
                ? 'Grupo'
                : activeTab === 'nature'
                ? 'Área'
                : 'Pincel'}
            </span>
            <div className="flex items-center gap-1">
              {BRUSH_SIZES.map((brush, idx) => {
                const active = activeBrushSize === brush.id;
                const dotSize = idx === 0 ? 4 : idx === 1 ? 7 : idx === 2 ? 10 : 13;
                return (
                  <button
                    key={brush.id}
                    type="button"
                    onClick={() => onSelectBrushSize(brush.id)}
                    title={`Tamaño ${brush.label}`}
                    className={`flex h-9 min-w-[44px] flex-col items-center justify-center gap-0.5 px-1.5 cursor-pointer shrink-0 ${
                      active ? 'pixel-btn-active text-[#f8d264]' : 'pixel-btn text-[#c0cfe0]'
                    }`}
                  >
                    <span
                      className="block border border-[#090d14]"
                      style={{
                        width: `${dotSize}px`,
                        height: `${dotSize}px`,
                        backgroundColor: active ? '#f8d264' : '#9ab0cc',
                      }}
                    />
                    <span className="text-[9px] font-mono-num leading-none whitespace-nowrap">
                      {brush.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="h-10 w-[2px] shrink-0 bg-[#0c111a]" aria-hidden="true" />

          {/* New World generator toggle */}
          <button
            ref={triggerRef}
            type="button"
            onClick={() => setWorldMenuOpen((open) => !open)}
            aria-expanded={worldMenuOpen}
            title="Generar nuevo mundo procedural"
            className={`flex h-[54px] items-center gap-2 px-3 shrink-0 cursor-pointer whitespace-nowrap ${
              worldMenuOpen ? 'pixel-btn-active text-[#f8d264]' : 'pixel-btn-primary'
            }`}
          >
            <WorldGlobeIcon className="h-6 w-6 shrink-0" />
            <div className="flex flex-col items-start text-left">
              <span className="font-pixel text-[11px] leading-tight">Nuevo</span>
              <span className="font-pixel text-[11px] leading-tight">Mundo</span>
            </div>
          </button>
        </div>

        {/* Subtle flat control hint below dock on larger screens */}
        <p className="mt-1.5 hidden md:block text-[11px] text-[#99afc9]/85 tracking-wide drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]">
          Rueda: Zoom · Clic Der. / Espacio / WASD: Mover · Tab: Pestaña · B: Fronteras · 1–6: Poderes
        </p>
      </div>
    </div>
  );
};
