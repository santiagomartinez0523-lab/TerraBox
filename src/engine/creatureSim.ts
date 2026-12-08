import { isHabitableLand, isWalkable } from './civSim';
import { soundEngine } from './sound';
import {
  Creature,
  CreatureKind,
  TileType,
  WorldData,
  WorldEntity,
} from './types';

export interface CreatureCallbacks {
  onIgniteArea: (cx: number, cy: number, radius: number) => void;
  onDragonFireStream: (sx: number, sy: number, tx: number, ty: number) => void;
  onCombatSparks: (x: number, y: number, colorA: string, colorB: string) => void;
  onPlagueBurst: (x: number, y: number) => void;
  onDiplomacyWave: (x: number, y: number, color: string, maxR: number) => void;
  onBannerEvent: (text: string, accent: string, x?: number, y?: number, isDisaster?: boolean) => void;
  onCivChanged: () => void;
  onUnitDied?: (x: number, y: number) => void;
  onUfoCrash?: (x: number, y: number) => void;
  onUfoLaser?: (sx: number, sy: number, tx: number, ty: number) => void;
}

const MAX_CREATURES = 205;
const MAX_BY_KIND: Record<CreatureKind, number> = {
  zombie: 90,
  dragon: 10,
  sheep: 55,
  wolf: 34,
  skeleton: 40,
  demon: 8,
  ufo: 8,
  white_mage: 8,
  necromancer: 8,
  tumor_mob: 45,
  mush: 50,
};

export class CreatureSimulation {
  private nextCreatureId = 1;
  private zombieOutbreakCooldown = 0;

  public reset(): void {
    this.nextCreatureId = 1;
    this.zombieOutbreakCooldown = 0;
  }

  public syncIdsFromWorld(world: WorldData): void {
    let maxId = 0;
    for (let i = 0; i < world.creatures.length; i++) {
      if (world.creatures[i].id > maxId) maxId = world.creatures[i].id;
    }
    this.nextCreatureId = maxId + 1;
  }

  private countKind(world: WorldData, kind: CreatureKind): number {
    let n = 0;
    for (let i = 0; i < world.creatures.length; i++) {
      if (world.creatures[i].kind === kind) n++;
    }
    return n;
  }

  private createCreature(kind: CreatureKind, x: number, y: number): Creature {
    if (kind === 'dragon') {
      return {
        id: this.nextCreatureId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        hp: 650,
        maxHp: 650,
        damage: 38,
        speed: 7.4 + Math.random() * 1.1,
        facing: Math.random() > 0.5 ? 1 : -1,
        animPhase: Math.random() * Math.PI * 2,
        aiTimer: 0.4,
        attackCooldown: 1.2,
        specialTimer: 2.2 + Math.random() * 1.5,
        targetX: x,
        targetY: y,
        hitFlash: 0,
        breathTimer: 0,
        breathTargetX: x,
        breathTargetY: y,
      };
    }

    if (kind === 'ufo') {
      return {
        id: this.nextCreatureId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        hp: 420,
        maxHp: 420,
        damage: 34,
        speed: 6.8 + Math.random() * 1.1,
        facing: Math.random() > 0.5 ? 1 : -1,
        animPhase: Math.random() * Math.PI * 2,
        aiTimer: 0.4,
        attackCooldown: 1.0,
        specialTimer: 1.8 + Math.random() * 1.2,
        targetX: x,
        targetY: y,
        hitFlash: 0,
        breathTimer: 0,
        breathTargetX: x,
        breathTargetY: y,
      };
    }

    if (kind === 'zombie') {
      return {
        id: this.nextCreatureId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        hp: 95,
        maxHp: 95,
        damage: 17,
        speed: 2.9 + Math.random() * 0.55,
        facing: Math.random() > 0.5 ? 1 : -1,
        animPhase: Math.random() * Math.PI * 2,
        aiTimer: Math.random() * 0.6,
        attackCooldown: 0.3,
        specialTimer: 3 + Math.random() * 4,
        targetX: x,
        targetY: y,
        hitFlash: 0,
        breathTimer: 0,
        breathTargetX: x,
        breathTargetY: y,
      };
    }

    if (kind === 'sheep') {
      return {
        id: this.nextCreatureId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        hp: 38,
        maxHp: 38,
        damage: 0,
        speed: 2.4 + Math.random() * 0.5,
        facing: Math.random() > 0.5 ? 1 : -1,
        animPhase: Math.random() * Math.PI * 2,
        aiTimer: Math.random() * 1.5,
        attackCooldown: 0,
        specialTimer: 18 + Math.random() * 10,
        targetX: x,
        targetY: y,
        hitFlash: 0,
        breathTimer: 0,
        breathTargetX: x,
        breathTargetY: y,
      };
    }

    if (kind === 'skeleton') {
      return {
        id: this.nextCreatureId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        hp: 86,
        maxHp: 86,
        damage: 16,
        speed: 4.5 + Math.random() * 0.65,
        facing: Math.random() > 0.5 ? 1 : -1,
        animPhase: Math.random() * Math.PI * 2,
        aiTimer: Math.random() * 0.6,
        attackCooldown: 0.3,
        specialTimer: 3 + Math.random() * 4,
        targetX: x,
        targetY: y,
        hitFlash: 0,
        breathTimer: 0,
        breathTargetX: x,
        breathTargetY: y,
      };
    }

    if (kind === 'demon') {
      return {
        id: this.nextCreatureId++,
        kind,
        x,
        y,
        vx: 0,
        vy: 0,
        hp: 215,
        maxHp: 215,
        damage: 29,
        speed: 5.3 + Math.random() * 0.65,
        facing: Math.random() > 0.5 ? 1 : -1,
        animPhase: Math.random() * Math.PI * 2,
        aiTimer: Math.random() * 0.6,
        attackCooldown: 0.35,
        specialTimer: 2 + Math.random() * 2,
        targetX: x,
        targetY: y,
        hitFlash: 0,
        breathTimer: 0,
        breathTargetX: x,
        breathTargetY: y,
      };
    }

    // Wolf
    return {
      id: this.nextCreatureId++,
      kind: 'wolf',
      x,
      y,
      vx: 0,
      vy: 0,
      hp: 74,
      maxHp: 74,
      damage: 16,
      speed: 6.1 + Math.random() * 0.8,
      facing: Math.random() > 0.5 ? 1 : -1,
      animPhase: Math.random() * Math.PI * 2,
      aiTimer: Math.random() * 0.8,
      attackCooldown: 0.2,
      specialTimer: 6 + Math.random() * 4,
      targetX: x,
      targetY: y,
      hitFlash: 0,
      breathTimer: 0,
      breathTargetX: x,
      breathTargetY: y,
    };
  }

