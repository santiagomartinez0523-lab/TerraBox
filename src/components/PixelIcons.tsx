import React from 'react';
import { ToolId, WorldAgeId, WorldPreset } from '../engine/types';

interface IconProps {
  className?: string;
}

export function ToolPixelIcon({ tool, className = 'w-7 h-7' }: { tool: ToolId; className?: string }) {
  switch (tool) {
    case 'deep_water':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#154078" />
          <rect x="0" y="0" width="16" height="14" fill="#1b5296" />
          <rect x="2" y="3" width="4" height="1" fill="#3d86cf" />
          <rect x="9" y="5" width="5" height="1" fill="#3d86cf" />
          <rect x="3" y="8" width="6" height="1" fill="#5da6e8" />
          <rect x="11" y="10" width="3" height="1" fill="#3d86cf" />
          <rect x="2" y="12" width="4" height="1" fill="#2a6cb8" />
          <rect x="7" y="13" width="5" height="1" fill="#123666" />
        </svg>
      );

    case 'shallow_water':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#2b7cb8" />
          <rect x="0" y="0" width="16" height="13" fill="#3b9ad6" />
          <rect x="2" y="2" width="5" height="1" fill="#8ad8fa" />
          <rect x="10" y="4" width="4" height="1" fill="#d8f4ff" />
          <rect x="4" y="7" width="6" height="1" fill="#8ad8fa" />
          <rect x="1" y="10" width="4" height="1" fill="#d8f4ff" />
          <rect x="8" y="11" width="5" height="1" fill="#6cc4f0" />
          <rect x="0" y="13" width="16" height="3" fill="#256ca3" />
        </svg>
      );

    case 'sand':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#c7a454" />
          <rect x="0" y="2" width="16" height="12" fill="#e6ca7a" />
          <rect x="1" y="1" width="6" height="2" fill="#f2dc96" />
          <rect x="9" y="2" width="5" height="1" fill="#f2dc96" />
          <rect x="3" y="5" width="2" height="1" fill="#d1b060" />
          <rect x="11" y="6" width="2" height="1" fill="#f7e7b0" />
          <rect x="6" y="8" width="3" height="1" fill="#d1b060" />
          <rect x="2" y="11" width="3" height="1" fill="#bfa052" />
          <rect x="10" y="11" width="4" height="1" fill="#d1b060" />
          <rect x="0" y="13" width="16" height="3" fill="#b89444" />
        </svg>
      );

    case 'grass':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#7a5332" />
          <rect x="0" y="10" width="16" height="6" fill="#8f633d" />
          <rect x="2" y="12" width="2" height="1" fill="#6b472a" />
          <rect x="10" y="13" width="3" height="1" fill="#6b472a" />
          <rect x="0" y="2" width="16" height="9" fill="#5aa836" />
          <rect x="0" y="2" width="16" height="3" fill="#76c449" />
          <rect x="2" y="9" width="2" height="2" fill="#5aa836" />
          <rect x="7" y="10" width="3" height="2" fill="#498c2b" />
          <rect x="12" y="9" width="2" height="2" fill="#5aa836" />
          <rect x="3" y="4" width="1" height="2" fill="#92db5c" />
          <rect x="11" y="5" width="1" height="1" fill="#f5dc58" />
          <rect x="6" y="6" width="1" height="1" fill="#498c2b" />
        </svg>
      );

    case 'mountain':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#182436" />
          {/* Mountain silhouette */}
          <rect x="7" y="2" width="2" height="2" fill="#f0f7fc" />
          <rect x="6" y="4" width="4" height="2" fill="#e1eef7" />
          <rect x="5" y="6" width="6" height="1" fill="#c7d8e8" />
          <rect x="4" y="7" width="8" height="2" fill="#85909e" />
          <rect x="3" y="9" width="10" height="3" fill="#6d7682" />
          <rect x="1" y="12" width="14" height="4" fill="#59616e" />
          {/* Left sunlit ridge */}
          <rect x="5" y="7" width="2" height="2" fill="#a2adb9" />
          <rect x="4" y="9" width="2" height="3" fill="#8b96a3" />
          <rect x="2" y="12" width="3" height="4" fill="#737d8a" />
          {/* Right shadow facet */}
          <rect x="10" y="9" width="3" height="3" fill="#4f5763" />
          <rect x="11" y="12" width="4" height="4" fill="#434a54" />
        </svg>
      );

    case 'forest':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#3a7a2c" />
          <rect x="0" y="12" width="16" height="4" fill="#4e9434" />
          {/* Left small pine */}
          <rect x="3" y="5" width="2" height="2" fill="#2e7d3c" />
          <rect x="2" y="7" width="4" height="3" fill="#21612e" />
          <rect x="3" y="10" width="2" height="3" fill="#694326" />
          {/* Right hero oak/pine */}
          <rect x="9" y="2" width="4" height="2" fill="#49ad47" />
          <rect x="7" y="4" width="7" height="3" fill="#328c39" />
          <rect x="8" y="7" width="6" height="3" fill="#22692c" />
          <rect x="10" y="10" width="2" height="4" fill="#694326" />
          <rect x="9" y="3" width="2" height="1" fill="#6ed160" />
        </svg>
      );

    case 'rain':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#172a42" />
          {/* Rain cloud */}
          <rect x="4" y="2" width="6" height="2" fill="#d2e4f5" />
          <rect x="2" y="4" width="11" height="3" fill="#a8c4de" />
          <rect x="3" y="3" width="8" height="2" fill="#e6f2fc" />
          <rect x="2" y="6" width="11" height="1" fill="#7d9cb8" />
          {/* Crisp falling raindrops */}
          <rect x="3" y="9" width="1" height="3" fill="#6fd2ff" />
          <rect x="6" y="10" width="1" height="3" fill="#b8ebff" />
          <rect x="9" y="8" width="1" height="3" fill="#6fd2ff" />
          <rect x="12" y="10" width="1" height="3" fill="#8ee0ff" />
          <rect x="5" y="13" width="1" height="2" fill="#49b5f2" />
          <rect x="10" y="12" width="1" height="3" fill="#6fd2ff" />
        </svg>
      );

    case 'biome_enchanted':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#0f3d3e" />
          <rect x="0" y="11" width="16" height="5" fill="#14b8a6" />
          <rect x="0" y="11" width="16" height="2" fill="#2dd4bf" />
          {/* Luminous emerald-cyan tree */}
          <rect x="5" y="3" width="6" height="2" fill="#5eead4" />
          <rect x="3" y="5" width="10" height="4" fill="#2dd4bf" />
          <rect x="4" y="8" width="8" height="2" fill="#0d9488" />
          <rect x="7" y="10" width="2" height="4" fill="#a78bfa" />
          {/* Floating golden spores */}
          <rect x="2" y="2" width="1" height="1" fill="#fde047" />
          <rect x="12" y="3" width="1" height="1" fill="#fef08a" />
          <rect x="6" y="5" width="1" height="1" fill="#fde047" />
          <rect x="10" y="7" width="1" height="1" fill="#fef08a" />
          <rect x="13" y="9" width="1" height="1" fill="#fde047" />
          <rect x="3" y="12" width="2" height="1" fill="#99f6e4" />
        </svg>
      );

    case 'biome_corrupt':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#1d112b" />
          <rect x="0" y="11" width="16" height="5" fill="#4c1d6b" />
          <rect x="0" y="11" width="16" height="2" fill="#6b21a8" />
          {/* Twisted dead corrupt tree */}
          <rect x="7" y="6" width="2" height="7" fill="#31243d" />
          <rect x="4" y="4" width="3" height="1" fill="#3f2e4f" />
          <rect x="5" y="5" width="2" height="2" fill="#31243d" />
          <rect x="9" y="3" width="3" height="1" fill="#3f2e4f" />
          <rect x="9" y="4" width="2" height="2" fill="#31243d" />
          <rect x="3" y="3" width="1" height="2" fill="#4c385e" />
          <rect x="12" y="2" width="1" height="2" fill="#4c385e" />
          {/* Tiny eerie skull & corrupt wisps */}
          <rect x="2" y="10" width="2" height="2" fill="#e2e8f0" />
          <rect x="2" y="11" width="1" height="1" fill="#1e1b2e" />
          <rect x="12" y="8" width="1" height="1" fill="#a855f7" />
          <rect x="11" y="12" width="3" height="1" fill="#3b1557" />
        </svg>
      );

    case 'biome_infernal':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#291214" />
          <rect x="0" y="4" width="16" height="12" fill="#3b1819" />
          <rect x="1" y="6" width="14" height="9" fill="#521d1c" />
          {/* Charcoal rock slabs */}
          <rect x="2" y="5" width="4" height="4" fill="#2b191c" />
          <rect x="9" y="4" width="5" height="4" fill="#2b191c" />
          <rect x="8" y="10" width="6" height="4" fill="#2b191c" />
          {/* Glowing magma cracks */}
          <rect x="6" y="4" width="2" height="3" fill="#ea580c" />
          <rect x="5" y="7" width="3" height="2" fill="#f97316" />
          <rect x="6" y="7" width="1" height="2" fill="#fde047" />
          <rect x="2" y="9" width="5" height="2" fill="#dc2626" />
          <rect x="4" y="10" width="2" height="1" fill="#fb923c" />
          <rect x="6" y="11" width="2" height="4" fill="#f97316" />
          <rect x="7" y="12" width="1" height="2" fill="#fef08a" />
          {/* Rising embers */}
          <rect x="4" y="2" width="1" height="1" fill="#fb923c" />
          <rect x="11" y="2" width="1" height="1" fill="#fde047" />
        </svg>
      );

    case 'biome_desert':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#3a2914" />
          {/* Warm ochre desert dunes */}
          <rect x="0" y="8" width="16" height="8" fill="#e5b962" />
          <rect x="0" y="9" width="9" height="2" fill="#f2cf7e" />
          <rect x="8" y="11" width="8" height="5" fill="#d49e48" />
          {/* Little oasis pond */}
          <rect x="9" y="11" width="5" height="3" fill="#2994c9" />
          <rect x="10" y="12" width="3" height="1" fill="#6fd2ff" />
          {/* Pixel cactus */}
          <rect x="4" y="3" width="2" height="8" fill="#3d8c3a" />
          <rect x="4" y="3" width="1" height="7" fill="#57ad4c" />
          <rect x="2" y="5" width="2" height="2" fill="#3d8c3a" />
          <rect x="2" y="4" width="1" height="2" fill="#57ad4c" />
          <rect x="6" y="6" width="2" height="2" fill="#2f702d" />
          <rect x="7" y="5" width="1" height="2" fill="#3d8c3a" />
          {/* Sun glint */}
          <rect x="12" y="2" width="2" height="2" fill="#fde047" />
        </svg>
      );

    case 'biome_swamp':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#18261a" />
          {/* Dark mossy earth */}
          <rect x="0" y="5" width="16" height="11" fill="#354f2c" />
          <rect x="0" y="5" width="16" height="2" fill="#466939" />
          {/* Muddy puddles */}
          <rect x="2" y="9" width="6" height="4" fill="#4d3d28" />
          <rect x="3" y="10" width="4" height="2" fill="#395c4e" />
          <rect x="4" y="10" width="2" height="1" fill="#5d8573" />
          <rect x="10" y="11" width="5" height="3" fill="#453724" />
          <rect x="11" y="12" width="3" height="1" fill="#395c4e" />
          {/* Swamp reeds & mossy cypress */}
          <rect x="10" y="2" width="4" height="3" fill="#284a2a" />
          <rect x="9" y="4" width="5" height="2" fill="#366134" />
          <rect x="11" y="6" width="2" height="4" fill="#4a3726" />
          <rect x="3" y="6" width="1" height="3" fill="#658f48" />
          <rect x="5" y="7" width="1" height="2" fill="#7da658" />
        </svg>
      );

    case 'fire':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#241315" />
          {/* Outer crimson flame */}
          <rect x="7" y="1" width="2" height="2" fill="#ff731d" />
          <rect x="5" y="3" width="5" height="2" fill="#e8431a" />
          <rect x="4" y="5" width="8" height="3" fill="#e8431a" />
          <rect x="3" y="8" width="10" height="5" fill="#d93216" />
          <rect x="4" y="13" width="8" height="2" fill="#b32412" />
          {/* Bright orange mid flame */}
          <rect x="6" y="4" width="3" height="2" fill="#ff9824" />
          <rect x="5" y="6" width="6" height="5" fill="#ff8c1f" />
          <rect x="6" y="11" width="4" height="3" fill="#ff731d" />
          {/* Hot yellow core */}
          <rect x="7" y="7" width="2" height="2" fill="#fff085" />
          <rect x="6" y="9" width="4" height="4" fill="#ffd94a" />
          <rect x="7" y="10" width="2" height="2" fill="#fff9cc" />
          {/* Rising embers */}
          <rect x="3" y="3" width="1" height="1" fill="#ffaa2b" />
          <rect x="12" y="4" width="1" height="1" fill="#ffe066" />
        </svg>
      );

    case 'lightning':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#131c30" />
          {/* Electric cyan glow */}
          <rect x="8" y="1" width="4" height="3" fill="#46c9f5" />
          <rect x="6" y="4" width="4" height="3" fill="#46c9f5" />
          <rect x="4" y="7" width="8" height="3" fill="#46c9f5" />
          <rect x="6" y="10" width="4" height="3" fill="#46c9f5" />
          <rect x="4" y="13" width="3" height="2" fill="#46c9f5" />
          {/* Bright white-yellow core */}
          <rect x="9" y="1" width="2" height="3" fill="#ffffff" />
          <rect x="7" y="4" width="2" height="3" fill="#ffffff" />
          <rect x="5" y="7" width="6" height="2" fill="#fff7a8" />
          <rect x="7" y="9" width="2" height="3" fill="#ffffff" />
          <rect x="5" y="12" width="2" height="3" fill="#fff7a8" />
        </svg>
      );

    case 'lava':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#9e2214" />
          <rect x="0" y="0" width="16" height="14" fill="#d93b18" />
          {/* Molten magma veins */}
          <rect x="2" y="2" width="5" height="2" fill="#ff841f" />
          <rect x="3" y="2" width="3" height="1" fill="#ffe169" />
          <rect x="9" y="4" width="5" height="2" fill="#ff841f" />
          <rect x="10" y="5" width="3" height="1" fill="#ffe169" />
          <rect x="1" y="7" width="4" height="2" fill="#701c16" />
          <rect x="6" y="8" width="6" height="2" fill="#ff9824" />
          <rect x="7" y="8" width="4" height="1" fill="#fff085" />
          <rect x="2" y="11" width="5" height="2" fill="#ff731d" />
          <rect x="10" y="11" width="4" height="2" fill="#701c16" />
        </svg>
      );

    case 'volcano':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#1e1724" />
          {/* Erupting lava sparks */}
          <rect x="7" y="1" width="2" height="2" fill="#ffe169" />
          <rect x="5" y="2" width="1" height="2" fill="#ff7a1f" />
          <rect x="10" y="2" width="1" height="2" fill="#ff7a1f" />
          <rect x="6" y="4" width="4" height="2" fill="#ff591a" />
          {/* Volcanic mountain cone */}
          <rect x="5" y="6" width="6" height="2" fill="#5e5761" />
          <rect x="4" y="8" width="8" height="3" fill="#4f4952" />
          <rect x="2" y="11" width="12" height="5" fill="#403b42" />
          {/* Glowing magma crater & flowing stream */}
          <rect x="6" y="6" width="4" height="1" fill="#ffd94a" />
          <rect x="7" y="7" width="2" height="3" fill="#ff6e1a" />
          <rect x="8" y="10" width="2" height="3" fill="#e83f18" />
          <rect x="9" y="13" width="2" height="3" fill="#ff8c1f" />
        </svg>
      );

    case 'meteor':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#181426" />
          {/* Diagonal flaming tail */}
          <rect x="1" y="1" width="3" height="2" fill="#ff5e1a" />
          <rect x="3" y="2" width="4" height="3" fill="#ff8c1f" />
          <rect x="4" y="4" width="5" height="4" fill="#ffb833" />
          <rect x="2" y="5" width="2" height="2" fill="#e8431a" />
          <rect x="6" y="2" width="2" height="2" fill="#ffe46b" />
          {/* Blazing meteor head */}
          <rect x="6" y="6" width="8" height="8" fill="#ff7a1f" />
          <rect x="7" y="7" width="6" height="6" fill="#ffe066" />
          <rect x="8" y="8" width="5" height="5" fill="#63403c" />
          <rect x="9" y="9" width="3" height="3" fill="#422826" />
          <rect x="9" y="9" width="1" height="1" fill="#8f5d54" />
        </svg>
      );

    case 'tsar_bomb':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#192116" />
          {/* Toxic radioactive rim glow */}
          <rect x="2" y="2" width="12" height="12" fill="#365314" />
          {/* Fat pixel Tsar nuclear warhead */}
          <rect x="6" y="1" width="4" height="2" fill="#64748b" />
          <rect x="5" y="2" width="6" height="2" fill="#475569" />
          <rect x="4" y="4" width="8" height="8" fill="#1e293b" />
          <rect x="5" y="5" width="6" height="6" fill="#334155" />
          {/* High-contrast yellow nuclear hazard stripe & trefoil dot */}
          <rect x="4" y="7" width="8" height="3" fill="#facc15" />
          <rect x="5" y="8" width="2" height="1" fill="#0f172a" />
          <rect x="9" y="8" width="2" height="1" fill="#0f172a" />
          <rect x="7" y="7" width="2" height="1" fill="#0f172a" />
          {/* Bomb nose cone & glowing lime sparks */}
          <rect x="5" y="12" width="6" height="2" fill="#1e293b" />
          <rect x="6" y="14" width="4" height="1" fill="#0f172a" />
          <rect x="2" y="3" width="1" height="1" fill="#a3e635" />
          <rect x="13" y="12" width="1" height="1" fill="#a3e635" />
        </svg>
      );

    case 'tornado':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#182230" />
          {/* Wide storm top funnel */}
          <rect x="2" y="2" width="12" height="2" fill="#94a3b8" />
          <rect x="3" y="2" width="8" height="1" fill="#e2e8f0" />
          {/* Swirling stepped vortex bands */}
          <rect x="3" y="4" width="10" height="2" fill="#64748b" />
          <rect x="5" y="4" width="6" height="1" fill="#cbd5e1" />
          <rect x="5" y="6" width="7" height="2" fill="#94a3b8" />
          <rect x="4" y="8" width="6" height="2" fill="#475569" />
          <rect x="6" y="8" width="3" height="1" fill="#cbd5e1" />
          <rect x="6" y="10" width="5" height="2" fill="#64748b" />
          <rect x="7" y="12" width="3" height="2" fill="#94a3b8" />
          <rect x="7" y="14" width="2" height="1" fill="#334155" />
          {/* Flying pixel debris */}
          <rect x="2" y="8" width="1" height="1" fill="#cbd5e1" />
          <rect x="13" y="6" width="1" height="1" fill="#5ca83b" />
          <rect x="12" y="11" width="1" height="1" fill="#cbd5e1" />
        </svg>
      );

    case 'earthquake':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#211812" />
          {/* Uplifted rock & earth slabs */}
          <rect x="0" y="5" width="7" height="11" fill="#7c5636" />
          <rect x="0" y="5" width="6" height="2" fill="#5aa836" />
          <rect x="9" y="3" width="7" height="13" fill="#6d7682" />
          <rect x="10" y="2" width="5" height="2" fill="#94a3b8" />
          {/* Jagged zig-zag tectonic fault crack */}
          <rect x="7" y="2" width="2" height="3" fill="#0f0b09" />
          <rect x="5" y="5" width="3" height="3" fill="#0f0b09" />
          <rect x="7" y="8" width="3" height="3" fill="#0f0b09" />
          <rect x="5" y="11" width="3" height="3" fill="#0f0b09" />
          <rect x="7" y="14" width="2" height="2" fill="#0f0b09" />
          {/* Glowing amber seismic tremor line */}
          <rect x="7" y="3" width="1" height="2" fill="#f59e0b" />
          <rect x="6" y="6" width="1" height="2" fill="#fbbf24" />
          <rect x="8" y="9" width="1" height="2" fill="#f59e0b" />
          <rect x="6" y="12" width="1" height="2" fill="#fbbf24" />
        </svg>
      );

    case 'spawn_human':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#172438" />
          {/* Hair */}
          <rect x="5" y="2" width="6" height="2" fill="#704728" />
          {/* Face */}
          <rect x="5" y="4" width="6" height="3" fill="#f2c59b" />
          <rect x="6" y="5" width="1" height="1" fill="#1a1f29" />
          <rect x="9" y="5" width="1" height="1" fill="#1a1f29" />
          {/* Royal blue tunic */}
          <rect x="4" y="7" width="8" height="5" fill="#3b82f6" />
          <rect x="6" y="7" width="4" height="2" fill="#60a5fa" />
          <rect x="4" y="10" width="8" height="1" fill="#784f2a" />
          {/* Boots */}
          <rect x="5" y="12" width="2" height="3" fill="#3b281c" />
          <rect x="9" y="12" width="2" height="3" fill="#3b281c" />
        </svg>
      );

    case 'spawn_orc':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#1f1c18" />
          {/* Orc head & brow */}
          <rect x="4" y="2" width="8" height="5" fill="#689f38" />
          <rect x="4" y="2" width="8" height="1" fill="#4e7a28" />
          {/* Glowing amber eyes */}
          <rect x="5" y="4" width="2" height="1" fill="#ff9f1c" />
          <rect x="9" y="4" width="2" height="1" fill="#ff9f1c" />
          {/* Ivory tusks */}
          <rect x="5" y="6" width="1" height="1" fill="#f4ecd8" />
          <rect x="10" y="6" width="1" height="1" fill="#f4ecd8" />
          {/* Broad rugged armor */}
          <rect x="3" y="7" width="10" height="5" fill="#7c3e26" />
          <rect x="5" y="8" width="6" height="3" fill="#b83b28" />
          <rect x="4" y="12" width="3" height="3" fill="#3a2a20" />
          <rect x="9" y="12" width="3" height="3" fill="#3a2a20" />
        </svg>
      );

    case 'spawn_elf':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#142923" />
          {/* Golden hair & pointed ears */}
          <rect x="5" y="1" width="6" height="3" fill="#f7d86c" />
          <rect x="4" y="2" width="1" height="4" fill="#e6c050" />
          <rect x="11" y="2" width="1" height="4" fill="#e6c050" />
          <rect x="3" y="4" width="2" height="1" fill="#fde4c8" />
          <rect x="11" y="4" width="2" height="1" fill="#fde4c8" />
          {/* Face */}
          <rect x="5" y="4" width="6" height="3" fill="#fde4c8" />
          <rect x="6" y="5" width="1" height="1" fill="#10b981" />
          <rect x="9" y="5" width="1" height="1" fill="#10b981" />
          {/* Emerald woodland cloak */}
          <rect x="4" y="7" width="8" height="5" fill="#10b981" />
          <rect x="6" y="7" width="4" height="4" fill="#34d399" />
          <rect x="5" y="12" width="2" height="3" fill="#2d5a46" />
          <rect x="9" y="12" width="2" height="3" fill="#2d5a46" />
        </svg>
      );

    case 'spawn_dwarf':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#231f24" />
          {/* Bronze/iron horned dwarf helm */}
          <rect x="4" y="2" width="8" height="3" fill="#94a3b8" />
          <rect x="5" y="1" width="6" height="1" fill="#cbd5e1" />
          <rect x="3" y="2" width="1" height="2" fill="#e2e8f0" />
          <rect x="12" y="2" width="1" height="2" fill="#e2e8f0" />
          <rect x="6" y="2" width="4" height="1" fill="#d97706" />
          {/* Face & sturdy brow */}
          <rect x="5" y="5" width="6" height="2" fill="#f2c59b" />
          <rect x="6" y="5" width="1" height="1" fill="#1e293b" />
          <rect x="9" y="5" width="1" height="1" fill="#1e293b" />
          {/* Thick fiery braided beard */}
          <rect x="4" y="7" width="8" height="3" fill="#d97706" />
          <rect x="5" y="10" width="6" height="2" fill="#b45309" />
          <rect x="6" y="7" width="4" height="2" fill="#f59e0b" />
          {/* Broad stone-grey & bronze shoulder armor */}
          <rect x="2" y="8" width="2" height="4" fill="#64748b" />
          <rect x="12" y="8" width="2" height="4" fill="#64748b" />
          <rect x="3" y="12" width="10" height="2" fill="#475569" />
          <rect x="4" y="14" width="3" height="1" fill="#334155" />
          <rect x="9" y="14" width="3" height="1" fill="#334155" />
        </svg>
      );

    case 'provoke_war':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#2b1216" />
          {/* Crossed steel swords */}
          <rect x="2" y="2" width="2" height="2" fill="#f8fafc" />
          <rect x="4" y="4" width="2" height="2" fill="#cbd5e1" />
          <rect x="6" y="6" width="4" height="4" fill="#ef4444" />
          <rect x="10" y="10" width="2" height="2" fill="#cbd5e1" />
          <rect x="12" y="2" width="2" height="2" fill="#f8fafc" />
          <rect x="10" y="4" width="2" height="2" fill="#cbd5e1" />
          <rect x="4" y="10" width="2" height="2" fill="#cbd5e1" />
          {/* Gold hilts */}
          <rect x="2" y="11" width="3" height="2" fill="#f59e0b" />
          <rect x="11" y="11" width="3" height="2" fill="#f59e0b" />
          <rect x="2" y="13" width="2" height="1" fill="#78350f" />
          <rect x="12" y="13" width="2" height="1" fill="#78350f" />
          {/* Center spark */}
          <rect x="7" y="7" width="2" height="2" fill="#fde047" />
        </svg>
      );

    case 'make_peace':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#18263b" />
          {/* Golden halo */}
          <rect x="6" y="1" width="4" height="1" fill="#fde047" />
          {/* White dove silhouette */}
          <rect x="3" y="4" width="4" height="2" fill="#e2e8f0" />
          <rect x="4" y="6" width="8" height="3" fill="#ffffff" />
          <rect x="9" y="4" width="4" height="2" fill="#ffffff" />
          <rect x="11" y="5" width="2" height="2" fill="#f8fafc" />
          <rect x="13" y="6" width="1" height="1" fill="#f59e0b" />
          <rect x="3" y="9" width="6" height="2" fill="#cbd5e1" />
          {/* Olive branch */}
          <rect x="6" y="12" width="6" height="1" fill="#4ade80" />
          <rect x="7" y="11" width="2" height="1" fill="#22c55e" />
          <rect x="10" y="13" width="2" height="1" fill="#22c55e" />
        </svg>
      );

    case 'inspect':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#181f33" />
          {/* Magnifying glass ring */}
          <rect x="4" y="2" width="5" height="1" fill="#cbd5e1" />
          <rect x="3" y="3" width="1" height="5" fill="#cbd5e1" />
          <rect x="9" y="3" width="1" height="5" fill="#cbd5e1" />
          <rect x="4" y="8" width="5" height="1" fill="#cbd5e1" />
          {/* Glass lens & glint */}
          <rect x="4" y="3" width="5" height="5" fill="#38bdf8" />
          <rect x="5" y="4" width="2" height="2" fill="#e0f2fe" />
          {/* Handle */}
          <rect x="9" y="9" width="2" height="2" fill="#94a3b8" />
          <rect x="11" y="11" width="2" height="2" fill="#b45309" />
          <rect x="12" y="12" width="2" height="2" fill="#78350f" />
        </svg>
      );

    case 'spawn_zombie':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#172119" />
          {/* Undead greenish head */}
          <rect x="5" y="2" width="6" height="5" fill="#74b043" />
          <rect x="5" y="2" width="6" height="1" fill="#52822c" />
          <rect x="9" y="3" width="2" height="1" fill="#90cc58" />
          {/* Hollow glowing plague eyes & jaw */}
          <rect x="6" y="4" width="1" height="1" fill="#1a1f16" />
          <rect x="9" y="4" width="1" height="1" fill="#ef4444" />
          <rect x="6" y="6" width="4" height="1" fill="#3b5e22" />
          {/* Tattered clothes & outstretched zombie arms */}
          <rect x="2" y="8" width="3" height="2" fill="#74b043" />
          <rect x="11" y="8" width="3" height="2" fill="#74b043" />
          <rect x="5" y="7" width="6" height="5" fill="#4f5747" />
          <rect x="6" y="8" width="4" height="2" fill="#68735d" />
          <rect x="7" y="10" width="2" height="1" fill="#84cc16" />
          {/* Shuffling legs */}
          <rect x="5" y="12" width="2" height="3" fill="#32382f" />
          <rect x="9" y="12" width="2" height="3" fill="#32382f" />
        </svg>
      );

    case 'spawn_dragon':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#241117" />
          {/* Crimson outstretched wings */}
          <rect x="1" y="3" width="4" height="2" fill="#991b1b" />
          <rect x="2" y="5" width="4" height="3" fill="#dc2626" />
          <rect x="1" y="6" width="2" height="2" fill="#7f1d1d" />
          <rect x="11" y="3" width="4" height="2" fill="#991b1b" />
          <rect x="10" y="5" width="4" height="3" fill="#dc2626" />
          <rect x="13" y="6" width="2" height="2" fill="#7f1d1d" />
          {/* Horns */}
          <rect x="5" y="1" width="1" height="2" fill="#fbbf24" />
          <rect x="10" y="1" width="1" height="2" fill="#fbbf24" />
          {/* Dragon head & fiery eyes */}
          <rect x="5" y="3" width="6" height="4" fill="#ef4444" />
          <rect x="6" y="4" width="1" height="1" fill="#fef08a" />
          <rect x="9" y="4" width="1" height="1" fill="#fef08a" />
          {/* Scaled torso & golden chest plates */}
          <rect x="5" y="7" width="6" height="5" fill="#b91c1c" />
          <rect x="6" y="7" width="4" height="4" fill="#f59e0b" />
          <rect x="7" y="8" width="2" height="2" fill="#fde047" />
          {/* Fire breath sparks below */}
          <rect x="6" y="12" width="4" height="2" fill="#ff7c1f" />
          <rect x="7" y="13" width="2" height="2" fill="#fff085" />
          <rect x="4" y="13" width="1" height="1" fill="#f97316" />
          <rect x="11" y="13" width="1" height="1" fill="#f97316" />
        </svg>
      );

    case 'spawn_sheep':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#1c3322" />
          <rect x="0" y="12" width="16" height="4" fill="#3a7d34" />
          {/* Fluffy wool silhouette */}
          <rect x="5" y="3" width="7" height="2" fill="#ffffff" />
          <rect x="4" y="5" width="9" height="5" fill="#f1f5f9" />
          <rect x="6" y="4" width="5" height="3" fill="#ffffff" />
          <rect x="5" y="9" width="7" height="2" fill="#cbd5e1" />
          {/* Charcoal sheep face & ears */}
          <rect x="2" y="5" width="4" height="4" fill="#334155" />
          <rect x="2" y="4" width="1" height="1" fill="#475569" />
          <rect x="3" y="6" width="1" height="1" fill="#f8fafc" />
          {/* Little hooves */}
          <rect x="5" y="11" width="2" height="3" fill="#1e293b" />
          <rect x="10" y="11" width="2" height="3" fill="#1e293b" />
        </svg>
      );

    case 'spawn_wolf':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#18202c" />
          {/* Pointed wolf ears */}
          <rect x="4" y="2" width="2" height="2" fill="#64748b" />
          <rect x="10" y="2" width="2" height="2" fill="#64748b" />
          <rect x="5" y="3" width="1" height="1" fill="#cbd5e1" />
          <rect x="10" y="3" width="1" height="1" fill="#cbd5e1" />
          {/* Grey wolf head & mane */}
          <rect x="4" y="4" width="8" height="4" fill="#94a3b8" />
          <rect x="3" y="6" width="10" height="4" fill="#64748b" />
          {/* Pale muzzle & black nose */}
          <rect x="6" y="7" width="4" height="3" fill="#e2e8f0" />
          <rect x="7" y="9" width="2" height="1" fill="#0f172a" />
          {/* Piercing amber eyes */}
          <rect x="5" y="5" width="1" height="1" fill="#fbbf24" />
          <rect x="10" y="5" width="1" height="1" fill="#fbbf24" />
          {/* Shoulders & chest fur */}
          <rect x="4" y="10" width="8" height="4" fill="#475569" />
          <rect x="6" y="11" width="4" height="3" fill="#cbd5e1" />
        </svg>
      );

    case 'divine_magnet':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#131e33" />
          {/* Magnetic wave sparks */}
          <rect x="6" y="1" width="4" height="1" fill="#7dd3fc" />
          <rect x="5" y="2" width="1" height="1" fill="#38bdf8" />
          <rect x="10" y="2" width="1" height="1" fill="#38bdf8" />
          {/* Silver tips */}
          <rect x="3" y="3" width="3" height="3" fill="#e2e8f0" />
          <rect x="10" y="3" width="3" height="3" fill="#e2e8f0" />
          <rect x="3" y="5" width="3" height="1" fill="#94a3b8" />
          <rect x="10" y="5" width="3" height="1" fill="#94a3b8" />
          {/* Red horseshoe body */}
          <rect x="3" y="6" width="3" height="6" fill="#ef4444" />
          <rect x="10" y="6" width="3" height="6" fill="#ef4444" />
          <rect x="4" y="11" width="8" height="3" fill="#dc2626" />
          <rect x="5" y="12" width="6" height="2" fill="#b91c1c" />
          {/* Crisp highlight */}
          <rect x="4" y="6" width="1" height="5" fill="#fca5a5" />
          <rect x="11" y="6" width="1" height="5" fill="#fca5a5" />
        </svg>
      );

    case 'madness':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#20102e" />
          {/* Swirling purple madness cloud */}
          <rect x="4" y="3" width="8" height="8" fill="#7e22ce" />
          <rect x="3" y="5" width="10" height="5" fill="#9333ea" />
          <rect x="5" y="4" width="6" height="5" fill="#a855f7" />
          {/* Angry slanted glowing eyes */}
          <rect x="5" y="6" width="2" height="1" fill="#fde047" />
          <rect x="6" y="7" width="1" height="1" fill="#ef4444" />
          <rect x="9" y="6" width="2" height="1" fill="#fde047" />
          <rect x="9" y="7" width="1" height="1" fill="#ef4444" />
          {/* Floating madness dust pixels */}
          <rect x="2" y="2" width="1" height="1" fill="#e879f9" />
          <rect x="12" y="2" width="2" height="1" fill="#d8b4fe" />
          <rect x="2" y="11" width="2" height="2" fill="#c084fc" />
          <rect x="6" y="12" width="2" height="2" fill="#e879f9" />
          <rect x="11" y="11" width="2" height="2" fill="#a855f7" />
          <rect x="9" y="13" width="1" height="1" fill="#f5d0fe" />
        </svg>
      );

    case 'blessing_shield':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#1b2236" />
          {/* Golden radiant halo */}
          <rect x="7" y="1" width="2" height="1" fill="#fef08a" />
          <rect x="2" y="2" width="1" height="1" fill="#fde047" />
          <rect x="13" y="2" width="1" height="1" fill="#fde047" />
          {/* Heraldic golden shield */}
          <rect x="3" y="3" width="10" height="6" fill="#f59e0b" />
          <rect x="4" y="9" width="8" height="3" fill="#d97706" />
          <rect x="6" y="12" width="4" height="2" fill="#b45309" />
          <rect x="7" y="14" width="2" height="1" fill="#92400e" />
          {/* Inner luminous gold field & cross */}
          <rect x="4" y="4" width="8" height="5" fill="#fde047" />
          <rect x="5" y="9" width="6" height="2" fill="#facc15" />
          <rect x="7" y="4" width="2" height="7" fill="#ffffff" />
          <rect x="5" y="6" width="6" height="2" fill="#ffffff" />
        </svg>
      );

    case 'destiny_scale':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#1b1526" />
          {/* Golden cosmic balance scale */}
          <rect x="7" y="2" width="2" height="10" fill="#f59e0b" />
          <rect x="7" y="2" width="1" height="9" fill="#fde047" />
          <rect x="3" y="4" width="10" height="1" fill="#fbbf24" />
          <rect x="5" y="12" width="6" height="2" fill="#d97706" />
          <rect x="4" y="13" width="8" height="1" fill="#92400e" />
          {/* Left radiant pan (life) */}
          <rect x="3" y="5" width="1" height="3" fill="#fde047" />
          <rect x="1" y="8" width="5" height="2" fill="#fbbf24" />
          <rect x="2" y="7" width="3" height="1" fill="#fef08a" />
          {/* Right twilight pan (fate) */}
          <rect x="12" y="5" width="1" height="3" fill="#a855f7" />
          <rect x="10" y="8" width="5" height="2" fill="#7e22ce" />
          <rect x="11" y="7" width="3" height="1" fill="#c084fc" />
        </svg>
      );

    case 'monolith':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#17111c" />
          {/* Subtle crimson aura */}
          <rect x="3" y="2" width="10" height="12" fill="#450a0a" />
          {/* Dark vertical obsidian obelisk */}
          <rect x="6" y="1" width="4" height="2" fill="#334155" />
          <rect x="5" y="3" width="6" height="11" fill="#1e293b" />
          <rect x="6" y="3" width="4" height="10" fill="#0f172a" />
          <rect x="4" y="13" width="8" height="2" fill="#334155" />
          {/* Glowing crimson runes */}
          <rect x="7" y="4" width="2" height="1" fill="#f87171" />
          <rect x="7" y="6" width="1" height="2" fill="#ef4444" />
          <rect x="8" y="7" width="1" height="2" fill="#fb7185" />
          <rect x="7" y="10" width="2" height="1" fill="#ef4444" />
          <rect x="2" y="7" width="1" height="2" fill="#ef4444" />
          <rect x="13" y="7" width="1" height="2" fill="#ef4444" />
        </svg>
      );

    case 'spawn_ufo':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#0f1b24" />
          {/* Green laser beam below */}
          <rect x="7" y="10" width="2" height="6" fill="#4ade80" />
          <rect x="6" y="12" width="4" height="4" fill="#22c55e" fillOpacity="0.45" />
          {/* Glass cockpit dome */}
          <rect x="6" y="2" width="4" height="2" fill="#67e8f9" />
          <rect x="5" y="4" width="6" height="2" fill="#22d3ee" />
          <rect x="6" y="3" width="2" height="1" fill="#ecfeff" />
          {/* Metallic saucer hull */}
          <rect x="2" y="6" width="12" height="3" fill="#94a3b8" />
          <rect x="3" y="6" width="10" height="1" fill="#e2e8f0" />
          <rect x="4" y="9" width="8" height="1" fill="#475569" />
          {/* Glowing saucer lights */}
          <rect x="3" y="7" width="2" height="1" fill="#4ade80" />
          <rect x="7" y="7" width="2" height="1" fill="#fde047" />
          <rect x="11" y="7" width="2" height="1" fill="#4ade80" />
        </svg>
      );

    case 'spawn_magma_titan':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#1c1112" />
          {/* Obsidian golem massive shoulders & arms */}
          <rect x="1" y="4" width="3" height="7" fill="#1e1b24" />
          <rect x="12" y="4" width="3" height="7" fill="#1e1b24" />
          <rect x="2" y="6" width="1" height="4" fill="#f97316" />
          <rect x="13" y="6" width="1" height="4" fill="#f97316" />
          {/* Molten fists */}
          <rect x="1" y="10" width="3" height="2" fill="#ea580c" />
          <rect x="12" y="10" width="3" height="2" fill="#ea580c" />
          {/* Colossal obsidian torso & horned crown */}
          <rect x="4" y="2" width="8" height="10" fill="#18151f" />
          <rect x="5" y="1" width="2" height="2" fill="#3b3348" />
          <rect x="9" y="1" width="2" height="2" fill="#3b3348" />
          {/* Glowing orange magma eyes & chest fissure */}
          <rect x="5" y="4" width="2" height="1" fill="#fde047" />
          <rect x="9" y="4" width="2" height="1" fill="#fde047" />
          <rect x="7" y="6" width="2" height="4" fill="#f97316" />
          <rect x="6" y="7" width="4" height="2" fill="#fb923c" />
          <rect x="7" y="7" width="2" height="2" fill="#fef08a" />
          {/* Thick basalt legs */}
          <rect x="4" y="12" width="3" height="3" fill="#272230" />
          <rect x="9" y="12" width="3" height="3" fill="#272230" />
        </svg>
      );

    case 'spawn_white_mage':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#142138" />
          {/* Pointed white-blue hood */}
          <rect x="6" y="1" width="4" height="2" fill="#e0f2fe" />
          <rect x="5" y="3" width="6" height="2" fill="#bae6fd" />
          {/* Face & white beard */}
          <rect x="6" y="5" width="4" height="2" fill="#fde4c8" />
          <rect x="6" y="7" width="4" height="2" fill="#f8fafc" />
          {/* White & sky-blue wizard robe */}
          <rect x="4" y="7" width="8" height="7" fill="#f8fafc" />
          <rect x="6" y="8" width="4" height="6" fill="#38bdf8" />
          <rect x="7" y="9" width="2" height="4" fill="#e0f2fe" />
          {/* Glowing light staff */}
          <rect x="12" y="4" width="1" height="10" fill="#cbd5e1" />
          <rect x="11" y="2" width="3" height="3" fill="#7dd3fc" />
          <rect x="12" y="3" width="1" height="1" fill="#ffffff" />
        </svg>
      );

    case 'spawn_necromancer':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#1b1126" />
          {/* Dark hood */}
          <rect x="6" y="1" width="4" height="2" fill="#3b0764" />
          <rect x="5" y="3" width="6" height="4" fill="#1e1b2e" />
          {/* Glowing violet eyes under shadow */}
          <rect x="6" y="5" width="1" height="1" fill="#e879f9" />
          <rect x="9" y="5" width="1" height="1" fill="#e879f9" />
          {/* Black & purple occult robe */}
          <rect x="4" y="7" width="8" height="7" fill="#181424" />
          <rect x="6" y="8" width="4" height="6" fill="#7e22ce" />
          <rect x="7" y="9" width="2" height="3" fill="#a855f7" />
          {/* Dark skull staff */}
          <rect x="12" y="4" width="1" height="10" fill="#475569" />
          <rect x="11" y="2" width="3" height="3" fill="#c084fc" />
          <rect x="12" y="3" width="1" height="1" fill="#f5d0fe" />
        </svg>
      );

    case 'grey_goo':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#162130" />
          {/* Devouring metallic nanobot swarm */}
          <rect x="2" y="4" width="12" height="9" fill="#475569" />
          <rect x="4" y="2" width="8" height="12" fill="#64748b" />
          <rect x="3" y="5" width="10" height="6" fill="#94a3b8" />
          <rect x="5" y="4" width="2" height="2" fill="#cbd5e1" />
          <rect x="9" y="5" width="2" height="2" fill="#334155" />
          <rect x="4" y="8" width="2" height="2" fill="#334155" />
          <rect x="7" y="7" width="2" height="2" fill="#e2e8f0" />
          <rect x="10" y="9" width="2" height="2" fill="#cbd5e1" />
          <rect x="6" y="11" width="3" height="2" fill="#334155" />
        </svg>
      );

    case 'tumor_core':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#260c11" />
          {/* Crimson organic flesh veins */}
          <rect x="2" y="6" width="12" height="4" fill="#7f1d1d" />
          <rect x="6" y="2" width="4" height="12" fill="#7f1d1d" />
          <rect x="3" y="4" width="10" height="8" fill="#991b1b" />
          {/* Pulsating crimson core */}
          <rect x="4" y="4" width="8" height="8" fill="#dc2626" />
          <rect x="5" y="5" width="6" height="6" fill="#ef4444" />
          <rect x="6" y="6" width="4" height="4" fill="#fca5a5" />
          <rect x="7" y="7" width="2" height="2" fill="#fef08a" />
          {/* Spread nodes */}
          <rect x="2" y="2" width="2" height="2" fill="#b91c1c" />
          <rect x="12" y="12" width="2" height="2" fill="#b91c1c" />
        </svg>
      );

    case 'mush_spores':
      return (
        <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" fill="#122119" />
          {/* Fungal mushroom cap */}
          <rect x="4" y="3" width="8" height="3" fill="#22c55e" />
          <rect x="3" y="5" width="10" height="3" fill="#16a34a" />
          {/* White fungal spots */}
          <rect x="5" y="4" width="2" height="1" fill="#f0fdf4" />
          <rect x="9" y="5" width="2" height="2" fill="#dcfce7" />
          <rect x="4" y="6" width="1" height="1" fill="#f0fdf4" />
          {/* Stem */}
          <rect x="6" y="8" width="4" height="5" fill="#e2e8f0" />
          <rect x="7" y="8" width="2" height="5" fill="#ffffff" />
          {/* Floating green/white infectious spores */}
          <rect x="2" y="2" width="1" height="1" fill="#86efac" />
          <rect x="13" y="3" width="1" height="1" fill="#f0fdf4" />
          <rect x="2" y="10" width="1" height="1" fill="#4ade80" />
          <rect x="12" y="11" width="2" height="1" fill="#86efac" />
          <rect x="4" y="13" width="1" height="1" fill="#bbf7d0" />
        </svg>
      );
  }
}

