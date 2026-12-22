/**
 * Band Wars: Tower Rush — Daytime Shipping Harbor Edition
 * Single-file HTML5 Canvas top-down 3/4 view game.
 *
 * Structured into clear sections for easy extension:
 *   1. CONFIG            - World layout, container maze, towers, rules, palette
 *   2. TYPES             - Core data structures (characters, containers, VFX, HUD)
 *   3. SOUND ENGINE      - Lightweight Web Audio API synthesizer
 *   4. WORLD & SYSTEMS   - Initialization, movement, container collisions, AI, rules
 *   5. CANVAS RENDERER   - Sunlit harbor, animated ocean, 3/4 containers, towers, humans
 *   6. REACT SHELL & HUD - Canvas loop, keyboard/joystick input, menus & HUD
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Gamepad2, Pause, Play, RotateCcw, Volume2, VolumeX, Zap } from 'lucide-react';

// ============================================================================
// 1. CONFIG
// ============================================================================

type ContainerColorKey = 'red' | 'blue' | 'yellow' | 'green' | 'orange';

interface ContainerPalette {
  top: string;
  topRidge: string;
  front: string;
  frontDark: string;
  stripe: string;
}

const CONTAINER_PALETTES: Record<ContainerColorKey, ContainerPalette> = {
  red: {
    top: '#ef4444',
    topRidge: '#dc2626',
    front: '#b91c1c',
    frontDark: '#991b1b',
    stripe: '#fecaca',
  },
  blue: {
    top: '#3b82f6',
    topRidge: '#2563eb',
    front: '#1d4ed8',
    frontDark: '#1e40af',
    stripe: '#bfdbfe',
  },
  yellow: {
    top: '#facc15',
    topRidge: '#eab308',
    front: '#ca8a04',
    frontDark: '#a16207',
    stripe: '#fef9c3',
  },
  green: {
    top: '#22c55e',
    topRidge: '#16a34a',
    front: '#15803d',
    frontDark: '#166534',
    stripe: '#bbf7d0',
  },
  orange: {
    top: '#f97316',
    topRidge: '#ea580c',
    front: '#c2410c',
    frontDark: '#9a3412',
    stripe: '#fed7aa',
  },
};

const CONFIG = {
  // Logical world coordinates (scaled cleanly to any viewport)
  WORLD_W: 1360,
  WORLD_H: 880,

  // Playable concrete yard boundaries (containers wall N/W/S, ocean opens on E)
  YARD_LEFT: 76,
  YARD_RIGHT: 1136,
  YARD_TOP: 68,
  YARD_BOTTOM: 812,
  PIER_EDGE_X: 1142,

  // Character physics & gameplay tuning (~55% base speed, delta-time driven)
  CHARACTER_RADIUS: 18,
  PLAYER_MAX_SPEED: 160,
  PLAYER_ACCEL: 1300,
  PLAYER_FRICTION: 1050,

  // Sprint ability (Shift / mobile Sprint button)
  SPRINT_SPEED_MULT: 1.4,
  SPRINT_DURATION: 2.0,
  SPRINT_COOLDOWN: 6.0,

  // AI bot tuning (~55% base speed, delta-time driven)
  BOT_MAX_SPEED: 130,
  BOT_ACCEL: 920,
  BOT_FRICTION: 780,
  BOT_FEAR_RADIUS: 270,
  BOT_CHASE_RADIUS: 560,
  TOWER_DEFEND_RADIUS: 290,

  // Match scoring, Runner rule, Supply Crates & timer
  TEAM_START_POINTS: 10000,
  CHARACTER_START_POINTS: 2000,
  TRANSFER_AMOUNT: 500,
  CONTACT_COOLDOWN: 3.0,
  RUNNER_THRESHOLD: 4000,
  RUNNER_SPEED_MULT: 0.72,
  TOWER_SUBMIT_PADDING: 18,
  MATCH_DURATION: 300, // 5-minute match timer (seconds)

  // Hidden Supply Crates & Power-Up tuning
  CRATE_BONUS_POINTS: 500,
  CRATE_OPEN_RADIUS: 48,
  SPEED_BOOST_DURATION: 5.0,
  SPEED_BOOST_MULT: 1.38,
  REVEAL_DURATION: 5.0,
  ENEMY_SCOUT_RADIUS: 235,

  // Beacon Towers (Red at North end, Blue at South end)
  RED_TOWER: { x: 590, y: 128, radius: 28, height: 74 },
  BLUE_TOWER: { x: 590, y: 734, radius: 28, height: 74 },
  RED_BASE_PAD: { x: 420, y: 80, w: 340, h: 108 },
  BLUE_BASE_PAD: { x: 420, y: 668, w: 340, h: 106 },

  // Sunny daytime harbor palette
  COLORS: {
    concreteBase: '#d8dee6',
    concreteAlt: '#cfd7e2',
    concreteLine: 'rgba(100, 116, 139, 0.22)',
    laneMark: 'rgba(248, 250, 252, 0.72)',
    hazardYellow: '#f59e0b',
    hazardDark: '#1e293b',
    oceanDeep: '#0369a1',
    oceanMid: '#0284c7',
    oceanShallow: '#0ea5e9',
    oceanFoam: 'rgba(240, 249, 255, 0.85)',
    sunShadow: 'rgba(15, 23, 42, 0.24)',
    bluePrimary: '#2563eb',
    blueBright: '#38bdf8',
    blueDeep: '#1e3a8a',
    blueBand: '#38bdf8',
    redPrimary: '#dc2626',
    redBright: '#fb7185',
    redDeep: '#7f1d1d',
    redBand: '#fb7185',
    amberAccent: '#d97706',
    emeraldWin: '#059669',
  },
} as const;

interface ContainerBlock {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Visual 3/4 stack elevation in px */
  stackHeight: number;
  topColor: ContainerColorKey;
  bottomColor: ContainerColorKey;
  orientation: 'horizontal' | 'vertical';
  isPerimeter?: boolean;
  /** Non-empty for the 6 special containers hiding Supply Crates */
  crateId?: string;
  code: string;
}

function buildHarborContainers(): ContainerBlock[] {
  const blocks: ContainerBlock[] = [];

  // North perimeter container wall (y = 0..68)
  const northSpecs: Array<[number, number, ContainerColorKey, ContainerColorKey, string]> = [
    [0, 196, 'red', 'orange', 'BW-01'],
    [196, 190, 'blue', 'yellow', 'BW-02'],
    [386, 192, 'yellow', 'green', 'BW-03'],
    [578, 192, 'green', 'blue', 'BW-04'],
    [770, 188, 'orange', 'red', 'BW-05'],
    [958, 180, 'blue', 'orange', 'BW-06'],
  ];
  northSpecs.forEach(([x, w, topColor, bottomColor, code], i) => {
    blocks.push({
      id: `wall-n-${i}`,
      x,
      y: 0,
      w,
      h: CONFIG.YARD_TOP,
      stackHeight: 34,
      topColor,
      bottomColor,
      orientation: 'horizontal',
      isPerimeter: true,
      code,
    });
  });

  // South perimeter container wall (y = 812..880)
  const southSpecs: Array<[number, number, ContainerColorKey, ContainerColorKey, string]> = [
    [0, 196, 'blue', 'green', 'BW-11'],
    [196, 190, 'orange', 'red', 'BW-12'],
    [386, 192, 'green', 'yellow', 'BW-13'],
    [578, 192, 'red', 'blue', 'BW-14'],
    [770, 188, 'yellow', 'orange', 'BW-15'],
    [958, 180, 'red', 'green', 'BW-16'],
  ];
  southSpecs.forEach(([x, w, topColor, bottomColor, code], i) => {
    blocks.push({
      id: `wall-s-${i}`,
      x,
      y: CONFIG.YARD_BOTTOM,
      w,
      h: CONFIG.WORLD_H - CONFIG.YARD_BOTTOM,
      stackHeight: 34,
      topColor,
      bottomColor,
      orientation: 'horizontal',
      isPerimeter: true,
      code,
    });
  });

  // West perimeter container wall (x = 0..76)
  const westSpecs: Array<[number, number, ContainerColorKey, ContainerColorKey, string]> = [
    [68, 186, 'yellow', 'blue', 'BW-21'],
    [254, 186, 'green', 'orange', 'BW-22'],
    [440, 186, 'red', 'yellow', 'BW-23'],
    [626, 186, 'orange', 'blue', 'BW-24'],
  ];
  westSpecs.forEach(([y, h, topColor, bottomColor, code], i) => {
    blocks.push({
      id: `wall-w-${i}`,
      x: 0,
      y,
      w: CONFIG.YARD_LEFT,
      h,
      stackHeight: 34,
      topColor,
      bottomColor,
      orientation: 'vertical',
      isPerimeter: true,
      code,
    });
  });

  // Interior maze of tall stacked colorful cargo containers with wide 105-150px lanes
  // Six special horizontal containers hide Supply Crates inside recessed cargo bays
  const interior: Array<ContainerBlock> = [
    // North-mid row (y = 248..306)
    { id: 'c-nw', x: 196, y: 248, w: 176, h: 58, topColor: 'orange', bottomColor: 'red', orientation: 'horizontal', stackHeight: 32, crateId: 'crate-1', code: 'TR-104' },
    { id: 'c-nc', x: 502, y: 248, w: 176, h: 58, topColor: 'yellow', bottomColor: 'blue', orientation: 'horizontal', stackHeight: 34, code: 'TR-208' },
    { id: 'c-ne', x: 808, y: 248, w: 176, h: 58, topColor: 'green', bottomColor: 'orange', orientation: 'horizontal', stackHeight: 32, crateId: 'crate-2', code: 'TR-312' },

    // Center row (staggered blocks + vertical flank stacks)
    { id: 'c-mw', x: 182, y: 374, w: 56, h: 132, topColor: 'red', bottomColor: 'yellow', orientation: 'vertical', stackHeight: 32, code: 'TR-401' },
    { id: 'c-mc1', x: 344, y: 411, w: 174, h: 58, topColor: 'blue', bottomColor: 'green', orientation: 'horizontal', stackHeight: 36, crateId: 'crate-3', code: 'TR-415' },
    { id: 'c-mc2', x: 662, y: 411, w: 174, h: 58, topColor: 'red', bottomColor: 'orange', orientation: 'horizontal', stackHeight: 36, crateId: 'crate-4', code: 'TR-422' },
    { id: 'c-me', x: 964, y: 374, w: 56, h: 132, topColor: 'blue', bottomColor: 'yellow', orientation: 'vertical', stackHeight: 32, code: 'TR-488' },

    // South-mid row (y = 574..632)
    { id: 'c-sw', x: 196, y: 574, w: 176, h: 58, topColor: 'green', bottomColor: 'blue', orientation: 'horizontal', stackHeight: 32, crateId: 'crate-5', code: 'TR-504' },
    { id: 'c-sc', x: 502, y: 574, w: 176, h: 58, topColor: 'orange', bottomColor: 'yellow', orientation: 'horizontal', stackHeight: 34, code: 'TR-609' },
    { id: 'c-se', x: 808, y: 574, w: 176, h: 58, topColor: 'red', bottomColor: 'green', orientation: 'horizontal', stackHeight: 32, crateId: 'crate-6', code: 'TR-718' },
  ];

  for (const item of interior) {
    blocks.push(item);
  }

  return blocks;
}

const HARBOR_CONTAINERS: ReadonlyArray<ContainerBlock> = buildHarborContainers();

// Open lane intersection waypoints for smooth AI navigation through the container maze
const LANE_WAYPOINTS: ReadonlyArray<{ x: number; y: number; zone: 'north' | 'mid' | 'south' }> = [
  // North avenue
  { x: 135, y: 182, zone: 'north' },
  { x: 435, y: 192, zone: 'north' },
  { x: 590, y: 202, zone: 'north' },
  { x: 745, y: 192, zone: 'north' },
  { x: 1066, y: 182, zone: 'north' },
  // Upper cross-lane (between Row 1 & Row 2)
  { x: 130, y: 348, zone: 'mid' },
  { x: 292, y: 356, zone: 'mid' },
  { x: 438, y: 356, zone: 'mid' },
  { x: 590, y: 356, zone: 'mid' },
  { x: 745, y: 356, zone: 'mid' },
  { x: 902, y: 356, zone: 'mid' },
  { x: 1076, y: 348, zone: 'mid' },
  // Mid corridors
  { x: 130, y: 440, zone: 'mid' },
  { x: 290, y: 440, zone: 'mid' },
  { x: 590, y: 440, zone: 'mid' },
  { x: 902, y: 440, zone: 'mid' },
  { x: 1078, y: 440, zone: 'mid' },
  // Lower cross-lane (between Row 2 & Row 3)
  { x: 130, y: 524, zone: 'mid' },
  { x: 292, y: 524, zone: 'mid' },
  { x: 438, y: 524, zone: 'mid' },
  { x: 590, y: 524, zone: 'mid' },
  { x: 745, y: 524, zone: 'mid' },
  { x: 902, y: 524, zone: 'mid' },
  { x: 1076, y: 524, zone: 'mid' },
  // South avenue
  { x: 135, y: 698, zone: 'south' },
  { x: 435, y: 688, zone: 'south' },
  { x: 590, y: 678, zone: 'south' },
  { x: 745, y: 688, zone: 'south' },
  { x: 1066, y: 698, zone: 'south' },
];

// Two teams of 5 characters (Blue starts South, Red starts North)
const INITIAL_ROSTER: ReadonlyArray<{
  id: string;
  label: string;
  team: Team;
  isPlayer: boolean;
  aiRole: AiRole;
  startX: number;
  startY: number;
  facing: number;
  skinTone: string;
  hairColor: string;
}> = [
  // Blue Team (South Base) — 1 Player + 4 AI Teammates
  { id: 'player', label: 'You', team: 'blue', isPlayer: true, aiRole: 'player', startX: 590, startY: 664, facing: -Math.PI / 2, skinTone: '#f1c27d', hairColor: '#1e293b' },
  { id: 'blue-1', label: 'Blue 1', team: 'blue', isPlayer: false, aiRole: 'defender', startX: 486, startY: 722, facing: -Math.PI / 2, skinTone: '#e0ac69', hairColor: '#3f2a1d' },
  { id: 'blue-2', label: 'Blue 2', team: 'blue', isPlayer: false, aiRole: 'defender', startX: 694, startY: 722, facing: -Math.PI / 2, skinTone: '#c68642', hairColor: '#0f172a' },
  { id: 'blue-3', label: 'Blue 3', team: 'blue', isPlayer: false, aiRole: 'roamer', startX: 438, startY: 664, facing: -Math.PI / 2, skinTone: '#f6d2b5', hairColor: '#7c2d12' },
  { id: 'blue-4', label: 'Blue 4', team: 'blue', isPlayer: false, aiRole: 'roamer', startX: 742, startY: 664, facing: -Math.PI / 2, skinTone: '#8d5524', hairColor: '#111827' },

  // Red Team (North Base) — 5 AI Opponents
  { id: 'red-1', label: 'Red 1', team: 'red', isPlayer: false, aiRole: 'defender', startX: 486, startY: 144, facing: Math.PI / 2, skinTone: '#f1c27d', hairColor: '#1f2937' },
  { id: 'red-2', label: 'Red 2', team: 'red', isPlayer: false, aiRole: 'defender', startX: 694, startY: 144, facing: Math.PI / 2, skinTone: '#c68642', hairColor: '#111827' },
  { id: 'red-3', label: 'Red 3', team: 'red', isPlayer: false, aiRole: 'roamer', startX: 438, startY: 204, facing: Math.PI / 2, skinTone: '#f6d2b5', hairColor: '#451a03' },
  { id: 'red-4', label: 'Red 4', team: 'red', isPlayer: false, aiRole: 'roamer', startX: 590, startY: 204, facing: Math.PI / 2, skinTone: '#e0ac69', hairColor: '#0f172a' },
  { id: 'red-5', label: 'Red 5', team: 'red', isPlayer: false, aiRole: 'roamer', startX: 742, startY: 204, facing: Math.PI / 2, skinTone: '#8d5524', hairColor: '#1e293b' },
];

// ============================================================================
// 2. TYPES
// ============================================================================

type Team = 'blue' | 'red';
type CharacterStatus = 'ACTIVE' | 'OUT';
type GameScreenState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'MATCH_OVER';
type MatchWinner = Team | 'draw' | null;
type WinReason = 'TOWER_SUBMIT' | 'TIME_UP' | 'KNOCKOUT' | null;
type AiRole = 'player' | 'defender' | 'roamer';
type AiIntent = 'PATROL' | 'CHASE' | 'FLEE' | 'DEFEND' | 'RUSH_TOWER' | 'HUNT_RUNNER' | 'SEEK_CRATE';
type CrateBonusType = 'POINTS' | 'SPEED' | 'SHIELD' | 'REVEAL';

interface SupplyCrate {
  id: string;
  containerId: string;
  /** Center of cargo bay opening along the container's south face */
  bayX: number;
  bayY: number;
  /** Walkable point right in front of the cargo bay door */
  approachX: number;
  approachY: number;
  opened: boolean;
  /** 0 = closed/ajar, animates smoothly to 1 = wide open */
  openAnim: number;
  bonusGranted: CrateBonusType | null;
  openedByTeam: Team | null;
}

interface GridPoint {
  x: number;
  y: number;
}

interface Character {
  id: string;
  label: string;
  team: Team;
  isPlayer: boolean;
  aiRole: AiRole;
  aiIntent: AiIntent;
  skinTone: string;
  hairColor: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  angle: number;
  points: number;
  isRunner: boolean;
  status: CharacterStatus;
  /** 3-second cooldown & flash after opposing physical contact */
  contactCooldown: number;
  /** Remaining seconds of Supply Crate Speed Boost (5s) */
  speedBoostTimer: number;
  /** Remaining seconds of active Sprint (1.4x for 2s) */
  sprintTimer: number;
  /** Remaining seconds before Sprint can be used again (6s) */
  sprintCooldown: number;
  /** Active Supply Crate Shield (blocks one incoming point loss) */
  hasShield: boolean;
  walkPhase: number;
  pulseOffset: number;
  /** Active smoothed A* waypoint queue */
  aiPath: GridPoint[];
  aiGoalX: number;
  aiGoalY: number;
  aiReplanTimer: number;
  stuckTimer: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  targetId?: string;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface InputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  joyX: number;
  joyY: number;
  sprintRequested: boolean;
}

