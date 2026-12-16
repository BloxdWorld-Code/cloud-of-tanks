export type ShellType = 'AP' | 'HE';

export interface HudState {
  isLoading: boolean;
  loadProgress: number;
  loadStage: string;
  hp: number;
  maxHp: number;
  reloadProgress: number;
  shellType: ShellType;
  enemiesAlive: number;
  isSniper: boolean;
  combatLog: string;
  gameOver: boolean;
  victory: boolean;
}