export function WorldAgePixelIcon({
  age,
  className = 'w-4 h-4',
}: {
  age: WorldAgeId;
  className?: string;
}) {
  if (age === 'hope') {
    return (
      <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
        <rect x="7" y="1" width="2" height="2" fill="#fde047" />
        <rect x="7" y="13" width="2" height="2" fill="#fde047" />
        <rect x="1" y="7" width="2" height="2" fill="#fde047" />
        <rect x="13" y="7" width="2" height="2" fill="#fde047" />
        <rect x="3" y="3" width="2" height="2" fill="#86efac" />
        <rect x="11" y="3" width="2" height="2" fill="#86efac" />
        <rect x="3" y="11" width="2" height="2" fill="#86efac" />
        <rect x="11" y="11" width="2" height="2" fill="#86efac" />
        <rect x="5" y="5" width="6" height="6" fill="#facc15" />
        <rect x="6" y="6" width="4" height="4" fill="#fef08a" />
      </svg>
    );
  }
  if (age === 'ice') {
    return (
      <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
        <rect x="7" y="1" width="2" height="14" fill="#7dd3fc" />
        <rect x="1" y="7" width="14" height="2" fill="#7dd3fc" />
        <rect x="3" y="3" width="2" height="2" fill="#bae6fd" />
        <rect x="11" y="3" width="2" height="2" fill="#bae6fd" />
        <rect x="3" y="11" width="2" height="2" fill="#bae6fd" />
        <rect x="11" y="11" width="2" height="2" fill="#bae6fd" />
        <rect x="6" y="6" width="4" height="4" fill="#e0f2fe" />
      </svg>
    );
  }
  if (age === 'sun') {
    return (
      <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
        <rect x="7" y="0" width="2" height="3" fill="#f97316" />
        <rect x="7" y="13" width="2" height="3" fill="#f97316" />
        <rect x="0" y="7" width="3" height="2" fill="#f97316" />
        <rect x="13" y="7" width="3" height="2" fill="#f97316" />
        <rect x="2" y="2" width="2" height="2" fill="#fb923c" />
        <rect x="12" y="2" width="2" height="2" fill="#fb923c" />
        <rect x="2" y="12" width="2" height="2" fill="#fb923c" />
        <rect x="12" y="12" width="2" height="2" fill="#fb923c" />
        <rect x="4" y="4" width="8" height="8" fill="#f59e0b" />
        <rect x="5" y="5" width="6" height="6" fill="#fde047" />
        <rect x="6" y="6" width="4" height="4" fill="#fef9c3" />
      </svg>
    );
  }
  // dark
  return (
    <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
      <rect x="6" y="2" width="5" height="2" fill="#c4b5fd" />
      <rect x="4" y="4" width="4" height="8" fill="#a78bfa" />
      <rect x="6" y="12" width="5" height="2" fill="#c4b5fd" />
      <rect x="5" y="5" width="2" height="6" fill="#ede9fe" />
      <rect x="12" y="4" width="2" height="2" fill="#fde047" />
      <rect x="11" y="9" width="1" height="1" fill="#e2e8f0" />
    </svg>
  );
}