interface WorldState {
  characters: Character[];
  crates: SupplyCrate[];
  particles: Particle[];
  shockwaves: Shockwave[];
  floatingTexts: FloatingText[];
  elapsed: number;
  matchTimer: number;
  /** Remaining seconds of team-wide Reveal bonus (shows all enemy points for 5s) */
  blueRevealTimer: number;
  redRevealTimer: number;
  shakeTimer: number;
  shakeMagnitude: number;
  lastEvent: string;
  winnerTeam: MatchWinner;
  winReason: WinReason;
  winDetail: string;
}

interface RunnerHudInfo {
  id: string;
  label: string;
  team: Team;
  points: number;
  isPlayer: boolean;
}

interface HudSnapshot {
  playerPoints: number;
  playerStatus: CharacterStatus;
  playerCooldown: number;
  playerIsRunner: boolean;
  playerSpeedTimer: number;
  playerSprintTimer: number;
  playerSprintCooldown: number;
  playerHasShield: boolean;
  blueRevealTimer: number;
  cratesRemaining: number;
  totalCrates: number;
  matchTimer: number;
  blueTotal: number;
  redTotal: number;
  blueAlive: number;
  redAlive: number;
  runners: RunnerHudInfo[];
  lastEvent: string;
  winnerTeam: MatchWinner;
  winReason: WinReason;
  winDetail: string;
}

// ============================================================================
// 3. SOUND ENGINE (Web Audio API Synth)
// ============================================================================

class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public playGainPoints(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.04);
      gain.gain.setValueAtTime(0.001, now + i * 0.04);
      gain.gain.linearRampToValueAtTime(0.075, now + i * 0.04 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.04 + 0.2);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.04);
      osc.stop(now + i * 0.04 + 0.22);
    });
  }

  public playLosePoints(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(150, now + 0.25);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1200, now);

    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playEqualBump(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(310, now + 0.1);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playElimination(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [320, 220, 140].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now + i * 0.07);
      gain.gain.setValueAtTime(0.05, now + i * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.07);
      osc.stop(now + i * 0.07 + 0.18);
    });
  }

  public playRunnerAlert(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [587.33, 880, 1174.66].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.08);
      gain.gain.setValueAtTime(0.001, now + i * 0.08);
      gain.gain.linearRampToValueAtTime(0.085, now + i * 0.08 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.3);
    });
  }

  public playVictory(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.09);
      gain.gain.setValueAtTime(0.001, now + i * 0.09);
      gain.gain.linearRampToValueAtTime(0.09, now + i * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.38);
    });
  }

  public playCrateOpen(bonus: CrateBonusType, distant = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = distant ? 0.032 : 0.08;

    // Tactile steel door latch pop
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = 'square';
    clickOsc.frequency.setValueAtTime(190, now);
    clickOsc.frequency.exponentialRampToValueAtTime(95, now + 0.055);
    clickGain.gain.setValueAtTime(vol * 0.7, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    clickOsc.connect(clickGain).connect(ctx.destination);
    clickOsc.start(now);
    clickOsc.stop(now + 0.065);

    // Reward chime tailored to crate bonus
    const notes =
      bonus === 'POINTS'
        ? [523.25, 659.25, 783.99, 1046.5]
        : bonus === 'SPEED'
          ? [440, 587.33, 880, 1174.66]
          : bonus === 'SHIELD'
            ? [392, 523.25, 659.25, 987.77]
            : [659.25, 880, 1046.5, 1318.5];

    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = bonus === 'REVEAL' ? 'sine' : 'triangle';
      const t = now + 0.045 + i * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playShieldBlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [740, 1108.73].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.035;
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.18, t + 0.14);
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  public playSprint(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.14);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.065, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playDefeat(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [392, 349.23, 311.13, 261.63].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + i * 0.11);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1000, now + i * 0.11);
      gain.gain.setValueAtTime(0.06, now + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.32);
      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.34);
    });
  }
}

// ============================================================================
// 4A. GRID-BASED A* PATHFINDING (Container Maze Navigation)
// ============================================================================

const NAV_CELL_SIZE = 24;
const NAV_INFLATE = CONFIG.CHARACTER_RADIUS + 6; // Guaranteed clearance around containers & towers

interface NavGrid {
  cols: number;
  rows: number;
  originX: number;
  originY: number;
  cellSize: number;
  walkable: Uint8Array;
  walkablePoints: GridPoint[];
}

function isWorldPointClear(wx: number, wy: number, inflate = NAV_INFLATE): boolean {
  if (
    wx < CONFIG.YARD_LEFT + inflate ||
    wx > CONFIG.YARD_RIGHT - inflate ||
    wy < CONFIG.YARD_TOP + inflate ||
    wy > CONFIG.YARD_BOTTOM - inflate
  ) {
    return false;
  }

  for (const box of HARBOR_CONTAINERS) {
    if (box.isPerimeter) continue;
    if (
      wx >= box.x - inflate &&
      wx <= box.x + box.w + inflate &&
      wy >= box.y - inflate &&
      wy <= box.y + box.h + inflate
    ) {
      return false;
    }
  }

  for (const tower of [CONFIG.BLUE_TOWER, CONFIG.RED_TOWER]) {
    const minDist = tower.radius + inflate;
    const dx = wx - tower.x;
    const dy = wy - tower.y;
    if (dx * dx + dy * dy < minDist * minDist) {
      return false;
    }
  }

  return true;
}

function buildNavGrid(): NavGrid {
  const originX = CONFIG.YARD_LEFT;
  const originY = CONFIG.YARD_TOP;
  const cols = Math.floor((CONFIG.YARD_RIGHT - CONFIG.YARD_LEFT) / NAV_CELL_SIZE);
  const rows = Math.floor((CONFIG.YARD_BOTTOM - CONFIG.YARD_TOP) / NAV_CELL_SIZE);
  const walkable = new Uint8Array(cols * rows);
  const walkablePoints: GridPoint[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = originX + (c + 0.5) * NAV_CELL_SIZE;
      const wy = originY + (r + 0.5) * NAV_CELL_SIZE;
      if (isWorldPointClear(wx, wy, NAV_INFLATE)) {
        walkable[r * cols + c] = 1;
        walkablePoints.push({ x: wx, y: wy });
      }
    }
  }

  return { cols, rows, originX, originY, cellSize: NAV_CELL_SIZE, walkable, walkablePoints };
}

const NAV_GRID: NavGrid = buildNavGrid();

// Reusable flat buffers for zero-allocation A* queries at 60fps
const NAV_TOTAL = NAV_GRID.cols * NAV_GRID.rows;
const astarG = new Float32Array(NAV_TOTAL);
const astarF = new Float32Array(NAV_TOTAL);
const astarParent = new Int32Array(NAV_TOTAL);
const astarClosed = new Uint32Array(NAV_TOTAL);
const astarOpened = new Uint32Array(NAV_TOTAL);
let astarStamp = 1;

function worldToGrid(wx: number, wy: number): { col: number; row: number } {
  const col = clamp(Math.floor((wx - NAV_GRID.originX) / NAV_GRID.cellSize), 0, NAV_GRID.cols - 1);
  const row = clamp(Math.floor((wy - NAV_GRID.originY) / NAV_GRID.cellSize), 0, NAV_GRID.rows - 1);
  return { col, row };
}

function gridToWorld(col: number, row: number): GridPoint {
  return {
    x: NAV_GRID.originX + (col + 0.5) * NAV_GRID.cellSize,
    y: NAV_GRID.originY + (row + 0.5) * NAV_GRID.cellSize,
  };
}

function findNearestWalkableCell(col: number, row: number): { col: number; row: number } {
  if (NAV_GRID.walkable[row * NAV_GRID.cols + col] === 1) {
    return { col, row };
  }
  for (let radius = 1; radius <= 10; radius++) {
    let bestCol = -1;
    let bestRow = -1;
    let bestDistSq = Infinity;
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        if (Math.abs(dr) !== radius && Math.abs(dc) !== radius) continue;
        const nc = col + dc;
        const nr = row + dr;
        if (nc < 0 || nc >= NAV_GRID.cols || nr < 0 || nr >= NAV_GRID.rows) continue;
        if (NAV_GRID.walkable[nr * NAV_GRID.cols + nc] === 1) {
          const dSq = dc * dc + dr * dr;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestCol = nc;
            bestRow = nr;
          }
        }
      }
    }
    if (bestCol !== -1) {
      return { col: bestCol, row: bestRow };
    }
  }
  return { col, row };
}

function hasClearCorridor(x1: number, y1: number, x2: number, y2: number): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return true;
  const steps = Math.ceil(dist / 10);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (!isWorldPointClear(x1 + dx * t, y1 + dy * t, NAV_INFLATE - 1)) {
      return false;
    }
  }
  return true;
}

/**
 * 8-directional A* search with strict no-corner-cutting and line-of-sight smoothing.
 * Always snaps start/goal to valid walkable cells so bots never stall on container edges.
 */
function findAStarPath(startX: number, startY: number, goalX: number, goalY: number): GridPoint[] {
  const rawStart = worldToGrid(startX, startY);
  const rawGoal = worldToGrid(goalX, goalY);
  const start = findNearestWalkableCell(rawStart.col, rawStart.row);
  const goal = findNearestWalkableCell(rawGoal.col, rawGoal.row);

  const cols = NAV_GRID.cols;
  const rows = NAV_GRID.rows;
  const startIdx = start.row * cols + start.col;
  const goalIdx = goal.row * cols + goal.col;

  if (startIdx === goalIdx) {
    return [gridToWorld(goal.col, goal.row)];
  }

  // Fast path if straight corridor is completely clear of containers & towers
  const goalWorld = gridToWorld(goal.col, goal.row);
  if (hasClearCorridor(startX, startY, goalWorld.x, goalWorld.y)) {
    return [goalWorld];
  }

  astarStamp += 1;
  if (astarStamp >= 0xfffffff0) {
    astarClosed.fill(0);
    astarOpened.fill(0);
    astarStamp = 1;
  }
  const stamp = astarStamp;

  // Compact binary min-heap of grid cell indices ordered by astarF[idx]
  const heap: number[] = [];
  const heapPush = (node: number) => {
    heap.push(node);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (astarF[heap[i]] >= astarF[heap[p]]) break;
      const tmp = heap[i];
      heap[i] = heap[p];
      heap[p] = tmp;
      i = p;
    }
  };
  const heapPop = (): number => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      const len = heap.length;
      while (true) {
        const l = (i << 1) + 1;
        const r = l + 1;
        let smallest = i;
        if (l < len && astarF[heap[l]] < astarF[heap[smallest]]) smallest = l;
        if (r < len && astarF[heap[r]] < astarF[heap[smallest]]) smallest = r;
        if (smallest === i) break;
        const tmp = heap[i];
        heap[i] = heap[smallest];
        heap[smallest] = tmp;
        i = smallest;
      }
    }
    return top;
  };

  const octile = (c1: number, r1: number, c2: number, r2: number): number => {
    const dx = Math.abs(c1 - c2);
    const dy = Math.abs(r1 - r2);
    return dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy);
  };

  astarG[startIdx] = 0;
  astarF[startIdx] = octile(start.col, start.row, goal.col, goal.row);
  astarParent[startIdx] = -1;
  astarOpened[startIdx] = stamp;
  heapPush(startIdx);

  const dirs: ReadonlyArray<[number, number, number]> = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [-1, -1, Math.SQRT2],
  ];

  let found = false;
  while (heap.length > 0) {
    const current = heapPop();
    if (astarClosed[current] === stamp) continue;
    if (current === goalIdx) {
      found = true;
      break;
    }
    astarClosed[current] = stamp;

    const cc = current % cols;
    const cr = (current - cc) / cols;
    const curG = astarG[current];

    for (let d = 0; d < 8; d++) {
      const [dc, dr, stepCost] = dirs[d];
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const nIdx = nr * cols + nc;
      if (NAV_GRID.walkable[nIdx] === 0 || astarClosed[nIdx] === stamp) continue;

      // Prevent diagonal corner-cutting across container corners
      if (dc !== 0 && dr !== 0) {
        if (NAV_GRID.walkable[cr * cols + nc] === 0 || NAV_GRID.walkable[nr * cols + cc] === 0) {
          continue;
        }
      }

      const tentativeG = curG + stepCost;
      if (astarOpened[nIdx] !== stamp || tentativeG < astarG[nIdx]) {
        astarParent[nIdx] = current;
        astarG[nIdx] = tentativeG;
        astarF[nIdx] = tentativeG + octile(nc, nr, goal.col, goal.row);
        astarOpened[nIdx] = stamp;
        heapPush(nIdx);
      }
    }
  }

  if (!found) {
    return [goalWorld];
  }

  // Reconstruct raw grid path
  const rawPath: GridPoint[] = [];
  let trace = goalIdx;
  while (trace !== -1 && trace !== startIdx) {
    const tc = trace % cols;
    const tr = (trace - tc) / cols;
    rawPath.push(gridToWorld(tc, tr));
    trace = astarParent[trace];
  }
  rawPath.reverse();
  if (!isWorldPointClear(startX, startY, NAV_INFLATE - 2)) {
    rawPath.unshift(gridToWorld(start.col, start.row));
  }
  if (rawPath.length <= 1) return rawPath;

  // String-pull / line-of-sight smoothing so bots glide down open corridors cleanly
  const smoothed: GridPoint[] = [];
  let anchorX = startX;
  let anchorY = startY;
  let idx = 0;

  while (idx < rawPath.length) {
    let farthest = idx;
    for (let probe = rawPath.length - 1; probe > idx; probe--) {
      if (hasClearCorridor(anchorX, anchorY, rawPath[probe].x, rawPath[probe].y)) {
        farthest = probe;
        break;
      }
    }
    const nextPt = rawPath[farthest];
    smoothed.push(nextPt);
    anchorX = nextPt.x;
    anchorY = nextPt.y;
    idx = farthest + 1;
  }

  return smoothed;
}

// ============================================================================
// 4B. WORLD & SIMULATION SYSTEMS
// ============================================================================

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function formatPoints(points: number): string {
  return points.toLocaleString('en-US');
}

function getTeamTower(team: Team) {
  return team === 'blue' ? CONFIG.BLUE_TOWER : CONFIG.RED_TOWER;
}

function pickLaneWaypoint(bot: Character): GridPoint {
  const candidates = LANE_WAYPOINTS.filter((wp) => {
    if (bot.aiRole === 'defender') {
      return bot.team === 'blue' ? wp.zone === 'south' || wp.y > 490 : wp.zone === 'north' || wp.y < 390;
    }
    return true;
  });
  const pool = candidates.length > 0 ? candidates : LANE_WAYPOINTS;
  const far = pool.filter((wp) => Math.hypot(wp.x - bot.x, wp.y - bot.y) > 150);
  const chosenPool = far.length > 0 ? far : pool;
  const pick = chosenPool[Math.floor(Math.random() * chosenPool.length)];
  return { x: pick.x, y: pick.y };
}

function getOppositeTower(team: Team) {
  return team === 'blue' ? CONFIG.RED_TOWER : CONFIG.BLUE_TOWER;
}

function formatClock(seconds: number): string {
  const clamped = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function createInitialCrates(): SupplyCrate[] {
  return HARBOR_CONTAINERS.filter((box) => Boolean(box.crateId)).map((box) => ({
    id: box.crateId!,
    containerId: box.id,
    bayX: box.x + box.w * 0.5,
    bayY: box.y + box.h,
    approachX: box.x + box.w * 0.5,
    approachY: box.y + box.h + 26,
    opened: false,
    openAnim: 0,
    bonusGranted: null,
    openedByTeam: null,
  }));
}

function createInitialWorld(): WorldState {
  const characters: Character[] = INITIAL_ROSTER.map((spec, idx) => {
    const wp = LANE_WAYPOINTS[(idx * 3) % LANE_WAYPOINTS.length];
    return {
      id: spec.id,
      label: spec.label,
      team: spec.team,
      isPlayer: spec.isPlayer,
      aiRole: spec.aiRole,
      aiIntent: 'PATROL',
      skinTone: spec.skinTone,
      hairColor: spec.hairColor,
      x: spec.startX,
      y: spec.startY,
      vx: 0,
      vy: 0,
      radius: CONFIG.CHARACTER_RADIUS,
      angle: spec.facing,
      points: CONFIG.CHARACTER_START_POINTS,
      isRunner: false,
      status: 'ACTIVE',
      contactCooldown: 0,
      speedBoostTimer: 0,
      sprintTimer: 0,
      sprintCooldown: 0,
      hasShield: false,
      walkPhase: 0,
      pulseOffset: idx * 0.9,
      aiPath: [],
      aiGoalX: wp.x,
      aiGoalY: wp.y,
      aiReplanTimer: 0.05 + (idx % 5) * 0.08,
      stuckTimer: 0,
    };
  });

  return {
    characters,
    crates: createInitialCrates(),
    particles: [],
    shockwaves: [],
    floatingTexts: [],
    elapsed: 0,
    matchTimer: CONFIG.MATCH_DURATION,
    blueRevealTimer: 0,
    redRevealTimer: 0,
    shakeTimer: 0,
    shakeMagnitude: 0,
    lastEvent: 'Find 6 hidden Supply Crates or reach 4,000 pts to become the Runner.',
    winnerTeam: null,
    winReason: null,
    winDetail: '',
  };
}

function spawnBurst(
  world: WorldState,
  x: number,
  y: number,
  color: string,
  count: number,
  speedMin: number,
  speedMax: number,
  targetId?: string
): void {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
    const speed = speedMin + Math.random() * (speedMax - speedMin);
    const maxLife = targetId ? 0.4 + Math.random() * 0.22 : 0.28 + Math.random() * 0.28;
    world.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: maxLife,
      maxLife,
      size: targetId ? 3.5 + Math.random() * 2 : 2.2 + Math.random() * 2.5,
      color,
      targetId,
    });
  }
}

