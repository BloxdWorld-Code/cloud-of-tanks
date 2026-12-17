export type ShellType = 'AP' | 'HE';
export type Team = 'BLUE' | 'RED';

export interface CaptureZoneState {
  id: 'A' | 'B' | 'C';
  owner: Team | 'NEUTRAL';
  progress: number; // -100 (RED) to +100 (BLUE)
}

export interface HudState {
  isLoading: boolean;
  loadProgress: number;
  loadStage: string;
  hp: number;
  maxHp: number;
  reloadProgress: number;
  shellType: ShellType;
  blueTickets: number;
  redTickets: number;
  zones: CaptureZoneState[];
  blueAlive: number;
  redAlive: number;
  isSniper: boolean;
  barrelScreenX: number;
  barrelScreenY: number;
  combatLog: string;
  gameOver: boolean;
  victory: boolean;
}