export function WorldGlobeIcon({ className = 'w-6 h-6' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" className={className} shapeRendering="crispEdges" aria-hidden="true">
      <rect x="5" y="1" width="6" height="1" fill="#0c111a" />
      <rect x="3" y="2" width="10" height="12" fill="#2673bf" />
      <rect x="2" y="4" width="12" height="8" fill="#2673bf" />
      <rect x="4" y="2" width="8" height="1" fill="#42a0e0" />
      <rect x="3" y="4" width="2" height="4" fill="#42a0e0" />
      {/* Green continents */}
      <rect x="4" y="3" width="4" height="3" fill="#63b83c" />
      <rect x="5" y="6" width="3" height="3" fill="#4f992f" />
      <rect x="9" y="5" width="4" height="4" fill="#63b83c" />
      <rect x="10" y="9" width="2" height="2" fill="#4f992f" />
      <rect x="6" y="11" width="3" height="2" fill="#ebd181" />
      {/* Shine */}
      <rect x="4" y="3" width="1" height="1" fill="#9ee86b" />
    </svg>
  );
}

export function PresetPreviewIcon({
  preset,
  className = 'w-10 h-7',
}: {
  preset: WorldPreset;
  className?: string;
}) {
  if (preset === 'continent') {
    return (
      <svg viewBox="0 0 20 14" className={className} shapeRendering="crispEdges" aria-hidden="true">
        <rect width="20" height="14" fill="#184b87" />
        <rect x="3" y="2" width="14" height="10" fill="#328cc9" />
        <rect x="4" y="3" width="12" height="8" fill="#ebd07f" />
        <rect x="5" y="4" width="10" height="6" fill="#5fb03a" />
        <rect x="6" y="5" width="4" height="4" fill="#2d7a32" />
        <rect x="10" y="5" width="3" height="3" fill="#7c8591" />
        <rect x="11" y="6" width="1" height="1" fill="#eef6fc" />
      </svg>
    );
  }
  if (preset === 'archipelago') {
    return (
      <svg viewBox="0 0 20 14" className={className} shapeRendering="crispEdges" aria-hidden="true">
        <rect width="20" height="14" fill="#184b87" />
        {/* Island 1 */}
        <rect x="2" y="2" width="6" height="5" fill="#328cc9" />
        <rect x="3" y="3" width="4" height="3" fill="#ebd07f" />
        <rect x="4" y="4" width="2" height="1" fill="#5fb03a" />
        {/* Island 2 */}
        <rect x="11" y="2" width="7" height="6" fill="#328cc9" />
        <rect x="12" y="3" width="5" height="4" fill="#ebd07f" />
        <rect x="13" y="4" width="3" height="2" fill="#2d7a32" />
        {/* Island 3 */}
        <rect x="5" y="7" width="8" height="5" fill="#328cc9" />
        <rect x="6" y="8" width="6" height="3" fill="#ebd07f" />
        <rect x="7" y="9" width="4" height="1" fill="#5fb03a" />
        <rect x="8" y="9" width="1" height="1" fill="#7c8591" />
      </svg>
    );
  }
  // Ring
  return (
    <svg viewBox="0 0 20 14" className={className} shapeRendering="crispEdges" aria-hidden="true">
      <rect width="20" height="14" fill="#184b87" />
      <rect x="2" y="1" width="16" height="12" fill="#328cc9" />
      <rect x="3" y="2" width="14" height="10" fill="#ebd07f" />
      <rect x="4" y="3" width="12" height="8" fill="#5fb03a" />
      {/* Inner lagoon */}
      <rect x="6" y="4" width="8" height="6" fill="#328cc9" />
      <rect x="7" y="5" width="6" height="4" fill="#1b5496" />
      {/* Tiny central sanctuary peak */}
      <rect x="9" y="6" width="2" height="2" fill="#ebd07f" />
      <rect x="9" y="6" width="1" height="1" fill="#eef6fc" />
    </svg>
  );
}

