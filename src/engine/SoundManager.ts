export class SoundManager {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null

  init() {
    if (this.ctx) return
    this.ctx = new AudioContext()
    this.masterGain = this.ctx.createGain()
    this.masterGain.gain.value = 0.7
    this.masterGain.connect(this.ctx.destination)
  }

  getContext() {
    return this.ctx
  }

  resume() {
    this.ctx?.resume()
  }

  // 击球声（对侧发球）- 清脆
  playHit(x = 0, z = -1.0) {
    if (!this.ctx || !this.masterGain) return
    const t = this.ctx.currentTime

    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    const panner = this.ctx.createPanner()

    panner.setPosition(x, 0.9, z)
    panner.refDistance = 1
    panner.maxDistance = 20

    osc.type = 'sine'
    osc.frequency.setValueAtTime(1200, t)
    osc.frequency.exponentialRampToValueAtTime(600, t + 0.06)

    gain.gain.setValueAtTime(0.4, t)
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08)

    osc.connect(gain)
    gain.connect(panner)
    panner.connect(this.masterGain)

    osc.start(t)
    osc.stop(t + 0.1)

    // 加一点噪声模拟球拍声
    this.playNoise(t, 0.06, 0.15, x, z)
  }

  // 弹台声
  playBounce(x = 0, z = 0) {
    if (!this.ctx || !this.masterGain) return
    const t = this.ctx.currentTime

    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    const panner = this.ctx.createPanner()

    panner.setPosition(x, TABLE_Y, z)
    panner.refDistance = 1

    osc.type = 'sine'
    osc.frequency.setValueAtTime(420, t)
    osc.frequency.exponentialRampToValueAtTime(140, t + 0.04)

    gain.gain.setValueAtTime(0.25, t)
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05)

    osc.connect(gain)
    gain.connect(panner)
    panner.connect(this.masterGain)

    osc.start(t)
    osc.stop(t + 0.08)

    // 轻微桌面噪声
    this.playNoise(t, 0.03, 0.18, x, z)
  }

  private playNoise(startTime: number, duration: number, volume: number, x: number, z: number) {
    if (!this.ctx || !this.masterGain) return
    const bufferSize = Math.floor(this.ctx.sampleRate * duration)
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize)
    }

    const source = this.ctx.createBufferSource()
    source.buffer = buffer

    const gain = this.ctx.createGain()
    gain.gain.value = volume * 0.3

    const panner = this.ctx.createPanner()
    panner.setPosition(x, 0.9, z)

    source.connect(gain)
    gain.connect(panner)
    panner.connect(this.masterGain)
    source.start(startTime)
  }

  setVolume(v: number) {
    if (this.masterGain) this.masterGain.gain.value = v
  }

  async dispose() {
    if (this.ctx) {
      await this.ctx.close()
      this.ctx = null
      this.masterGain = null
    }
  }
}

const TABLE_Y = 0.76
