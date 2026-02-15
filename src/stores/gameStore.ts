import { create } from 'zustand';

export type GameScreen = 'menu' | 'mapSelect' | 'multiplayer' | 'settings' | 'game';
export type WeaponType = 'rifle' | 'pistol' | 'shotgun';

export interface Enemy {
  id: string;
  position: [number, number, number];
  rotation: number;
  health: number;
  maxHealth: number;
  state: 'idle' | 'running' | 'shooting' | 'hit' | 'dead';
  targetPosition: [number, number, number] | null;
  // optional speed for movement tuning
  speed?: number;
}


export interface Player {
  position: [number, number, number];
  rotation: [number, number];
  health: number;
  maxHealth: number;
  currentWeapon: WeaponType;
  ammo: number;
  maxAmmo: number;
  isMoving: boolean;
  isRunning: boolean;
  isCrouching: boolean;
  isProne: boolean;
  isJumping: boolean;
  isReloading: boolean;
  isShooting: boolean;
}

export interface GameSettings {
  mouseSensitivity: number;
  joystickSensitivity: number;
  graphicsQuality: 'low' | 'medium' | 'high';
  language: 'en' | 'uz';
  selectedCharacter: 'gojo' | 'itadori' | 'geto' | 'nobara';
  invertY: boolean;
  soundVolume: number;
  musicVolume: number;
}

export interface GameState {
  screen: GameScreen;
  selectedMap: string;
  player: Player;
  enemies: Enemy[];
  kills: number;
  lastMatchResult?: 'win' | 'lose' | null;
  settings: GameSettings;
  roomCode: string;
  isHost: boolean;
  connectedPlayers: string[];
  isPaused: boolean;
  score: number;

  setScreen: (screen: GameScreen) => void;
  setSelectedMap: (map: string) => void;
  updatePlayer: (updates: Partial<Player>) => void;
  updateEnemy: (id: string, updates: Partial<Enemy>) => void;
  removeEnemy: (id: string) => void;
  spawnEnemy: (enemy: Enemy) => void;
  updateSettings: (updates: Partial<GameSettings>) => void;
  setRoomCode: (code: string) => void;
  setIsHost: (isHost: boolean) => void;
  addConnectedPlayer: (player: string) => void;
  removeConnectedPlayer: (player: string) => void;
  togglePause: () => void;
  addScore: (points: number) => void;
  addKill: (count?: number) => void;
  resetGame: () => void;
  shoot: () => void;
  reload: () => void;
  switchWeapon: (weapon: WeaponType) => void;
  takeDamage: (amount: number) => void;
  heal: (amount: number) => void;
}

const weaponConfigs: Record<WeaponType, { maxAmmo: number; damage: number }> = {
  rifle: { maxAmmo: 30, damage: 25 },
  pistol: { maxAmmo: 12, damage: 35 },
  shotgun: { maxAmmo: 8, damage: 60 },
};

const initialPlayer: Player = {
  position: [0, 1.6, 0],
  rotation: [0, 0],
  health: 100,
  maxHealth: 100,
  currentWeapon: 'rifle',
  ammo: 30,
  maxAmmo: 30,
  isMoving: false,
  isRunning: false,
  isCrouching: false,
  isProne: false,
  isJumping: false,
  isReloading: false,
  isShooting: false,
};

const initialSettings: GameSettings = {
  mouseSensitivity: 0.5,
  joystickSensitivity: 0.5,
  // default to medium to avoid aggressive post-processing on first load
  graphicsQuality: 'medium',
  language: 'en',
  selectedCharacter: 'gojo',
  invertY: false,
  soundVolume: 0.8,
  musicVolume: 0.5,
};

