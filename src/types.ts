export type ShellType = 'AP' | 'HE';

export interface HudState {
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