  public spawnCreatureAt(
    world: WorldData,
    kind: CreatureKind,
    cx: number,
    cy: number,
    count: number,
    spreadRadius: number,
    cb: CreatureCallbacks,
    silentBanner = false
  ): number {
    const existingOfKind = this.countKind(world, kind);
    const maxAllowed = Math.min(
      MAX_CREATURES - world.creatures.length,
      MAX_BY_KIND[kind] - existingOfKind
    );
    if (maxAllowed <= 0) return 0;

    // Cap dragons & UFOs per single click so large brush doesn't flood too many bosses at once
    const actualCount =
      kind === 'dragon' || kind === 'ufo'
        ? Math.min(count >= 6 ? 2 : 1, maxAllowed)
        : Math.min(count, maxAllowed);

    let spawned = 0;
    const hadZombiesBefore = kind === 'zombie' && existingOfKind > 0;

    for (let i = 0; i < actualCount; i++) {
      let sx = cx;
      let sy = cy;
      if (i > 0 && spreadRadius > 0) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * Math.min(spreadRadius, 5.5);
        sx = Math.max(2, Math.min(world.width - 3, Math.round(cx + Math.cos(a) * r)));
        sy = Math.max(2, Math.min(world.height - 3, Math.round(cy + Math.sin(a) * r)));
      }

      if (kind !== 'dragon' && kind !== 'ufo') {
        const tile = world.tiles[sy * world.width + sx] as TileType;
        if (kind === 'skeleton' || kind === 'demon') {
          if (!isWalkable(tile, false)) continue;
        } else if (!isHabitableLand(tile)) {
          continue;
        }
      }

      const c = this.createCreature(kind, sx + 0.5, sy + 0.5);
      world.creatures.push(c);
      spawned++;
    }

    if (spawned > 0) {
      if (kind === 'dragon') {
        soundEngine.playDragonRoar();
        cb.onDiplomacyWave(cx + 0.5, cy + 0.5, '#f97316', 13);
        if (!silentBanner) {
          cb.onBannerEvent('¡Un Dragón desciende sobre el mundo!', '#f97316', cx + 0.5, cy + 0.5, true);
        }
      } else if (kind === 'ufo') {
        soundEngine.playUfoLaser();
        cb.onDiplomacyWave(cx + 0.5, cy + 0.5, '#4ade80', 13);
        if (!silentBanner) {
          cb.onBannerEvent('¡Un OVNI alienígena sobrevuela el mundo!', '#4ade80', cx + 0.5, cy + 0.5, true);
        }
      } else if (kind === 'zombie') {
        soundEngine.playZombieGroan();
        cb.onPlagueBurst(cx + 0.5, cy + 0.5);
        if (!silentBanner && (!hadZombiesBefore || this.zombieOutbreakCooldown <= 0)) {
          this.zombieOutbreakCooldown = 28;
          cb.onBannerEvent('¡Comenzó un brote Zombi!', '#84cc16', cx + 0.5, cy + 0.5, true);
        }
      } else if (kind === 'skeleton') {
        soundEngine.playSkeletonRise();
        cb.onCombatSparks(cx + 0.5, cy + 0.5, '#e2e8f0', '#a855f7');
      } else if (kind === 'demon') {
        soundEngine.playDemonSpawn();
        cb.onDiplomacyWave(cx + 0.5, cy + 0.5, '#ef4444', 9);
        cb.onCombatSparks(cx + 0.5, cy + 0.5, '#ef4444', '#fde047');
        if (!silentBanner) {
          cb.onBannerEvent(
            '¡Un Demonio emergió de las tierras infernales!',
            '#ef4444',
            cx + 0.5,
            cy + 0.5,
            true
          );
        }
      } else if (kind === 'sheep' || kind === 'wolf') {
        soundEngine.playAnimalSpawn(kind);
      } else if (kind === 'white_mage' || kind === 'necromancer') {
        soundEngine.playMagicCast(kind === 'white_mage' ? 'light' : 'dark');
      }
    }