export const useGameStore = create<GameState>((set, get) => ({
  screen: 'menu',
  selectedMap: 'arena',
  player: initialPlayer,
  enemies: [],
  lastMatchResult: null,
  settings: initialSettings,
  roomCode: '',
  isHost: false,
  connectedPlayers: [],
  isPaused: false,
  score: 0,
  kills: 0,

  setScreen: (screen) => set((state) => {
    try { console.log('[game] setScreen ->', screen); } catch {}
    if (screen === 'game') {
      // ensure a fresh match state when entering gameplay
      return { screen, player: initialPlayer, enemies: [], score: 0, kills: 0 } as any;
    }
    return { screen } as any;
  }),
  setSelectedMap: (selectedMap) => set({ selectedMap }),
  
  updatePlayer: (updates) => set((state) => ({
    player: { ...state.player, ...updates }
  })),

  updateEnemy: (id, updates) => set((state) => ({
    enemies: state.enemies.map((e) => 
      e.id === id ? { ...e, ...updates } : e
    )
  })),

  removeEnemy: (id) => set((state) => ({
    enemies: state.enemies.filter((e) => e.id !== id)
  })),

  spawnEnemy: (enemy) => set((state) => ({
    enemies: [...state.enemies, enemy]
  })),

  updateSettings: (updates) => set((state) => ({
    settings: { ...state.settings, ...updates }
  })),

  setRoomCode: (roomCode) => set({ roomCode }),
  setIsHost: (isHost) => set({ isHost }),
  
  addConnectedPlayer: (player) => set((state) => ({
    connectedPlayers: [...state.connectedPlayers, player]
  })),

  removeConnectedPlayer: (player) => set((state) => ({
    connectedPlayers: state.connectedPlayers.filter((p) => p !== player)
  })),

  togglePause: () => set((state) => ({ isPaused: !state.isPaused })),

  resetGame: () => set({
    player: initialPlayer,
    enemies: [],
    isPaused: false,
    score: 0,
    kills: 0,
    lastMatchResult: null,
  }),

  // colliders removed during revert; collision logic is handled in-scene

  addScore: (points) => {
    set((state) => ({ score: state.score + points }));
  },

  addKill: (count = 1) => {
    // track kills separately so match ends only after 10 kills
    set((state) => {
      const prevKills = state.kills || 0;
      const newKills = prevKills + count;
      const result: Partial<GameState> = { kills: newKills };
      // only end match when crossing the threshold from <10 to >=10 while in-game
      if (prevKills < 10 && newKills >= 10 && state.screen === 'game') {
        result.screen = 'menu';
        result.enemies = [];
        result.lastMatchResult = 'win';
        // helpful debug log when match ends
        try { console.log('[game] match end: reached', newKills, 'kills -- prevKills=', prevKills, 'screen=', state.screen); } catch {}
      } else {
        try { console.log('[game] addKill ->', newKills, 'prevKills=', prevKills, 'screen=', state.screen); } catch {}
      }
      return result as any;
    });
  },

  shoot: () => {
    const { player, screen } = get();
    // Prevent shooting when not in-game or when dead or reloading
    if (screen !== 'game' || player.health <= 0 || player.isReloading) return;
    if (player.ammo > 0) {
      set((state) => ({
        player: { 
          ...state.player, 
          ammo: state.player.ammo - 1,
          isShooting: true 
        }
      }));
      setTimeout(() => {
        set((state) => ({
          player: { ...state.player, isShooting: false }
        }));
      }, 100);
    }
  },

  reload: () => {
    const { player, screen } = get();
    // Prevent reload when not in-game or when dead
    if (screen !== 'game' || player.health <= 0) return;
    if (!player.isReloading && player.ammo < player.maxAmmo) {
      set((state) => ({
        player: { ...state.player, isReloading: true }
      }));
      setTimeout(() => {
        const weapon = get().player.currentWeapon;
        set((state) => ({
          player: { 
            ...state.player, 
            ammo: weaponConfigs[weapon].maxAmmo,
            isReloading: false 
          }
        }));
      }, 2000);
    }
  },

  switchWeapon: (weapon) => {
    const config = weaponConfigs[weapon];
    set((state) => ({
      player: {
        ...state.player,
        currentWeapon: weapon,
        ammo: config.maxAmmo,
        maxAmmo: config.maxAmmo,
      }
    }));
  },

  takeDamage: (amount) => {
    set((state) => {
      const newHealth = Math.max(0, state.player.health - amount);
      const playerUpdate = { ...state.player, health: newHealth, isShooting: false, isReloading: false };
      // Keep player in-game at 0 HP. GameView handles death animation and then navigation.
      const result: Partial<GameState> = { player: playerUpdate };
      if (newHealth === 0 && state.screen === 'game') {
        result.lastMatchResult = (state.kills >= 10) ? 'win' : 'lose';
      }
      return result as any;
    });
  },
  heal: (amount) => {
    set((state) => {
      const newHealth = Math.min(state.player.maxHealth, state.player.health + amount);
      return { player: { ...state.player, health: newHealth } } as any;
    });
  },
}));