function spawnShockwave(
  world: WorldState,
  x: number,
  y: number,
  color: string,
  maxRadius: number,
  lineWidth = 3
): void {
  world.shockwaves.push({
    x,
    y,
    radius: 10,
    maxRadius,
    life: 0.34,
    maxLife: 0.34,
    color,
    lineWidth,
  });
}

function spawnFloatingText(
  world: WorldState,
  x: number,
  y: number,
  text: string,
  color: string,
  scale = 1
): void {
  world.floatingTexts.push({
    x,
    y,
    vy: -44,
    text,
    color,
    life: 1.25,
    maxLife: 1.25,
    scale,
  });
}

function triggerShake(world: WorldState, magnitude: number, duration: number, reducedMotion: boolean): void {
  if (reducedMotion) return;
  world.shakeMagnitude = Math.max(world.shakeMagnitude, magnitude);
  world.shakeTimer = Math.max(world.shakeTimer, duration);
}

/**
 * Resolves circle-vs-AABB collision so characters slide cleanly along container walls.
 */
function resolveCircleRect(char: Character, rect: { x: number; y: number; w: number; h: number }): void {
  const closestX = clamp(char.x, rect.x, rect.x + rect.w);
  const closestY = clamp(char.y, rect.y, rect.y + rect.h);
  const dx = char.x - closestX;
  const dy = char.y - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq < char.radius * char.radius) {
    const dist = Math.sqrt(distSq);
    if (dist > 0.001) {
      const overlap = char.radius - dist;
      char.x += (dx / dist) * overlap;
      char.y += (dy / dist) * overlap;
    } else {
      // Fallback if center ever lands inside rect: eject along shallowest axis
      const dLeft = Math.abs(char.x - rect.x);
      const dRight = Math.abs(rect.x + rect.w - char.x);
      const dTop = Math.abs(char.y - rect.y);
      const dBottom = Math.abs(rect.y + rect.h - char.y);
      const minEdge = Math.min(dLeft, dRight, dTop, dBottom);
      if (minEdge === dLeft) char.x = rect.x - char.radius;
      else if (minEdge === dRight) char.x = rect.x + rect.w + char.radius;
      else if (minEdge === dTop) char.y = rect.y - char.radius;
      else char.y = rect.y + rect.h + char.radius;
    }
  }
}

/**
 * Synchronizes Runner status across all characters whenever points change.
 * Reaching 4,000 points activates Runner status; dropping below 4,000 removes it.
 */
function syncRunnerStates(world: WorldState, sound: SoundEngine, reducedMotion: boolean): void {
  for (const char of world.characters) {
    const shouldBeRunner = char.status === 'ACTIVE' && char.points >= CONFIG.RUNNER_THRESHOLD;
    if (!char.isRunner && shouldBeRunner) {
      char.isRunner = true;
      spawnShockwave(world, char.x, char.y, '#f59e0b', 96, 4);
      spawnBurst(world, char.x, char.y, '#fbbf24', 18, 90, 210);
      spawnFloatingText(world, char.x, char.y - 62, 'RUNNER ALERT!', '#d97706', 1.18);
      triggerShake(world, 6, 0.16, reducedMotion);
      sound.playRunnerAlert();
      const targetName = char.team === 'blue' ? 'North Red Beacon' : 'South Blue Beacon';
      world.lastEvent = `Runner Alert: ${char.label} reached 4,000 pts — heading for the ${targetName}!`;
    } else if (char.isRunner && !shouldBeRunner) {
      char.isRunner = false;
      if (char.status === 'ACTIVE') {
        spawnFloatingText(world, char.x, char.y - 62, 'RUNNER LOST', '#475569', 0.95);
        world.lastEvent = `${char.label} dropped below 4,000 pts and lost Runner status.`;
      }
    }
  }
}

/**
 * Opens a hidden Supply Crate inside a special container and awards one of four random bonuses:
 *   - POINTS : +500 points immediately (can trigger Runner status at >= 4,000)
 *   - SPEED  : 5-second movement speed boost
 *   - SHIELD : Protective barrier that blocks one incoming point-losing contact
 *   - REVEAL : Shows all opposing team points across the entire maze & minimap for 5 seconds
 */
function openSupplyCrate(
  world: WorldState,
  crate: SupplyCrate,
  char: Character,
  sound: SoundEngine,
  reducedMotion: boolean
): void {
  const bonuses: ReadonlyArray<CrateBonusType> = ['POINTS', 'SPEED', 'SHIELD', 'REVEAL'];
  const bonus = bonuses[Math.floor(Math.random() * bonuses.length)];

  crate.opened = true;
  crate.bonusGranted = bonus;
  crate.openedByTeam = char.team;

  const isPlayerOrBlue = char.team === 'blue';
  let fxColor = '#f59e0b';
  let floatLabel = '+500 PTS!';
  let eventMsg = '';

  if (bonus === 'POINTS') {
    char.points += CONFIG.CRATE_BONUS_POINTS;
    fxColor = '#10b981';
    floatLabel = '+500 PTS!';
    eventMsg = char.isPlayer
      ? 'Supply Crate opened: +500 points!'
      : `${char.label} opened a Supply Crate (+500 pts)`;
  } else if (bonus === 'SPEED') {
    char.speedBoostTimer = CONFIG.SPEED_BOOST_DURATION;
    fxColor = '#0ea5e9';
    floatLabel = 'SPEED 5s!';
    eventMsg = char.isPlayer
      ? 'Supply Crate opened: Speed Boost (5s)!'
      : `${char.label} opened a Supply Crate (Speed 5s)`;
  } else if (bonus === 'SHIELD') {
    char.hasShield = true;
    fxColor = '#14b8a6';
    floatLabel = 'SHIELD!';
    eventMsg = char.isPlayer
      ? 'Supply Crate opened: Shield (blocks 1 contact)!'
      : `${char.label} opened a Supply Crate (Shield)`;
  } else {
    if (char.team === 'blue') {
      world.blueRevealTimer = CONFIG.REVEAL_DURATION;
    } else {
      world.redRevealTimer = CONFIG.REVEAL_DURATION;
    }
    fxColor = '#8b5cf6';
    floatLabel = 'REVEAL 5s!';
    eventMsg = char.isPlayer
      ? 'Supply Crate opened: Reveal — all enemy points visible for 5s!'
      : isPlayerOrBlue
        ? `${char.label} activated Reveal — all enemy points visible for 5s!`
        : `${char.label} activated Reveal for Red Team (5s)!`;
  }

  spawnShockwave(world, crate.bayX, crate.bayY, fxColor, bonus === 'REVEAL' ? 220 : 92, bonus === 'REVEAL' ? 4 : 3.2);
  spawnBurst(world, crate.bayX, crate.bayY, fxColor, 20, 85, 230, char.id);
  spawnFloatingText(world, char.x, char.y - 58, floatLabel, fxColor, 1.15);
  world.lastEvent = eventMsg;

  if (char.isPlayer) {
    triggerShake(world, 4.5, 0.12, reducedMotion);
    sound.playCrateOpen(bonus, false);
  } else {
    sound.playCrateOpen(bonus, true);
  }

  // Points bonus can push a character to 4,000+ points (Runner!)
  if (bonus === 'POINTS') {
    syncRunnerStates(world, sound, reducedMotion);
  }
}

/**
 * Resolves physical contact between two active opposing characters off cooldown.
 * - Runner vulnerability: any opponent steals 500 pts from a Runner regardless of points.
 * - Standard clash: higher-point runner takes 500 pts (or all remaining if < 500); equal = 0.
 * - Shield bonus: blocks one incoming point loss and is consumed.
 * - Both runners enter a 3-second flashing cooldown.
 * - A runner reaching 0 points is knocked out.
 */
function resolveOpposingContact(
  world: WorldState,
  charA: Character,
  charB: Character,
  sound: SoundEngine,
  reducedMotion: boolean
): void {
  const involvesPlayer = charA.isPlayer || charB.isPlayer;
  const midX = (charA.x + charB.x) * 0.5;
  const midY = (charA.y + charB.y) * 0.5;

  // Apply 3-second flashing contact cooldown to both characters
  charA.contactCooldown = CONFIG.CONTACT_COOLDOWN;
  charB.contactCooldown = CONFIG.CONTACT_COOLDOWN;

  // Gentle elastic bounce separation on contact
  const dx = charA.x - charB.x;
  const dy = charA.y - charB.y;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = dx / dist;
  const ny = dy / dist;
  charA.vx = nx * 165;
  charA.vy = ny * 165;
  charB.vx = -nx * 165;
  charB.vy = -ny * 165;

  let winner: Character | null = null;
  let loser: Character | null = null;
  let wasRunnerHit = false;

  if (charA.isRunner !== charB.isRunner) {
    // Runner vulnerability rule: any opponent steals 500 pts from the Runner regardless of points
    loser = charA.isRunner ? charA : charB;
    winner = loser === charA ? charB : charA;
    wasRunnerHit = true;
  } else if (charA.points === charB.points) {
    // Equal points (neither or both Runners): nothing transfers
    spawnBurst(world, midX, midY, '#f8fafc', 8, 55, 130);
    spawnShockwave(world, midX, midY, '#64748b', 46, 2);
    if (involvesPlayer) {
      const other = charA.isPlayer ? charB : charA;
      spawnFloatingText(world, midX, midY - 40, 'EQUAL · 0 PTS', '#334155', 0.95);
      world.lastEvent = `Equal points (${formatPoints(charA.points)}) with ${other.label} — no transfer`;
      sound.playEqualBump();
    }
    return;
  } else {
    winner = charA.points > charB.points ? charA : charB;
    loser = winner === charA ? charB : charA;
  }

  // Supply Crate Shield: blocks one incoming contact loss!
  if (loser.hasShield) {
    loser.hasShield = false;
    spawnShockwave(world, loser.x, loser.y, '#14b8a6', 86, 3.5);
    spawnBurst(world, loser.x, loser.y, '#2dd4bf', 18, 90, 220);
    spawnFloatingText(world, loser.x, loser.y - 52, 'SHIELD BLOCKED!', '#0f766e', 1.1);
    world.lastEvent = loser.isPlayer
      ? `Your Shield blocked ${winner.label}'s contact!`
      : `${loser.label}'s Shield blocked ${winner.label}'s contact!`;
    if (involvesPlayer) {
      triggerShake(world, 5, 0.14, reducedMotion);
      sound.playShieldBlock();
    }
    return;
  }

  const transferred = Math.min(CONFIG.TRANSFER_AMOUNT, loser.points);
  winner.points += transferred;
  loser.points -= transferred;

  const winnerColor = winner.team === 'blue' ? CONFIG.COLORS.bluePrimary : CONFIG.COLORS.redPrimary;
  const bandColor = winner.team === 'blue' ? CONFIG.COLORS.blueBand : CONFIG.COLORS.redBand;

  spawnBurst(world, loser.x, loser.y, wasRunnerHit ? '#fbbf24' : bandColor, 15, 95, 225, winner.id);
  spawnShockwave(world, midX, midY, wasRunnerHit ? '#f59e0b' : winnerColor, involvesPlayer || wasRunnerHit ? 84 : 62, 3);
  spawnFloatingText(world, winner.x, winner.y - 52, `+${formatPoints(transferred)}`, CONFIG.COLORS.emeraldWin, 1.08);
  spawnFloatingText(world, loser.x, loser.y - 52, `-${formatPoints(transferred)}`, CONFIG.COLORS.redPrimary, 1.0);

  // Check for elimination at 0 points
  if (loser.points <= 0) {
    loser.points = 0;
    loser.status = 'OUT';
    loser.isRunner = false;
    loser.vx = 0;
    loser.vy = 0;
    spawnBurst(world, loser.x, loser.y, '#0f172a', 18, 70, 190);
    spawnFloatingText(world, loser.x, loser.y - 26, `${loser.label.toUpperCase()} OUT!`, '#dc2626', 1.15);
    world.lastEvent = `${winner.label} knocked ${loser.label} out (+${formatPoints(transferred)} pts)`;
    if (involvesPlayer) {
      triggerShake(world, 8, 0.2, reducedMotion);
      sound.playElimination();
    }
  } else if (wasRunnerHit) {
    world.lastEvent = `${winner.label} intercepted Runner ${loser.label} (-${formatPoints(transferred)} pts)`;
    if (involvesPlayer) {
      triggerShake(world, 7, 0.18, reducedMotion);
      if (winner.isPlayer) sound.playGainPoints();
      else sound.playLosePoints();
    }
  } else if (winner.isPlayer) {
    world.lastEvent = `Took +${formatPoints(transferred)} pts from ${loser.label}`;
    triggerShake(world, 5, 0.14, reducedMotion);
    sound.playGainPoints();
  } else if (loser.isPlayer) {
    world.lastEvent = `${winner.label} took ${formatPoints(transferred)} pts from you`;
    triggerShake(world, 7, 0.18, reducedMotion);
    sound.playLosePoints();
  } else {
    world.lastEvent = `${winner.label} took +${formatPoints(transferred)} pts from ${loser.label}`;
  }

  // Update Runner status for anyone crossing above or below 4,000 points
  syncRunnerStates(world, sound, reducedMotion);

  // Check if either team has 0 active runners left
  const blueAlive = world.characters.filter((c) => c.team === 'blue' && c.status === 'ACTIVE').length;
  const redAlive = world.characters.filter((c) => c.team === 'red' && c.status === 'ACTIVE').length;
  if (blueAlive === 0) {
    world.winnerTeam = 'red';
    world.winReason = 'KNOCKOUT';
    world.winDetail = 'All Blue Team runners were knocked out.';
    sound.playDefeat();
  } else if (redAlive === 0) {
    world.winnerTeam = 'blue';
    world.winReason = 'KNOCKOUT';
    world.winDetail = 'All Red Team runners were knocked out.';
    sound.playVictory();
  }
}

/**
 * Shared acceleration, friction, walking phase, yard bounds, container & tower collisions.
 */
function applyCharacterMotion(
  char: Character,
  desiredDirX: number,
  desiredDirY: number,
  maxSpeed: number,
  accel: number,
  friction: number,
  dt: number
): void {
  const mag = Math.hypot(desiredDirX, desiredDirY);
  if (mag > 0.01) {
    const clampedMag = Math.min(1, mag);
    const nx = desiredDirX / mag;
    const ny = desiredDirY / mag;
    const targetVx = nx * maxSpeed * clampedMag;
    const targetVy = ny * maxSpeed * clampedMag;

    const dvx = targetVx - char.vx;
    const dvy = targetVy - char.vy;
    const deltaMag = Math.hypot(dvx, dvy);
    const maxAccelStep = accel * dt;
    if (deltaMag <= maxAccelStep) {
      char.vx = targetVx;
      char.vy = targetVy;
    } else {
      char.vx += (dvx / deltaMag) * maxAccelStep;
      char.vy += (dvy / deltaMag) * maxAccelStep;
    }

    const targetAngle = Math.atan2(ny, nx);
    let diff = targetAngle - char.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    // Frame-rate independent exponential angular smoothing
    char.angle += diff * (1 - Math.exp(-14 * dt));
  } else {
    const speed = Math.hypot(char.vx, char.vy);
    const decelStep = friction * dt;
    if (speed <= decelStep) {
      char.vx = 0;
      char.vy = 0;
    } else {
      char.vx -= (char.vx / speed) * decelStep;
      char.vy -= (char.vy / speed) * decelStep;
    }
  }

  const prevX = char.x;
  const prevY = char.y;
  char.x += char.vx * dt;
  char.y += char.vy * dt;

  // Clamp inside playable concrete harbor yard (east side stops at pier curb!)
  const minX = CONFIG.YARD_LEFT + char.radius;
  const maxX = CONFIG.YARD_RIGHT - char.radius;
  const minY = CONFIG.YARD_TOP + char.radius;
  const maxY = CONFIG.YARD_BOTTOM - char.radius;
  char.x = clamp(char.x, minX, maxX);
  char.y = clamp(char.y, minY, maxY);

  // Solid collision against all interior cargo containers
  for (const box of HARBOR_CONTAINERS) {
    if (box.isPerimeter) continue;
    resolveCircleRect(char, box);
  }

  // Solid collision against both Beacon Towers
  for (const tower of [CONFIG.BLUE_TOWER, CONFIG.RED_TOWER]) {
    const tdx = char.x - tower.x;
    const tdy = char.y - tower.y;
    const tDist = Math.hypot(tdx, tdy);
    const tMin = char.radius + tower.radius;
    if (tDist < tMin) {
      const tnx = tDist > 0.001 ? tdx / tDist : 1;
      const tny = tDist > 0.001 ? tdy / tDist : 0;
      char.x = clamp(tower.x + tnx * tMin, minX, maxX);
      char.y = clamp(tower.y + tny * tMin, minY, maxY);
    }
  }

  // Final yard clamp after obstacle resolution
  char.x = clamp(char.x, minX, maxX);
  char.y = clamp(char.y, minY, maxY);

  const actualMoved = Math.hypot(char.x - prevX, char.y - prevY) / Math.max(dt, 0.001);
  if (actualMoved > 10) {
    char.walkPhase += dt * (actualMoved / 17);
    char.stuckTimer = 0;
  } else if (mag > 0.2) {
    char.stuckTimer += dt;
  }
}

/**
 * Picks the safest reachable harbor waypoint to flee away from stronger opponents
 * using A* pathfinding so bots route around containers instead of backing into walls.
 */
