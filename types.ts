
export interface Cell {
  mine: boolean;
  revealed: boolean;
  defused: boolean;
  count: number;
  isLucky?: boolean; 
}

export interface ActiveWeapon {
  type: string;
  level: number;
  lastFireFrame: number;
}

export interface PlayerStats extends BasePlayerStats {
  dashCooldown: number;
  isDashing: boolean;
  dashTime: number;
  combo: number;
  comboTimer: number;
  activeWeapons: ActiveWeapon[];
  isDying: boolean;
  deathTimer: number;
}

interface BasePlayerStats {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  level: number;
  exp: number;
  nextExp: number;
  speed: number;
  size: number;
  atkSpd: number;
  dmg: number;
  range: number;
  defuseRange: number;
  luck: number;
}

export type EnemyType = 'basic' | 'fast' | 'tank' | 'elite' | '십자적';

export interface Enemy {
  id: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  spd: number;
  size: number;
  type: EnemyType;
  isElite?: boolean;
  lastShootFrame?: number;
}

export interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
  isPiercing?: boolean;
  color?: string;
  size?: number;
  type?: string;
  target?: Enemy;
}

export interface EnemyBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}
