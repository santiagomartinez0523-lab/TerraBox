import React, { useEffect, useRef } from 'react';
import { CloudLightning, Flag, Flame, Scroll, Skull, Swords, X } from 'lucide-react';
import { DisasterIntensity, WorldLaws } from '../engine/types';

interface WorldLawsPopoverProps {
  laws: WorldLaws;
  currentYear: number;
  onChangeLaws: (next: WorldLaws) => void;
  onClose: () => void;
}

const INTENSITY_OPTIONS: Array<{
  id: DisasterIntensity;
  label: string;
  desc: string;
}> = [
  { id: 'rare', label: 'Raros', desc: 'Cada ~40–55 años' },
  { id: 'normal', label: 'Normal', desc: 'Equilibrado (~18–28 años)' },
  { id: 'chaos', label: 'Caos', desc: 'Frecuente (~6–11 años)' },
];

interface LawSwitchRowProps {
  id: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
}

const LawSwitchRow: React.FC<LawSwitchRowProps> = ({
  id,
  icon,
  title,
  description,
  checked,
  onToggle,
}) => (
  <div className="flex items-start justify-between gap-3 py-2.5">
    <div className="flex items-start gap-2.5 min-w-0">
      <div className="mt-0.5 shrink-0 text-[#9db0c9]">{icon}</div>
      <div className="min-w-0">
        <label
          htmlFor={id}
          className="block text-xs font-semibold text-[#eef3f9] leading-tight cursor-pointer"
        >
          {title}
        </label>
        <p className="mt-0.5 text-[11px] leading-snug text-[#8fa3bd]">{description}</p>
      </div>
    </div>

    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className={`mt-0.5 flex h-7 min-w-[54px] shrink-0 items-center justify-center px-2 font-pixel text-[10px] whitespace-nowrap cursor-pointer ${
        checked ? 'pixel-btn-active text-[#f8d264]' : 'pixel-btn text-[#8a9cb3]'
      }`}
    >
      {checked ? 'SÍ' : 'NO'}
    </button>
  </div>
);

export const WorldLawsPopover: React.FC<WorldLawsPopoverProps> = React.memo(
  ({ laws, currentYear, onChangeLaws, onClose }) => {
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

    const activeIntensity = INTENSITY_OPTIONS.find((o) => o.id === laws.disasterIntensity);

    return (
      <aside
        ref={panelRef}
        role="dialog"
        aria-label="Reglas del Cosmos"
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto pixel-panel fixed top-14 right-3 z-30 w-[308px] sm:w-[332px] text-[#e6edf5]"
      >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b-2 border-[#090d14] bg-[#1a2333] px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <Scroll className="h-4 w-4 shrink-0 text-[#f8d264]" />
          <h2 className="font-pixel text-xs text-[#f8d264] whitespace-nowrap">
            Reglas del Cosmos
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar Reglas del Cosmos"
          title="Cerrar (Esc)"
          className="pixel-btn flex h-6 w-6 items-center justify-center text-[#9db0c9] hover:text-white cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Laws list */}
      <div className="divide-y divide-[#232f44] px-3.5 py-1">
        {/* 1. Automatic Natural Disasters + Intensity selector */}
        <div className="py-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="mt-0.5 shrink-0 text-[#f59e0b]">
                <Flame className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <label
                  htmlFor="law-auto-disasters"
                  className="block text-xs font-semibold text-[#eef3f9] leading-tight cursor-pointer"
                >
                  Desastres Naturales Automáticos
                </label>
                <p className="mt-0.5 text-[11px] leading-snug text-[#8fa3bd]">
                  Meteoritos, tornados, terremotos y erupciones al azar.
                </p>
              </div>
            </div>
            <button
              id="law-auto-disasters"
              type="button"
              role="switch"
              aria-checked={laws.autoDisasters}
              onClick={() =>
                onChangeLaws({ ...laws, autoDisasters: !laws.autoDisasters })
              }
              className={`mt-0.5 flex h-7 min-w-[54px] shrink-0 items-center justify-center px-2 font-pixel text-[10px] whitespace-nowrap cursor-pointer ${
                laws.autoDisasters
                  ? 'pixel-btn-active text-[#f8d264]'
                  : 'pixel-btn text-[#8a9cb3]'
              }`}
            >
              {laws.autoDisasters ? 'SÍ' : 'NO'}
            </button>
          </div>

          {/* Intensity segmented control */}
          <div
            className={`mt-2.5 pl-6 transition-opacity ${
              laws.autoDisasters ? 'opacity-100' : 'opacity-45 pointer-events-none'
            }`}
          >
            <div
              role="group"
              aria-label="Intensidad de desastres naturales"
              className="grid grid-cols-3 gap-1"
            >
              {INTENSITY_OPTIONS.map((opt) => {
                const selected = laws.disasterIntensity === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() =>
                      onChangeLaws({ ...laws, disasterIntensity: opt.id })
                    }
                    className={`h-7 px-2 font-pixel text-[10px] whitespace-nowrap cursor-pointer ${
                      selected
                        ? opt.id === 'chaos'
                          ? 'pixel-btn-active text-[#fca5a5]'
                          : 'pixel-btn-active text-[#f8d264]'
                        : 'pixel-btn text-[#9fb2c9]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#8599b3]">
              <span>{activeIntensity?.desc}</span>
              {currentYear < 15 && laws.autoDisasters && (
                <span className="font-mono-num text-[#7dd3fc]">
                  Gracia: año 15
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 2. Dynamic Weather & Storms */}
        <LawSwitchRow
          id="law-dynamic-weather"
          icon={<CloudLightning className="h-4 w-4 text-[#7dd3fc]" />}
          title="Clima y Tormentas Dinámicas"
          description="Nubes de lluvia que riegan el terreno y tormentas con rayos."
          checked={laws.dynamicWeather}
          onToggle={() =>
            onChangeLaws({ ...laws, dynamicWeather: !laws.dynamicWeather })
          }
        />

        {/* 3. Natural Monsters */}
        <LawSwitchRow
          id="law-natural-monsters"
          icon={<Skull className="h-4 w-4 text-[#a3e635]" />}
          title="Aparición Natural de Monstruos"
          description="Dragones errantes en montañas y brotes zombi aislados."
          checked={laws.naturalMonsters}
          onToggle={() =>
            onChangeLaws({ ...laws, naturalMonsters: !laws.naturalMonsters })
          }
        />

        {/* 4. Automatic Kingdom Wars */}
        <LawSwitchRow
          id="law-auto-wars"
          icon={<Swords className="h-4 w-4 text-[#f87171]" />}
          title="Guerras Automáticas entre Reinos"
          description="Los reinos vecinos declaran guerras e invasiones por su cuenta."
          checked={laws.autoWars}
          onToggle={() => onChangeLaws({ ...laws, autoWars: !laws.autoWars })}
        />

        {/* 5. Rebellions & Civil Wars */}
        <LawSwitchRow
          id="law-rebellions"
          icon={<Flag className="h-4 w-4 text-[#f59e0b]" />}
          title="Rebeliones"
          description="Aldeas lejanas o imperios enormes pierden lealtad y pueden independizarse."
          checked={laws.rebellions}
          onToggle={() => onChangeLaws({ ...laws, rebellions: !laws.rebellions })}
        />
      </div>
    </aside>
    );
  }
);

WorldLawsPopover.displayName = 'WorldLawsPopover';