export function EonTerraLogo({ className = 'w-72 h-auto' }: IconProps) {
  return (
    <svg
      viewBox="0 0 328 96"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="EonTerra"
    >
      {/* Original pixel-art planet with golden ring emblem */}
      <g shapeRendering="crispEdges">
        <rect x="14" y="76" width="44" height="6" fill="#070d17" fillOpacity="0.55" />
        {/* Back golden ring */}
        <rect x="48" y="24" width="10" height="4" fill="#d97706" />
        <rect x="54" y="28" width="10" height="4" fill="#f59e0b" />
        <rect x="8" y="56" width="10" height="4" fill="#d97706" />
        <rect x="12" y="60" width="10" height="4" fill="#f59e0b" />
        {/* Planet sphere */}
        <rect x="24" y="20" width="24" height="48" fill="#090d14" />
        <rect x="18" y="26" width="36" height="36" fill="#090d14" />
        <rect x="14" y="32" width="44" height="24" fill="#090d14" />
        <rect x="26" y="24" width="20" height="40" fill="#1d6fb8" />
        <rect x="20" y="28" width="32" height="32" fill="#2589d8" />
        <rect x="16" y="34" width="40" height="20" fill="#2589d8" />
        <rect x="22" y="28" width="8" height="4" fill="#60b5f5" />
        <rect x="28" y="56" width="18" height="6" fill="#164e87" />
        {/* Green continents */}
        <rect x="24" y="26" width="10" height="6" fill="#4ade80" />
        <rect x="20" y="32" width="14" height="10" fill="#22c55e" />
        <rect x="38" y="36" width="12" height="10" fill="#4ade80" />
        <rect x="34" y="46" width="14" height="8" fill="#16a34a" />
        {/* Front sweeping golden ring */}
        <rect x="6" y="56" width="12" height="4" fill="#f8d264" />
        <rect x="18" y="52" width="12" height="4" fill="#fde047" />
        <rect x="30" y="48" width="14" height="4" fill="#f8d264" />
        <rect x="44" y="44" width="12" height="4" fill="#fde047" />
        <rect x="56" y="40" width="8" height="4" fill="#f8d264" />
      </g>

      {/* Bold pixel-style wordmark */}
      <text
        x="80"
        y="57"
        fill="#090d14"
        fontFamily="Silkscreen, monospace"
        fontWeight="700"
        fontSize="36"
        letterSpacing="1"
      >
        EONTERRA
      </text>
      <text
        x="80"
        y="53"
        fill="#f7d154"
        fontFamily="Silkscreen, monospace"
        fontWeight="700"
        fontSize="36"
        letterSpacing="1"
      >
        EONTERRA
      </text>
      <text
        x="82"
        y="76"
        fill="#a7bdd6"
        fontFamily="Plus Jakarta Sans, sans-serif"
        fontWeight="600"
        fontSize="13"
        letterSpacing="0.4"
      >
        Simulador de Mundos en Pixel Art
      </text>
    </svg>
  );
}
