
export const GRID_SIZE = 48;
export const DASH_DURATION = 49; 
export const DASH_COOLDOWN = 60; 
export const DASH_SPEED_MULT = 0.875; 
export const COMBO_TIMEOUT = 120; 

export const WEAPON_TYPES = [
  "Pulse Repeater",      
  "Kinetic Javelin",     
  "Ion Cannon",          
  "Thermal Zone",        
  "Tesla Storm",         
  "Blade Vortex",        
  "Gravity Well",        
  "Rocket Pods",         
  "Plasma Whip",         
  "Nuclear Core",
  // New Common Varieties
  "Electro-Orbital",     // Small rotating shocks
  "Frag Grenade",        // Lobbed area damage
  "Static Field",        // Constant zone around player
  "Bouncing Disk",       // Projectile that bounces off hidden tiles
  "Seeker Swarm",        // Multiple low damage homing darts
  "Energy Spike"         // Periodic line attack
];

export const INITIAL_PLAYER_STATS = {
  x: 0,
  y: 0,
  hp: 220, 
  maxHp: 220,
  level: 1,
  exp: 0,
  nextExp: 250, 
  speed: 4.0,
  size: 14,
  atkSpd: 35,
  dmg: 20, 
  range: 450,
  defuseRange: 100,
  luck: 1.0,
  dashCooldown: 0,
  isDashing: false,
  dashTime: 0,
  combo: 0,
  comboTimer: 0,
  activeWeapons: [{ type: "Pulse Repeater", level: 1, lastFireFrame: 0 }],
  isDying: false,
  deathTimer: 0
};

export const COLORS = {
  background: '#0a0a0a',
  gridLine: '#1a1a1a',
  tileRevealed: '#151515',
  tileMine: '#400',
  tileDefused: '#2a4d2a',
  tileLucky: '#c0a060',
  text: '#c0a060',
  player: '#008cff',
  playerAura: '#00f2ff',
  playerDash: '#fff',
  enemy: '#ff4d4d',
  enemyElite: '#ff00ff',
  bullet: '#fff',
  mineText: [
    'transparent',
    '#3b82f6', 
    '#22c55e', 
    '#ef4444', 
    '#a855f7', 
    '#f97316', 
    '#06b6d4', 
    '#111827', 
    '#6b7280', 
  ]
};