function pickSafeFleeGoal(bot: Character, threats: Character[], myTower: { x: number; y: number }): GridPoint {
  let bestPoint: GridPoint = { x: myTower.x, y: myTower.y };
  let bestScore = -Infinity;

  for (const wp of LANE_WAYPOINTS) {
    let minThreatDist = Infinity;
    for (const threat of threats) {
      const td = Math.hypot(wp.x - threat.x, wp.y - threat.y);
      if (td < minThreatDist) minThreatDist = td;
    }
    const distFromBot = Math.hypot(wp.x - bot.x, wp.y - bot.y);
    const distFromTower = Math.hypot(wp.x - myTower.x, wp.y - myTower.y);

    // Prefer waypoints far from stronger pursuers, reasonably reachable, and biased toward own tower
    const score = minThreatDist * 1.45 - distFromBot * 0.22 - distFromTower * 0.12;
    if (score > bestScore) {
      bestScore = score;
      bestPoint = { x: wp.x, y: wp.y };
    }
  }

  return bestPoint;
}

/**
 * Grid-based A* AI brain for all 9 AI bots (4 Blue teammates + 5 Red enemies):
 *   1. FLEE   - Avoid stronger opponents by pathfinding around containers to safe lanes
 *   2. DEFEND - Intercept weaker tower intruders or screen stronger intruders near tower
 *   3. CHASE  - Hunt weaker opponents across the container maze via dynamic A* routing
 *   4. PATROL - Navigate wide harbor lanes cleanly using smoothed A* paths
 */
function computeBotSteering(bot: Character, world: WorldState, dt: number): { x: number; y: number } {
  const myTower = getTeamTower(bot.team);
  const enemyTower = getOppositeTower(bot.team);
  const canClash = bot.contactCooldown <= 0;

  const strongerThreats: Character[] = [];
  const runnerThreats: Character[] = [];
  let enemyRunner: Character | null = null;
  let enemyRunnerDist = Infinity;
  let weakIntruder: Character | null = null;
  let weakIntruderDist = Infinity;
  let strongIntruder: Character | null = null;
  let strongIntruderDist = Infinity;
  let bestPrey: Character | null = null;
  let bestPreyScore = -Infinity;

  const teamHasReveal = bot.team === 'blue' ? world.blueRevealTimer > 0 : world.redRevealTimer > 0;
  const chaseRange = teamHasReveal ? CONFIG.BOT_CHASE_RADIUS + 260 : CONFIG.BOT_CHASE_RADIUS + 80;

  for (const other of world.characters) {
    if (other.id === bot.id || other.team === bot.team || other.status !== 'ACTIVE') continue;

    const dist = Math.hypot(other.x - bot.x, other.y - bot.y);
    const towerDist = Math.hypot(other.x - myTower.x, other.y - myTower.y);

    // If this bot is the Runner, EVERY opposing character is dangerous
    if (bot.isRunner && dist < 165 && other.contactCooldown <= 0.6) {
      runnerThreats.push(other);
    }

    // Track opposing Runner (highest priority intercept target regardless of points!)
    if (other.isRunner && dist < enemyRunnerDist) {
      enemyRunner = other;
      enemyRunnerDist = dist;
    }

    // 1. Detect stronger threats to evade (non-Runner bots, less fearful with Shield)
    if (!bot.isRunner && !other.isRunner && !bot.hasShield && other.points > bot.points && dist < CONFIG.BOT_FEAR_RADIUS + 40 && other.contactCooldown <= 0.8) {
      strongerThreats.push(other);
    }

    // 2. Detect opposing intruders near our Beacon Tower
    if (towerDist < CONFIG.TOWER_DEFEND_RADIUS) {
      if (canClash && other.contactCooldown <= 0 && (other.isRunner || other.points < bot.points) && towerDist < weakIntruderDist) {
        weakIntruder = other;
        weakIntruderDist = towerDist;
      } else if (other.points >= bot.points && towerDist < strongIntruderDist) {
        strongIntruder = other;
        strongIntruderDist = towerDist;
      }
    }

    // 3. Detect weaker prey to chase
    if (canClash && other.contactCooldown <= 0 && other.points < bot.points && dist < chaseRange) {
      const score = (other.points + 500) / (dist + 120);
      if (score > bestPreyScore) {
        bestPreyScore = score;
        bestPrey = other;
      }
    }
  }

  // Opportunistically spot a nearby unopened Supply Crate when patrolling (after 4s start grace)
  let nearbyCrate: SupplyCrate | null = null;
  if (!bot.isRunner && world.elapsed > 4.0) {
    let bestCrateDist = 170;
    for (const crate of world.crates) {
      if (crate.opened) continue;
      const cd = Math.hypot(crate.approachX - bot.x, crate.approachY - bot.y);
      if (cd < bestCrateDist) {
        bestCrateDist = cd;
        nearbyCrate = crate;
      }
    }
  }

  // Determine desired high-level intent & target world goal
  let nextIntent: AiIntent = 'PATROL';
  let desiredGoalX = bot.aiGoalX;
  let desiredGoalY = bot.aiGoalY;
  let replanInterval = 0.65;

  const distToEnemyTower = Math.hypot(bot.x - enemyTower.x, bot.y - enemyTower.y);

  if (bot.isRunner) {
    // Runner AI: rush opposite Beacon Tower to win, sidestepping close opponents unless right at tower
    if (runnerThreats.length > 0 && distToEnemyTower > 140) {
      nextIntent = 'FLEE';
      replanInterval = 0.25;
      const fleePt = pickSafeFleeGoal(bot, runnerThreats, enemyTower);
      desiredGoalX = fleePt.x;
      desiredGoalY = fleePt.y;
    } else {
      nextIntent = 'RUSH_TOWER';
      replanInterval = 0.35;
      // Aim right at the front edge of the opposite Beacon Tower plinth
      const approachY = bot.team === 'blue' ? enemyTower.y + enemyTower.radius + 12 : enemyTower.y - enemyTower.radius - 12;
      desiredGoalX = enemyTower.x;
      desiredGoalY = clamp(approachY, CONFIG.YARD_TOP + 34, CONFIG.YARD_BOTTOM - 34);
    }
  } else if (enemyRunner && canClash && enemyRunner.contactCooldown <= 0) {
    // All active bots prioritize intercepting the opposing Runner (any hit takes 500!)
    nextIntent = 'HUNT_RUNNER';
    replanInterval = 0.22;
    desiredGoalX = enemyRunner.x;
    desiredGoalY = enemyRunner.y;
  } else if (strongerThreats.length > 0) {
    nextIntent = 'FLEE';
    replanInterval = 0.28;
    const fleePt = pickSafeFleeGoal(bot, strongerThreats, myTower);
    desiredGoalX = fleePt.x;
    desiredGoalY = fleePt.y;
  } else if (weakIntruder) {
    nextIntent = 'DEFEND';
    replanInterval = 0.24;
    desiredGoalX = weakIntruder.x;
    desiredGoalY = weakIntruder.y;
  } else if (bestPrey && (bot.aiRole === 'roamer' || Math.hypot(bestPrey.x - myTower.x, bestPrey.y - myTower.y) < 460)) {
    nextIntent = 'CHASE';
    replanInterval = 0.26;
    desiredGoalX = bestPrey.x;
    desiredGoalY = bestPrey.y;
  } else if (nearbyCrate) {
    nextIntent = 'SEEK_CRATE';
    replanInterval = 0.4;
    desiredGoalX = nearbyCrate.approachX;
    desiredGoalY = nearbyCrate.approachY;
  } else if (strongIntruder && bot.aiRole === 'defender') {
    nextIntent = 'DEFEND';
    replanInterval = 0.45;
    const angleToIntruder = Math.atan2(strongIntruder.y - myTower.y, strongIntruder.x - myTower.x);
    desiredGoalX = clamp(myTower.x + Math.cos(angleToIntruder) * 95, CONFIG.YARD_LEFT + 40, CONFIG.YARD_RIGHT - 40);
    desiredGoalY = clamp(myTower.y + Math.sin(angleToIntruder) * 95, CONFIG.YARD_TOP + 40, CONFIG.YARD_BOTTOM - 40);
  } else {
    nextIntent = 'PATROL';
    replanInterval = 0.75;
    const distToGoal = Math.hypot(bot.aiGoalX - bot.x, bot.aiGoalY - bot.y);
    if (bot.aiPath.length === 0 || distToGoal < 36) {
      const wp = pickLaneWaypoint(bot);
      desiredGoalX = wp.x;
      desiredGoalY = wp.y;
    }
  }

  const intentChanged = nextIntent !== bot.aiIntent;
  const goalShifted = Math.hypot(desiredGoalX - bot.aiGoalX, desiredGoalY - bot.aiGoalY) > 44;
  bot.aiReplanTimer -= dt;

  const isStuck = bot.stuckTimer > 0.4;
  if (isStuck) {
    const rescueWp = pickLaneWaypoint(bot);
    desiredGoalX = rescueWp.x;
    desiredGoalY = rescueWp.y;
    bot.stuckTimer = 0;
  }

  if (intentChanged || goalShifted || bot.aiPath.length === 0 || bot.aiReplanTimer <= 0 || isStuck) {
    bot.aiIntent = nextIntent;
    bot.aiGoalX = desiredGoalX;
    bot.aiGoalY = desiredGoalY;
    bot.aiPath = findAStarPath(bot.x, bot.y, desiredGoalX, desiredGoalY);
    bot.aiReplanTimer = replanInterval;
  }

  while (bot.aiPath.length > 0) {
    const wp = bot.aiPath[0];
    if (Math.hypot(wp.x - bot.x, wp.y - bot.y) < 22) {
      bot.aiPath.shift();
    } else if (
      bot.aiPath.length > 1 &&
      hasClearCorridor(bot.x, bot.y, bot.aiPath[1].x, bot.aiPath[1].y)
    ) {
      bot.aiPath.shift();
    } else {
      break;
    }
  }

  let steerX = 0;
  let steerY = 0;

  if (bot.aiPath.length > 0) {
    const target = bot.aiPath[0];
    const dx = target.x - bot.x;
    const dy = target.y - bot.y;
    const d = Math.hypot(dx, dy) || 1;
    const speedWeight = nextIntent === 'PATROL' ? 0.86 : 1.0;
    steerX = (dx / d) * speedWeight;
    steerY = (dy / d) * speedWeight;
  }

  let sepX = 0;
  let sepY = 0;
  for (const other of world.characters) {
    if (other.id === bot.id || other.status !== 'ACTIVE' || other.team !== bot.team) continue;
    const adx = bot.x - other.x;
    const ady = bot.y - other.y;
    const aDist = Math.hypot(adx, ady) || 1;
    if (aDist < 54) {
      const push = ((54 - aDist) / 54) * 0.42;
      sepX += (adx / aDist) * push;
      sepY += (ady / aDist) * push;
    }
  }
  if ((sepX !== 0 || sepY !== 0) && isWorldPointClear(bot.x + sepX * 20, bot.y + sepY * 20, CONFIG.CHARACTER_RADIUS + 2)) {
    steerX += sepX;
    steerY += sepY;
  }

  return { x: steerX, y: steerY };
}

function updateWorld(
  world: WorldState,
  input: InputState,
  dt: number,
  isPlaying: boolean,
  sound: SoundEngine,
  reducedMotion: boolean
): void {
  world.elapsed += dt;
  if (!isPlaying || world.winnerTeam) return;

  if (world.shakeTimer > 0) {
    world.shakeTimer = Math.max(0, world.shakeTimer - dt);
    if (world.shakeTimer === 0) world.shakeMagnitude = 0;
  }

  // 0. Tick 5-minute match countdown timer
  world.matchTimer = Math.max(0, world.matchTimer - dt);
  if (world.matchTimer <= 0) {
    let blueTotal = 0;
    let redTotal = 0;
    for (const c of world.characters) {
      if (c.team === 'blue') blueTotal += c.points;
      else redTotal += c.points;
    }
    world.winReason = 'TIME_UP';
    if (blueTotal > redTotal) {
      world.winnerTeam = 'blue';
      world.winDetail = `Time expired — Blue Team leads ${formatPoints(blueTotal)} to ${formatPoints(redTotal)}.`;
      sound.playVictory();
    } else if (redTotal > blueTotal) {
      world.winnerTeam = 'red';
      world.winDetail = `Time expired — Red Team leads ${formatPoints(redTotal)} to ${formatPoints(blueTotal)}.`;
      sound.playDefeat();
    } else {
      world.winnerTeam = 'draw';
      world.winDetail = `Time expired — Both teams tied at ${formatPoints(blueTotal)} points.`;
    }
    return;
  }

  // 1. Tick contact cooldowns, Speed Boosts, Reveal timers & Supply Crate door animations
  if (world.blueRevealTimer > 0) {
    world.blueRevealTimer = Math.max(0, world.blueRevealTimer - dt);
  }
  if (world.redRevealTimer > 0) {
    world.redRevealTimer = Math.max(0, world.redRevealTimer - dt);
  }
  for (const crate of world.crates) {
    if (crate.opened && crate.openAnim < 1) {
      crate.openAnim = Math.min(1, crate.openAnim + dt * 3.4);
    }
  }
  for (const char of world.characters) {
    if (char.contactCooldown > 0) {
      char.contactCooldown = Math.max(0, char.contactCooldown - dt);
    }
    if (char.speedBoostTimer > 0) {
      char.speedBoostTimer = Math.max(0, char.speedBoostTimer - dt);
    }
    if (char.sprintTimer > 0) {
      char.sprintTimer = Math.max(0, char.sprintTimer - dt);
      if (char.sprintTimer === 0) {
        char.sprintCooldown = CONFIG.SPRINT_COOLDOWN;
      }
    } else if (char.sprintCooldown > 0) {
      char.sprintCooldown = Math.max(0, char.sprintCooldown - dt);
    }
  }

  // Handle player Sprint trigger (Shift or mobile Sprint button: 1.4x speed for 2s, 6s cooldown)
  if (input.sprintRequested) {
    input.sprintRequested = false;
    const playerChar = world.characters.find((c) => c.isPlayer);
    if (
      playerChar &&
      playerChar.status === 'ACTIVE' &&
      playerChar.sprintTimer <= 0 &&
      playerChar.sprintCooldown <= 0
    ) {
      playerChar.sprintTimer = CONFIG.SPRINT_DURATION;
      spawnShockwave(world, playerChar.x, playerChar.y, '#f59e0b', 56, 2.6);
      spawnBurst(world, playerChar.x, playerChar.y, '#fde047', 10, 50, 140);
      spawnFloatingText(world, playerChar.x, playerChar.y - 50, 'SPRINT!', '#d97706', 0.96);
      sound.playSprint();
    }
  }

  // 2. Move active Player & AI Bots (Runners move slower; Speed Boost & Sprint speed up!)
  for (const char of world.characters) {
    if (char.status !== 'ACTIVE') continue;
    const runnerMult = char.isRunner ? CONFIG.RUNNER_SPEED_MULT : 1.0;
    const boostMult = char.speedBoostTimer > 0 ? CONFIG.SPEED_BOOST_MULT : 1.0;
    const sprintMult = char.sprintTimer > 0 ? CONFIG.SPRINT_SPEED_MULT : 1.0;
    const speedMult = runnerMult * boostMult * sprintMult;
    const accelMult = char.speedBoostTimer > 0 || char.sprintTimer > 0 ? 1.25 : 1.0;

    if (char.isPlayer) {
      let moveX = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      let moveY = (input.down ? 1 : 0) - (input.up ? 1 : 0);

      if (Math.abs(input.joyX) > 0.05 || Math.abs(input.joyY) > 0.05) {
        moveX = input.joyX;
        moveY = input.joyY;
      }

      applyCharacterMotion(
        char,
        moveX,
        moveY,
        CONFIG.PLAYER_MAX_SPEED * speedMult,
        CONFIG.PLAYER_ACCEL * accelMult,
        CONFIG.PLAYER_FRICTION,
        dt
      );
    } else {
      const steer = computeBotSteering(char, world, dt);
      applyCharacterMotion(
        char,
        steer.x,
        steer.y,
        CONFIG.BOT_MAX_SPEED * speedMult,
        CONFIG.BOT_ACCEL * accelMult,
        CONFIG.BOT_FRICTION,
        dt
      );
    }

    // Check if character walked up to any unopened hidden Supply Crate bay
    for (const crate of world.crates) {
      if (crate.opened) continue;
      const distToBay = Math.hypot(char.x - crate.bayX, char.y - crate.bayY);
      if (distToBay <= CONFIG.CRATE_OPEN_RADIUS) {
        openSupplyCrate(world, crate, char, sound, reducedMotion);
      }
    }

    // Check if an active Runner reached the opposite team's Beacon Tower to submit & win!
    if (char.isRunner && !world.winnerTeam) {
      const enemyTower = getOppositeTower(char.team);
      const distToTower = Math.hypot(char.x - enemyTower.x, char.y - enemyTower.y);
      if (distToTower <= char.radius + enemyTower.radius + CONFIG.TOWER_SUBMIT_PADDING) {
        world.winnerTeam = char.team;
        world.winReason = 'TOWER_SUBMIT';
        const targetLabel = char.team === 'blue' ? 'North Red Beacon Tower' : 'South Blue Beacon Tower';
        world.winDetail = `${char.label} submitted the ${formatPoints(char.points)}-pt bracelet at the ${targetLabel}!`;
        spawnShockwave(world, enemyTower.x, enemyTower.y, '#fbbf24', 140, 5);
        spawnBurst(world, enemyTower.x, enemyTower.y, '#fbbf24', 28, 90, 260);
        triggerShake(world, 10, 0.25, reducedMotion);
        if (char.team === 'blue') sound.playVictory();
        else sound.playDefeat();
        return;
      }
    }
  }

  // 3. Pairwise character collisions & opposing point transfers
  const minX = CONFIG.YARD_LEFT + CONFIG.CHARACTER_RADIUS;
  const maxX = CONFIG.YARD_RIGHT - CONFIG.CHARACTER_RADIUS;
  const minY = CONFIG.YARD_TOP + CONFIG.CHARACTER_RADIUS;
  const maxY = CONFIG.YARD_BOTTOM - CONFIG.CHARACTER_RADIUS;

  for (let i = 0; i < world.characters.length; i++) {
    const a = world.characters[i];
    if (a.status !== 'ACTIVE') continue;

    for (let j = i + 1; j < world.characters.length; j++) {
      const b = world.characters[j];
      if (b.status !== 'ACTIVE') continue;

      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const dist = Math.hypot(dx, dy);
      const minDist = a.radius + b.radius;

      if (dist < minDist) {
        const nx = dist > 0.001 ? dx / dist : 1;
        const ny = dist > 0.001 ? dy / dist : 0;
        const overlap = minDist - dist;

        a.x = clamp(a.x + nx * overlap * 0.5, minX, maxX);
        a.y = clamp(a.y + ny * overlap * 0.5, minY, maxY);
        b.x = clamp(b.x - nx * overlap * 0.5, minX, maxX);
        b.y = clamp(b.y - ny * overlap * 0.5, minY, maxY);

        // Opposing physical contact when neither runner is on their 3s cooldown
        if (a.team !== b.team && a.contactCooldown <= 0 && b.contactCooldown <= 0) {
          resolveOpposingContact(world, a, b, sound, reducedMotion);
        }
      }
    }
  }

  // 4. Update particles
  for (let i = world.particles.length - 1; i >= 0; i--) {
    const p = world.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      world.particles.splice(i, 1);
      continue;
    }
    if (p.targetId) {
      const target = world.characters.find((c) => c.id === p.targetId);
      if (target && target.status === 'ACTIVE') {
        const toX = target.x - p.x;
        const toY = target.y - p.y;
        const d = Math.hypot(toX, toY) || 1;
        const damp = Math.pow(0.0035, dt);
        p.vx = p.vx * damp + (toX / d) * 1350 * dt;
        p.vy = p.vy * damp + (toY / d) * 1350 * dt;
      }
    } else {
      p.vx *= Math.pow(0.08, dt);
      p.vy *= Math.pow(0.08, dt);
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }

  // 5. Update shockwaves
  for (let i = world.shockwaves.length - 1; i >= 0; i--) {
    const sw = world.shockwaves[i];
    sw.life -= dt;
    if (sw.life <= 0) {
      world.shockwaves.splice(i, 1);
      continue;
    }
    const progress = 1 - sw.life / sw.maxLife;
    sw.radius = 12 + (sw.maxRadius - 12) * (1 - Math.pow(1 - progress, 3));
  }

  // 6. Update floating texts
  for (let i = world.floatingTexts.length - 1; i >= 0; i--) {
    const ft = world.floatingTexts[i];
    ft.life -= dt;
    if (ft.life <= 0) {
      world.floatingTexts.splice(i, 1);
      continue;
    }
    ft.y += ft.vy * dt;
    ft.vy *= Math.pow(0.42, dt);
  }
}