    return spawned;
  }

  public update(world: WorldData, dt: number, simSpeed: number, cb: CreatureCallbacks): void {
    if (world.creatures.length === 0) return;

    const effDt = dt * (simSpeed === 0 ? 0 : simSpeed === 1 ? 1 : simSpeed === 2 ? 1.85 : 3.2);

    if (this.zombieOutbreakCooldown > 0 && effDt > 0) {
      this.zombieOutbreakCooldown = Math.max(0, this.zombieOutbreakCooldown - effDt);
    }

    // Decay hit flashes, knockback, and keep dragon wings flapping smoothly
    for (let i = 0; i < world.creatures.length; i++) {
      const c = world.creatures[i];
      if (c.hitFlash > 0) c.hitFlash = Math.max(0, c.hitFlash - dt * 6);
      if (c.kind === 'dragon') {
        c.animPhase += dt * 7.2;
      } else if (c.kind === 'ufo') {
        c.animPhase += dt * 5.6;
      }
      if (Math.abs(c.vx) > 0.05 || Math.abs(c.vy) > 0.05) {
        c.x = Math.max(2, Math.min(world.width - 3, c.x + c.vx * dt));
        c.y = Math.max(2, Math.min(world.height - 3, c.y + c.vy * dt));
        const damp = Math.exp(-8 * dt);
        c.vx *= damp;
        c.vy *= damp;
      }
    }

    if (effDt <= 0) return;

    const { tiles, fire } = world;
    let civMutated = false;

    for (let i = world.creatures.length - 1; i >= 0; i--) {
      const c = world.creatures[i];

      if (c.hp <= 0) {
        if (c.kind === 'dragon') {
          cb.onDiplomacyWave(c.x, c.y, '#f8d264', 14);
          cb.onCombatSparks(c.x, c.y, '#ff731d', '#ffe066');
          cb.onBannerEvent('¡Un Dragón ha sido derrotado!', '#f8d264', c.x, c.y);
        } else if (c.kind === 'ufo') {
          cb.onUfoCrash?.(c.x, c.y);
        } else if (c.kind === 'demon') {
          cb.onCombatSparks(c.x, c.y, '#ef4444', '#fde047');
        }
        world.creatures.splice(i, 1);
        continue;
      }

      if (c.attackCooldown > 0) c.attackCooldown -= effDt;
      c.aiTimer -= effDt;
      c.specialTimer -= effDt;
      if (c.breathTimer > 0) c.breathTimer = Math.max(0, c.breathTimer - effDt);

      // Ground creature environmental hazards (dragons & UFOs fly; demons are immune to lava & fire!)
      if (c.kind !== 'dragon' && c.kind !== 'ufo') {
        const tx = Math.max(0, Math.min(world.width - 1, Math.floor(c.x)));
        const ty = Math.max(0, Math.min(world.height - 1, Math.floor(c.y)));
        const idx = ty * world.width + tx;
        const tile = tiles[idx] as TileType;

        if (tile === TileType.LAVA) {
          if (c.kind !== 'demon') {
            c.hp -= 55 * effDt;
            c.hitFlash = 0.4;
          }
        } else if (fire[idx] > 0) {
          if (c.kind !== 'demon') {
            c.hp -= 24 * effDt;
            c.hitFlash = 0.3;
          }
        } else if (tile === TileType.DEEP_WATER) {
          c.hp -= 20 * effDt;
        }

        if (c.hp <= 0) {
          world.creatures.splice(i, 1);
          continue;
        }
      }

      if (c.kind === 'zombie') {
        if (this.updateZombie(world, c, effDt, cb)) civMutated = true;
      } else if (c.kind === 'dragon') {
        if (this.updateDragon(world, c, effDt, cb)) civMutated = true;
      } else if (c.kind === 'ufo') {
        if (this.updateUfo(world, c, effDt, cb)) civMutated = true;
      } else if (c.kind === 'sheep') {
        this.updateSheep(world, c, effDt);
      } else if (c.kind === 'wolf') {
        if (this.updateWolf(world, c, effDt, cb)) civMutated = true;
      } else if (c.kind === 'skeleton') {
        if (this.updateSkeleton(world, c, effDt, cb)) civMutated = true;
      } else if (c.kind === 'demon') {
        if (this.updateDemon(world, c, effDt, cb)) civMutated = true;
      }
    }

    if (civMutated) {
      cb.onCivChanged();
    }
  }

  private updateZombie(
    world: WorldData,
    z: Creature,
    dt: number,
    cb: CreatureCallbacks
  ): boolean {
    let civMutated = false;

    // 1. Hunt nearest Human, Orc, or Elf within 44 tiles
    let prey: WorldEntity | null = null;
    let bestD = 44;
    for (let i = 0; i < world.entities.length; i++) {
      const u = world.entities[i];
      if (u.hp <= 0) continue;
      const d = Math.hypot(u.x - z.x, u.y - z.y);
      if (d < bestD) {
        bestD = d;
        prey = u;
      }
    }

    if (prey) {
      const dx = prey.x - z.x;
      const dy = prey.y - z.y;
      const dist = Math.hypot(dx, dy);
      if (Math.abs(dx) > 0.05) z.facing = dx > 0 ? 1 : -1;

      if (dist <= 1.85) {
        if (z.attackCooldown <= 0) {
          z.attackCooldown = 0.85;
          const armorScale = 1 - (prey.armor ?? 0);
          const shieldScale = prey.shieldTimer && prey.shieldTimer > 0 ? 0.5 : 1.0;
          prey.hp -= z.damage * armorScale * shieldScale;
          prey.hitFlash = 1;
          const push = dist > 0.01 ? 4.2 / dist : 2;
          prey.vx += dx * push;
          prey.vy += dy * push;

          cb.onCombatSparks(prey.x, prey.y, '#84cc16', '#ef4444');
          soundEngine.playZombieGroan();

          // High chance to infect & convert bitten/defeated inhabitant into a new Zombie (shield protects against bite infection!)
          const died = prey.hp <= 0;
          const shielded = Boolean(prey.shieldTimer && prey.shieldTimer > 0);
          const infectedOnBite =
            !died && !shielded && prey.hp < prey.maxHp * 0.45 && Math.random() < 0.28;
          const convertedOnDeath = died && Math.random() < 0.85;

          if (convertedOnDeath || infectedOnBite) {
            const pIdx = world.entities.indexOf(prey);
            if (pIdx !== -1) {
              world.entities.splice(pIdx, 1);
              civMutated = true;
            }
            if (
              world.creatures.length < MAX_CREATURES &&
              this.countKind(world, 'zombie') < MAX_BY_KIND.zombie
            ) {
              const newZombie = this.createCreature('zombie', prey.x, prey.y);
              world.creatures.push(newZombie);
              cb.onPlagueBurst(prey.x, prey.y);
              if (this.zombieOutbreakCooldown <= 0 && this.countKind(world, 'zombie') >= 4) {
                this.zombieOutbreakCooldown = 32;
                cb.onBannerEvent('¡Un brote Zombi se propaga!', '#84cc16', prey.x, prey.y, true);
              }
            }
          } else if (died) {
            const pIdx = world.entities.indexOf(prey);
            if (pIdx !== -1) {
              cb.onUnitDied?.(prey.x, prey.y);
              world.entities.splice(pIdx, 1);
              civMutated = true;
            }
          }
        }
      } else {
        this.moveGroundCreature(world, z, prey.x, prey.y, dt, true);
      }
      return civMutated;
    }

    // 2. No people nearby: shamble slowly toward random land spot
    if (z.aiTimer <= 0 || Math.hypot(z.targetX - z.x, z.targetY - z.y) < 0.8) {
      z.aiTimer = 2.4 + Math.random() * 2.2;
      const a = Math.random() * Math.PI * 2;
      const r = 4 + Math.random() * 10;
      z.targetX = Math.max(2, Math.min(world.width - 3, z.x + Math.cos(a) * r));
      z.targetY = Math.max(2, Math.min(world.height - 3, z.y + Math.sin(a) * r));
    }

    this.moveGroundCreature(world, z, z.targetX, z.targetY, dt, false);
    return civMutated;
  }

  private updateDragon(
    world: WorldData,
    d: Creature,
    dt: number,
    cb: CreatureCallbacks
  ): boolean {
    let civMutated = false;

    // 1. Choose a grand patrol destination (villages, clusters of inhabitants, or lush forests)
    const distToGoal = Math.hypot(d.targetX - d.x, d.targetY - d.y);
    if (d.aiTimer <= 0 || distToGoal < 3.5) {
      d.aiTimer = 4.0 + Math.random() * 3.5;

      let picked = false;
      // 65% chance to swoop toward a village house if any exist
      if (world.houses.length > 0 && Math.random() < 0.65) {
        const h = world.houses[Math.floor(Math.random() * world.houses.length)];
        d.targetX = Math.max(6, Math.min(world.width - 6, h.x + 0.5 + (Math.random() - 0.5) * 10));
        d.targetY = Math.max(6, Math.min(world.height - 6, h.y + 0.5 + (Math.random() - 0.5) * 10));
        picked = true;
      } else if (world.entities.length > 0 && Math.random() < 0.55) {
        const u = world.entities[Math.floor(Math.random() * world.entities.length)];
        d.targetX = Math.max(6, Math.min(world.width - 6, u.x + (Math.random() - 0.5) * 8));
        d.targetY = Math.max(6, Math.min(world.height - 6, u.y + (Math.random() - 0.5) * 8));
        picked = true;
      }

      if (!picked) {
        // Sample random forest/land patrol coordinate
        for (let attempt = 0; attempt < 8; attempt++) {
          const rx = 10 + Math.random() * (world.width - 20);
          const ry = 10 + Math.random() * (world.height - 20);
          const t = world.tiles[Math.floor(ry) * world.width + Math.floor(rx)] as TileType;
          if (t === TileType.FOREST || t === TileType.GRASS || attempt === 7) {
            d.targetX = rx;
            d.targetY = ry;
            break;
          }
        }
      }
    }

    // 2. Fly freely ignoring water, mountains, lava, and snow!
    const dx = d.targetX - d.x;
    const dy = d.targetY - d.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.2) {
      if (Math.abs(dx) > 0.1) d.facing = dx > 0 ? 1 : -1;
      const step = Math.min(dist, d.speed * dt);
      d.x = Math.max(4, Math.min(world.width - 4, d.x + (dx / dist) * step));
      d.y = Math.max(4, Math.min(world.height - 4, d.y + (dy / dist) * step));
    }

    // 3. Emit continuous fiery particles while breathing
    if (d.breathTimer > 0) {
      cb.onDragonFireStream(d.x + d.facing * 2.2, d.y - 1.2, d.breathTargetX, d.breathTargetY);
    }

    // 4. Periodically unleash fire breath onto nearby villages, units, or forests!
    if (d.specialTimer <= 0) {
      const flameTarget = this.findDragonBreathTarget(world, d);
      if (flameTarget) {
        d.specialTimer = 3.2 + Math.random() * 2.0;
        d.breathTimer = 0.72;
        d.breathTargetX = flameTarget.x;
        d.breathTargetY = flameTarget.y;
        if (Math.abs(flameTarget.x - d.x) > 0.1) {
          d.facing = flameTarget.x > d.x ? 1 : -1;
        }

        soundEngine.playDragonBreath();
        cb.onIgniteArea(Math.floor(flameTarget.x), Math.floor(flameTarget.y), 3.3);
        cb.onDragonFireStream(d.x + d.facing * 2.2, d.y - 1.2, flameTarget.x, flameTarget.y);

        // Scorch nearby houses (Dwarf stone buildings are heavily fire-resistant!)
        for (let i = world.houses.length - 1; i >= 0; i--) {
          const h = world.houses[i];
          if (Math.hypot(h.x + 0.5 - flameTarget.x, h.y + 0.5 - flameTarget.y) <= 4.2) {
            const fireResist = h.race === 'dwarf' ? 0.35 : 1.0;
            h.hp -= 44 * fireResist;
            cb.onCombatSparks(h.x + 0.5, h.y + 0.5, '#ff731d', '#ffe066');
            if (h.hp <= 0) {
              world.houses.splice(i, 1);
              civMutated = true;
            }
          }
        }

        // Scorch nearby units (armor & divine shield reduce incoming fire damage)
        for (let i = world.entities.length - 1; i >= 0; i--) {
          const u = world.entities[i];
          const ud = Math.hypot(u.x - flameTarget.x, u.y - flameTarget.y);
          if (ud <= 4.4) {
            const armorScale = 1 - (u.armor ?? 0) * 0.7;
            const shieldScale = u.shieldTimer && u.shieldTimer > 0 ? 0.5 : 1.0;
            u.hp -= d.damage * (1 - ud / 6.5) * armorScale * shieldScale;
            u.hitFlash = 1;
            if (u.hp <= 0) {
              cb.onUnitDied?.(u.x, u.y);
              world.entities.splice(i, 1);
              civMutated = true;
            }
          }
        }

        // Scorch ground creatures in the fire cone (Demons are fire-immune, UFOs fly!)
        for (let i = 0; i < world.creatures.length; i++) {
          const other = world.creatures[i];
          if (other.kind === 'dragon' || other.kind === 'ufo' || other.kind === 'demon') continue;
          const cd = Math.hypot(other.x - flameTarget.x, other.y - flameTarget.y);
          if (cd <= 4.2) {
            other.hp -= d.damage * 0.9;
            other.hitFlash = 1;
          }
        }
      } else {
        d.specialTimer = 1.1;
      }
    }

    return civMutated;
  }

  private findDragonBreathTarget(world: WorldData, d: Creature): { x: number; y: number } | null {
    // Priority 1: Nearby village house within 13 tiles
    let bestHouse: { x: number; y: number } | null = null;
    let bestD = 13.5;
    for (let i = 0; i < world.houses.length; i++) {
      const h = world.houses[i];
      const dist = Math.hypot(h.x + 0.5 - d.x, h.y + 0.5 - d.y);
      if (dist < bestD) {
        bestD = dist;
        bestHouse = { x: h.x + 0.5, y: h.y + 0.5 };
      }
    }
    if (bestHouse) return bestHouse;

    // Priority 2: Nearby people within 12 tiles
    for (let i = 0; i < world.entities.length; i++) {
      const u = world.entities[i];
      if (Math.hypot(u.x - d.x, u.y - d.y) < 12) {
        return { x: u.x, y: u.y };
      }
    }

    // Priority 3: Lush forest or grassy land directly below/ahead
    const aheadX = Math.max(2, Math.min(world.width - 3, Math.floor(d.x + d.facing * 5)));
    const aheadY = Math.max(2, Math.min(world.height - 3, Math.floor(d.y + 2)));
    const tile = world.tiles[aheadY * world.width + aheadX] as TileType;
    if (tile === TileType.FOREST || (tile === TileType.GRASS && Math.random() < 0.35)) {
      return { x: aheadX + 0.5, y: aheadY + 0.5 };
    }

    return null;
  }

  private updateUfo(
    world: WorldData,
    ufo: Creature,
    dt: number,
    cb: CreatureCallbacks
  ): boolean {
    let civMutated = false;

    // 1. Patrol over cities, clusters of units, or terrain
    const distToGoal = Math.hypot(ufo.targetX - ufo.x, ufo.targetY - ufo.y);
    if (ufo.aiTimer <= 0 || distToGoal < 3.0) {
      ufo.aiTimer = 3.2 + Math.random() * 2.8;
      let picked = false;
      if (world.houses.length > 0 && Math.random() < 0.72) {
        const h = world.houses[Math.floor(Math.random() * world.houses.length)];
        ufo.targetX = Math.max(6, Math.min(world.width - 6, h.x + 0.5 + (Math.random() - 0.5) * 9));
        ufo.targetY = Math.max(6, Math.min(world.height - 6, h.y + 0.5 + (Math.random() - 0.5) * 9));
        picked = true;
      } else if (world.entities.length > 0 && Math.random() < 0.6) {
        const u = world.entities[Math.floor(Math.random() * world.entities.length)];
        ufo.targetX = Math.max(6, Math.min(world.width - 6, u.x + (Math.random() - 0.5) * 8));
        ufo.targetY = Math.max(6, Math.min(world.height - 6, u.y + (Math.random() - 0.5) * 8));
        picked = true;
      }
      if (!picked) {
        ufo.targetX = 10 + Math.random() * (world.width - 20);
        ufo.targetY = 10 + Math.random() * (world.height - 20);
      }
    }

    // 2. Smooth hovering flight across all tiles
    const dx = ufo.targetX - ufo.x;
    const dy = ufo.targetY - ufo.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.2) {
      if (Math.abs(dx) > 0.1) ufo.facing = dx > 0 ? 1 : -1;
      const step = Math.min(dist, ufo.speed * dt);
      ufo.x = Math.max(4, Math.min(world.width - 4, ufo.x + (dx / dist) * step));
      ufo.y = Math.max(4, Math.min(world.height - 4, ufo.y + (dy / dist) * step));
    }

    // 3. Emit green plasma sparks while laser is active
    if (ufo.breathTimer > 0) {
      cb.onUfoLaser?.(ufo.x, ufo.y - 1.1, ufo.breathTargetX, ufo.breathTargetY);
    }

    // 4. Periodically fire green laser beam at nearby buildings or units
    if (ufo.specialTimer <= 0) {
      const target = this.findUfoLaserTarget(world, ufo);
      if (target) {
        ufo.specialTimer = 2.6 + Math.random() * 1.6;
        ufo.breathTimer = 0.65;
        ufo.breathTargetX = target.x;
        ufo.breathTargetY = target.y;

        soundEngine.playUfoLaser();
        cb.onIgniteArea(Math.floor(target.x), Math.floor(target.y), 2.2);
        cb.onUfoLaser?.(ufo.x, ufo.y - 1.1, target.x, target.y);

        // Burn buildings at laser strike point
        for (let i = world.houses.length - 1; i >= 0; i--) {
          const h = world.houses[i];
          if (Math.hypot(h.x + 0.5 - target.x, h.y + 0.5 - target.y) <= 3.3) {
            const fireResist = h.race === 'dwarf' ? 0.5 : 1.0;
            h.hp -= 46 * fireResist;
            cb.onCombatSparks(h.x + 0.5, h.y + 0.5, '#4ade80', '#fde047');
            if (h.hp <= 0) {
              world.houses.splice(i, 1);
              civMutated = true;
            }
          }
        }

        // Burn units at laser strike point
        for (let i = world.entities.length - 1; i >= 0; i--) {
          const u = world.entities[i];
          const ud = Math.hypot(u.x - target.x, u.y - target.y);
          if (ud <= 3.5) {
            const armorScale = 1 - (u.armor ?? 0) * 0.65;
            const shieldScale = u.shieldTimer && u.shieldTimer > 0 ? 0.5 : 1.0;
            u.hp -= ufo.damage * (1 - ud / 5.5) * armorScale * shieldScale;
            u.hitFlash = 1;
            if (u.hp <= 0) {
              cb.onUnitDied?.(u.x, u.y);
              world.entities.splice(i, 1);
              civMutated = true;
            }
          }
        }

        // Burn ground creatures at strike point
        for (let i = 0; i < world.creatures.length; i++) {
          const other = world.creatures[i];
          if (other.kind === 'ufo' || other.kind === 'dragon') continue;
          const cd = Math.hypot(other.x - target.x, other.y - target.y);
          if (cd <= 3.3) {
            other.hp -= ufo.damage * 0.85;
            other.hitFlash = 1;
          }
        }
      } else {
        ufo.specialTimer = 0.9;
      }
    }

    return civMutated;
  }

  private findUfoLaserTarget(world: WorldData, ufo: Creature): { x: number; y: number } | null {
    // Priority 1: Nearby building within 11.5 tiles
    let bestHouse: { x: number; y: number } | null = null;
    let bestD = 11.5;
    for (let i = 0; i < world.houses.length; i++) {
      const h = world.houses[i];
      const d = Math.hypot(h.x + 0.5 - ufo.x, h.y + 0.5 - ufo.y);
      if (d < bestD) {
        bestD = d;
        bestHouse = { x: h.x + 0.5, y: h.y + 0.5 };
      }
    }
    if (bestHouse) return bestHouse;

    // Priority 2: Nearby unit within 10.5 tiles
    for (let i = 0; i < world.entities.length; i++) {
      const u = world.entities[i];
      if (Math.hypot(u.x - ufo.x, u.y - ufo.y) < 10.5) {
        return { x: u.x, y: u.y };
      }
    }

    // Priority 3: Forest or land below
    const gx = Math.max(2, Math.min(world.width - 3, Math.floor(ufo.x)));
    const gy = Math.max(2, Math.min(world.height - 3, Math.floor(ufo.y + 1.5)));
    const tile = world.tiles[gy * world.width + gx] as TileType;
    if (tile >= TileType.GRASS && tile !== TileType.LAVA && Math.random() < 0.25) {
      return { x: gx + 0.5, y: gy + 0.5 };
    }
    return null;
  }

  private updateSheep(world: WorldData, s: Creature, dt: number): void {
    // 1. Flee from nearby wolves or zombies!
    let threat: Creature | null = null;
    let threatD = 8.5;
    for (let i = 0; i < world.creatures.length; i++) {
      const other = world.creatures[i];
      if (
        other.kind !== 'wolf' &&
        other.kind !== 'zombie' &&
        other.kind !== 'skeleton' &&
        other.kind !== 'demon'
      ) {
        continue;
      }
      const d = Math.hypot(other.x - s.x, other.y - s.y);
      if (d < threatD) {
        threatD = d;
        threat = other;
      }
    }

    if (threat) {
      const fx = s.x - threat.x;
      const fy = s.y - threat.y;
      const flen = Math.hypot(fx, fy) || 1;
      const fleeX = Math.max(2, Math.min(world.width - 3, s.x + (fx / flen) * 7));
      const fleeY = Math.max(2, Math.min(world.height - 3, s.y + (fy / flen) * 7));
      this.moveGroundCreature(world, s, fleeX, fleeY, dt * 1.45, false);
      return;
    }

    // 2. Slow peaceful reproduction on grassy meadows when near another sheep
    if (s.specialTimer <= 0) {
      s.specialTimer = 20 + Math.random() * 12;
      const tx = Math.floor(s.x);
      const ty = Math.floor(s.y);
      const tile = world.tiles[ty * world.width + tx] as TileType;
      if (
        (tile === TileType.GRASS || tile === TileType.FOREST || tile === TileType.ENCHANTED) &&
        world.creatures.length < MAX_CREATURES &&
        this.countKind(world, 'sheep') < MAX_BY_KIND.sheep
      ) {
        const hasMate = world.creatures.some(
          (o) => o.kind === 'sheep' && o.id !== s.id && Math.hypot(o.x - s.x, o.y - s.y) < 10
        );
        if (hasMate) {
          const lamb = this.createCreature(
            'sheep',
            Math.max(2, Math.min(world.width - 3, s.x + (Math.random() - 0.5) * 2)),
            Math.max(2, Math.min(world.height - 3, s.y + (Math.random() - 0.5) * 2))
          );
          world.creatures.push(lamb);
        }
      }
    }

    // 3. Peaceful grazing & wandering on grass
    const dist = Math.hypot(s.targetX - s.x, s.targetY - s.y);
    if (s.aiTimer <= 0) {
      s.aiTimer = 2.6 + Math.random() * 3.0;
      // Pause to graze 35% of the time
      if (Math.random() < 0.35) {
        s.targetX = s.x;
        s.targetY = s.y;
      } else {
        for (let attempt = 0; attempt < 6; attempt++) {
          const a = Math.random() * Math.PI * 2;
          const r = 2 + Math.random() * 6.5;
          const nx = Math.max(2, Math.min(world.width - 3, s.x + Math.cos(a) * r));
          const ny = Math.max(2, Math.min(world.height - 3, s.y + Math.sin(a) * r));
          const nt = world.tiles[Math.floor(ny) * world.width + Math.floor(nx)] as TileType;
          if (nt === TileType.GRASS || nt === TileType.SOIL || nt === TileType.FOREST) {
            s.targetX = nx;
            s.targetY = ny;
            break;
          }
        }
      }
    }

    if (dist > 0.45) {
      this.moveGroundCreature(world, s, s.targetX, s.targetY, dt, false);
    }
  }

  private updateWolf(
    world: WorldData,
    w: Creature,
    dt: number,
    cb: CreatureCallbacks
  ): boolean {
    let civMutated = false;

    // 1. Hunt nearest sheep within 30 tiles
    let sheepPrey: Creature | null = null;
    let bestSheepD = 30;
    for (let i = 0; i < world.creatures.length; i++) {
      const other = world.creatures[i];
      if (other.kind !== 'sheep' || other.hp <= 0) continue;
      const d = Math.hypot(other.x - w.x, other.y - w.y);
      if (d < bestSheepD) {
        bestSheepD = d;
        sheepPrey = other;
      }
    }

    if (sheepPrey) {
      const dx = sheepPrey.x - w.x;
      const dy = sheepPrey.y - w.y;
      const dist = Math.hypot(dx, dy);
      if (Math.abs(dx) > 0.05) w.facing = dx > 0 ? 1 : -1;

      if (dist <= 1.75) {
        if (w.attackCooldown <= 0) {
          w.attackCooldown = 0.72;
          sheepPrey.hp -= w.damage;
          sheepPrey.hitFlash = 1;
          cb.onCombatSparks(sheepPrey.x, sheepPrey.y, '#e2e8f0', '#ef4444');
          if (sheepPrey.hp <= 0) {
            w.hp = Math.min(w.maxHp, w.hp + 15);
          }
        }
      } else {
        this.moveGroundCreature(world, w, sheepPrey.x, sheepPrey.y, dt, false);
      }
      return false;
    }

    // 2. Otherwise occasionally prowl near small villages & lone villagers (within 20 tiles)
    // Wildlife (wolves) are completely peaceful with Elves!
    let villagerPrey: WorldEntity | null = null;
    let bestUnitD = 20;
    for (let i = 0; i < world.entities.length; i++) {
      const u = world.entities[i];
      if (u.hp <= 0 || u.race === 'elf') continue;
      // Wolves prefer lone villagers or small settlements over heavily guarded capitals
      const k = world.kingdoms.find((kg) => kg.id === u.kingdomId);
      if (k && k.population > 14 && u.role === 'soldier') continue;
      const d = Math.hypot(u.x - w.x, u.y - w.y);
      if (d < bestUnitD) {
        bestUnitD = d;
        villagerPrey = u;
      }
    }

    if (villagerPrey && w.hp > w.maxHp * 0.4) {
      const dx = villagerPrey.x - w.x;
      const dy = villagerPrey.y - w.y;
      const dist = Math.hypot(dx, dy);
      if (Math.abs(dx) > 0.05) w.facing = dx > 0 ? 1 : -1;

      if (dist <= 1.75) {
        if (w.attackCooldown <= 0) {
          w.attackCooldown = 0.82;
          const armorScale = 1 - (villagerPrey.armor ?? 0);
          const shieldScale = villagerPrey.shieldTimer && villagerPrey.shieldTimer > 0 ? 0.5 : 1.0;
          villagerPrey.hp -= w.damage * 0.85 * armorScale * shieldScale;
          villagerPrey.hitFlash = 1;
          cb.onCombatSparks(villagerPrey.x, villagerPrey.y, '#94a3b8', '#ef4444');
          if (villagerPrey.hp <= 0) {
            const uIdx = world.entities.indexOf(villagerPrey);
            if (uIdx !== -1) {
              cb.onUnitDied?.(villagerPrey.x, villagerPrey.y);
              world.entities.splice(uIdx, 1);
              civMutated = true;
            }
          }
        }
      } else {
        this.moveGroundCreature(world, w, villagerPrey.x, villagerPrey.y, dt * 0.9, false);
      }
      return civMutated;
    }

    // 3. Prowl wilderness forests & plains
    if (w.aiTimer <= 0 || Math.hypot(w.targetX - w.x, w.targetY - w.y) < 0.8) {
      w.aiTimer = 2.0 + Math.random() * 2.4;
      const a = Math.random() * Math.PI * 2;
      const r = 5 + Math.random() * 12;
      w.targetX = Math.max(2, Math.min(world.width - 3, w.x + Math.cos(a) * r));
      w.targetY = Math.max(2, Math.min(world.height - 3, w.y + Math.sin(a) * r));
    }

    this.moveGroundCreature(world, w, w.targetX, w.targetY, dt * 0.72, false);
    return civMutated;
  }

  private updateSkeleton(
    world: WorldData,
    sk: Creature,
    dt: number,
    cb: CreatureCallbacks
  ): boolean {
    let civMutated = false;

    // 1. Hunt nearest living inhabitant within 38 tiles
    let prey: WorldEntity | null = null;
    let bestD = 38;
    for (let i = 0; i < world.entities.length; i++) {
      const u = world.entities[i];
      if (u.hp <= 0) continue;
      const d = Math.hypot(u.x - sk.x, u.y - sk.y);
      if (d < bestD) {
        bestD = d;
        prey = u;
      }
    }

    if (prey) {
      const dx = prey.x - sk.x;
      const dy = prey.y - sk.y;
      const dist = Math.hypot(dx, dy);
      if (Math.abs(dx) > 0.05) sk.facing = dx > 0 ? 1 : -1;

      if (dist <= 1.85) {
        if (sk.attackCooldown <= 0) {
          sk.attackCooldown = 0.78;
          const armorScale = 1 - (prey.armor ?? 0);
          const shieldScale = prey.shieldTimer && prey.shieldTimer > 0 ? 0.5 : 1.0;
          prey.hp -= sk.damage * armorScale * shieldScale;
          prey.hitFlash = 1;
          const push = dist > 0.01 ? 4.4 / dist : 2;
          prey.vx += dx * push;
          prey.vy += dy * push;

          cb.onCombatSparks(prey.x, prey.y, '#e2e8f0', '#a855f7');
          soundEngine.playSwordClash();

          if (prey.hp <= 0) {
            const pIdx = world.entities.indexOf(prey);
            if (pIdx !== -1) {
              cb.onUnitDied?.(prey.x, prey.y);
              world.entities.splice(pIdx, 1);
              civMutated = true;
            }
          }
        }
      } else {
        this.moveGroundCreature(world, sk, prey.x, prey.y, dt, true);
      }
      return civMutated;
    }

    // 2. Otherwise patrol eerie corrupt lands
    if (sk.aiTimer <= 0 || Math.hypot(sk.targetX - sk.x, sk.targetY - sk.y) < 0.8) {
      sk.aiTimer = 2.2 + Math.random() * 2.2;
      const a = Math.random() * Math.PI * 2;
      const r = 4 + Math.random() * 11;
      sk.targetX = Math.max(2, Math.min(world.width - 3, sk.x + Math.cos(a) * r));
      sk.targetY = Math.max(2, Math.min(world.height - 3, sk.y + Math.sin(a) * r));
    }

    this.moveGroundCreature(world, sk, sk.targetX, sk.targetY, dt * 0.85, false);
    return civMutated;
  }

  private updateDemon(
    world: WorldData,
    dm: Creature,
    dt: number,
    cb: CreatureCallbacks
  ): boolean {
    let civMutated = false;

    // 1. Hunt close units (within 16 tiles) with flaming fire sword
    let prey: WorldEntity | null = null;
    let bestUnitD = 16;
    for (let i = 0; i < world.entities.length; i++) {
      const u = world.entities[i];
      if (u.hp <= 0) continue;
      const d = Math.hypot(u.x - dm.x, u.y - dm.y);
      if (d < bestUnitD) {
        bestUnitD = d;
        prey = u;
      }
    }

    if (prey) {
      const dx = prey.x - dm.x;
      const dy = prey.y - dm.y;
      const dist = Math.hypot(dx, dy);
      if (Math.abs(dx) > 0.05) dm.facing = dx > 0 ? 1 : -1;

      if (dist <= 1.95) {
        if (dm.attackCooldown <= 0) {
          dm.attackCooldown = 0.76;
          const armorScale = 1 - (prey.armor ?? 0) * 0.8;
          const shieldScale = prey.shieldTimer && prey.shieldTimer > 0 ? 0.5 : 1.0;
          prey.hp -= dm.damage * armorScale * shieldScale;
          prey.hitFlash = 1;
          const push = dist > 0.01 ? 5.6 / dist : 2.8;
          prey.vx += dx * push;
          prey.vy += dy * push;

          cb.onCombatSparks(prey.x, prey.y, '#ff731d', '#fde047');
          soundEngine.playSwordClash();

          // Flaming sword can ignite nearby grass!
          if (Math.random() < 0.62) {
            cb.onIgniteArea(Math.floor(prey.x), Math.floor(prey.y), 1.45);
          }

          if (prey.hp <= 0) {
            const pIdx = world.entities.indexOf(prey);
            if (pIdx !== -1) {
              cb.onUnitDied?.(prey.x, prey.y);
              world.entities.splice(pIdx, 1);
              civMutated = true;
            }
          }
        }
      } else {
        this.moveGroundCreature(world, dm, prey.x, prey.y, dt, true);
      }
      return civMutated;
    }

    // 2. Otherwise march on nearest village house within 48 tiles and raid it with fire!
    let targetHouseIdx = -1;
    let bestHouseD = 48;
    for (let i = 0; i < world.houses.length; i++) {
      const h = world.houses[i];
      const d = Math.hypot(h.x + 0.5 - dm.x, h.y + 0.5 - dm.y);
      if (d < bestHouseD) {
        bestHouseD = d;
        targetHouseIdx = i;
      }
    }

    if (targetHouseIdx !== -1) {
      const h = world.houses[targetHouseIdx];
      const hx = h.x + 0.5;
      const hy = h.y + 0.5;
      const dx = hx - dm.x;
      const dy = hy - dm.y;
      if (Math.abs(dx) > 0.05) dm.facing = dx > 0 ? 1 : -1;

      if (bestHouseD <= 2.2) {
        if (dm.attackCooldown <= 0) {
          dm.attackCooldown = 0.85;
          const fireResist = h.race === 'dwarf' ? 0.55 : 1.0;
          h.hp -= dm.damage * 1.15 * fireResist;
          cb.onCombatSparks(hx, hy, '#ff731d', '#fde047');
          soundEngine.playSwordClash();
          if (Math.random() < 0.7) {
            cb.onIgniteArea(h.x, h.y, 1.7);
          }
          if (h.hp <= 0) {
            world.houses.splice(targetHouseIdx, 1);
            civMutated = true;
          }
        }
      } else {
        this.moveGroundCreature(world, dm, hx, hy, dt, true);
      }
      return civMutated;
    }

    // 3. Stalk wilderness & infernal lands
    if (dm.aiTimer <= 0 || Math.hypot(dm.targetX - dm.x, dm.targetY - dm.y) < 0.9) {
      dm.aiTimer = 2.4 + Math.random() * 2.4;
      const a = Math.random() * Math.PI * 2;
      const r = 6 + Math.random() * 14;
      dm.targetX = Math.max(2, Math.min(world.width - 3, dm.x + Math.cos(a) * r));
      dm.targetY = Math.max(2, Math.min(world.height - 3, dm.y + Math.sin(a) * r));
    }

    this.moveGroundCreature(world, dm, dm.targetX, dm.targetY, dt * 0.85, false);
    return civMutated;
  }

  private moveGroundCreature(
    world: WorldData,
    c: Creature,
    tx: number,
    ty: number,
    dt: number,
    allowShallowWade: boolean
  ): void {
    const dx = tx - c.x;
    const dy = ty - c.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.05) return;

    if (Math.abs(dx) > 0.05) c.facing = dx > 0 ? 1 : -1;

    const curTile = world.tiles[Math.floor(c.y) * world.width + Math.floor(c.x)] as TileType;
    const terrainMult =
      curTile === TileType.DESERT
        ? 0.82
        : curTile === TileType.SWAMP
        ? c.kind === 'demon'
          ? 0.72
          : 0.56
        : 1.0;

    const step = Math.min(dist, c.speed * terrainMult * dt);
    const nx = Math.max(1, Math.min(world.width - 2, c.x + (dx / dist) * step));
    const ny = Math.max(1, Math.min(world.height - 2, c.y + (dy / dist) * step));
    const nTile = world.tiles[Math.floor(ny) * world.width + Math.floor(nx)] as TileType;

    if (isWalkable(nTile, allowShallowWade)) {
      c.x = nx;
      c.y = ny;
      c.animPhase += dt * c.speed * terrainMult * 2.5;
    } else {
      const tryX = Math.max(1, Math.min(world.width - 2, c.x + Math.sign(dx) * step));
      const tryY = Math.max(1, Math.min(world.height - 2, c.y + Math.sign(dy) * step));
      if (
        isWalkable(
          world.tiles[Math.floor(c.y) * world.width + Math.floor(tryX)] as TileType,
          allowShallowWade
        )
      ) {
        c.x = tryX;
        c.animPhase += dt * c.speed * terrainMult * 2.1;
      } else if (
        isWalkable(
          world.tiles[Math.floor(tryY) * world.width + Math.floor(c.x)] as TileType,
          allowShallowWade
        )
      ) {
        c.y = tryY;
        c.animPhase += dt * c.speed * terrainMult * 2.1;
      } else {
        c.aiTimer = 0;
      }
    }
  }
}
