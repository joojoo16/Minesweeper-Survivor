
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { INITIAL_PLAYER_STATS, GRID_SIZE, COLORS, DASH_DURATION, DASH_COOLDOWN, DASH_SPEED_MULT, COMBO_TIMEOUT } from './constants';
import { Cell, PlayerStats, Enemy, Bullet, EnemyBullet, Particle, ActiveWeapon } from './types';
import { getGeminiAdvice, generateThematicUpgrades, UpgradeChoice } from './services/geminiService';

const audioContextRef = { current: null as AudioContext | null };

const playSound = (freq: number, type: OscillatorType = 'sine', duration = 0.1, volume = 0.05) => {
  if (!audioContextRef.current) return;
  const ctx = audioContextRef.current;
  if (ctx.state === 'suspended') ctx.resume();
  
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(10, ctx.currentTime + duration);
  gain.gain.setValueAtTime(volume, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(0, ctx.currentTime + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + duration);
};

const playCheerfulChime = () => {
  if (!audioContextRef.current) return;
  const freqs = [523.25, 659.25, 783.99]; // C5, E5, G5
  freqs.forEach((f, i) => {
    setTimeout(() => playSound(f, 'sine', 0.15, 0.03), i * 50);
  });
};

const playLevelUpSound = () => {
  if (!audioContextRef.current) return;
  const freqs = [261.63, 329.63, 392.00, 523.25, 659.25, 1046.50];
  freqs.forEach((f, i) => {
    setTimeout(() => playSound(f, 'square', 0.2, 0.02), i * 80);
  });
};

interface VisualEffect {
  type: 'beam' | 'flash' | 'arc' | 'zone' | 'levelUp';
  x: number;
  y: number;
  tx?: number;
  ty?: number;
  life: number;
  maxLife: number;
  color: string;
  width?: number;
}

const App: React.FC = () => {
  const [gameStarted, setGameStarted] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [levelUpMode, setLevelUpMode] = useState(false);
  const [levelUpFlash, setLevelUpFlash] = useState(false);
  const [stage, setStage] = useState(1);
  const [player, setPlayer] = useState<PlayerStats>(INITIAL_PLAYER_STATS);
  const [upgradeChoices, setUpgradeChoices] = useState<UpgradeChoice[]>([]);
  const [sageMessage, setSageMessage] = useState<string>("Welcome, Legend.");
  const [blocksLeft, setBlocksLeft] = useState(0);
  const [ghostHp, setGhostHp] = useState(INITIAL_PLAYER_STATS.hp);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boardRef = useRef<Cell[][]>([]);
  const enemiesRef = useRef<Enemy[]>([]);
  const enemyBulletsRef = useRef<EnemyBullet[]>([]);
  const bulletsRef = useRef<Bullet[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const vfxRef = useRef<VisualEffect[]>([]);
  const playerPosRef = useRef({ x: 0, y: 0, vx: 0, vy: 0, z: 0 });
  const mouseWorldRef = useRef({ x: 0, y: 0 });
  const keysRef = useRef<{ [key: string]: boolean }>({});
  const cameraRef = useRef({ x: 0, y: 0, shake: 0 });
  const frameCountRef = useRef(0);
  const totalSafeTilesRef = useRef(0);
  const revealedSafeTilesRef = useRef(0);

  const reveal = useCallback((r: number, c: number) => {
    const board = boardRef.current;
    if (!board[r]?.[c] || board[r][c].revealed || board[r][c].defused) return;
    board[r][c].revealed = true;
    revealedSafeTilesRef.current++;
    if (board[r][c].count === 0 && !board[r][c].mine) {
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) reveal(r + dr, c + dc);
    }
  }, []);

  const initStage = useCallback((currentStage: number) => {
    const cols = 22 + currentStage * 3;
    const rows = 18 + currentStage * 3;
    const startX = (cols * GRID_SIZE) / 2;
    const startY = (rows * GRID_SIZE) / 2;

    playerPosRef.current = { x: startX, y: startY, vx: 0, vy: 0, z: 0 };
    setPlayer(prev => ({ 
      ...prev, x: startX, y: startY, combo: 0, isDying: false, deathTimer: 0, hp: prev.maxHp 
    }));
    setGhostHp(INITIAL_PLAYER_STATS.maxHp);

    const newBoard: Cell[][] = [];
    let safeTilesCount = 0;
    const centerR = Math.floor(startY / GRID_SIZE);
    const centerC = Math.floor(startX / GRID_SIZE);

    for (let r = 0; r < rows; r++) {
      newBoard[r] = [];
      for (let c = 0; c < cols; c++) {
        // Enforce 5x5 safe zone around player start
        const isStart = Math.abs(r - centerR) <= 2 && Math.abs(c - centerC) <= 2;
        const isMine = !isStart && Math.random() < (0.13 + currentStage * 0.01);
        newBoard[r][c] = { mine: isMine, revealed: false, defused: false, count: 0 };
        if (!isMine) safeTilesCount++;
      }
    }

    // Calculate neighbor mine counts
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!newBoard[r][c].mine) {
          let cnt = 0;
          for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++)
            if (newBoard[r + dr]?.[c + dc]?.mine) cnt++;
          newBoard[r][c].count = cnt;
        }
      }
    }

    boardRef.current = newBoard;
    totalSafeTilesRef.current = safeTilesCount;
    revealedSafeTilesRef.current = 0;
    enemiesRef.current = []; 
    bulletsRef.current = []; 
    enemyBulletsRef.current = [];
    vfxRef.current = [];
    
    // Automatically clear the starting 5x5 pattern
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        reveal(centerR + dr, centerC + dc);
      }
    }
    
    updateSage(currentStage);
  }, [reveal]);

  const updateSage = async (stg: number) => {
    const msg = await getGeminiAdvice(`Stage ${stg}, Sector Cleared ${Math.round((revealedSafeTilesRef.current/totalSafeTilesRef.current)*100)}%`);
    setSageMessage(msg);
  };

  const createExplosion = (x: number, y: number, color: string, count = 15) => {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = Math.random() * 6;
      particlesRef.current.push({
        x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
        life: 20 + Math.random() * 20, maxLife: 40, color, size: 2 + Math.random() * 4
      });
    }
  };

  const handleStart = () => {
    if (!audioContextRef.current) audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    setGameStarted(true);
    initStage(1);
  };

  const handleUpgrade = (choice: UpgradeChoice) => {
    setPlayer(prev => {
      const next = { ...prev };
      const existing = next.activeWeapons.find(w => w.type === choice.name);
      if (existing) existing.level = Math.min(10, existing.level + 1);
      else next.activeWeapons = [...next.activeWeapons, { type: choice.name, level: 1, lastFireFrame: frameCountRef.current }];
      return next;
    });
    setLevelUpMode(false);
  };

  useEffect(() => {
    if (!gameStarted || gameOver || levelUpMode) return;
    let animId: number;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const loop = () => {
      frameCountRef.current++;
      if (player.isDying) {
        setPlayer(p => ({ ...p, deathTimer: p.deathTimer + 1 }));
        cameraRef.current.shake = 15;
        if (frameCountRef.current % 5 === 0) createExplosion(playerPosRef.current.x + (Math.random()-0.5)*100, playerPosRef.current.y + (Math.random()-0.5)*100, COLORS.player, 5);
        if (player.deathTimer >= 180) setGameOver(true);
        draw(ctx, canvas);
        animId = requestAnimationFrame(loop);
        return;
      }
      
      setGhostHp(g => {
        if (Math.abs(g - player.hp) < 0.1) return player.hp;
        return g + (player.hp - g) * 0.05;
      });

      setPlayer(p => {
        let next = { ...p };
        const gridX = Math.floor(playerPosRef.current.x / GRID_SIZE);
        const gridY = Math.floor(playerPosRef.current.y / GRID_SIZE);
        const currentCell = boardRef.current[gridY]?.[gridX];
        // Halved HP recovery speed: 0.1 -> 0.05
        if (currentCell?.revealed && !currentCell.mine) next.hp = Math.min(next.maxHp, next.hp + 0.05);
        if (next.dashCooldown > 0) next.dashCooldown--;
        if (next.dashTime > 0) {
          next.dashTime--;
          playerPosRef.current.z = Math.sin((1 - next.dashTime / DASH_DURATION) * Math.PI) * 75;
          if (next.dashTime === 0) { next.isDashing = false; playerPosRef.current.z = 0; }
        }
        if (next.comboTimer > 0) { if (--next.comboTimer === 0) next.combo = 0; }
        if (next.hp <= 0 && !next.isDying) { next.isDying = true; playSound(60, 'sawtooth', 1.5, 0.3); }
        return next;
      });

      let dx = 0, dy = 0;
      if (keysRef.current['KeyW'] || keysRef.current['ArrowUp']) dy -= 1;
      if (keysRef.current['KeyS'] || keysRef.current['ArrowDown']) dy += 1;
      if (keysRef.current['KeyA'] || keysRef.current['ArrowLeft']) dx -= 1;
      if (keysRef.current['KeyD'] || keysRef.current['ArrowRight']) dx += 1;
      if (dx !== 0 || dy !== 0) {
        const mag = Math.hypot(dx, dy);
        const speed = player.isDashing ? player.speed * DASH_SPEED_MULT : player.speed;
        playerPosRef.current.vx = (dx / mag) * speed;
        playerPosRef.current.vy = (dy / mag) * speed;
      } else { playerPosRef.current.vx *= 0.82; playerPosRef.current.vy *= 0.82; }
      playerPosRef.current.x += playerPosRef.current.vx;
      playerPosRef.current.y += playerPosRef.current.vy;

      if (keysRef.current['Space'] && player.dashCooldown === 0 && !player.isDashing) {
        setPlayer(p => ({ ...p, isDashing: true, dashTime: DASH_DURATION, dashCooldown: DASH_COOLDOWN }));
        playSound(440, 'sine', 0.2, 0.03);
      }

      if (!player.isDashing) {
          const gridX = Math.floor(playerPosRef.current.x / GRID_SIZE);
          const gridY = Math.floor(playerPosRef.current.y / GRID_SIZE);
          const cell = boardRef.current[gridY]?.[gridX];
          if (cell && !cell.revealed && !cell.defused) {
            if (cell.mine) {
              cell.revealed = true;
              setPlayer(p => ({ ...p, hp: p.hp - 65, combo: 0, comboTimer: 0 }));
              playSound(60, 'square', 0.4, 0.1);
              cameraRef.current.shake = 15;
              createExplosion(playerPosRef.current.x, playerPosRef.current.y, '#f00', 25);
            } else { reveal(gridY, gridX); playSound(800 + Math.random() * 200, 'sine', 0.05, 0.02); }
          }
      }

      // Enemy count further lowered (interval increased)
      const spawnRate = Math.max(50, 180 - stage * 5 - (revealedSafeTilesRef.current / totalSafeTilesRef.current) * 40);
      if (frameCountRef.current % Math.floor(spawnRate) === 0) {
        const ang = Math.random() * Math.PI * 2;
        const roll = Math.random();
        let type: Enemy['type'] = 'basic';
        let isElite = false;
        let hpMult = 1, spdMult = 1, size = 26;

        if (roll < 0.1 + stage * 0.02) { 
          type = 'elite'; isElite = true; hpMult = 3.2; spdMult = 0.7; size = 42;
        } else if (roll < 0.25 + stage * 0.03) {
          type = '십자적'; hpMult = 0.8; spdMult = 0.9; size = 24;
        } else if (roll < 0.4 + stage * 0.02) {
          type = 'fast'; hpMult = 0.6; spdMult = 1.4; size = 20;
        }

        enemiesRef.current.push({
          id: Math.random().toString(), x: playerPosRef.current.x + Math.cos(ang) * 800, y: playerPosRef.current.y + Math.sin(ang) * 800,
          hp: ((isElite ? 160 : 30) + stage * 15) * hpMult, maxHp: ((isElite ? 160 : 30) + stage * 15) * hpMult,
          spd: (isElite ? 0.7 : 1.2 + Math.random() * 0.6) * spdMult, size, type, isElite, lastShootFrame: frameCountRef.current
        });
      }

      player.activeWeapons.forEach(w => {
        const dpsMult = 1 + (w.level * (0.05 + w.level * 0.04));
        const currentDmg = player.dmg * dpsMult * (1 + (player.combo * 0.04));
        const levelScaling = 1 + (10 - w.level) * 0.15; 
        let baseCd = 40;
        
        switch(w.type) {
          case "Pulse Repeater": baseCd = 20; break;
          case "Kinetic Javelin": baseCd = 60; break;
          case "Ion Cannon": baseCd = 45; break;
          case "Thermal Zone": baseCd = 120; break;
          case "Tesla Storm": baseCd = 55; break;
          case "Blade Vortex": baseCd = 1; break;
          case "Gravity Well": baseCd = 90; break;
          case "Rocket Pods": baseCd = 60; break;
          case "Plasma Whip": baseCd = 40; break;
          case "Nuclear Core": baseCd = 300; break;
          case "Electro-Orbital": baseCd = 1; break;
          case "Frag Grenade": baseCd = 70; break;
          case "Static Field": baseCd = 1; break;
          case "Bouncing Disk": baseCd = 45; break;
          case "Seeker Swarm": baseCd = 30; break;
          case "Energy Spike": baseCd = 50; break;
        }

        const cd = baseCd * levelScaling;

        if (frameCountRef.current - w.lastFireFrame >= cd) {
          w.lastFireFrame = frameCountRef.current;
          const nearestEnemies = enemiesRef.current.filter(e => Math.hypot(e.x - playerPosRef.current.x, e.y - playerPosRef.current.y) < player.range);
          const nearest = nearestEnemies.sort((a,b) => Math.hypot(a.x - playerPosRef.current.x, a.y - playerPosRef.current.y) - Math.hypot(b.x - playerPosRef.current.x, b.y - playerPosRef.current.y))[0];
          
          if (w.type === "Static Field") {
            const radius = 120 * (w.level/10 + 0.5);
            enemiesRef.current.forEach(e => {
              if (Math.hypot(e.x - playerPosRef.current.x, e.y - playerPosRef.current.y) < radius) e.hp -= currentDmg * 0.05;
            });
          } else if (w.type === "Energy Spike") {
            const angle = Math.random() * Math.PI * 2;
            vfxRef.current.push({ type: 'beam', x: playerPosRef.current.x, y: playerPosRef.current.y, tx: playerPosRef.current.x + Math.cos(angle)*800, ty: playerPosRef.current.y + Math.sin(angle)*800, life: 15, maxLife: 15, color: '#ff0', width: 2 + w.level });
            enemiesRef.current.forEach(e => {
              const d = Math.abs((Math.sin(angle)*(playerPosRef.current.x - e.x)) - (Math.cos(angle)*(playerPosRef.current.y - e.y)));
              if (d < 15 + w.level && Math.hypot(e.x - playerPosRef.current.x, e.y - playerPosRef.current.y) < 800) e.hp -= currentDmg * 2.5;
            });
          } else if (nearest) {
            const angle = Math.atan2(nearest.y - playerPosRef.current.y, nearest.x - playerPosRef.current.x);
            if (w.type === "Pulse Repeater") bulletsRef.current.push({ x: playerPosRef.current.x, y: playerPosRef.current.y, vx: Math.cos(angle)*16, vy: Math.sin(angle)*16, dmg: currentDmg, color: COLORS.player });
            else if (w.type === "Frag Grenade") {
                const b = { x: playerPosRef.current.x, y: playerPosRef.current.y, vx: Math.cos(angle)*12, vy: Math.sin(angle)*12, dmg: currentDmg * 4, color: '#9c9', size: 12, type: 'grenade' };
                bulletsRef.current.push(b);
            } else if (w.type === "Bouncing Disk") {
                bulletsRef.current.push({ x: playerPosRef.current.x, y: playerPosRef.current.y, vx: Math.cos(angle)*10, vy: Math.sin(angle)*10, dmg: currentDmg * 2.5, color: '#66f', size: 10, type: 'bouncy' });
            } else if (w.type === "Seeker Swarm") {
                for(let i=0; i<3; i++) {
                    bulletsRef.current.push({ x: playerPosRef.current.x, y: playerPosRef.current.y, vx: (Math.random()-0.5)*15, vy: (Math.random()-0.5)*15, dmg: currentDmg * 0.4, color: '#fff', size: 4, type: 'seeker', target: nearest });
                }
            } else if (w.type === "Kinetic Javelin") bulletsRef.current.push({ x: playerPosRef.current.x, y: playerPosRef.current.y, vx: Math.cos(angle)*30, vy: Math.sin(angle)*30, dmg: currentDmg * 5, isPiercing: true, color: '#ff0', size: 10 });
            else if (w.type === "Rocket Pods") {
              for(let i=0; i<3+Math.floor(w.level/3); i++) bulletsRef.current.push({ x: playerPosRef.current.x, y: playerPosRef.current.y, vx: Math.cos(angle + (Math.random()-0.5)*1)*10, vy: Math.sin(angle + (Math.random()-0.5)*1)*10, dmg: currentDmg * 0.8, color: '#f90' });
            } else if (w.type === "Tesla Storm") {
              const targets = enemiesRef.current.filter(e => Math.hypot(e.x - playerPosRef.current.x, e.y - playerPosRef.current.y) < player.range).slice(0, 3 + Math.floor(w.level/2));
              targets.forEach(t => { t.hp -= currentDmg * 1.5; vfxRef.current.push({ type: 'arc', x: playerPosRef.current.x, y: playerPosRef.current.y, tx: t.x, ty: t.y, life: 8, maxLife: 8, color: '#ff0' }); });
            } else if (w.type === "Plasma Whip") {
              const radius = 200 * (w.level/10 + 0.5);
              vfxRef.current.push({ type: 'flash', x: playerPosRef.current.x, y: playerPosRef.current.y, life: 10, maxLife: 10, color: 'rgba(255, 0, 255, 0.4)', width: radius });
              enemiesRef.current.forEach(e => {
                const a = Math.atan2(e.y - playerPosRef.current.y, e.x - playerPosRef.current.x);
                if (Math.abs(a - angle) < 0.8 && Math.hypot(e.x - playerPosRef.current.x, e.y - playerPosRef.current.y) < radius) e.hp -= currentDmg * 3;
              });
            } else if (w.type === "Nuclear Core") {
              const radius = 400 * (w.level/10 + 0.5);
              createExplosion(playerPosRef.current.x, playerPosRef.current.y, '#fff', 100);
              enemiesRef.current.forEach(e => { if(Math.hypot(e.x - playerPosRef.current.x, e.y - playerPosRef.current.y) < radius) e.hp -= currentDmg * 10; });
              cameraRef.current.shake = 30;
            }
          }
        }
      });

      enemiesRef.current.forEach((en, idx) => {
        const dist = Math.hypot(playerPosRef.current.x - en.x, playerPosRef.current.y - en.y);
        const a = Math.atan2(playerPosRef.current.y - en.y, playerPosRef.current.x - en.x);

        if (en.type === '십자적') {
          if (dist > 300) { en.x += Math.cos(a) * en.spd; en.y += Math.sin(a) * en.spd; }
          else if (dist < 200) { en.x -= Math.cos(a) * en.spd; en.y -= Math.sin(a) * en.spd; }
          if (frameCountRef.current - (en.lastShootFrame || 0) > 100) {
            en.lastShootFrame = frameCountRef.current;
            // Reduced damage: 10+stage*3 -> 6+stage*2
            enemyBulletsRef.current.push({ x: en.x, y: en.y, vx: Math.cos(a) * 5.4, vy: Math.sin(a) * 5.4, dmg: 6 + stage * 2 });
            playSound(300, 'triangle', 0.1, 0.02);
          }
        } else { en.x += Math.cos(a) * en.spd; en.y += Math.sin(a) * en.spd; }

        if (dist < player.size + en.size/2 && !player.isDashing && !player.isDying) {
            // Reduced collision damage: 8->5 (elite), 3->2 (basic)
            setPlayer(p => ({ ...p, hp: p.hp - (en.isElite ? 5 : 2) })); en.hp -= 5;
        }

        bulletsRef.current.forEach((b, bIdx) => {
          if (Math.hypot(en.x - b.x, en.y - b.y) < en.size/2 + (b.size || 5)) {
            en.hp -= b.dmg; if (!b.isPiercing) {
                if(b.type === 'grenade') {
                    createExplosion(b.x, b.y, '#9c9', 20);
                    enemiesRef.current.forEach(nearby => { if(Math.hypot(nearby.x - b.x, nearby.y - b.y) < 120) nearby.hp -= b.dmg * 0.5; });
                }
                bulletsRef.current.splice(bIdx, 1);
            }
            if (en.hp <= 0) { enemiesRef.current.splice(idx, 1); onEnemyKill(en); }
          }
        });
      });

      bulletsRef.current.forEach((b, i) => { 
        if(b.type === 'seeker' && b.target) {
            const angle = Math.atan2(b.target.y - b.y, b.target.x - b.x);
            b.vx += Math.cos(angle) * 1.5; b.vy += Math.sin(angle) * 1.5;
            const mag = Math.hypot(b.vx, b.vy);
            b.vx = (b.vx/mag)*12; b.vy = (b.vy/mag)*12;
            if(!enemiesRef.current.includes(b.target)) b.target = undefined;
        }
        b.x += b.vx; b.y += b.vy; 
        const gX = Math.floor(b.x / GRID_SIZE);
        const gY = Math.floor(b.y / GRID_SIZE);
        const cell = boardRef.current[gY]?.[gX];
        if (cell && !cell.revealed && !cell.defused) {
          if(b.type === 'bouncy') {
            const nextX = b.x + b.vx; const nextY = b.y + b.vy;
            const cellX = Math.floor(nextX / GRID_SIZE); const cellY = Math.floor(nextY / GRID_SIZE);
            if(cellX !== Math.floor(b.x/GRID_SIZE)) b.vx *= -1;
            if(cellY !== Math.floor(b.y/GRID_SIZE)) b.vy *= -1;
          } else {
            bulletsRef.current.splice(i, 1);
            createExplosion(b.x, b.y, b.color || '#fff', 3);
          }
          return;
        }
        if (Math.hypot(b.x - playerPosRef.current.x, b.y - playerPosRef.current.y) > 1200) bulletsRef.current.splice(i, 1);
      });

      enemyBulletsRef.current.forEach((b, i) => {
        b.x += b.vx; b.y += b.vy;
        if (Math.hypot(b.x - playerPosRef.current.x, b.y - playerPosRef.current.y) < player.size && !player.isDashing && !player.isDying) {
          setPlayer(p => ({ ...p, hp: p.hp - b.dmg }));
          enemyBulletsRef.current.splice(i, 1);
          createExplosion(playerPosRef.current.x, playerPosRef.current.y, '#f44', 5);
          playSound(100, 'sine', 0.1, 0.05);
        } else if (Math.hypot(b.x - playerPosRef.current.x, b.y - playerPosRef.current.y) > 1500) {
          enemyBulletsRef.current.splice(i, 1);
        }
      });
      
      particlesRef.current.forEach((p, i) => { p.x += p.vx; p.y += p.vy; if (--p.life <= 0) particlesRef.current.splice(i, 1); });
      vfxRef.current.forEach((v, i) => { if (--v.life <= 0) vfxRef.current.splice(i, 1); });

      if (revealedSafeTilesRef.current >= totalSafeTilesRef.current && totalSafeTilesRef.current > 0) setStage(s => { const next = s + 1; initStage(next); return next; });
      cameraRef.current.x = playerPosRef.current.x - canvas.width / 2 + (Math.random() - 0.5) * cameraRef.current.shake;
      cameraRef.current.y = playerPosRef.current.y - canvas.height / 2 + (Math.random() - 0.5) * cameraRef.current.shake;
      cameraRef.current.shake *= 0.88;
      draw(ctx, canvas);
      setBlocksLeft(totalSafeTilesRef.current - revealedSafeTilesRef.current);
      animId = requestAnimationFrame(loop);
    };

    const onEnemyKill = (en: Enemy) => {
      playSound(250, 'sine', 0.1, 0.02);
      createExplosion(en.x, en.y, en.isElite ? COLORS.enemyElite : COLORS.enemy, en.isElite ? 35 : 10);
      setPlayer(p => {
        const expGained = en.isElite ? 220 : 45;
        const newExp = p.exp + expGained;
        if (newExp >= p.nextExp) {
          handleLevelUp(p.level + 1);
          return { ...p, exp: 0, nextExp: p.nextExp * 1.55, level: p.level + 1, hp: Math.min(p.maxHp, p.hp + 50) };
        }
        return { ...p, exp: newExp };
      });
    };

    const handleLevelUp = async (newLevel: number) => {
      setLevelUpFlash(true); setTimeout(() => setLevelUpFlash(false), 200);
      cameraRef.current.shake = 35; 
      playLevelUpSound();
      vfxRef.current.push({ type: 'levelUp', x: playerPosRef.current.x, y: playerPosRef.current.y, life: 60, maxLife: 60, color: COLORS.tileLucky });
      
      // Shockwave logic: Push back and damage enemies
      enemiesRef.current.forEach(en => {
        const dist = Math.hypot(en.x - playerPosRef.current.x, en.y - playerPosRef.current.y);
        if (dist < 600) {
          const angle = Math.atan2(en.y - playerPosRef.current.y, en.x - playerPosRef.current.x);
          en.x += Math.cos(angle) * 250;
          en.y += Math.sin(angle) * 250;
          en.hp -= 40 + stage * 10;
        }
      });
      
      setLevelUpMode(true); setUpgradeChoices([]);
      const choices = await generateThematicUpgrades(newLevel);
      setUpgradeChoices(choices);
    };

    const draw = (ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) => {
      ctx.fillStyle = COLORS.background; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.save(); ctx.translate(-cameraRef.current.x, -cameraRef.current.y);
      const board = boardRef.current;
      const sC = Math.max(0, Math.floor(cameraRef.current.x/GRID_SIZE)), eC = Math.min(board[0]?.length || 0, Math.ceil((cameraRef.current.x+canvas.width)/GRID_SIZE));
      const sR = Math.max(0, Math.floor(cameraRef.current.y/GRID_SIZE)), eR = Math.min(board.length, Math.ceil((cameraRef.current.y+canvas.height)/GRID_SIZE));

      for (let r = sR; r < eR; r++) for (let c = sC; c < eC; c++) {
        const m = board[r][c], x = c * GRID_SIZE, y = r * GRID_SIZE;
        if (m.defused) { ctx.fillStyle = COLORS.tileDefused; ctx.fillRect(x, y, GRID_SIZE-1, GRID_SIZE-1); ctx.fillStyle = "#fff"; ctx.font = "bold 16px sans-serif"; ctx.textAlign = "center"; ctx.fillText("✔", x+GRID_SIZE/2, y+32); }
        else if (m.revealed) { ctx.fillStyle = m.mine ? COLORS.tileMine : COLORS.tileRevealed; ctx.fillRect(x, y, GRID_SIZE-1, GRID_SIZE-1); if (!m.mine && m.count > 0) { ctx.fillStyle = COLORS.mineText[m.count] || "#fff"; ctx.font = "bold 20px monospace"; ctx.textAlign = "center"; ctx.fillText(m.count.toString(), x+GRID_SIZE/2, y+GRID_SIZE/2+7); } }
        else { ctx.strokeStyle = COLORS.gridLine; ctx.strokeRect(x,y,GRID_SIZE,GRID_SIZE); ctx.fillStyle="#111"; ctx.fillRect(x+2,y+2,GRID_SIZE-4,GRID_SIZE-4); }
      }

      player.activeWeapons.forEach(w => {
        if (w.type === "Blade Vortex") {
          for(let i=0; i<3; i++) {
            const orbitA = frameCountRef.current*0.06 + i*2.1;
            const orbitRadius = (100+w.level*5) * (w.level/10 + 0.5);
            const bX = playerPosRef.current.x + Math.cos(orbitA)*orbitRadius, bY = playerPosRef.current.y + Math.sin(orbitA)*orbitRadius;
            ctx.fillStyle = 'rgba(170, 170, 170, 0.8)'; ctx.beginPath(); ctx.arc(bX, bY, 12+w.level, 0, Math.PI*2); ctx.fill();
            enemiesRef.current.forEach(e => { if(Math.hypot(e.x - bX, e.y - bY) < e.size/2 + 12 + w.level) e.hp -= (player.dmg*0.12)*(1+(w.level*0.12)); });
          }
        }
        if (w.type === "Electro-Orbital") {
          for(let i=0; i<4; i++) {
            const orbitA = frameCountRef.current*0.12 + i*(Math.PI/2);
            const orbitRadius = 60 + w.level*2;
            const bX = playerPosRef.current.x + Math.cos(orbitA)*orbitRadius, bY = playerPosRef.current.y + Math.sin(orbitA)*orbitRadius;
            ctx.fillStyle = '#ff0'; ctx.beginPath(); ctx.arc(bX, bY, 4, 0, Math.PI*2); ctx.fill();
            enemiesRef.current.forEach(e => { if(Math.hypot(e.x - bX, e.y - bY) < e.size/2 + 8) e.hp -= (player.dmg*0.04)*(1+(w.level*0.1)); });
          }
        }
        if (w.type === "Static Field") {
            const radius = 120 * (w.level/10 + 0.5);
            ctx.fillStyle = 'rgba(0, 255, 255, 0.05)'; ctx.beginPath(); ctx.arc(playerPosRef.current.x, playerPosRef.current.y, radius, 0, Math.PI*2); ctx.fill();
            ctx.strokeStyle = 'rgba(0, 255, 255, 0.2)'; ctx.lineWidth = 1; ctx.stroke();
        }
      });

      vfxRef.current.forEach(v => {
        ctx.globalAlpha = v.life/v.maxLife; ctx.strokeStyle = v.color; ctx.lineWidth = v.width || 2; ctx.beginPath();
        if (v.type === 'beam' || v.type === 'arc') { ctx.moveTo(v.x, v.y); ctx.lineTo(v.tx!, v.ty!); ctx.stroke(); }
        else if (v.type === 'zone') { ctx.arc(v.x, v.y, v.width!, 0, Math.PI*2); ctx.stroke(); }
        else if (v.type === 'flash') { ctx.arc(v.x, v.y, v.width!, 0, Math.PI*2); ctx.stroke(); }
        else if (v.type === 'levelUp') {
            const scale = (v.maxLife - v.life) * 12;
            ctx.strokeStyle = '#c0a060'; ctx.lineWidth = 6; ctx.arc(v.x, v.y, scale, 0, Math.PI*2); ctx.stroke();
            ctx.fillStyle = 'rgba(192, 160, 96, 0.1)'; ctx.fill();
        }
      });
      ctx.globalAlpha = 1;

      if (!player.isDying) {
        ctx.save(); ctx.shadowBlur = 20; ctx.shadowColor = COLORS.playerAura; ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.beginPath(); ctx.ellipse(playerPosRef.current.x, playerPosRef.current.y + 6, player.size * 1.2, player.size * 0.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        ctx.fillStyle = player.isDashing ? COLORS.playerDash : COLORS.player; ctx.beginPath(); ctx.arc(playerPosRef.current.x, playerPosRef.current.y - playerPosRef.current.z, player.size, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = COLORS.playerAura; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(playerPosRef.current.x, playerPosRef.current.y - playerPosRef.current.z, player.size * 0.8, 0, Math.PI * 2); ctx.stroke();
      }
      
      ctx.globalAlpha = 0.6;
      bulletsRef.current.forEach(b => { 
        ctx.fillStyle = b.color || COLORS.bullet; 
        ctx.beginPath(); ctx.arc(b.x, b.y, b.size || 5, 0, Math.PI * 2); 
        ctx.fill(); 
      });
      ctx.globalAlpha = 1.0;

      enemyBulletsRef.current.forEach(b => { ctx.fillStyle = "#f44"; ctx.beginPath(); ctx.arc(b.x, b.y, 4, 0, Math.PI * 2); ctx.fill(); });
      
      enemiesRef.current.forEach(en => {
        ctx.save(); ctx.translate(en.x, en.y); ctx.save(); ctx.rotate(frameCountRef.current*0.04); 
        ctx.strokeStyle = en.isElite ? COLORS.enemyElite : (en.type === '십자적' ? '#fa0' : COLORS.enemy); 
        ctx.lineWidth = 2.5; ctx.beginPath();
        if (en.type === '십자적') { ctx.moveTo(-10, -10); ctx.lineTo(10, 10); ctx.moveTo(10, -10); ctx.lineTo(-10, 10); }
        else if (en.isElite) { const s = en.size * 0.7; ctx.rect(-s/2, -s/2, s, s); } 
        else { const s = en.size * 0.5; ctx.arc(0, 0, s/2, 0, Math.PI*2); }
        ctx.stroke(); ctx.restore(); 
        
        const barWidth = 24;
        ctx.fillStyle = "#222"; ctx.fillRect(-barWidth/2, -en.size-10, barWidth, 4); 
        ctx.fillStyle = en.isElite ? COLORS.enemyElite : (en.type === '십자적' ? '#fa0' : COLORS.enemy); 
        ctx.fillRect(-barWidth/2, -en.size-10, Math.max(0, (en.hp/en.maxHp)) * barWidth, 4); 
        ctx.restore();
      });
      particlesRef.current.forEach(p => { ctx.globalAlpha = p.life/p.maxLife; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI*2); ctx.fill(); });
      ctx.globalAlpha = 1; ctx.restore();
    };

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [gameStarted, gameOver, levelUpMode, stage, player, reveal]);

  useEffect(() => {
    const hK = (e: KeyboardEvent) => { keysRef.current[e.code] = true; };
    const hU = (e: KeyboardEvent) => { keysRef.current[e.code] = false; };
    const hM = (e: MouseEvent) => {
      if (!gameStarted || levelUpMode || player.isDying) return;
      const wx = e.clientX + cameraRef.current.x, wy = e.clientY + cameraRef.current.y;
      const c = Math.floor(wx/GRID_SIZE), r = Math.floor(wy/GRID_SIZE);
      const cell = boardRef.current[r]?.[c];
      if (cell && !cell.revealed && !cell.defused) {
        if (cell.mine) {
          cell.defused = true; setPlayer(p => ({ ...p, hp: Math.min(p.maxHp, p.hp + 20 + p.combo), combo: p.combo + 1, comboTimer: COMBO_TIMEOUT }));
          playCheerfulChime();
          createExplosion(wx, wy, COLORS.tileDefused, 12);
          for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (boardRef.current[r+dr]?.[c+dc] && !boardRef.current[r+dr][c+dc].mine) reveal(r+dr, c+dc);
        } else {
          reveal(r, c); 
          setPlayer(p => ({ ...p, hp: p.hp - 160, combo: 0, comboTimer: 0 }));
          playSound(40, 'square', 0.4, 0.3); 
          cameraRef.current.shake = 25; 
          createExplosion(wx, wy, '#f44', 30);
        }
      }
    };
    const hMV = (e: MouseEvent) => { mouseWorldRef.current = { x: e.clientX + cameraRef.current.x, y: e.clientY + cameraRef.current.y }; };
    window.addEventListener('keydown', hK); window.addEventListener('keyup', hU); window.addEventListener('mousedown', hM); window.addEventListener('mousemove', hMV);
    return () => { window.removeEventListener('keydown', hK); window.removeEventListener('keyup', hU); window.removeEventListener('mousedown', hM); window.removeEventListener('mousemove', hMV); };
  }, [gameStarted, levelUpMode, player.combo, player.isDying, reveal]);

  useEffect(() => {
    const hR = () => { if (canvasRef.current) { canvasRef.current.width = window.innerWidth; canvasRef.current.height = window.innerHeight; } };
    hR(); window.addEventListener('resize', hR); return () => window.removeEventListener('resize', hR);
  }, []);

  return (
    <div className="relative w-full h-screen bg-black text-white font-sans select-none overflow-hidden">
      {levelUpFlash && <div className="absolute inset-0 z-[100] bg-white pointer-events-none opacity-40 duration-200" />}
      {!gameStarted && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/80 backdrop-blur-sm">
          <h1 className="text-8xl font-black text-[#c0a060] mb-2 tracking-tighter uppercase italic drop-shadow-[0_0_20px_rgba(192,160,96,0.5)]">Mine Legend</h1>
          <button onClick={handleStart} className="px-16 py-6 bg-[#c0a060] text-black font-black rounded-full hover:scale-110 transition-transform pulse-gold text-xl uppercase">Initiate Deployment</button>
        </div>
      )}
      {gameOver && (
        <div className="absolute inset-0 z-[200] flex flex-col items-center justify-center bg-red-950/70 backdrop-blur-xl animate-in fade-in duration-1000">
          <h2 className="text-9xl font-black text-white mb-2 uppercase italic">Offline</h2>
          <button onClick={() => window.location.reload()} className="px-14 py-5 border-4 border-white text-white font-black rounded-full hover:bg-white hover:text-black transition-all uppercase">Re-Authorize</button>
        </div>
      )}
      {levelUpMode && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/40 backdrop-blur-md">
          <div className="flex gap-6 animate-in zoom-in-95 duration-150">
            {upgradeChoices.length > 0 ? upgradeChoices.map((choice, i) => (
              <div key={i} onClick={() => handleUpgrade(choice)} className={`w-64 h-80 rounded-3xl p-6 border-4 flex flex-col items-center justify-between cursor-pointer transition-all hover:-translate-y-4 hover:scale-105 bg-black/95 ${choice.rarity==='legendary'?'border-yellow-400 shadow-[0_0_25px_rgba(250,204,21,0.5)]':choice.rarity==='epic'?'border-purple-500 shadow-[0_0_20px_rgba(168,85,247,0.4)]':choice.rarity==='rare'?'border-cyan-400':'border-gray-700'}`}>
                <div className="text-center w-full">
                  <div className={`text-[10px] font-black uppercase mb-2 tracking-[0.2em] opacity-80 ${choice.rarity==='legendary'?'text-yellow-400':choice.rarity==='epic'?'text-purple-400':choice.rarity==='rare'?'text-cyan-400':'text-gray-500'}`}>{choice.rarity}</div>
                  <div className="mx-auto w-20 h-20 mb-4 flex items-center justify-center border-2 rounded-2xl bg-white/5 border-white/10"><i className={`fa-solid ${choice.icon} text-3xl`}></i></div>
                  <h3 className="text-xl font-black uppercase leading-none mb-2 tracking-tighter">{choice.name}</h3>
                  <p className="text-[11px] text-gray-400 font-bold leading-tight">{choice.description}</p>
                </div>
                <div className="w-full py-2 bg-white/5 rounded-xl text-center text-[10px] font-black text-[#c0a060] border border-white/5 uppercase">Install Module</div>
              </div>
            )) : <div className="text-xl font-black text-[#c0a060] tracking-widest uppercase animate-pulse">Synchronizing Arsenal...</div>}
          </div>
        </div>
      )}
      <div className="absolute top-0 left-0 w-full p-10 flex justify-between items-start pointer-events-none z-10">
        <div className="flex flex-col gap-4">
          <span className="text-5xl font-black italic text-[#c0a060] drop-shadow-lg">S-{stage}</span>
          <div className="relative w-[400px] h-6 bg-gray-950/90 rounded-full border border-white/10 overflow-hidden shadow-inner">
            <div className="absolute inset-0 bg-white/40" style={{ width: `${(ghostHp / player.maxHp) * 100}%` }} />
            <div className="absolute inset-0 bg-gradient-to-r from-red-600 to-orange-400" style={{ width: `${(player.hp / player.maxHp) * 100}%` }} />
          </div>
          <span className="text-[10px] font-black uppercase text-gray-400 tracking-widest">{Math.max(0, Math.ceil(player.hp))} / {player.maxHp} CORE STABILITY</span>
        </div>
        <div className="flex flex-col items-end gap-6">
          <div className="flex flex-col items-end">
             <div className="flex gap-4 items-center">
                {player.combo > 0 && <div className="text-yellow-400 font-black italic text-4xl animate-bounce drop-shadow-[0_0_10px_rgba(250,204,21,0.5)]">X{player.combo}</div>}
                <span className="text-4xl font-black text-white italic uppercase drop-shadow-lg">LV.{player.level}</span>
             </div>
             <div className="w-60 h-2 bg-gray-950 rounded-full overflow-hidden mt-1 border border-white/5 shadow-inner"><div className="h-full bg-[#c0a060] shadow-[0_0_12px_#c0a060]" style={{ width: `${(player.exp / player.nextExp) * 100}%` }} /></div>
          </div>
          <div className="bg-black/80 backdrop-blur-lg border border-[#c0a060]/20 rounded-2xl p-4 max-w-[300px] shadow-xl"><p className="text-[11px] text-[#c0a060] italic font-bold">"{sageMessage}"</p></div>
        </div>
      </div>
      <div className="absolute bottom-10 left-1/2 -translate-x-1/2 pointer-events-none z-10 text-center">
        <div className="bg-black/90 px-10 py-4 rounded-3xl border border-white/10 flex gap-12 shadow-2xl backdrop-blur-xl">
           <div className="flex flex-col items-center"><span className="text-[9px] uppercase text-gray-500 tracking-[0.2em] font-black">Mines Left</span><span className="text-3xl font-black text-[#c0a060]">{blocksLeft}</span></div>
           <div className="flex flex-col items-center"><span className="text-[9px] uppercase text-gray-500 tracking-[0.2em] font-black">Module Level Sum</span><span className="text-3xl font-black text-white">{player.activeWeapons.reduce((a,b)=>a+b.level, 0)}</span></div>
        </div>
      </div>
      <canvas ref={canvasRef} className="block" />
    </div>
  );
};

export default App;
