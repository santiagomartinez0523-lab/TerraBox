import React from 'react';
import { Crown, Handshake, Shield, Skull, Swords, Users, X } from 'lucide-react';
import {
  InspectionData,
  RACE_CULTURES,
  RACE_LABELS,
  TRAIT_SPECS,
  UnitActivity,
} from '../engine/types';

interface InspectorCardProps {
  data: InspectionData;
  onClose: () => void;
  onInspectKingdom: (kingdomId: number) => void;
  onInspectUnit: (unitId: number) => void;
}

const ACTIVITY_LABELS: Record<UnitActivity, string> = {
  wander: 'Patrullando',
  chop: 'Talando madera',
  build: 'Construyendo',
  march: 'Marchando a la guerra',
  fight: 'En combate',
  board: 'Embarcando',
};

export const InspectorCard: React.FC<InspectorCardProps> = React.memo(
  ({ data, onClose, onInspectKingdom, onInspectUnit }) => {
    const hpPercent =
      data.maxHp > 0 ? Math.max(0, Math.min(100, (data.hp / data.maxHp) * 100)) : 0;
    const atWar = data.enemyNames.length > 0;
    const isImmortal = Boolean(data.traits && data.traits.includes('immortal'));
    const roleLabel =
      data.kind === 'unit'
        ? data.isKing
          ? 'Rey'
          : data.role === 'soldier'
          ? data.race === 'elf'
            ? 'Arquero'
            : 'Guerrero'
          : 'Aldeano'
        : 'Reino';

    const loyaltyValue = data.loyalty ?? 100;
    const loyaltyStatus =
      loyaltyValue >= 70
        ? { label: 'Estable', color: 'text-[#86efac]' }
        : loyaltyValue >= 35
        ? { label: 'Tensa', color: 'text-[#f8d264]' }
        : { label: 'Rebelde', color: 'text-[#f87171]' };

    return (
      <aside
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto fixed top-14 left-3 z-20 w-[274px] pixel-panel p-3 text-[#e6edf5]"
        aria-label="Tarjeta de inspección"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b-2 border-[#0c111a] pb-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span
                className="h-3.5 w-3.5 shrink-0 border border-[#090d14]"
                style={{ backgroundColor: data.kingdomColor }}
                aria-hidden="true"
              />
              {data.kind === 'unit' && data.isKing && (
                <Crown
                  className="h-3.5 w-3.5 shrink-0 text-[#f8d264]"
                  aria-label="Rey del reino"
                />
              )}
              <h2 className="font-pixel text-xs text-[#f8d264] truncate">{data.name}</h2>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#9eb2cb]">
              <span className={data.isKing ? 'text-[#f8d264] font-semibold' : ''}>
                {roleLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span>{RACE_LABELS[data.race]}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">
                {data.ageYears} años
                {data.kind === 'unit' && isImmortal ? ' (Inmortal)' : ''}
              </span>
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
                backgroundColor:
                  hpPercent > 50 ? '#22c55e' : hpPercent > 25 ? '#f59e0b' : '#ef4444',
              }}
            />
          </div>
        </div>

        {/* Unit-specific: Activity, Combat Kills & Traits */}
        {data.kind === 'unit' && (
          <div className="mt-2.5 space-y-1.5 border-t border-[#232f42] pt-2 text-xs">
            {data.activity && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#95aac4]">Acción</span>
                <span className="font-medium text-[#dbe6f5] truncate">
                  {ACTIVITY_LABELS[data.activity]}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[#95aac4]">
                <Skull className="h-3 w-3 text-[#f87171]" />
                <span>Bajas en combate</span>
              </span>
              <span className="font-mono-num font-bold text-[#f1f5f9]">
                {data.kills ?? 0}
              </span>
            </div>
            <div className="flex items-start justify-between gap-2">
              <span className="text-[#95aac4] shrink-0">Rasgos</span>
              {data.traits && data.traits.length > 0 ? (
                <div className="flex flex-wrap justify-end gap-x-1.5 gap-y-0.5 text-right text-[11px] font-semibold">
                  {data.traits.map((trait, idx) => {
                    const spec = TRAIT_SPECS[trait];
                    return (
                      <React.Fragment key={trait}>
                        {idx > 0 && (
                          <span className="text-[#4a5b73]" aria-hidden="true">
                            ·
                          </span>
                        )}
                        <span
                          title={spec.desc}
                          style={{ color: spec.color }}
                          className="cursor-help"
                        >
                          {spec.label}
                        </span>
                      </React.Fragment>
                    );
                  })}
                </div>
              ) : (
                <span className="text-[11px] text-[#6d8099]">Ninguno</span>
              )}
            </div>
          </div>
        )}

        {/* Kingdom-specific: Current King & Loyalty */}
        {data.kind === 'kingdom' && (
          <div className="mt-2.5 space-y-1.5 border-t border-[#232f42] pt-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[#95aac4]">
                <Crown className="h-3.5 w-3.5 text-[#f8d264]" />
                <span>Rey</span>
              </span>
              {data.kingId !== undefined && data.kingName ? (
                <button
                  type="button"
                  onClick={() => onInspectUnit(data.kingId!)}
                  title="Inspeccionar al Rey del reino"
                  className="font-pixel text-[11px] text-[#f8d264] hover:text-white underline decoration-[#f8d264]/50 underline-offset-2 truncate max-w-[165px] cursor-pointer"
                >
                  {data.kingName}
                </button>
              ) : (
                <span className="text-[11px] text-[#6d8099]">Sin coronar</span>
              )}
            </div>

            {data.traits && data.traits.length > 0 && (
              <div className="flex items-start justify-between gap-2 text-[11px]">
                <span className="text-[#95aac4] shrink-0">Rasgos del Rey</span>
                <div className="flex flex-wrap justify-end gap-x-1.5 gap-y-0.5 text-right font-semibold">
                  {data.traits.map((trait, idx) => {
                    const spec = TRAIT_SPECS[trait];
                    return (
                      <React.Fragment key={trait}>
                        {idx > 0 && (
                          <span className="text-[#4a5b73]" aria-hidden="true">
                            ·
                          </span>
                        )}
                        <span title={spec.desc} style={{ color: spec.color }}>
                          {spec.label}
                        </span>
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <span className="text-[#95aac4]">Lealtad</span>
              <span className={`font-mono-num font-semibold ${loyaltyStatus.color}`}>
                {loyaltyValue}% · {loyaltyStatus.label}
              </span>
            </div>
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

        {/* Diplomatic Status: Active Alliance + War/Peace */}
        <div className="mt-2.5 space-y-1.5 border-t-2 border-[#0c111a] pt-2 text-xs">
          {data.allianceName && (
            <div className="flex items-start gap-1.5">
              <Handshake
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                style={{ color: data.allianceColor ?? '#38bdf8' }}
              />
              <div className="min-w-0 leading-snug">
                <span
                  className="font-semibold"
                  style={{ color: data.allianceColor ?? '#38bdf8' }}
                >
                  {data.allianceName}
                </span>
                {data.allyNames && data.allyNames.length > 0 && (
                  <span className="text-[11px] text-[#9eb2cb]">
                    {' '}
                    · Aliado con {data.allyNames.join(', ')}
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="flex items-start gap-1.5">
            {atWar ? (
              <>
                <Swords className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#ef4444]" />
                <span className="font-semibold text-[#f87171] leading-snug">
                  En guerra contra {data.enemyNames.join(', ')}
                </span>
              </>
            ) : (
              <>
                <Shield className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4ade80]" />
                <span className="font-semibold text-[#86efac]">En paz</span>
              </>
            )}
          </div>
        </div>
      </aside>
    );
  }
);

InspectorCard.displayName = 'InspectorCard';