// ============================================================================
// 5. CANVAS RENDERER (Sunlit 3/4 Shipping Harbor)
// ============================================================================

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Draws the sunlit concrete harbor apron, painted base pads, lane markings,
 * pier edge with safety curbing/bollards, and animated east ocean waves.
 */
function renderHarborGroundAndOcean(ctx: CanvasRenderingContext2D, elapsed: number): void {
  const { WORLD_W, WORLD_H, PIER_EDGE_X, COLORS, RED_BASE_PAD, BLUE_BASE_PAD } = CONFIG;

  // 1. East Ocean (animated sunlit coastal water)
  const oceanGrad = ctx.createLinearGradient(PIER_EDGE_X, 0, WORLD_W, 0);
  oceanGrad.addColorStop(0, '#38bdf8');
  oceanGrad.addColorStop(0.18, COLORS.oceanShallow);
  oceanGrad.addColorStop(0.55, COLORS.oceanMid);
  oceanGrad.addColorStop(1, COLORS.oceanDeep);
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(PIER_EDGE_X, 0, WORLD_W - PIER_EDGE_X, WORLD_H);

  // Subtle pier shadow cast into the water
  ctx.fillStyle = 'rgba(3, 55, 92, 0.32)';
  ctx.fillRect(PIER_EDGE_X, 0, 18, WORLD_H);

  // Animated shore foam lapping along the pier wall
  ctx.save();
  ctx.strokeStyle = COLORS.oceanFoam;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  for (let y = 0; y <= WORLD_H; y += 16) {
    const waveX = PIER_EDGE_X + 7 + Math.sin(y * 0.045 + elapsed * 2.8) * 3.5 + Math.cos(y * 0.02 - elapsed * 1.9) * 2;
    if (y === 0) ctx.moveTo(waveX, y);
    else ctx.lineTo(waveX, y);
  }
  ctx.stroke();

  // Rolling turquoise wave crests & sunlit glints across the ocean
  for (let band = 0; band < 5; band++) {
    const baseX = PIER_EDGE_X + 34 + band * 40;
    const drift = Math.sin(elapsed * 1.6 + band * 1.3) * 8;
    ctx.strokeStyle = band % 2 === 0 ? 'rgba(224, 242, 254, 0.45)' : 'rgba(125, 211, 252, 0.35)';
    ctx.lineWidth = band % 2 === 0 ? 2.4 : 1.6;
    ctx.beginPath();
    for (let y = -20; y <= WORLD_H + 20; y += 20) {
      const wx = baseX + drift + Math.sin(y * 0.032 + elapsed * 2.1 + band) * 6;
      if (y === -20) ctx.moveTo(wx, y);
      else ctx.lineTo(wx, y);
    }
    ctx.stroke();
  }

  // Sparkling daytime sun glints on water
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  for (let i = 0; i < 16; i++) {
    const gx = PIER_EDGE_X + 26 + ((i * 53) % (WORLD_W - PIER_EDGE_X - 42));
    const gy = (i * 61 + Math.sin(elapsed + i) * 14) % WORLD_H;
    const twinkle = 0.25 + 0.75 * Math.max(0, Math.sin(elapsed * 3.2 + i * 1.7));
    ctx.globalAlpha = twinkle * 0.6;
    ctx.fillRect(gx, gy, 10 + (i % 3) * 4, 2.2);
  }
  ctx.restore();

  // 2. Concrete Harbor Deck
  ctx.fillStyle = COLORS.concreteBase;
  ctx.fillRect(0, 0, PIER_EDGE_X, WORLD_H);

  // Subtle concrete slab checkerboard variation & expansion joints
  const slab = 64;
  ctx.fillStyle = COLORS.concreteAlt;
  for (let sx = 0; sx < PIER_EDGE_X; sx += slab) {
    for (let sy = 0; sy < WORLD_H; sy += slab) {
      if ((Math.floor(sx / slab) + Math.floor(sy / slab)) % 2 === 0) {
        ctx.fillRect(sx, sy, Math.min(slab, PIER_EDGE_X - sx), slab);
      }
    }
  }

  ctx.strokeStyle = COLORS.concreteLine;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let sx = slab; sx < PIER_EDGE_X; sx += slab) {
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, WORLD_H);
  }
  for (let sy = slab; sy < WORLD_H; sy += slab) {
    ctx.moveTo(0, sy);
    ctx.lineTo(PIER_EDGE_X, sy);
  }
  ctx.stroke();

  // Painted sunlit dock traffic lanes (central north-south avenue & crossways)
  ctx.save();
  ctx.strokeStyle = COLORS.laneMark;
  ctx.lineWidth = 2.5;
  ctx.setLineDash([18, 16]);
  ctx.beginPath();
  // Main center corridor
  ctx.moveTo(590, 210);
  ctx.lineTo(590, 670);
  // Waterfront promenade lane
  ctx.moveTo(1078, 110);
  ctx.lineTo(1078, 770);
  // Cross lanes
  ctx.moveTo(118, 356);
  ctx.lineTo(1078, 356);
  ctx.moveTo(118, 524);
  ctx.lineTo(1078, 524);
  ctx.stroke();
  ctx.restore();

  // Subtle harbor stencil markings on concrete
  ctx.save();
  ctx.fillStyle = 'rgba(71, 85, 105, 0.32)';
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PIER EAST', 1078, 444);
  ctx.fillText('LANE 01', 132, 352);
  ctx.fillText('LANE 02', 590, 444);
  ctx.restore();

  // 3. Pier Edge Curbing (yellow & dark safety stripes + steel mooring bollards)
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(PIER_EDGE_X - 16, 0, 16, WORLD_H);

  ctx.save();
  ctx.beginPath();
  ctx.rect(PIER_EDGE_X - 12, 0, 8, WORLD_H);
  ctx.clip();
  for (let y = -16; y < WORLD_H + 16; y += 28) {
    ctx.fillStyle = COLORS.hazardYellow;
    ctx.fillRect(PIER_EDGE_X - 12, y, 8, 14);
    ctx.fillStyle = COLORS.hazardDark;
    ctx.fillRect(PIER_EDGE_X - 12, y + 14, 8, 14);
  }
  ctx.restore();

  // Crisp concrete edge bevel along ocean drop-off
  ctx.fillStyle = '#64748b';
  ctx.fillRect(PIER_EDGE_X - 4, 0, 4, WORLD_H);

  // Harbor mooring bollards along pier edge
  for (let by = 120; by <= 760; by += 128) {
    // Cast shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.beginPath();
    ctx.ellipse(PIER_EDGE_X - 6, by + 4, 9, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    // Bollard base & cap
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(PIER_EDGE_X - 10, by, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(PIER_EDGE_X - 10, by - 1, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Painted Red Base (North) & Blue Base (South) Plaza Pads
  renderBasePad(ctx, RED_BASE_PAD, 'red');
  renderBasePad(ctx, BLUE_BASE_PAD, 'blue');
}

function renderBasePad(
  ctx: CanvasRenderingContext2D,
  pad: { x: number; y: number; w: number; h: number },
  team: Team
): void {
  const isBlue = team === 'blue';
  const fill = isBlue ? 'rgba(37, 99, 235, 0.14)' : 'rgba(220, 38, 38, 0.14)';
  const stroke = isBlue ? 'rgba(37, 99, 235, 0.65)' : 'rgba(220, 38, 38, 0.65)';
  const text = isBlue ? 'BLUE BASE' : 'RED BASE';

  ctx.save();
  drawRoundedRect(ctx, pad.x, pad.y, pad.w, pad.h, 12);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Inner painted corner label
  ctx.fillStyle = stroke;
  ctx.font = '700 12px "Outfit", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, pad.x + 14, pad.y + 18);
  ctx.restore();
}

/**
 * Renders a tall stacked shipping container in sunny top-down 3/4 view:
 *   - Southeast directional sun cast shadow
 *   - Stacked two-tier front vertical wall with corrugated ribs
 *   - Elevated sunlit roof deck shifted upward by `stackHeight`
 *   - Special Supply Crate containers feature roof hazard stencils and south-facing cargo bay doors
 */
function renderContainer34(
  ctx: CanvasRenderingContext2D,
  box: ContainerBlock,
  crate: SupplyCrate | undefined,
  elapsed: number,
  player: Character | undefined
): void {
  const topPal = CONTAINER_PALETTES[box.topColor];
  const botPal = CONTAINER_PALETTES[box.bottomColor];
  const hOffset = box.stackHeight;
  const tierH = hOffset * 0.5;
  const roofY = box.y - hOffset;

  ctx.save();

  // 1. Directional sunlit cast shadow (angled southeast)
  ctx.fillStyle = CONFIG.COLORS.sunShadow;
  ctx.beginPath();
  ctx.moveTo(box.x + box.w, box.y);
  ctx.lineTo(box.x + box.w + 18, box.y + 14);
  ctx.lineTo(box.x + box.w + 18, box.y + box.h + 16);
  ctx.lineTo(box.x + 16, box.y + box.h + 16);
  ctx.lineTo(box.x, box.y + box.h);
  ctx.closePath();
  ctx.fill();

  // 2. Bottom container front face (south-facing vertical facade)
  const frontYBottom = box.y + box.h - tierH;
  ctx.fillStyle = botPal.front;
  ctx.fillRect(box.x, frontYBottom, box.w, tierH);

  // Top container front face (stacked directly above bottom tier)
  const frontYTop = box.y + box.h - hOffset;
  ctx.fillStyle = topPal.front;
  ctx.fillRect(box.x, frontYTop, box.w, tierH);

  // Corrugated vertical steel ribs along both front faces
  ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
  for (let rx = box.x + 8; rx < box.x + box.w - 6; rx += 12) {
    ctx.fillRect(rx, frontYTop + 2, 4, tierH - 3);
    ctx.fillRect(rx, frontYBottom + 2, 4, tierH - 3);
  }

  // Horizontal stack seam line between bottom & top shipping containers
  ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.fillRect(box.x, frontYBottom - 1, box.w, 2.5);

  // Bottom shadow base line
  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.fillRect(box.x, box.y + box.h - 2, box.w, 2);

  // Side accent strips on front face
  ctx.fillStyle = topPal.stripe;
  ctx.globalAlpha = 0.6;
  ctx.fillRect(box.x + 10, frontYTop + 4, Math.min(28, box.w * 0.25), 3);
  ctx.fillStyle = botPal.stripe;
  ctx.fillRect(box.x + 10, frontYBottom + 4, Math.min(28, box.w * 0.25), 3);
  ctx.globalAlpha = 1;

  // Special container recessed cargo bay & hidden Supply Crate on south face
  if (crate) {
    const bayW = 46;
    const bayH = tierH + 4;
    const bayLeft = crate.bayX - bayW * 0.5;
    const bayTop = box.y + box.h - bayH;
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 4.2 + crate.bayX * 0.02);
    const playerNear =
      player && player.status === 'ACTIVE'
        ? Math.hypot(player.x - crate.bayX, player.y - crate.bayY) < 145
        : false;

    // Subtle ground glow mat in front of unopened bay
    if (!crate.opened) {
      ctx.save();
      const matGrad = ctx.createRadialGradient(crate.bayX, crate.bayY + 6, 3, crate.bayX, crate.bayY + 6, playerNear ? 34 : 24);
      matGrad.addColorStop(0, playerNear ? 'rgba(251, 191, 36, 0.42)' : 'rgba(251, 191, 36, 0.22)');
      matGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = matGrad;
      ctx.beginPath();
      ctx.ellipse(crate.bayX, crate.bayY + 6, playerNear ? 34 : 24, playerNear ? 16 : 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Dark recessed interior frame
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(bayLeft, bayTop, bayW, bayH);
    ctx.strokeStyle = crate.opened ? 'rgba(148, 163, 184, 0.55)' : '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bayLeft, bayTop, bayW, bayH);

    if (!crate.opened) {
      // Warm hidden glow peeking from inside the container
      ctx.fillStyle = `rgba(251, 191, 36, ${0.22 + pulse * 0.22})`;
      ctx.fillRect(bayLeft + 2, bayTop + 2, bayW - 4, bayH - 4);

      // Tucked Supply Crate inside the bay
      const cw = 20;
      const ch = 12;
      const cx = crate.bayX - cw * 0.5;
      const cy = box.y + box.h - ch - 2;
      ctx.fillStyle = '#d97706';
      ctx.fillRect(cx, cy, cw, ch);
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(cx, cy, cw, ch);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(cx + cw * 0.5 - 1.5, cy + 1, 3, ch - 2);
      ctx.fillRect(cx + 1, cy + ch * 0.5 - 1, cw - 2, 2);

      // Slightly ajar double steel cargo doors partially hiding the crate
      const doorW = bayW * 0.34;
      ctx.fillStyle = botPal.frontDark;
      ctx.fillRect(bayLeft + 1, bayTop + 1, doorW, bayH - 2);
      ctx.fillRect(bayLeft + bayW - doorW - 1, bayTop + 1, doorW, bayH - 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bayLeft + 1, bayTop + 1, doorW, bayH - 2);
      ctx.strokeRect(bayLeft + bayW - doorW - 1, bayTop + 1, doorW, bayH - 2);
    } else {
      // Opened cargo bay: doors swung outward cleanly + empty dark bay
      const swing = crate.openAnim;
      const doorW = bayW * 0.36 * (0.4 + 0.6 * swing);
      ctx.fillStyle = botPal.frontDark;
      ctx.fillRect(bayLeft - doorW, bayTop + 1, doorW, bayH - 2);
      ctx.fillRect(bayLeft + bayW, bayTop + 1, doorW, bayH - 2);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bayLeft - doorW, bayTop + 1, doorW, bayH - 2);
      ctx.strokeRect(bayLeft + bayW, bayTop + 1, doorW, bayH - 2);

      // Faint opened crate floor outline inside
      ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.fillRect(bayLeft + 8, bayTop + 5, bayW - 16, bayH - 8);
    }
  }

  // 3. Elevated sunlit top roof surface of the upper container
  ctx.fillStyle = topPal.top;
  ctx.fillRect(box.x, roofY, box.w, box.h);

  // Roof corrugation ridges
  ctx.fillStyle = topPal.topRidge;
  if (box.orientation === 'horizontal') {
    for (let rx = box.x + 10; rx < box.x + box.w - 8; rx += 12) {
      ctx.fillRect(rx, roofY + 5, 4.5, box.h - 10);
    }
  } else {
    for (let ry = roofY + 10; ry < roofY + box.h - 8; ry += 12) {
      ctx.fillRect(box.x + 5, ry, box.w - 10, 4.5);
    }
  }

  // Sunlit top-left edge highlight + crisp dark outer frame
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(box.x + 1, roofY + box.h - 1);
  ctx.lineTo(box.x + 1, roofY + 1);
  ctx.lineTo(box.x + box.w - 1, roofY + 1);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.42)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(box.x, roofY, box.w, box.h);
  ctx.strokeRect(box.x, frontYTop, box.w, hOffset);

  // Corner twist-lock castings on container roof
  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  const cSize = 5;
  ctx.fillRect(box.x + 2, roofY + 2, cSize, cSize);
  ctx.fillRect(box.x + box.w - cSize - 2, roofY + 2, cSize, cSize);
  ctx.fillRect(box.x + 2, roofY + box.h - cSize - 2, cSize, cSize);
  ctx.fillRect(box.x + box.w - cSize - 2, roofY + box.h - cSize - 2, cSize, cSize);

  // Special container roof markings (subtle yellow/dark Supply stencil & "?" emblem)
  if (crate) {
    const centerX = box.x + box.w * 0.5;
    const centerY = roofY + box.h * 0.5;
    const alpha = crate.opened ? 0.32 : 0.92;
    ctx.save();
    ctx.globalAlpha = alpha;

    // Yellow hazard trim strip along south roof edge above the cargo door
    ctx.fillStyle = crate.opened ? '#64748b' : '#fbbf24';
    ctx.fillRect(centerX - 24, roofY + box.h - 6, 48, 4);

    // Compact dark emblem plate on roof
    drawRoundedRect(ctx, centerX - 31, centerY - 10, 62, 20, 4);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fill();
    ctx.strokeStyle = crate.opened ? 'rgba(148, 163, 184, 0.5)' : '#fbbf24';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = crate.opened ? '#cbd5e1' : '#fef08a';
    ctx.font = '700 9.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(crate.opened ? 'OPENED' : 'SUPPLY ?', centerX, centerY + 0.5);
    ctx.restore();
  }

  // Subtle painted cargo code on wide horizontal roofs
  if (box.w >= 140 && box.h >= 52) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText(box.code, box.x + box.w - 9, roofY + box.h - 7);
  }

  ctx.restore();
}

/**
 * Renders a tall 3/4-view Beacon Tower with steel lattice body and glowing energy core.
 */
function renderBeaconTower(
  ctx: CanvasRenderingContext2D,
  tower: { x: number; y: number; radius: number; height: number },
  team: Team,
  elapsed: number,
  isSubmitTarget: boolean
): void {
  const isBlue = team === 'blue';
  const primary = isBlue ? CONFIG.COLORS.bluePrimary : CONFIG.COLORS.redPrimary;
  const bright = isBlue ? CONFIG.COLORS.blueBright : CONFIG.COLORS.redBright;
  const deep = isBlue ? CONFIG.COLORS.blueDeep : CONFIG.COLORS.redDeep;
  const pulse = 0.5 + 0.5 * Math.sin(elapsed * (isSubmitTarget ? 6.5 : 3.6) + (isBlue ? 0 : Math.PI));

  ctx.save();
  ctx.translate(tower.x, tower.y);

  // Pulsing golden submission zone ring when an opposing Runner is heading here!
  if (isSubmitTarget) {
    ctx.save();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3.2;
    ctx.globalAlpha = 0.55 + pulse * 0.4;
    ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.ellipse(0, 0, tower.radius + 20 + pulse * 6, (tower.radius + 20 + pulse * 6) * 0.78, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Long sunlit southeast shadow cast by the tall Beacon Tower
  ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
  ctx.beginPath();
  ctx.ellipse(26, 16, 36, 18, 0.38, 0, Math.PI * 2);
  ctx.fill();

  // Heavy concrete & team-painted octagonal base plinth
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI / 4) * i + Math.PI / 8;
    const px = Math.cos(a) * tower.radius;
    const py = Math.sin(a) * (tower.radius * 0.85);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner team ring on base deck
  ctx.strokeStyle = isSubmitTarget ? '#fbbf24' : primary;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, -2, tower.radius * 0.72, tower.radius * 0.58, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Tall 3/4 vertical pylon shaft rising upward
  const topY = -tower.height;
  const shaftGrad = ctx.createLinearGradient(-16, 0, 16, 0);
  shaftGrad.addColorStop(0, '#cbd5e1');
  shaftGrad.addColorStop(0.45, '#64748b');
  shaftGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = shaftGrad;
  ctx.beginPath();
  ctx.moveTo(-17, -4);
  ctx.lineTo(-11, topY + 12);
  ctx.lineTo(11, topY + 12);
  ctx.lineTo(17, -4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Steel cross-bracing & glowing vertical energy conduit stripe on tower shaft
  ctx.strokeStyle = primary;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(0, topY + 16);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-14, -14);
  ctx.lineTo(12, -32);
  ctx.moveTo(14, -14);
  ctx.lineTo(-12, -32);
  ctx.moveTo(-12, -36);
  ctx.lineTo(11, -54);
  ctx.moveTo(12, -36);
  ctx.lineTo(-11, -54);
  ctx.stroke();

  // Crown platform holding the glowing energy core
  ctx.fillStyle = '#1e293b';
  ctx.strokeStyle = primary;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, topY + 12, 16, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Glowing Energy Core halo & orb at top of Beacon Tower
  const coreY = topY - 4;
  ctx.save();
  const haloGrad = ctx.createRadialGradient(0, coreY, 4, 0, coreY, 30 + pulse * 8);
  haloGrad.addColorStop(0, isBlue ? 'rgba(56, 189, 248, 0.85)' : 'rgba(251, 113, 133, 0.85)');
  haloGrad.addColorStop(0.5, isBlue ? 'rgba(37, 99, 235, 0.35)' : 'rgba(220, 38, 38, 0.35)');
  haloGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = haloGrad;
  ctx.beginPath();
  ctx.arc(0, coreY, 30 + pulse * 8, 0, Math.PI * 2);
  ctx.fill();

  // Rotating orbital energy ring around core
  ctx.save();
  ctx.translate(0, coreY);
  ctx.rotate(elapsed * (isBlue ? 1.8 : -1.8));
  ctx.strokeStyle = isSubmitTarget ? '#fde047' : bright;
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Core crystal sphere
  ctx.fillStyle = deep;
  ctx.beginPath();
  ctx.arc(0, coreY, 10.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = bright;
  ctx.beginPath();
  ctx.arc(-1.5, coreY - 1.5, 7.2 + pulse * 0.9, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-3, coreY - 3, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Clean tower title below base
  ctx.font = '700 10px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = isSubmitTarget ? '#b45309' : deep;
  ctx.fillText(
    isSubmitTarget ? 'SUBMIT TARGET' : isBlue ? 'BLUE BEACON' : 'RED BEACON',
    0,
    tower.radius * 0.85 + 6
  );

  ctx.restore();
}

/**
 * Renders a stylized 3/4-view human runner (drop shadow, animated legs, torso,
 * swinging arms, glowing wristband, head with hair/eyes, active Speed/Shield VFX,
 * points tag above head, flashing cooldown effect, and "YOU" marker for the player).
 */
function renderHumanCharacter(
  ctx: CanvasRenderingContext2D,
  char: Character,
  player: Character | undefined,
  world: WorldState
): void {
  const elapsed = world.elapsed;
  const isBlue = char.team === 'blue';
  const onCooldown = char.contactCooldown > 0;
  const outfitMain = isBlue ? '#2563eb' : '#dc2626';
  const outfitDark = isBlue ? '#1e40af' : '#991b1b';
  const outfitTrim = isBlue ? '#93c5fd' : '#fca5a5';
  const bandColor = isBlue ? CONFIG.COLORS.blueBand : CONFIG.COLORS.redBand;

  const speed = Math.hypot(char.vx, char.vy);
  const strideAmp = Math.min(1, speed / 88);
  const swing = Math.sin(char.walkPhase) * strideAmp;
  const bob = Math.abs(Math.cos(char.walkPhase)) * strideAmp * 2.4;

  // Facing direction breakdown for 3/4 human silhouette
  const faceX = Math.cos(char.angle);
  const faceY = Math.sin(char.angle);

  // Flash rhythm during 3-second post-contact cooldown
  const flashWave = onCooldown ? Math.sin(elapsed * 26) : 1;
  const isFlashBright = onCooldown && flashWave > 0;

  ctx.save();
  ctx.translate(char.x, char.y);

  // 0. Motion wind trails behind runner during Sprint (2s) or Speed Boost (5s)
  if ((char.speedBoostTimer > 0 || char.sprintTimer > 0) && speed > 22) {
    ctx.save();
    ctx.rotate(char.angle + Math.PI);
    ctx.strokeStyle =
      char.speedBoostTimer > 0 ? 'rgba(56, 189, 248, 0.88)' : 'rgba(251, 191, 36, 0.9)';
    ctx.lineWidth = char.sprintTimer > 0 ? 2.6 : 2.2;
    ctx.lineCap = 'round';
    for (let i = -1; i <= 1; i++) {
      const len = 16 + ((i === 0 ? 11 : 4) + Math.sin(elapsed * 20 + i) * 4.5);
      ctx.beginPath();
      ctx.moveTo(14, i * 6.5);
      ctx.lineTo(14 + len, i * 6.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 1. Soft sunlit elliptical ground drop shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.beginPath();
  ctx.ellipse(3, 5, 16, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Glowing golden Runner aura & directional guidance chevron when >= 4,000 pts
  if (char.isRunner) {
    const rPulse = 0.5 + 0.5 * Math.sin(elapsed * 6.5);
    ctx.save();
    const aura = ctx.createRadialGradient(0, -10, 6, 0, -10, 38 + rPulse * 8);
    aura.addColorStop(0, 'rgba(253, 224, 71, 0.52)');
    aura.addColorStop(0.55, 'rgba(245, 158, 11, 0.26)');
    aura.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -10, 38 + rPulse * 8, 0, Math.PI * 2);
    ctx.fill();

    // Rotating golden runner ground ring
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.8;
    ctx.setLineDash([8, 5]);
    ctx.beginPath();
    ctx.ellipse(0, 3, 27 + rPulse * 3, 16 + rPulse * 2, 0, 0, Math.PI * 2);
    ctx.stroke();

    // If player is the Runner, point an amber arrow toward the opposite Beacon Tower
    if (char.isPlayer) {
      const targetTower = getOppositeTower(char.team);
      const dirAngle = Math.atan2(targetTower.y - char.y, targetTower.x - char.x);
      ctx.save();
      ctx.rotate(dirAngle);
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(40, 0);
      ctx.lineTo(30, -6);
      ctx.lineTo(30, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  // Player selection ring beneath feet
  if (char.isPlayer) {
    ctx.save();
    ctx.strokeStyle = char.isRunner ? '#f59e0b' : '#0284c7';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(0, 3, 20, 12, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = char.isRunner ? '#fde047' : '#38bdf8';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 3, 24, 14.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Cooldown radial timer ring on the ground
  if (onCooldown) {
    const progress = clamp(char.contactCooldown / CONFIG.CONTACT_COOLDOWN, 0, 1);
    ctx.save();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 2, 23, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
    ctx.stroke();
    ctx.restore();
  }

  // Apply flashing transparency during 3s cooldown
  ctx.save();
  if (onCooldown) {
    ctx.globalAlpha = isFlashBright ? 1.0 : 0.42;
  }

  // 2. Animated Legs & Shoes
  const leftLegY = -2 + swing * 5.5;
  const rightLegY = -2 - swing * 5.5;

  // Left leg
  ctx.fillStyle = '#1e293b';
  drawRoundedRect(ctx, -7, leftLegY - 7, 5.5, 11, 2.5);
  ctx.fill();
  ctx.fillStyle = '#f8fafc'; // Sneaker
  ctx.fillRect(-7.5, leftLegY + 2, 6.5, 3);

  // Right leg
  ctx.fillStyle = '#1e293b';
  drawRoundedRect(ctx, 1.5, rightLegY - 7, 5.5, 11, 2.5);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(1, rightLegY + 2, 6.5, 3);

  // 3. Torso (Blue or Red athletic jacket)
  const torsoY = -20 - bob;
  ctx.fillStyle = isFlashBright ? '#ffffff' : outfitMain;
  ctx.strokeStyle = outfitDark;
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, -10.5, torsoY, 21, 17, 6);
  ctx.fill();
  ctx.stroke();

  // Jacket collar / chest stripe
  ctx.fillStyle = outfitTrim;
  ctx.fillRect(-3.5, torsoY + 2, 7, 13);

  // 4. Swinging Arms + Glowing Wristband
  const leftArmY = torsoY + 3 - swing * 4.5;
  const rightArmY = torsoY + 3 + swing * 4.5;

  // Left arm
  ctx.fillStyle = outfitDark;
  drawRoundedRect(ctx, -15, leftArmY, 5.5, 12, 2.5);
  ctx.fill();
  ctx.fillStyle = char.skinTone;
  ctx.beginPath();
  ctx.arc(-12.2, leftArmY + 12, 2.8, 0, Math.PI * 2);
  ctx.fill();

  // Right arm (wearing the glowing wristband!)
  ctx.fillStyle = outfitDark;
  drawRoundedRect(ctx, 9.5, rightArmY, 5.5, 12, 2.5);
  ctx.fill();
  ctx.fillStyle = char.skinTone;
  ctx.beginPath();
  ctx.arc(12.2, rightArmY + 12, 2.8, 0, Math.PI * 2);
  ctx.fill();

  // Glowing Wristband ("Band") on right wrist
  const bandX = 12.2;
  const bandY = rightArmY + 9.2;
  ctx.save();
  ctx.shadowColor = bandColor;
  ctx.shadowBlur = 12;
  ctx.fillStyle = bandColor;
  drawRoundedRect(ctx, bandX - 4, bandY - 2.3, 8, 4.6, 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(bandX - 2, bandY - 1, 4, 2);
  ctx.restore();

  // 5. Stylized Head, Hair & Directional Eyes
  const headY = torsoY - 8.5;
  ctx.fillStyle = char.skinTone;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(0, headY, 8.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Hair cap
  ctx.fillStyle = char.hairColor;
  ctx.beginPath();
  ctx.arc(0, headY - 1.5, 8.8, Math.PI * 1.05, Math.PI * 1.95);
  ctx.quadraticCurveTo(0, headY - 5, -8.5, headY - 1);
  ctx.closePath();
  ctx.fill();

  // Subtle team headband / visor accent on head
  ctx.strokeStyle = bandColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, headY - 1, 8.2, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();

  // Directional eyes (visible when facing somewhat east/west/south)
  if (faceY > -0.65) {
    const eyeShiftX = faceX * 3.2;
    const eyeShiftY = Math.max(-1, faceY * 2.2);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(eyeShiftX - 2.4, headY + 1 + eyeShiftY, 1.3, 0, Math.PI * 2);
    ctx.arc(eyeShiftX + 2.4, headY + 1 + eyeShiftY, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore(); // End flash alpha

  // 5b. Active Supply Crate Shield dome (blocks one contact)
  if (char.hasShield) {
    const sPulse = 0.5 + 0.5 * Math.sin(elapsed * 5.2);
    ctx.save();
    const shieldGrad = ctx.createRadialGradient(-4, -18, 4, 0, -14, 25);
    shieldGrad.addColorStop(0, 'rgba(204, 251, 241, 0.14)');
    shieldGrad.addColorStop(0.7, 'rgba(20, 184, 166, 0.24)');
    shieldGrad.addColorStop(1, 'rgba(45, 212, 191, 0.55)');
    ctx.fillStyle = shieldGrad;
    ctx.beginPath();
    ctx.arc(0, -14, 24 + sPulse * 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2dd4bf';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  // 6. Points Tag above head (enemy points visible up close, if Runner, or during 5s Reveal)
  let pointsVisible = isBlue || char.isRunner || world.blueRevealTimer > 0;
  let revealedByBonus = !isBlue && world.blueRevealTimer > 0;
  if (!pointsVisible && player && player.status === 'ACTIVE') {
    const distToPlayer = Math.hypot(char.x - player.x, char.y - player.y);
    if (
      distToPlayer <= 135 ||
      (distToPlayer <= CONFIG.ENEMY_SCOUT_RADIUS && hasClearCorridor(player.x, player.y, char.x, char.y))
    ) {
      pointsVisible = true;
    }
  }
  renderPointsTag(ctx, char, player, headY - 21, pointsVisible, revealedByBonus);

  // 7. "YOU" tag clearly marking the player character
  if (char.isPlayer) {
    ctx.save();
    ctx.font = '700 10px "Outfit", sans-serif';
    const w = 34;
    const h = 15;
    drawRoundedRect(ctx, -w * 0.5, 12, w, h, 4);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('YOU', 0, 19.5);
    ctx.restore();
  }

  ctx.restore();
}

function renderPointsTag(
  ctx: CanvasRenderingContext2D,
  char: Character,
  player: Character | undefined,
  tagY: number,
  pointsVisible: boolean,
  revealedByBonus: boolean
): void {
  const isBlue = char.team === 'blue';
  const accent = char.isRunner
    ? '#f59e0b'
    : revealedByBonus
      ? '#a78bfa'
      : isBlue
        ? CONFIG.COLORS.bluePrimary
        : CONFIG.COLORS.redPrimary;
  const text = pointsVisible ? formatPoints(char.points) : '????';

  let cueSymbol = '';
  let cueColor: string = accent;
  if (char.contactCooldown > 0) {
    cueSymbol = `${Math.ceil(char.contactCooldown)}s`;
    cueColor = '#fbbf24';
  } else if (!isBlue && pointsVisible && player && player.status === 'ACTIVE') {
    if (char.isRunner && !player.isRunner) {
      // Enemy Runner is vulnerable to any contact
      cueSymbol = '★';
      cueColor = '#fbbf24';
    } else if (player.isRunner && !char.isRunner) {
      // Player is Runner, so any opponent is a threat
      cueSymbol = '▲';
      cueColor = '#fb7185';
    } else if (player.points > char.points) {
      cueSymbol = '▼';
      cueColor = '#34d399';
    } else if (player.points < char.points) {
      cueSymbol = '▲';
      cueColor = '#fb7185';
    }
  }

  ctx.save();

  // Prominent "RUNNER" crown tag above points plate when character is the Runner
  if (char.isRunner) {
    ctx.font = '700 9px "Outfit", sans-serif';
    const rw = 48;
    const rh = 14;
    drawRoundedRect(ctx, -rw * 0.5, tagY - 25, rw, rh, 4);
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('RUNNER', 0, tagY - 18);
  }

  ctx.font = '700 11.5px "JetBrains Mono", monospace';
  const textW = ctx.measureText(text).width;
  const cueW = cueSymbol ? ctx.measureText(cueSymbol).width + 5 : 0;
  const plateW = Math.max(54, 21 + textW + cueW);
  const plateH = 20;
  const px = -plateW * 0.5;
  const py = tagY - plateH * 0.5;

  // High-contrast crisp tag plate (readable over bright concrete & colorful containers)
  ctx.fillStyle = revealedByBonus ? 'rgba(30, 27, 75, 0.94)' : 'rgba(15, 23, 42, 0.92)';
  ctx.strokeStyle = char.contactCooldown > 0 ? '#fbbf24' : accent;
  ctx.lineWidth = char.isRunner || revealedByBonus ? 2 : 1.5;
  drawRoundedRect(ctx, px, py, plateW, plateH, 5);
  ctx.fill();
  ctx.stroke();

  // Miniature wristband circle glyph
  ctx.strokeStyle = char.isRunner
    ? '#fde047'
    : revealedByBonus
      ? '#c4b5fd'
      : isBlue
        ? CONFIG.COLORS.blueBand
        : CONFIG.COLORS.redBand;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(px + 9.5, tagY, 3.6, 0, Math.PI * 2);
  ctx.stroke();

  // Tabular points count (or masked "????" when unrevealed & far away)
  ctx.fillStyle = char.isRunner ? '#fef08a' : !pointsVisible ? '#94a3b8' : '#f8fafc';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, px + 17, tagY + 0.5);

  if (cueSymbol) {
    ctx.fillStyle = cueColor;
    ctx.font = '700 9.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(cueSymbol, px + plateW - 5, tagY + 0.5);
  }

  ctx.restore();
}

function renderEffects(ctx: CanvasRenderingContext2D, world: WorldState): void {
  for (const sw of world.shockwaves) {
    const alpha = clamp(sw.life / sw.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha * 0.8;
    ctx.strokeStyle = sw.color;
    ctx.lineWidth = sw.lineWidth * alpha;
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  for (const p of world.particles) {
    const alpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.45 + alpha * 0.55), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (const ft of world.floatingTexts) {
    const alpha = clamp(ft.life / ft.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = Math.min(1, alpha * 1.4);
    ctx.font = `700 ${Math.round(13.5 * ft.scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.strokeText(ft.text, ft.x, ft.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
    ctx.restore();
  }
}

/**
 * Renders a crisp tactical harbor minimap in the bottom-right corner with
 * containers, Beacon Towers, all active runners, pulsing Runner marker,
 * and enemy point callouts during Blue Reveal (5s).
 */
function renderMinimap(
  ctx: CanvasRenderingContext2D,
  world: WorldState,
  canvasWidth: number,
  canvasHeight: number
): void {
  const isCompact = canvasWidth < 640;
  const mapW = isCompact ? 136 : 188;
  const mapH = Math.round((mapW * CONFIG.WORLD_H) / CONFIG.WORLD_W);
  const margin = isCompact ? 12 : 18;
  const mx = canvasWidth - mapW - margin;
  const my = canvasHeight - mapH - margin;
  const sx = mapW / CONFIG.WORLD_W;
  const sy = mapH / CONFIG.WORLD_H;
  const revealActive = world.blueRevealTimer > 0;

  ctx.save();
  // Frame backdrop with header bar
  drawRoundedRect(ctx, mx - 6, my - 20, mapW + 12, mapH + 26, 10);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.fill();
  ctx.strokeStyle = revealActive ? '#a78bfa' : 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = revealActive ? 2 : 1.5;
  ctx.stroke();

  // Crisp minimap header caption
  ctx.font = '700 9.5px "Outfit", sans-serif';
  ctx.fillStyle = '#cbd5e1';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('MINIMAP', mx, my - 10);

  if (revealActive) {
    ctx.font = '700 9.5px "JetBrains Mono", monospace';
    ctx.fillStyle = '#c4b5fd';
    ctx.textAlign = 'right';
    ctx.fillText(`REVEAL ${world.blueRevealTimer.toFixed(1)}s`, mx + mapW, my - 10);
  } else {
    const cratesLeft = world.crates.filter((cr) => !cr.opened).length;
    ctx.font = '600 9px "JetBrains Mono", monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.fillText(`CRATES ${cratesLeft}/${world.crates.length}`, mx + mapW, my - 10);
  }

  ctx.save();
  drawRoundedRect(ctx, mx, my, mapW, mapH, 6);
  ctx.clip();

  // Concrete yard + east ocean strip
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(mx, my, CONFIG.PIER_EDGE_X * sx, mapH);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(mx + CONFIG.PIER_EDGE_X * sx, my, mapW - CONFIG.PIER_EDGE_X * sx, mapH);

  // Miniature cargo containers
  for (const box of HARBOR_CONTAINERS) {
    ctx.fillStyle = CONTAINER_PALETTES[box.topColor].topRidge;
    ctx.fillRect(mx + box.x * sx, my + box.y * sy, Math.max(2, box.w * sx), Math.max(2, box.h * sy));
  }

  // Mark already-opened crates subtly (unopened crates remain hidden!)
  for (const crate of world.crates) {
    if (!crate.opened) continue;
    const bx = mx + crate.bayX * sx;
    const by = my + crate.bayY * sy;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.fillRect(bx - 2, by - 1.5, 4, 3);
  }

  const hasBlueRunner = world.characters.some((c) => c.status === 'ACTIVE' && c.isRunner && c.team === 'blue');
  const hasRedRunner = world.characters.some((c) => c.status === 'ACTIVE' && c.isRunner && c.team === 'red');
  const pulse = 0.5 + 0.5 * Math.sin(world.elapsed * 6);

  // Beacon Towers on minimap
  const drawTowerDot = (tower: { x: number; y: number }, color: string, isTarget: boolean) => {
    const tx = mx + tower.x * sx;
    const ty = my + tower.y * sy;
    if (isTarget) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(tx, ty, 6 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.fillRect(tx - 4, ty - 4, 8, 8);
    ctx.strokeRect(tx - 4, ty - 4, 8, 8);
  };
  drawTowerDot(CONFIG.RED_TOWER, '#dc2626', hasBlueRunner);
  drawTowerDot(CONFIG.BLUE_TOWER, '#2563eb', hasRedRunner);

  // Active runners on minimap (draw Runners last with prominent pulsing gold marker)
  const activeChars = world.characters
    .filter((c) => c.status === 'ACTIVE')
    .sort((a, b) => Number(a.isRunner) - Number(b.isRunner));

  for (const c of activeChars) {
    const cx = mx + c.x * sx;
    const cy = my + c.y * sy;

    if (c.isRunner) {
      // Expanding golden radar ping ring + bright diamond marker for the Runner
      const ping = (world.elapsed * 1.4) % 1;
      ctx.save();
      ctx.strokeStyle = '#fde047';
      ctx.globalAlpha = 1 - ping;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 5 + ping * 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#f59e0b';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 6);
      ctx.lineTo(cx + 6, cy);
      ctx.lineTo(cx, cy + 6);
      ctx.lineTo(cx - 6, cy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = c.team === 'blue' ? '#2563eb' : '#dc2626';
      ctx.beginPath();
      ctx.arc(cx, cy, c.isPlayer ? 4 : 3.1, 0, Math.PI * 2);
      ctx.fill();
      if (c.isPlayer) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // During Reveal (5s), show exact enemy points right on the minimap
    if (revealActive && c.team === 'red') {
      const label = `${c.points}`;
      ctx.font = '700 8px "JetBrains Mono", monospace';
      const lw = ctx.measureText(label).width + 4;
      const lx = clamp(cx - lw * 0.5, mx + 2, mx + mapW - lw - 2);
      const ly = clamp(cy - 13, my + 2, my + mapH - 11);
      ctx.fillStyle = 'rgba(30, 27, 75, 0.9)';
      ctx.fillRect(lx, ly, lw, 9.5);
      ctx.fillStyle = '#e9d5ff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, lx + lw * 0.5, ly + 5);
    }
  }

  ctx.restore();
  ctx.restore();
}

function renderFrame(
  ctx: CanvasRenderingContext2D,
  world: WorldState,
  canvasWidth: number,
  canvasHeight: number
): void {
  // Bright sunlit harbor water backdrop beyond the world frame
  ctx.fillStyle = '#0369a1';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  const scale = Math.min(canvasWidth / CONFIG.WORLD_W, canvasHeight / CONFIG.WORLD_H);
  const offsetX = (canvasWidth - CONFIG.WORLD_W * scale) * 0.5;
  const offsetY = (canvasHeight - CONFIG.WORLD_H * scale) * 0.5;

  let shakeX = 0;
  let shakeY = 0;
  if (world.shakeTimer > 0 && world.shakeMagnitude > 0) {
    shakeX = (Math.random() - 0.5) * 2 * world.shakeMagnitude;
    shakeY = (Math.random() - 0.5) * 2 * world.shakeMagnitude;
  }

  ctx.save();
  ctx.translate(offsetX + shakeX * scale, offsetY + shakeY * scale);
  ctx.scale(scale, scale);

  // Clip cleanly to world frame
  ctx.beginPath();
  ctx.rect(0, 0, CONFIG.WORLD_W, CONFIG.WORLD_H);
  ctx.clip();

  // Layer 1: Sunlit concrete deck, pier curb, animated east ocean waves, base pads
  renderHarborGroundAndOcean(ctx, world.elapsed);

  // Layer 2: Depth-sorted (Y-sorted) 3/4 objects: containers, Beacon Towers, and human runners
  const player = world.characters.find((c) => c.isPlayer);
  const hasBlueRunner = world.characters.some((c) => c.status === 'ACTIVE' && c.isRunner && c.team === 'blue');
  const hasRedRunner = world.characters.some((c) => c.status === 'ACTIVE' && c.isRunner && c.team === 'red');
  const crateByContainerId = new Map<string, SupplyCrate>();
  for (const cr of world.crates) {
    crateByContainerId.set(cr.containerId, cr);
  }

  type DrawItem = { sortY: number; draw: () => void };
  const drawList: DrawItem[] = [];

  for (const box of HARBOR_CONTAINERS) {
    const crate = crateByContainerId.get(box.id);
    drawList.push({
      sortY: box.y + box.h,
      draw: () => renderContainer34(ctx, box, crate, world.elapsed, player),
    });
  }

  drawList.push({
    sortY: CONFIG.RED_TOWER.y + 8,
    draw: () => renderBeaconTower(ctx, CONFIG.RED_TOWER, 'red', world.elapsed, hasBlueRunner),
  });
  drawList.push({
    sortY: CONFIG.BLUE_TOWER.y + 8,
    draw: () => renderBeaconTower(ctx, CONFIG.BLUE_TOWER, 'blue', world.elapsed, hasRedRunner),
  });

  for (const char of world.characters) {
    if (char.status !== 'ACTIVE') continue;
    drawList.push({
      sortY: char.y + 4,
      draw: () => renderHumanCharacter(ctx, char, player, world),
    });
  }

  drawList.sort((a, b) => a.sortY - b.sortY);
  for (const item of drawList) {
    item.draw();
  }

  // Layer 3: Particles, shockwaves, and floating transfer text on top
  renderEffects(ctx, world);

  ctx.restore();

  // Layer 4: Screen-space harbor minimap with Runner marker in bottom-right corner
  renderMinimap(ctx, world, canvasWidth, canvasHeight);
}

// ============================================================================
// 6. REACT SHELL, VIRTUAL JOYSTICK & HUD
// ============================================================================

function computeHudSnapshot(world: WorldState): HudSnapshot {
  const player = world.characters.find((c) => c.isPlayer);
  let blueTotal = 0;
  let redTotal = 0;
  let blueAlive = 0;
  let redAlive = 0;
  const runners: RunnerHudInfo[] = [];

  for (const c of world.characters) {
    if (c.team === 'blue') {
      blueTotal += c.points;
      if (c.status === 'ACTIVE') blueAlive += 1;
    } else {
      redTotal += c.points;
      if (c.status === 'ACTIVE') redAlive += 1;
    }
    if (c.status === 'ACTIVE' && c.isRunner) {
      runners.push({
        id: c.id,
        label: c.label,
        team: c.team,
        points: c.points,
        isPlayer: c.isPlayer,
      });
    }
  }

  const cratesRemaining = world.crates.filter((cr) => !cr.opened).length;

  return {
    playerPoints: player ? player.points : 0,
    playerStatus: player ? player.status : 'OUT',
    playerCooldown: player ? player.contactCooldown : 0,
    playerIsRunner: player ? player.isRunner : false,
    playerSpeedTimer: player ? player.speedBoostTimer : 0,
    playerSprintTimer: player ? player.sprintTimer : 0,
    playerSprintCooldown: player ? player.sprintCooldown : 0,
    playerHasShield: player ? player.hasShield : false,
    blueRevealTimer: world.blueRevealTimer,
    cratesRemaining,
    totalCrates: world.crates.length,
    matchTimer: world.matchTimer,
    blueTotal,
    redTotal,
    blueAlive,
    redAlive,
    runners,
    lastEvent: world.lastEvent,
    winnerTeam: world.winnerTeam,
    winReason: world.winReason,
    winDetail: world.winDetail,
  };
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<WorldState>(createInitialWorld());
  const soundRef = useRef<SoundEngine>(new SoundEngine());
  const inputRef = useRef<InputState>({
    up: false,
    down: false,
    left: false,
    right: false,
    joyX: 0,
    joyY: 0,
    sprintRequested: false,
  });

  const [screen, setScreen] = useState<GameScreenState>('TITLE_MENU');
  const screenRef = useRef<GameScreenState>('TITLE_MENU');
  const [muted, setMuted] = useState(false);
  const [showJoystick, setShowJoystick] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(() => computeHudSnapshot(worldRef.current));

  const joystickBaseRef = useRef<HTMLDivElement | null>(null);
  const joystickPointerId = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [joystickActive, setJoystickActive] = useState(false);
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    reducedMotionRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
    if (coarsePointer || window.innerWidth < 840 || 'ontouchstart' in window) {
      setShowJoystick(true);
    }
    const handleFirstTouch = () => setShowJoystick(true);
    window.addEventListener('touchstart', handleFirstTouch, { passive: true, once: true });
    return () => window.removeEventListener('touchstart', handleFirstTouch);
  }, []);

  const startGame = useCallback(() => {
    soundRef.current.unlock();
    setScreen('PLAYING');
  }, []);

  const togglePause = useCallback(() => {
    setScreen((prev) => {
      if (prev === 'PLAYING') return 'PAUSED';
      if (prev === 'PAUSED') return 'PLAYING';
      return prev;
    });
  }, []);

  const triggerSprint = useCallback(() => {
    if (screenRef.current !== 'PLAYING') return;
    soundRef.current.unlock();
    inputRef.current.sprintRequested = true;
  }, []);

  const restartGame = useCallback(() => {
    soundRef.current.unlock();
    worldRef.current = createInitialWorld();
    inputRef.current = {
      up: false,
      down: false,
      left: false,
      right: false,
      joyX: 0,
      joyY: 0,
      sprintRequested: false,
    };
    setKnobOffset({ x: 0, y: 0 });
    setJoystickActive(false);
    setHud(computeHudSnapshot(worldRef.current));
    setScreen('PLAYING');
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundRef.current.muted = next;
      if (!next) soundRef.current.unlock();
      return next;
    });
  }, []);

  // Keyboard controls (WASD, Arrow keys, Shift for Sprint, Escape for pause, Enter/Space to start)
  useEffect(() => {
    const setDirection = (code: string, pressed: boolean): boolean => {
      switch (code) {
        case 'KeyW':
        case 'ArrowUp':
          inputRef.current.up = pressed;
          return true;
        case 'KeyS':
        case 'ArrowDown':
          inputRef.current.down = pressed;
          return true;
        case 'KeyA':
        case 'ArrowLeft':
          inputRef.current.left = pressed;
          return true;
        case 'KeyD':
        case 'ArrowRight':
          inputRef.current.right = pressed;
          return true;
        default:
          return false;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && (screenRef.current === 'PLAYING' || screenRef.current === 'PAUSED')) {
        e.preventDefault();
        togglePause();
        return;
      }
      if ((e.code === 'Enter' || e.code === 'Space') && screenRef.current === 'TITLE_MENU') {
        e.preventDefault();
        startGame();
        return;
      }
      if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && screenRef.current === 'PLAYING' && !e.repeat) {
        e.preventDefault();
        triggerSprint();
        return;
      }
      if (setDirection(e.code, true)) {
        soundRef.current.unlock();
        if (screenRef.current === 'PLAYING') {
          e.preventDefault();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      setDirection(e.code, false);
    };

    const onBlur = () => {
      inputRef.current = {
        up: false,
        down: false,
        left: false,
        right: false,
        joyX: 0,
        joyY: 0,
        sprintRequested: false,
      };
      setKnobOffset({ x: 0, y: 0 });
      setJoystickActive(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [startGame, togglePause, triggerSprint]);

  // Main Delta-Time Canvas Loop + HiDPI Resize Handling
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let logicalW = stage.clientWidth || window.innerWidth;
    let logicalH = stage.clientHeight || window.innerHeight;

    const resizeCanvas = () => {
      logicalW = Math.max(320, stage.clientWidth);
      logicalH = Math.max(240, stage.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(logicalW * dpr);
      canvas.height = Math.floor(logicalH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resizeCanvas();
    const observer = new ResizeObserver(resizeCanvas);
    observer.observe(stage);

    let rafId = 0;
    let lastTime = performance.now();
    let hudSyncAccum = 0;

    const loop = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      const isPlaying = screenRef.current === 'PLAYING';
      updateWorld(worldRef.current, inputRef.current, dt, isPlaying, soundRef.current, reducedMotionRef.current);
      renderFrame(ctx, worldRef.current, logicalW, logicalH);

      if (isPlaying && worldRef.current.winnerTeam) {
        setHud(computeHudSnapshot(worldRef.current));
        setScreen('MATCH_OVER');
      } else {
        hudSyncAccum += dt;
        if (hudSyncAccum >= 0.08) {
          hudSyncAccum = 0;
          setHud(computeHudSnapshot(worldRef.current));
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  // Virtual Joystick Pointer Handlers
  const updateJoystickFromPointer = useCallback((clientX: number, clientY: number) => {
    const base = joystickBaseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const centerX = rect.left + rect.width * 0.5;
    const centerY = rect.top + rect.height * 0.5;
    const maxRadius = rect.width * 0.36;

    const dx = clientX - centerX;
    const dy = clientY - centerY;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, maxRadius);
    const angle = Math.atan2(dy, dx);

    setKnobOffset({ x: Math.cos(angle) * clampedDist, y: Math.sin(angle) * clampedDist });

    const normalized = clampedDist / maxRadius;
    if (normalized < 0.08) {
      inputRef.current.joyX = 0;
      inputRef.current.joyY = 0;
    } else {
      inputRef.current.joyX = Math.cos(angle) * normalized;
      inputRef.current.joyY = Math.sin(angle) * normalized;
    }
  }, []);

  const handleJoystickDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      soundRef.current.unlock();
      joystickPointerId.current = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
      setJoystickActive(true);
      updateJoystickFromPointer(e.clientX, e.clientY);
    },
    [updateJoystickFromPointer]
  );

  const handleJoystickMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (joystickPointerId.current !== e.pointerId) return;
      e.preventDefault();
      updateJoystickFromPointer(e.clientX, e.clientY);
    },
    [updateJoystickFromPointer]
  );

  const handleJoystickRelease = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (joystickPointerId.current !== e.pointerId) return;
    joystickPointerId.current = null;
    inputRef.current.joyX = 0;
    inputRef.current.joyY = 0;
    setKnobOffset({ x: 0, y: 0 });
    setJoystickActive(false);
  }, []);

  return (
    <div className="flex flex-col w-screen h-screen bg-[#0369a1] text-slate-900 overflow-hidden select-none">
      {/* Crisp Daytime Harbor Top HUD Bar */}
      <header className="flex items-center justify-between gap-4 sm:gap-6 px-4 sm:px-6 h-14 shrink-0 border-b border-slate-200 bg-white/95 text-slate-900 shadow-xs">
        {/* Left: Brand Title */}
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Band Wars: Tower Rush
          </h1>
          <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap shrink-0">
            Harbor Arena
          </span>
        </div>

        {/* Center: Live Team Totals, 5:00 Match Timer & Player Points (unboxed tabular figures) */}
        <div className="flex items-center gap-3 sm:gap-5 text-xs sm:text-sm">
          <div className="flex items-center gap-2.5 sm:gap-3 whitespace-nowrap">
            <span className="font-semibold text-blue-600">
              Blue{' '}
              <strong className="font-mono-tabular text-slate-900 ml-0.5">
                {formatPoints(hud.blueTotal)}
              </strong>
              <span className="hidden md:inline text-xs font-normal text-slate-500 ml-1">
                ({hud.blueAlive}/5)
              </span>
            </span>
            <span className="text-slate-300" aria-hidden="true">/</span>
            <span className="font-semibold text-red-600">
              Red{' '}
              <strong className="font-mono-tabular text-slate-900 ml-0.5">
                {formatPoints(hud.redTotal)}
              </strong>
              <span className="hidden md:inline text-xs font-normal text-slate-500 ml-1">
                ({hud.redAlive}/5)
              </span>
            </span>
          </div>

          <span className="h-4 w-px bg-slate-200" aria-hidden="true" />

          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="hidden sm:inline text-slate-500">Time</span>
            <span
              className={`font-mono-tabular font-bold ${
                hud.matchTimer <= 30
                  ? 'text-red-600'
                  : hud.matchTimer <= 60
                    ? 'text-amber-600'
                    : 'text-slate-900'
              }`}
            >
              {formatClock(hud.matchTimer)}
            </span>
          </div>

          <span className="h-4 w-px bg-slate-200 hidden sm:block" aria-hidden="true" />

          <div className="hidden sm:flex items-center gap-2 whitespace-nowrap">
            <span className="text-slate-500">You</span>
            {hud.playerStatus === 'OUT' ? (
              <span className="font-mono-tabular font-bold text-red-600">Out</span>
            ) : (
              <span className={`font-mono-tabular font-bold ${hud.playerIsRunner ? 'text-amber-600' : 'text-blue-700'}`}>
                {formatPoints(hud.playerPoints)}
                {hud.playerIsRunner && <span className="ml-1.5 text-xs font-bold text-amber-600">Runner</span>}
                {hud.playerSprintTimer > 0 ? (
                  <span className="ml-1.5 text-xs font-bold text-amber-600">
                    · Sprint {hud.playerSprintTimer.toFixed(1)}s
                  </span>
                ) : hud.playerSprintCooldown > 0 ? (
                  <span className="ml-1.5 text-xs font-medium text-slate-400">
                    · Sprint {hud.playerSprintCooldown.toFixed(1)}s
                  </span>
                ) : (
                  <span className="hidden lg:inline ml-1.5 text-xs font-medium text-slate-500">
                    · Shift: Sprint
                  </span>
                )}
                {hud.playerHasShield && <span className="ml-1.5 text-xs font-bold text-teal-600">· Shield</span>}
                {hud.playerSpeedTimer > 0 && (
                  <span className="ml-1.5 text-xs font-bold text-sky-600">
                    · Speed {hud.playerSpeedTimer.toFixed(1)}s
                  </span>
                )}
                {hud.blueRevealTimer > 0 && (
                  <span className="ml-1.5 text-xs font-bold text-violet-600">
                    · Reveal {hud.blueRevealTimer.toFixed(1)}s
                  </span>
                )}
                {hud.playerCooldown > 0 && (
                  <span className="ml-1.5 text-xs font-medium text-amber-600">
                    · {Math.max(0.1, hud.playerCooldown).toFixed(1)}s
                  </span>
                )}
              </span>
            )}
          </div>

          <span className="h-4 w-px bg-slate-200 hidden xl:block" aria-hidden="true" />

          <p className="hidden xl:block text-xs text-slate-500 truncate max-w-[230px]">
            {hud.lastEvent}
          </p>
        </div>

        {/* Right: Functional Game Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowJoystick((prev) => !prev)}
            aria-label={showJoystick ? 'Hide touch joystick' : 'Show touch joystick'}
            title={showJoystick ? 'Hide on-screen joystick' : 'Show on-screen joystick'}
            className={`inline-flex items-center justify-center h-10 w-10 rounded-lg border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              showJoystick
                ? 'border-blue-500 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Gamepad2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title={muted ? 'Unmute audio' : 'Mute audio'}
            className="inline-flex items-center justify-center h-10 w-10 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {(screen === 'PLAYING' || screen === 'PAUSED') && (
            <button
              type="button"
              onClick={togglePause}
              aria-label={screen === 'PAUSED' ? 'Resume game' : 'Pause game'}
              title={screen === 'PAUSED' ? 'Resume' : 'Pause'}
              className="inline-flex items-center justify-center h-10 w-10 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              {screen === 'PAUSED' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={restartGame}
            className="inline-flex items-center gap-1.5 h-10 px-3 sm:px-3.5 rounded-lg border border-slate-300 bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Restart</span>
          </button>
        </div>
      </header>

      {/* Main Arena Stage */}
      <main ref={stageRef} className="relative flex-1 w-full overflow-hidden">
        <canvas
          ref={canvasRef}
          className="block w-full h-full"
          aria-label="Band Wars: Tower Rush shipping harbor arena"
        />

        {/* Mobile / Toggleable On-Screen Virtual Joystick */}
        {showJoystick && screen === 'PLAYING' && hud.playerStatus === 'ACTIVE' && (
          <div className="absolute left-5 bottom-5 sm:left-7 sm:bottom-7 z-20 flex flex-col items-center gap-1.5">
            <div
              ref={joystickBaseRef}
              onPointerDown={handleJoystickDown}
              onPointerMove={handleJoystickMove}
              onPointerUp={handleJoystickRelease}
              onPointerCancel={handleJoystickRelease}
              role="slider"
              aria-label="Movement joystick"
              aria-valuenow={Math.round(Math.hypot(inputRef.current.joyX, inputRef.current.joyY) * 100)}
              tabIndex={0}
              className={`relative w-32 h-32 rounded-full border-2 transition-opacity touch-none ${
                joystickActive
                  ? 'border-blue-500 bg-slate-900/65 shadow-lg'
                  : 'border-slate-700/70 bg-slate-900/45'
              }`}
            >
              <span className="absolute top-2.5 left-1/2 -translate-x-1/2 w-1 h-2 rounded-full bg-white/60" />
              <span className="absolute bottom-2.5 left-1/2 -translate-x-1/2 w-1 h-2 rounded-full bg-white/60" />
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 w-2 h-1 rounded-full bg-white/60" />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 w-2 h-1 rounded-full bg-white/60" />

              <div
                style={{
                  transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
                }}
                className={`absolute top-1/2 left-1/2 -mt-6 -ml-6 w-12 h-12 rounded-full border-2 pointer-events-none transition-colors ${
                  joystickActive
                    ? 'border-white bg-blue-500/90 shadow-md'
                    : 'border-sky-200 bg-blue-600/75'
                }`}
              />
            </div>
            <span className="text-[11px] font-semibold text-white drop-shadow-xs">Move</span>
          </div>
        )}

        {/* Mobile / Toggleable On-Screen Sprint Button (positioned cleanly above minimap) */}
        {showJoystick && screen === 'PLAYING' && hud.playerStatus === 'ACTIVE' && (
          <div className="absolute right-4 bottom-[142px] sm:right-6 sm:bottom-[178px] z-20 flex flex-col items-center gap-1">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                triggerSprint();
              }}
              disabled={hud.playerSprintTimer > 0 || hud.playerSprintCooldown > 0}
              aria-label={
                hud.playerSprintTimer > 0
                  ? `Sprinting ${hud.playerSprintTimer.toFixed(1)} seconds left`
                  : hud.playerSprintCooldown > 0
                    ? `Sprint recharging ${hud.playerSprintCooldown.toFixed(1)} seconds`
                    : 'Sprint'
              }
              className={`relative flex flex-col items-center justify-center w-16 h-16 rounded-full border-2 font-bold shadow-lg transition-transform touch-none active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                hud.playerSprintTimer > 0
                  ? 'border-amber-300 bg-amber-500 text-slate-950 cursor-default'
                  : hud.playerSprintCooldown > 0
                    ? 'border-slate-500/80 bg-slate-900/75 text-slate-300 cursor-not-allowed'
                    : 'border-amber-400 bg-slate-900/85 text-amber-300 hover:bg-slate-800 cursor-pointer'
              }`}
            >
              <Zap className="w-5 h-5" />
              <span className="text-[11px] leading-tight font-mono-tabular mt-0.5">
                {hud.playerSprintTimer > 0
                  ? `${hud.playerSprintTimer.toFixed(1)}s`
                  : hud.playerSprintCooldown > 0
                    ? `${Math.ceil(hud.playerSprintCooldown)}s`
                    : 'Sprint'}
              </span>
            </button>
          </div>
        )}

        {/* Runner Alert Banner (shown whenever any character holds 4,000+ points) */}
        {screen === 'PLAYING' && hud.runners.length > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 px-4 py-2 rounded-lg border border-amber-400 bg-slate-900/95 text-white shadow-xl max-w-[92vw]"
          >
            <span className="text-xs font-bold tracking-wide text-amber-400 whitespace-nowrap shrink-0">
              RUNNER ALERT
            </span>
            <span className="h-3.5 w-px bg-slate-700 shrink-0" aria-hidden="true" />
            <span className="text-xs sm:text-sm font-medium text-slate-100 truncate">
              {hud.runners[0].isPlayer
                ? `You are the Runner (${formatPoints(hud.runners[0].points)} pts) — reach the North Red Beacon to win!`
                : hud.runners[0].team === 'blue'
                  ? `${hud.runners[0].label} is the Runner (${formatPoints(hud.runners[0].points)} pts) — escort to North Red Beacon!`
                  : `${hud.runners[0].label} is the Runner (${formatPoints(hud.runners[0].points)} pts) — stop them before South Blue Beacon!`}
            </span>
          </div>
        )}

        {/* Active Reveal Scanner Banner (when Blue Reveal 5s is active and no Runner Alert) */}
        {screen === 'PLAYING' && hud.runners.length === 0 && hud.blueRevealTimer > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 px-4 py-2 rounded-lg border border-violet-400 bg-slate-900/95 text-white shadow-lg max-w-[92vw]"
          >
            <span className="text-xs font-bold tracking-wide text-violet-300 whitespace-nowrap shrink-0">
              REVEAL ACTIVE
            </span>
            <span className="h-3.5 w-px bg-slate-700 shrink-0" aria-hidden="true" />
            <span className="text-xs sm:text-sm font-medium text-slate-100 whitespace-nowrap font-mono-tabular">
              All enemy points visible · {hud.blueRevealTimer.toFixed(1)}s
            </span>
          </div>
        )}

        {/* Quiet Mobile Event Banner (hidden while Runner Alert or Reveal is active) */}
        {screen === 'PLAYING' && hud.runners.length === 0 && hud.blueRevealTimer <= 0 && (
          <div className="xl:hidden pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-10 px-3 py-1.5 rounded-md bg-slate-900/85 text-xs text-slate-100 whitespace-nowrap max-w-[90vw] truncate shadow-sm">
            {hud.lastEvent}
          </div>
        )}

        {/* Start Screen Overlay with Simple Instructions */}
        {screen === 'TITLE_MENU' && (
          <div className="absolute inset-0 z-30 flex items-center justify-center p-6 bg-slate-900/45 backdrop-blur-xs">
            <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white/98 p-7 shadow-2xl text-slate-900">
              <p className="text-xs font-semibold text-blue-600 mb-1.5">
                Daytime Shipping Harbor · 5v5 · 5:00 Match
              </p>
              <h2 className="text-3xl font-bold tracking-tight text-slate-900 mb-2 text-balance">
                Band Wars: Tower Rush
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed mb-5">
                Outscore Red Team across the cargo container maze or reach 4,000 points and submit your bracelet at the North Red Beacon Tower.
              </p>

              <div className="space-y-2.5 border-t border-b border-slate-200 py-4 mb-6 text-sm">
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 shrink-0">Move &amp; Sprint</span>
                  <span className="text-slate-900 font-medium text-right">WASD / Arrows + Shift (1.4x for 2s, 6s CD) or touch controls</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 shrink-0">Contact</span>
                  <span className="text-slate-900 font-medium text-right">Higher band takes 500 pts · 3s cooldown · 0 pts = out</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 shrink-0">Supply Crates</span>
                  <span className="text-slate-900 font-medium text-right">6 hidden in special containers (+500 pts, Speed 5s, Shield, Reveal 5s)</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 shrink-0">Runner (4,000+)</span>
                  <span className="text-slate-900 font-medium text-right">Slower &amp; vulnerable — touch enemy Beacon to win</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500 shrink-0">Timer &amp; Map</span>
                  <span className="text-slate-900 font-medium text-right">5:00 match — highest team total wins · track Runners on minimap</span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4">
                <span className="text-xs text-slate-500">
                  Press Enter or Space to start
                </span>
                <button
                  type="button"
                  onClick={startGame}
                  className="px-6 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 active:scale-[0.99] transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  Start Game
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Pause Overlay */}
        {screen === 'PAUSED' && (
          <div className="absolute inset-0 z-30 flex items-center justify-center p-6 bg-slate-900/45 backdrop-blur-xs">
            <div className="w-full max-w-xs rounded-xl border border-slate-200 bg-white p-6 text-center shadow-2xl">
              <h2 className="text-xl font-bold text-slate-900 mb-1">Paused</h2>
              <p className="text-xs text-slate-500 font-mono-tabular mb-6">
                {formatClock(hud.matchTimer)} · Blue {formatPoints(hud.blueTotal)} / Red {formatPoints(hud.redTotal)}
              </p>
              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={togglePause}
                  className="w-full py-2.5 px-4 rounded-lg bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 transition-colors cursor-pointer"
                >
                  Resume
                </button>
                <button
                  type="button"
                  onClick={restartGame}
                  className="w-full py-2.5 px-4 rounded-lg border border-slate-300 bg-slate-50 text-slate-900 text-sm font-semibold hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Restart Match
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Win / Lose Screen */}
        {screen === 'MATCH_OVER' && (
          <div className="absolute inset-0 z-30 flex items-center justify-center p-6 bg-slate-900/55 backdrop-blur-xs">
            <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-7 text-center shadow-2xl">
              <p
                className={`text-xs font-bold mb-1.5 ${
                  hud.winnerTeam === 'blue'
                    ? 'text-blue-600'
                    : hud.winnerTeam === 'red'
                      ? 'text-red-600'
                      : 'text-amber-600'
                }`}
              >
                {hud.winReason === 'TOWER_SUBMIT'
                  ? 'Beacon Tower Submission'
                  : hud.winReason === 'KNOCKOUT'
                    ? 'Team Knockout'
                    : '5:00 Match Timer Expired'}
              </p>
              <h2 className="text-3xl font-bold tracking-tight text-slate-900 mb-2">
                {hud.winnerTeam === 'blue'
                  ? 'You Win!'
                  : hud.winnerTeam === 'red'
                    ? 'You Lose'
                    : 'Match Draw'}
              </h2>
              <p className="text-sm text-slate-600 mb-6">{hud.winDetail}</p>

              <div className="grid grid-cols-2 gap-4 py-4 mb-6 border-t border-b border-slate-200 text-left">
                <div>
                  <p className="text-xs font-semibold text-blue-600 mb-0.5">Blue Team</p>
                  <p className="text-xl font-bold font-mono-tabular text-slate-900">
                    {formatPoints(hud.blueTotal)}
                  </p>
                  <p className="text-xs text-slate-500">{hud.blueAlive}/5 active</p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-semibold text-red-600 mb-0.5">Red Team</p>
                  <p className="text-xl font-bold font-mono-tabular text-slate-900">
                    {formatPoints(hud.redTotal)}
                  </p>
                  <p className="text-xs text-slate-500">{hud.redAlive}/5 active</p>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-500 mb-6">
                <span>Your Final Band: <strong className="font-mono-tabular text-slate-900">{formatPoints(hud.playerPoints)}</strong></span>
                <span>Time Left: <strong className="font-mono-tabular text-slate-900">{formatClock(hud.matchTimer)}</strong></span>
              </div>

              <button
                type="button"
                onClick={restartGame}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                Play Again
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
