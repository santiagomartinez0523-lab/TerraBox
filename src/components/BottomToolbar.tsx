import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Hand } from 'lucide-react';
import {
  ALL_TOOLS,
  BIOME_TOOLS,
  BRUSH_SIZES,
  BrushSizeId,
  CIV_TOOLS,
  CREATURE_TOOLS,
  DISASTER_TOOLS,
  POWER_TOOLS,
  TERRAIN_TOOLS,
  ToolbarTab,
  ToolSpec,
  ToolId,
} from '../engine/types';
import { ToolPixelIcon } from './PixelIcons';

interface BottomToolbarProps {
  activeTab: ToolbarTab;
  activeTool: ToolId;
  activeBrushSize: BrushSizeId;
  panMode: boolean;
  minimized: boolean;
  onSelectTab: (tab: ToolbarTab) => void;
  onSelectTool: (tool: ToolId) => void;
  onSelectBrushSize: (size: BrushSizeId) => void;
  onTogglePanMode: () => void;
  onToggleMinimized: () => void;
}

const TAB_CONFIG: Array<{
  id: ToolbarTab;
  label: string;
  activeText: string;
  activeAccent: string;
  tools: ToolSpec[];
}> = [
  {
    id: 'terrain',
    label: 'Terreno',
    activeText: 'text-[#f8d264]',
    activeAccent: 'shadow-[inset_0_2px_0_0_#f4b942]',
    tools: TERRAIN_TOOLS,
  },
  {
    id: 'biomes',
    label: 'Biomas',
    activeText: 'text-[#86efac]',
    activeAccent: 'shadow-[inset_0_2px_0_0_#4ade80]',
    tools: BIOME_TOOLS,
  },
  {
    id: 'civ',
    label: 'Civilizaciones',
    activeText: 'text-[#7dd3fc]',
    activeAccent: 'shadow-[inset_0_2px_0_0_#38bdf8]',
    tools: CIV_TOOLS,
  },
  {
    id: 'creatures',
    label: 'Criaturas',
    activeText: 'text-[#a3e635]',
    activeAccent: 'shadow-[inset_0_2px_0_0_#84cc16]',
    tools: CREATURE_TOOLS,
  },
  {
    id: 'powers',
    label: 'Poderes',
    activeText: 'text-[#e879f9]',
    activeAccent: 'shadow-[inset_0_2px_0_0_#d946ef]',
    tools: POWER_TOOLS,
  },
  {
    id: 'disasters',
    label: 'Desastres',
    activeText: 'text-[#ff9f43]',
    activeAccent: 'shadow-[inset_0_2px_0_0_#ff7b24]',
    tools: DISASTER_TOOLS,
  },
];

