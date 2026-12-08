import React from 'react';
import { Shield, Swords, Users, X } from 'lucide-react';
import { InspectionData, RACE_CULTURES, RACE_LABELS, UnitActivity } from '../engine/types';

interface InspectorCardProps {
  data: InspectionData;
  onClose: () => void;
  onInspectKingdom: (kingdomId: number) => void;
}

const ACTIVITY_LABELS: Record<UnitActivity, string> = {
  wander: 'Patrullando',
  chop: 'Talando madera',
  build: 'Construyendo',
  march: 'Marchando a la guerra',
  fight: 'En combate',
  board: 'Embarcando',
};

export const InspectorCard: React.FC<InspectorCardProps> = ({
  data,
  onClose,
  onInspectKingdom,
}) => {
  const hpPercent = data.maxHp > 0 ? Math.max(0, Math.min(100, (data.hp / data.maxHp) * 100)) : 0;
  const atWar = data.enemyNames.length > 0;
  const roleLabel =
    data.kind === 'unit'
      ? data.role === 'soldier'
        ? data.race === 'elf'
          ? 'Arquero'
          : 'Guerrero'
        : 'Aldeano'
      : 'Reino';

  return (
    <aside
      className="pointer-events-auto fixed top-16 right-3 z-20 w-[272px] pixel-panel p-3 text-[#e6edf5]"
      aria-label="Tarjeta de inspección"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b-2 border-[#0c111a] pb-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className="h-3.5 w-3.5 shrink-0 border border-[#090d14]"
              style={{ backgroundColor: data.kingdomColor }}
              aria-hidden="true"
            />
            <h2 className="font-pixel text-xs text-[#f8d264] truncate">{data.name}</h2>
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#9eb2cb]">
            <span>{roleLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{RACE_LABELS[data.race]}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{data.ageYears} años</span>
          </div>
          <div className="mt-0.5 text-[10px] text-[#7c94b3] truncate">
            {RACE_CULTURES[data.race]}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar inspector"
          className="pixel-btn flex h-7 w-7 shrink-0 items-center justify-center text-[#9eb2cb] hover:text-white cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Health Bar */}
      <div className="mt-2.5">
        <div className="mb-1 flex items-center justify-between text-[11px]">
          <span className="text-[#95aac4]">
            {data.kind === 'unit' ? 'Salud' : 'Salud media'}
          </span>
          <span className="font-mono-num text-[#eef4fa]">
            {data.hp} / {data.maxHp}
          </span>
        </div>
        <div className="h-2.5 w-full border border-[#090d14] bg-[#0e141f]">
          <div
            className="h-full"
            style={{
              width: `${hpPercent}%`,
              backgroundColor: hpPercent > 50 ? '#22c55e' : hpPercent > 25 ? '#f59e0b' : '#ef4444',
            }}
          />
        </div>
      </div>

      {/* Unit specific info */}
      {data.kind === 'unit' && data.activity && (
        <div className="mt-2.5 flex items-center justify-between border-t border-[#232f42] pt-2 text-xs">
          <span className="text-[#95aac4]">Acción</span>
          <span className="font-medium text-[#dbe6f5]">{ACTIVITY_LABELS[data.activity]}</span>
        </div>
      )}

      {/* Kingdom Stats */}
      <div className="mt-2.5 grid grid-cols-3 gap-1.5 border-t border-[#232f42] pt-2.5 text-center">
        <div className="bg-[#111722] border border-[#0c111a] py-1.5 px-1">
          <div className="text-[10px] text-[#8a9eb8]">Población</div>
          <div className="font-mono-num text-xs font-bold text-[#f1f5f9] mt-0.5 flex items-center justify-center gap-1">
            <Users className="h-3 w-3 text-[#7dd3fc]" />
            {data.population}
          </div>
        </div>
        <div className="bg-[#111722] border border-[#0c111a] py-1.5 px-1">
          <div className="text-[10px] text-[#8a9eb8]">Casas</div>
          <div className="font-mono-num text-xs font-bold text-[#f1f5f9] mt-0.5">
            {data.houses}
          </div>
        </div>
        <div className="bg-[#111722] border border-[#0c111a] py-1.5 px-1">
          <div className="text-[10px] text-[#8a9eb8]">Madera</div>
          <div className="font-mono-num text-xs font-bold text-[#e6c281] mt-0.5">
            {data.wood}
          </div>
        </div>
      </div>

      {/* Naval Fleet Stats (when kingdom has built a port or boat) */}
      {(data.ports > 0 || data.boats > 0) && (
        <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-center">
          <div className="bg-[#111722] border border-[#0c111a] py-1 px-1.5 flex items-center justify-between text-[11px]">
            <span className="text-[#8a9eb8]">Puertos</span>
            <span className="font-mono-num font-bold text-[#d4a359]">{data.ports}</span>
          </div>
          <div className="bg-[#111722] border border-[#0c111a] py-1 px-1.5 flex items-center justify-between text-[11px]">
            <span className="text-[#8a9eb8]">Barcos</span>
            <span className="font-mono-num font-bold text-[#7dd3fc]">{data.boats}</span>
          </div>
        </div>
      )}

      {/* Kingdom link when inspecting individual unit */}
      {data.kind === 'unit' && (
        <button
          type="button"
          onClick={() => onInspectKingdom(data.kingdomId)}
          className="pixel-btn mt-2.5 flex w-full items-center justify-between px-2.5 py-1.5 text-xs cursor-pointer"
        >
          <span className="text-[#9bb0c9]">Reino</span>
          <span className="font-pixel text-[11px] text-[#f8d264] truncate max-w-[160px]">
            {data.kingdomName}
          </span>
        </button>
      )}

      {/* Diplomatic Status */}
      <div className="mt-2.5 border-t-2 border-[#0c111a] pt-2 text-xs">
        <div className="flex items-center gap-1.5">
          {atWar ? (
            <>
              <Swords className="h-3.5 w-3.5 shrink-0 text-[#ef4444]" />
              <span className="font-semibold text-[#f87171]">
                En guerra contra {data.enemyNames.join(', ')}
              </span>
            </>
          ) : (
            <>
              <Shield className="h-3.5 w-3.5 shrink-0 text-[#4ade80]" />
              <span className="font-semibold text-[#86efac]">En paz</span>
            </>
          )}
        </div>
      </div>
    </aside>
  );
};
