import type { BallConfig, SpinType } from '../engine/BallEngine'

export type ModeName = 'single' | 'three_point' | 'speed_ramp' | 'sudden_switch'

// 落点区域定义（X 轴）
const ZONES = {
  forehand: 0.38,    // 正手位
  center: 0,         // 中路
  backhand: -0.38,   // 反手位
}
type ZoneName = keyof typeof ZONES

const TABLE_WIDTH = 1.7
const TABLE_DEPTH = 2.5
const HALF_WIDTH = TABLE_WIDTH / 2
const HALF_DEPTH = TABLE_DEPTH / 2

// 球路类型：定义常见的乒乓球线路
const ROUTES: { from: ZoneName; to: ZoneName }[] = [
  // 直线球
  { from: 'forehand', to: 'forehand' },
  { from: 'center', to: 'center' },
  { from: 'backhand', to: 'backhand' },
  // 斜线球（大角度）
  { from: 'forehand', to: 'backhand' },
  { from: 'backhand', to: 'forehand' },
  // 半斜线
  { from: 'forehand', to: 'center' },
  { from: 'center', to: 'forehand' },
  { from: 'backhand', to: 'center' },
  { from: 'center', to: 'backhand' },
]

function pickSpin(forced?: SpinType): SpinType {
  if (forced) return forced
  const spins: SpinType[] = ['topspin', 'topspin', 'flat', 'flat', 'backspin', 'sidespin_left', 'sidespin_right']
  return spins[Math.floor(Math.random() * spins.length)]
}

// 生成落在我方半台的 Z 坐标（确保在台内）
function pickNearZ(): number {
  const r = Math.random()
  let z: number
  if (r < 0.30) {
    // 短球（近网）
    z = 0.15 + Math.random() * 0.25
  } else if (r < 0.65) {
    // 中台
    z = 0.45 + Math.random() * 0.30
  } else {
    // 长台（近端线）
    z = 0.80 + Math.random() * 0.30
  }
  return Math.min(HALF_DEPTH - 0.10, Math.max(0.10, z))
}

function clampX(x: number) {
  return Math.max(-HALF_WIDTH + 0.08, Math.min(HALF_WIDTH - 0.08, x))
}

// 给坐标加一点随机抖动，模拟自然变化
function jitter(base: number, range: number): number {
  return base + (Math.random() - 0.5) * range
}

// 从球路列表中随机选一条（可排除上一条，避免重复）
function pickRoute(exclude?: { from: ZoneName; to: ZoneName }): { from: ZoneName; to: ZoneName } {
  const options = exclude
    ? ROUTES.filter(r => r.from !== exclude.from || r.to !== exclude.to)
    : ROUTES
  return options[Math.floor(Math.random() * options.length)]
}

// ─── 生成一个确保合理的 BallConfig ─────────────
function makeBallConfig(
  fromX: number,
  toX: number,
  spin: SpinType,
  speed: number,
): BallConfig {
  const nearZ = pickNearZ()
  // targetZ: 对侧台面位置（z < 0），用于确定起点
  const targetZ = -(0.5 + Math.random() * 0.5)
  return {
    targetX: clampX(fromX),
    targetZ,
    nearX: clampX(toX),
    nearZ,
    spin,
    speed,
  }
}

// ─────────────────────────────────────────────
// 模式一：单点固定（热身）
// ─────────────────────────────────────────────
export class SinglePointMode {
  private zone: ZoneName = 'center'

  setZone(z: ZoneName) {
    this.zone = z
  }

  next(_index: number): BallConfig {
    // 固定落到指定区域，起点有随机变化（直线和小角度斜线）
    const toX = jitter(ZONES[this.zone], 0.12)
    // 起点在对面随机偏一点，产生微小斜线
    const fromX = jitter(ZONES[this.zone], 0.25)
    return makeBallConfig(fromX, toX, pickSpin('topspin'), 1.0)
  }
}

// ─────────────────────────────────────────────
// 模式二：三点移动（含丰富斜线）
// ─────────────────────────────────────────────
export class ThreePointMode {
  private lastRoute: { from: ZoneName; to: ZoneName } | null = null
  private ratio = { forehand: 1, center: 1, backhand: 1 }

