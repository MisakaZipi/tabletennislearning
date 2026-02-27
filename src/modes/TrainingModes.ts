import type { BallConfig, SpinType } from '../engine/BallEngine'

export type ModeName = 'single' | 'three_point' | 'speed_ramp' | 'sudden_switch'

// 落点区域定义（X 轴）
const ZONES = {
  forehand: 0.38,    // 正手位
  center: 0,         // 中路
  backhand: -0.38,   // 反手位
}

const TABLE_WIDTH = 1.7
const TABLE_DEPTH = 2.5
const HALF_WIDTH = TABLE_WIDTH / 2
const HALF_DEPTH = TABLE_DEPTH / 2

// 对侧台面落点 Z（弹起位置）
const TARGET_Z = -0.78

function pickSpin(forced?: SpinType): SpinType {
  if (forced) return forced
  const spins: SpinType[] = ['topspin', 'topspin', 'flat', 'flat', 'backspin', 'sidespin_left', 'sidespin_right']
  return spins[Math.floor(Math.random() * spins.length)]
}

function pickNearLanding() {
  const r = Math.random()
  let z
  if (r < 0.35) {
    // 短球
    z = 0.25 + Math.random() * 0.25
  } else if (r < 0.7) {
    // 中台
    z = 0.55 + Math.random() * 0.3
  } else {
    // 长台
    z = 0.9 + Math.random() * 0.28
  }
  return { z: Math.min(HALF_DEPTH - 0.08, z) }
}

function clampX(x: number) {
  return Math.max(-HALF_WIDTH + 0.08, Math.min(HALF_WIDTH - 0.08, x))
}

// ─────────────────────────────────────────────
// 模式一：单点固定（热身）
// ─────────────────────────────────────────────
export class SinglePointMode {
  private zone: 'forehand' | 'center' | 'backhand' = 'center'

  setZone(z: 'forehand' | 'center' | 'backhand') {
    this.zone = z
  }

  next(_index: number): BallConfig {
    const near = pickNearLanding()
    return {
      targetX: clampX(ZONES[this.zone]),
      targetZ: TARGET_Z,
      nearX: clampX(ZONES[this.zone] + (Math.random() - 0.5) * 0.18),
      nearZ: near.z,
      spin: pickSpin('topspin'),
      speed: 1.0,
    }
  }
}

// ─────────────────────────────────────────────
// 模式二：三点移动
// ─────────────────────────────────────────────
export class ThreePointMode {
  private lastX: number | null = null
  private ratio = { forehand: 1, center: 1, backhand: 1 }  // 比例权重

  setRatio(f: number, c: number, b: number) {
    this.ratio = { forehand: f, center: c, backhand: b }
  }

  next(_index: number): BallConfig {
    const x = this.pickX()
    const near = pickNearLanding()
    return {
      targetX: clampX(x),
      targetZ: TARGET_Z + (Math.random() - 0.5) * 0.2,
      nearX: clampX(x + (Math.random() - 0.5) * 0.24),
      nearZ: near.z,
      spin: pickSpin(),
      speed: 1.0,
    }
  }

  private pickX(): number {
    // 不允许连续两次同侧
    const options: Array<keyof typeof ZONES> = []
    const pool: Array<keyof typeof ZONES> = []

    const zoneKeys = ['forehand', 'center', 'backhand'] as const
    zoneKeys.forEach(k => {
      for (let i = 0; i < this.ratio[k]; i++) pool.push(k)
    })

    for (const zone of pool) {
      const x = ZONES[zone]
      // 若上一次同侧，排除该侧
      if (this.lastX !== null && this.lastX === x) continue
      options.push(zone)
    }

    const chosen = options.length > 0 ? options[Math.floor(Math.random() * options.length)] : pool[0]
    const x = ZONES[chosen]
    this.lastX = x
    return x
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

    const zones = [ZONES.forehand, ZONES.center, ZONES.backhand]
    const near = pickNearLanding()
    return {
      targetX: clampX(zones[Math.floor(Math.random() * zones.length)]),
      targetZ: TARGET_Z + (Math.random() - 0.5) * 0.15,
      nearX: clampX((Math.random() - 0.5) * 0.35),
      nearZ: near.z,
      spin: pickSpin(),
      speed: this.currentBPM / this.baseBPM,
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
  private lastX = [ZONES.forehand, ZONES.center, ZONES.backhand][Math.floor(Math.random() * 3)]
  private switchThreshold = 3  // 连续 N 次后变线

  next(_index: number): BallConfig {
    let x: number

    if (this.sameCount >= this.switchThreshold) {
      // 强制换侧
      const others = Object.values(ZONES).filter(v => v !== this.lastX)
      x = others[Math.floor(Math.random() * others.length)]
      this.sameCount = 0
    } else {
      // 有 70% 概率继续同侧，30% 随机
      if (Math.random() < 0.7) {
        x = this.lastX
        this.sameCount++
      } else {
        const all = Object.values(ZONES)
        x = all[Math.floor(Math.random() * all.length)]
        if (x === this.lastX) {
          this.sameCount++
        } else {
          this.sameCount = 0
        }
      }
    }

    this.lastX = x
    const near = pickNearLanding()
    return {
      targetX: clampX(x),
      targetZ: TARGET_Z + (Math.random() - 0.5) * 0.18,
      nearX: clampX(x + (Math.random() - 0.5) * 0.24),
      nearZ: near.z,
      spin: pickSpin(),
      speed: 1.05,
    }
  }
}
