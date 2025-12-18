
import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

// Cooldown mechanism to prevent hammering the API after a 429 error
let apiCooldownUntil = 0;
const COOLDOWN_DURATION = 60000; // 1 minute cooldown on 429

const FALLBACK_SAGE_MESSAGES = [
  "The numbers whisper secrets only the brave can hear.",
  "Every click is a choice between salvation and static.",
  "The grid remembers your failures. Don't let it win.",
  "Deep in the code, something hungry is watching.",
  "Logic is your only shield in this digital wasteland.",
  "The mines are not your enemy; your fear is.",
  "Synchronizing with the neural net... stay focused.",
  "Data corruption imminent. Clear the sector.",
  "The sage sees a path, but it is paved with peril.",
  "Efficiency is the hallmark of a true Legend."
];

const LOCAL_WEAPONS = [
  { name: "Pulse Repeater", icon: "fa-bolt", desc: "Rapid fire energy pulses." },
  { name: "Kinetic Javelin", icon: "fa-arrow-right", desc: "High velocity piercing projectile." },
  { name: "Ion Cannon", icon: "fa-satellite", desc: "Orbital beam controlled by your gaze." },
  { name: "Thermal Zone", icon: "fa-fire", desc: "Incinerate enemies in a selected area." },
  { name: "Tesla Storm", icon: "fa-bolt-lightning", desc: "Chain lightning that jumps between targets." },
  { name: "Blade Vortex", icon: "fa-fan", desc: "Rotating blades that shred nearby foes." },
  { name: "Gravity Well", icon: "fa-vortex", desc: "A singularity that pulls and crushes enemies." },
  { name: "Rocket Pods", icon: "fa-shuttle-space", desc: "Homing micro-missiles." },
  { name: "Plasma Whip", icon: "fa-wand-magic-sparkles", desc: "Short-range sweeping energy arc." },
  { name: "Nuclear Core", icon: "fa-radiation", desc: "Massive explosion centering on you." },
  { name: "Electro-Orbital", icon: "fa-circle-notch", desc: "Spinning energy orbs protect the user." },
  { name: "Frag Grenade", icon: "fa-bomb", desc: "Explosive canisters that clear groups." },
  { name: "Static Field", icon: "fa-aura", desc: "Constant zone of damage around you." },
  { name: "Bouncing Disk", icon: "fa-compact-disc", desc: "Projectile that bounces off hidden tiles." },
  { name: "Seeker Swarm", icon: "fa-locust", desc: "Darts that hunt down nearby threats." },
  { name: "Energy Spike", icon: "fa-lines-leaning", desc: "Periodic beams of pure energy." }
];

export async function getGeminiAdvice(gameState: string) {
  if (Date.now() < apiCooldownUntil) {
    return FALLBACK_SAGE_MESSAGES[Math.floor(Math.random() * FALLBACK_SAGE_MESSAGES.length)];
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: `The player is currently in this state: ${gameState}. 
      Act as the "Gemini Sage", a mysterious AI assistant in a rogue-like Minesweeper game.
      Provide a short (max 2 sentences), cryptic but helpful piece of advice or flavor text about the stage.`,
      config: {
        temperature: 0.9,
      }
    });
    return response.text || FALLBACK_SAGE_MESSAGES[0];
  } catch (error: any) {
    if (error?.message?.includes('429') || error?.status === 429) {
      apiCooldownUntil = Date.now() + COOLDOWN_DURATION;
    }
    return FALLBACK_SAGE_MESSAGES[Math.floor(Math.random() * FALLBACK_SAGE_MESSAGES.length)];
  }
}

export interface UpgradeChoice {
  name: string;
  description: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  type: 'weapon';
  icon: string;
}

function generateLocalUpgrade(): UpgradeChoice {
  const roll = Math.random();
  let rarity: UpgradeChoice['rarity'] = 'common';
  
  if (roll < 0.005) rarity = 'legendary';
  else if (roll < 0.05) rarity = 'epic';
  else if (roll < 0.20) rarity = 'rare';

  // "Common weapons are the bottom 6 from the list starting from Electro-Orbital."
  // We'll prioritize these if rarity is common
  let pool = LOCAL_WEAPONS;
  if (rarity === 'common') {
    pool = LOCAL_WEAPONS.slice(10); // Bottom 6
  } else {
    pool = LOCAL_WEAPONS.slice(0, 10); // Top 10 (Advanced ones)
  }

  const weapon = pool[Math.floor(Math.random() * pool.length)];
  
  return {
    name: weapon.name,
    description: weapon.desc,
    rarity,
    type: 'weapon',
    icon: weapon.icon
  };
}

export async function generateThematicUpgrades(level: number): Promise<UpgradeChoice[]> {
  if (Date.now() < apiCooldownUntil) {
    return [generateLocalUpgrade(), generateLocalUpgrade(), generateLocalUpgrade()];
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: `Generate 3 weapon upgrade choices. Level: ${level}. 
      CRITICAL RARITY RULES: 
      - Common (80% probability)
      - Rare (15% probability)
      - Epic (4.5% probability)
      - Legendary (0.5% probability)
      
      CRITICAL WEAPON LIST: 
      "Pulse Repeater", "Kinetic Javelin", "Ion Cannon", "Thermal Zone", "Tesla Storm", "Blade Vortex", "Gravity Well", "Rocket Pods", "Plasma Whip", "Nuclear Core",
      "Electro-Orbital", "Frag Grenade", "Static Field", "Bouncing Disk", "Seeker Swarm", "Energy Spike".

      Common weapons are the bottom 6 from the list starting from Electro-Orbital.
      Format as JSON array of objects with 'name', 'description', 'rarity', 'type' (always 'weapon'), and 'icon' (FA class).`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              description: { type: Type.STRING },
              rarity: { type: Type.STRING, enum: ['common', 'rare', 'epic', 'legendary'] },
              type: { type: Type.STRING, enum: ['weapon'] },
              icon: { type: Type.STRING }
            },
            required: ['name', 'description', 'rarity', 'type', 'icon']
          }
        }
      }
    });
    
    return JSON.parse(response.text);
  } catch (error: any) {
    if (error?.message?.includes('429') || error?.status === 429) {
      apiCooldownUntil = Date.now() + COOLDOWN_DURATION;
    }
    // Return unique choices for fallback
    const choices: UpgradeChoice[] = [];
    while(choices.length < 3) {
      const choice = generateLocalUpgrade();
      if (!choices.find(c => c.name === choice.name)) {
        choices.push(choice);
      }
    }
    return choices;
  }
}