  setRatio(f: number, c: number, b: number) {
    this.ratio = { forehand: f, center: c, backhand: b }
  }

  next(_index: number): BallConfig {
    // 按权重选落点区域
    const toZone = this.pickWeightedZone()
    // 起点区域随机（产生斜线和直线的变化）
    const fromZones: ZoneName[] = ['forehand', 'center', 'backhand']
    const fromZone = fromZones[Math.floor(Math.random() * fromZones.length)]

    const route = { from: fromZone, to: toZone }
    this.lastRoute = route

    const fromX = jitter(ZONES[fromZone], 0.15)
    const toX = jitter(ZONES[toZone], 0.15)
    return makeBallConfig(fromX, toX, pickSpin(), 1.0)
  }

  private pickWeightedZone(): ZoneName {
    const pool: ZoneName[] = []
    const zoneKeys: ZoneName[] = ['forehand', 'center', 'backhand']
    zoneKeys.forEach(k => {
      for (let i = 0; i < this.ratio[k]; i++) pool.push(k)
    })

    // 避免连续两次同一落点
    let chosen: ZoneName
    if (this.lastRoute) {
      const filtered = pool.filter(z => z !== this.lastRoute!.to)
      if (filtered.length > 0) {
        chosen = filtered[Math.floor(Math.random() * filtered.length)]
      } else {
        chosen = pool[Math.floor(Math.random() * pool.length)]
      }
    } else {
      chosen = pool[Math.floor(Math.random() * pool.length)]
    }
    return chosen
  }
}

// ─────────────────────────────────────────────
// 模式三：节奏递增（速度挑战）
// ─────────────────────────────────────────────
export class SpeedRampMode {
  private baseBPM: number
  private currentBPM: number
  private maxBPM: number
  private step: number
  private stepEvery: number

  constructor(baseBPM = 60, maxBPM = 120, step = 5, stepEvery = 10) {
    this.baseBPM = baseBPM
    this.currentBPM = baseBPM
    this.maxBPM = maxBPM
    this.step = step
    this.stepEvery = stepEvery
  }

  reset() {
    this.currentBPM = this.baseBPM
  }

  next(index: number): BallConfig & { newBPM?: number } {
    if (index > 0 && index % this.stepEvery === 0) {
      this.currentBPM = Math.min(this.maxBPM, this.currentBPM + this.step)
    }

    const route = pickRoute()
    const fromX = jitter(ZONES[route.from], 0.12)
    const toX = jitter(ZONES[route.to], 0.12)
    const speed = Math.min(1.5, this.currentBPM / this.baseBPM)

    return {
      ...makeBallConfig(fromX, toX, pickSpin(), speed),
      newBPM: this.currentBPM,
    }
  }

  get bpm() { return this.currentBPM }
}

// ─────────────────────────────────────────────
// 模式四：突发变线
// ─────────────────────────────────────────────
export class SuddenSwitchMode {
  private sameCount = 0
  private lastTo: ZoneName = 'center'
  private switchThreshold = 3

  next(_index: number): BallConfig {
    let toZone: ZoneName

    if (this.sameCount >= this.switchThreshold) {
      // 强制换侧：选一个不同的区域
      const others: ZoneName[] = (['forehand', 'center', 'backhand'] as ZoneName[]).filter(z => z !== this.lastTo)
      toZone = others[Math.floor(Math.random() * others.length)]
      this.sameCount = 0
    } else {
      if (Math.random() < 0.7) {
        toZone = this.lastTo
        this.sameCount++
      } else {
        const all: ZoneName[] = ['forehand', 'center', 'backhand']
        toZone = all[Math.floor(Math.random() * all.length)]
        if (toZone === this.lastTo) {
          this.sameCount++
        } else {
          this.sameCount = 0
        }
      }
    }

    this.lastTo = toZone

    // 起点随机，产生斜线变化
    const fromZones: ZoneName[] = ['forehand', 'center', 'backhand']
    const fromZone = fromZones[Math.floor(Math.random() * fromZones.length)]
    const fromX = jitter(ZONES[fromZone], 0.15)
    const toX = jitter(ZONES[toZone], 0.15)

    return makeBallConfig(fromX, toX, pickSpin(), 1.05)
  }
}
