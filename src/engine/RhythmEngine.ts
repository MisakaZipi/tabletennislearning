// 使用 WebAudio AudioContext.currentTime 调度，精度 < 1ms
// 禁止使用 setInterval

export type RhythmPattern = number[]  // 每个元素是该拍相对于基础 interval 的倍率

export interface HitEvent {
  scheduledTime: number   // AudioContext 绝对时间
  index: number
}

export class RhythmEngine {
  private ctx: AudioContext
  private bpm: number
  private pattern: RhythmPattern
  private currentIndex: number = 0
  private nextHitTime: number = 0
  private running: boolean = false
  private scheduleAheadTime = 0.1 // 提前 100ms 调度
  private lookahead: number | null = null
  private isBallInPlay: boolean = false

  private onHit?: (event: HitEvent) => void

  constructor(ctx: AudioContext, bpm = 60, pattern: RhythmPattern = [1]) {
    this.ctx = ctx
    this.bpm = bpm
    this.pattern = pattern
  }

  setBPM(bpm: number) {
    this.bpm = Math.max(30, Math.min(180, bpm))
  }

  setPattern(pattern: RhythmPattern) {
    this.pattern = pattern
    this.currentIndex = 0
  }

  setOnHit(cb: (event: HitEvent) => void) {
    this.onHit = cb
  }

  start() {
    if (this.running) return
    this.running = true
    this.currentIndex = 0
    this.isBallInPlay = false
    this.nextHitTime = this.ctx.currentTime + 0.3 // 300ms 后开始
    this.schedule()
  }

  stop() {
    this.running = false
    this.isBallInPlay = false
    if (this.lookahead !== null) {
      clearTimeout(this.lookahead)
      this.lookahead = null
    }
  }

  public ballDidDie() {
    this.isBallInPlay = false
  }

  private schedule() {
    if (!this.running) return

    while (this.nextHitTime < this.ctx.currentTime + this.scheduleAheadTime) {
      if (!this.isBallInPlay) {
        const event: HitEvent = {
          scheduledTime: this.nextHitTime,
          index: this.currentIndex,
        }
        this.onHit?.(event)
        this.isBallInPlay = true
      }

      const interval = (60 / this.bpm) * this.pattern[this.currentIndex % this.pattern.length]
      this.nextHitTime += interval
      this.currentIndex++
    }

    // 每 25ms 重新检查一次
    this.lookahead = window.setTimeout(() => this.schedule(), 25)
  }

  get currentBPM() {
    return this.bpm
  }
}