export const BottomToolbar: React.FC<BottomToolbarProps> = React.memo(
  ({
    activeTab,
    activeTool,
    activeBrushSize,
    panMode,
    minimized,
    onSelectTab,
    onSelectTool,
    onSelectBrushSize,
    onTogglePanMode,
    onToggleMinimized,
  }) => {
    const [hoveredTooltip, setHoveredTooltip] = useState<{
      title: string;
      hint: string;
      hotkey?: string;
    } | null>(null);

    const activeTabSpec = TAB_CONFIG.find((t) => t.id === activeTab) ?? TAB_CONFIG[0];
    const visibleTools = activeTabSpec.tools;
    const currentToolDef = ALL_TOOLS.find((t) => t.id === activeTool);

    if (minimized) {
      return (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center pb-2.5 px-2">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onToggleMinimized}
            title="Mostrar barra de herramientas"
            aria-label="Mostrar barra de herramientas"
            className="pointer-events-auto pixel-panel flex items-center gap-2 px-3 py-1.5 text-xs text-[#e2ecf8] hover:bg-[#1e293d] transition-colors cursor-pointer"
          >
            <ToolPixelIcon tool={activeTool} className="h-4 w-4 pixelated shrink-0" />
            <span className="font-pixel text-[10px] text-[#f8d264] whitespace-nowrap">
              {currentToolDef?.shortLabel ?? 'Herramientas'}
            </span>
            <ChevronUp className="h-3.5 w-3.5 text-[#9eb2cb] shrink-0" />
          </button>
        </div>
      );
    }

    return (
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center px-2.5 pb-2.5">
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto relative flex max-w-full flex-col items-center"
        >
          {/* Floating crisp tooltip above dock on hover (zero permanent text clutter) */}
          {hoveredTooltip && (
            <div
              role="tooltip"
              className="pointer-events-none mb-1.5 flex items-center gap-2 border-2 border-[#090d14] bg-[#101622]/96 px-2.5 py-1 text-[11px] text-[#eef4fa] shadow-[0_3px_0_0_rgba(5,9,15,0.75)] whitespace-nowrap max-w-[calc(100vw-24px)]"
            >
              <span className="font-pixel text-[10px] text-[#f8d264] shrink-0">
                {hoveredTooltip.title}
              </span>
              {hoveredTooltip.hotkey && (
                <span className="font-mono-num text-[10px] text-[#7c94b3] shrink-0">
                  [{hoveredTooltip.hotkey}]
                </span>
              )}
              <span className="text-[#45566e]" aria-hidden="true">
                ·
              </span>
              <span className="text-[#b8c8dc] truncate">{hoveredTooltip.hint}</span>
            </div>
          )}

          {/* 6 compact category tabs + minimize arrow */}
          <div className="flex items-end gap-1 -mb-[2px] relative z-10 max-w-[calc(100vw-24px)] overflow-x-auto">
            <div className="flex items-end gap-1" role="tablist" aria-label="Categorías">
              {TAB_CONFIG.map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => onSelectTab(tab.id)}
                    className={`px-2 py-1 font-pixel text-[10px] whitespace-nowrap shrink-0 cursor-pointer border-2 border-b-0 ${
                      selected
                        ? `bg-[#161d29] border-[#090d14] ${tab.activeText} ${tab.activeAccent}`
                        : 'bg-[#111722]/95 border-[#090d14] text-[#8ea1ba] hover:text-[#d5e0ee] hover:bg-[#192231]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onToggleMinimized}
              title="Minimizar barra inferior"
              aria-label="Minimizar barra inferior"
              className="ml-0.5 flex h-[24px] w-6 items-center justify-center border-2 border-b-0 border-[#090d14] bg-[#111722]/95 text-[#8ea1ba] hover:bg-[#1b2436] hover:text-[#f8d264] shrink-0 cursor-pointer"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Compact icon-only dock + 4 compact brush-size squares */}
          <div
            onMouseLeave={() => setHoveredTooltip(null)}
            className="pixel-panel flex max-w-[calc(100vw-20px)] items-center gap-1.5 overflow-x-auto px-2 py-1.5"
          >
            {/* Active category icon-only buttons */}
            <div
              className="flex items-center gap-1 shrink-0"
              role="group"
              aria-label={activeTabSpec.label}
            >
              {visibleTools.map((tool) => {
                const active = activeTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => onSelectTool(tool.id)}
                    onMouseEnter={() =>
                      setHoveredTooltip({
                        title: tool.label,
                        hint: tool.hint,
                        hotkey: tool.hotkey,
                      })
                    }
                    onFocus={() =>
                      setHoveredTooltip({
                        title: tool.label,
                        hint: tool.hint,
                        hotkey: tool.hotkey,
                      })
                    }
                    onBlur={() => setHoveredTooltip(null)}
                    aria-label={`${tool.label} (${tool.hotkey})`}
                    aria-pressed={active}
                    className={`relative flex h-[38px] w-[38px] items-center justify-center cursor-pointer shrink-0 ${
                      active ? 'pixel-btn-active' : 'pixel-btn'
                    }`}
                  >
                    <span className="pointer-events-none absolute top-0.5 right-1 font-mono-num text-[8px] leading-none text-[#7c90ab]">
                      {tool.hotkey}
                    </span>
                    <ToolPixelIcon tool={tool.id} className="h-5 w-5 pixelated" />
                  </button>
                );
              })}
            </div>

            <div className="h-7 w-[2px] shrink-0 bg-[#0c111a]" aria-hidden="true" />

            {/* 1-finger hand pan toggle for touch/mobile */}
            <button
              type="button"
              onClick={onTogglePanMode}
              onMouseEnter={() =>
                setHoveredTooltip({
                  title: 'Mover cámara (Mano)',
                  hint: 'Arrastra con 1 dedo o clic izquierdo sin pintar (M)',
                })
              }
              onFocus={() =>
                setHoveredTooltip({
                  title: 'Mover cámara (Mano)',
                  hint: 'Arrastra con 1 dedo o clic izquierdo sin pintar (M)',
                })
              }
              onBlur={() => setHoveredTooltip(null)}
              aria-label="Mover cámara con un dedo"
              aria-pressed={panMode}
              className={`flex h-[32px] w-[32px] items-center justify-center cursor-pointer shrink-0 ${
                panMode ? 'pixel-btn-active text-[#f8d264]' : 'pixel-btn text-[#9ab0cc]'
              }`}
            >
              <Hand className="h-4 w-4" />
            </button>

            {/* 4 compact brush-size squares beside the tool icons */}
            <div
              className="flex items-center gap-1 shrink-0"
              role="group"
              aria-label="Tamaño de pincel"
            >
              {BRUSH_SIZES.map((brush, idx) => {
                const active = activeBrushSize === brush.id;
                const dotSize = idx === 0 ? 4 : idx === 1 ? 7 : idx === 2 ? 10 : 13;
                return (
                  <button
                    key={brush.id}
                    type="button"
                    onClick={() => onSelectBrushSize(brush.id)}
                    onMouseEnter={() =>
                      setHoveredTooltip({
                        title: `Pincel ${brush.label}`,
                        hint: 'Teclas [ y ] para cambiar tamaño',
                      })
                    }
                    onFocus={() =>
                      setHoveredTooltip({
                        title: `Pincel ${brush.label}`,
                        hint: 'Teclas [ y ] para cambiar tamaño',
                      })
                    }
                    onBlur={() => setHoveredTooltip(null)}
                    aria-label={`Tamaño de pincel ${brush.label}`}
                    aria-pressed={active}
                    className={`flex h-[32px] w-[32px] items-center justify-center cursor-pointer shrink-0 ${
                      active ? 'pixel-btn-active' : 'pixel-btn'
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
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }
);

BottomToolbar.displayName = 'BottomToolbar';
