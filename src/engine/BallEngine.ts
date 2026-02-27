import * as THREE from 'three'

export type SpinType = 'topspin' | 'backspin' | 'sidespin_left' | 'sidespin_right' | 'flat'

export interface BallConfig {
  targetX: number       // 落点 X (-0.6 ~ 0.6)
  targetZ: number       // 落点 Z (-1.2 ~ -0.5，对侧台面)
  nearX?: number        // 近端落点 X (0.0 ~ 0.6)
  nearZ?: number        // 近端落点 Z (0.1 ~ 0.75)
  model?: 'serve' | 'return'
  arcHeight?: number    // 对侧弧高（m）
  nearArcHeight?: number // 近端弧高（m）
  startZ?: number       // 起球 Z（对侧桌外）
  spin: SpinType
  speed: number         // 0.5 ~ 1.5 速度倍率
}

interface BallState {
  mesh: THREE.Mesh
  trail: THREE.Mesh[]
  shadow: THREE.Mesh
  velocity: THREE.Vector3
  spin: SpinType
  phase: 'toFar' | 'toNear' | 'afterNear'
  nearX: number
  nearZ: number
  nearArcHeight: number
  nearBounceCount: number
  nearMaxBounces: number
  speed: number
  lastBounceSpeed: number
  dead: boolean
  age: number
}

const TABLE_Y = 0.76
const BALL_RADIUS = 0.02
const GRAVITY = 9.8
const TABLE_WIDTH = 1.7
const TABLE_DEPTH = 2.5
const HALF_WIDTH = TABLE_WIDTH / 2
const NEAR_Z_MAX = TABLE_DEPTH / 2 - 0.05

export class BallEngine {
  private scene: THREE.Scene
  private balls: BallState[] = []
  private ballGeometry: THREE.SphereGeometry
  private ballMaterial: THREE.MeshStandardMaterial
  private trailMaterial: THREE.MeshStandardMaterial
  private onBounce?: (x: number, z: number) => void

  constructor(scene: THREE.Scene) {
    this.scene = scene
    this.ballGeometry = new THREE.SphereGeometry(BALL_RADIUS, 24, 24)
    this.ballMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.25,
      metalness: 0.0,
      emissive: 0xffffff,
      emissiveIntensity: 0.08,
    })
    this.trailMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      roughness: 0.5,
    })
  }

  setOnBounce(cb: (x: number, z: number) => void) {
    this.onBounce = cb
  }

  spawn(config: BallConfig) {
    // 球从对侧台面上方生成（模拟弹起瞬间）
    const startX = config.targetX
    const startZ = config.startZ ?? -(TABLE_DEPTH / 2 + 0.35)
    const startY = TABLE_Y + 0.01

    const mesh = new THREE.Mesh(this.ballGeometry, this.ballMaterial.clone())
    mesh.position.set(startX, startY, startZ)
    mesh.castShadow = true
    this.scene.add(mesh)

    // 拖影 mesh x5
    const trail: THREE.Mesh[] = []
    for (let i = 0; i < 5; i++) {
      const t = new THREE.Mesh(
        new THREE.SphereGeometry(BALL_RADIUS * (1 - i * 0.1), 12, 12),
        this.trailMaterial.clone()
      )
      t.visible = false
      this.scene.add(t)
      trail.push(t)
    }

    // 软阴影（投在台面上）
    const shadowGeo = new THREE.CircleGeometry(BALL_RADIUS * 1.6, 24)
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    })
    const shadow = new THREE.Mesh(shadowGeo, shadowMat)
    shadow.rotation.x = -Math.PI / 2
    shadow.position.set(startX, TABLE_Y + 0.001, startZ)
    this.scene.add(shadow)

    // 计算初始速度：目标是让球飞到摄像机前方
    const nearX = config.nearX ?? startX
    const nearZ = config.nearZ ?? 0.6
    const arcHeight = config.arcHeight ?? 0.26
    const nearArcHeight = config.nearArcHeight ?? 0.18
    const model = config.model ?? 'return'

    const velocity = model === 'serve'
      ? this.calcVelocityToLanding(startX, startZ, config.targetX, config.targetZ, arcHeight)
      : this.calcVelocityToLanding(startX, startZ, nearX, nearZ, nearArcHeight)

    this.balls.push({
      mesh,
      trail,
      shadow,
      velocity,
      spin: config.spin,
      phase: model === 'serve' ? 'toFar' : 'toNear',
      nearX,
      nearZ,
      nearArcHeight,
      nearBounceCount: 0,
      nearMaxBounces: this.calcMaxBounces(config.speed),
      speed: config.speed,
      lastBounceSpeed: 0,
      dead: false,
      age: 0,
    })
  }

  private calcVelocityToLanding(
    startX: number,
    startZ: number,
    landX: number,
    landZ: number,
    arcHeight: number
  ): THREE.Vector3 {
    const g = GRAVITY * 0.42
    const y0 = TABLE_Y + 0.01
    const yb = TABLE_Y + BALL_RADIUS
    const peak = TABLE_Y + Math.max(0.12, Math.min(0.38, arcHeight))
    const vy0 = Math.sqrt(2 * g * Math.max(0.01, peak - y0))

    const a = 0.5 * g
    const b = -vy0
    const c = yb - y0
    const disc = Math.max(0.0001, b * b - 4 * a * c)
    const t1 = (-b + Math.sqrt(disc)) / (2 * a)

    const vx = (landX - startX) / t1
    const vz = (landZ - startZ) / t1
    return new THREE.Vector3(vx, vy0, vz)
  }

  update(deltaTime: number) {
    const toRemove: BallState[] = []

    this.balls.forEach(ball => {
      if (ball.dead) return

      ball.age += deltaTime

      // 保存历史位置用于拖影
      const prevPos = ball.mesh.position.clone()

      // 物理更新
      if (ball.phase === 'afterNear') {
        if (ball.spin === 'sidespin_left') ball.velocity.x -= 0.35 * deltaTime
        if (ball.spin === 'sidespin_right') ball.velocity.x += 0.35 * deltaTime
        if (ball.spin === 'topspin') ball.velocity.z += 0.25 * deltaTime
        if (ball.spin === 'backspin') ball.velocity.z -= 0.2 * deltaTime
      }
      ball.velocity.y -= GRAVITY * deltaTime * 0.42  // 缩放重力让视觉节奏舒适
      ball.mesh.position.addScaledVector(ball.velocity, deltaTime)

      // 球自转视觉（绕飞行轴旋转）
      const speed = ball.velocity.length()
      ball.mesh.rotation.x += speed * deltaTime * 8
      ball.mesh.rotation.z += speed * deltaTime * 3

      // 弹台检测（发球：先对侧，再近侧；来球：直接近侧）
      if (
        ball.phase === 'toFar' &&
        ball.mesh.position.y <= TABLE_Y + BALL_RADIUS &&
        Math.abs(ball.mesh.position.x) <= HALF_WIDTH &&
        ball.mesh.position.z < 0 &&
        ball.mesh.position.z > -NEAR_Z_MAX
      ) {
        ball.mesh.position.y = TABLE_Y + BALL_RADIUS
        this.applyBounce(ball, 0.65)
        ball.velocity = this.calcVelocityToLanding(
          ball.mesh.position.x,
          ball.mesh.position.z,
          ball.nearX,
          ball.nearZ,
          ball.nearArcHeight
        )
        ball.phase = 'toNear'
        this.onBounce?.(ball.mesh.position.x, ball.mesh.position.z)
      }

      if (
        ball.phase === 'toNear' &&
        ball.mesh.position.y <= TABLE_Y + BALL_RADIUS &&
        Math.abs(ball.mesh.position.x) <= HALF_WIDTH &&
        ball.mesh.position.z > 0 &&
        ball.mesh.position.z < NEAR_Z_MAX
      ) {
        ball.mesh.position.y = TABLE_Y + BALL_RADIUS
        this.applyBounce(ball, 0.7)
        if (ball.velocity.z < 0.2) ball.velocity.z = Math.abs(ball.velocity.z) + 0.2
        ball.phase = 'afterNear'
        ball.nearBounceCount = 1
        ball.lastBounceSpeed = ball.velocity.length()
        this.onBounce?.(ball.mesh.position.x, ball.mesh.position.z)
      }

      if (
        ball.phase === 'afterNear' &&
        ball.nearBounceCount < ball.nearMaxBounces &&
        ball.mesh.position.y <= TABLE_Y + BALL_RADIUS &&
        Math.abs(ball.mesh.position.x) <= HALF_WIDTH &&
        ball.mesh.position.z > 0 &&
        ball.mesh.position.z < NEAR_Z_MAX
      ) {
        if (ball.velocity.length() < 0.8 || ball.velocity.y < 0.35) {
          ball.nearBounceCount = ball.nearMaxBounces
        } else {
        ball.mesh.position.y = TABLE_Y + BALL_RADIUS
        ball.nearBounceCount += 1
          const decay = 0.46 - Math.min(0.22, ball.nearBounceCount * 0.08)
          this.applyBounce(ball, Math.max(0.26, decay))
          if (ball.velocity.z < 0.2) ball.velocity.z = Math.abs(ball.velocity.z) + 0.2
          ball.lastBounceSpeed = ball.velocity.length()
          this.onBounce?.(ball.mesh.position.x, ball.mesh.position.z)
        }
      }

      // 二次弹跳（弹到地板）
      if (ball.phase === 'afterNear' && ball.mesh.position.y <= BALL_RADIUS) {
        ball.velocity.y = Math.abs(ball.velocity.y) * 0.4
        ball.velocity.x *= 0.8
        ball.velocity.z *= 0.8
      }

      // 更新拖影
      const moveDir = ball.mesh.position.clone().sub(prevPos).normalize()
      const step = ball.velocity.length() * deltaTime
      ball.trail.forEach((t, i) => {
        const offset = (i + 1) * step * 2.5
        t.position.copy(ball.mesh.position).addScaledVector(moveDir, -offset)
        t.visible = ball.age > 0.05
        ;(t.material as THREE.MeshStandardMaterial).opacity = (1 - i / 5) * 0.18
      })

      // 阴影随高度变化
      const height = Math.max(0, ball.mesh.position.y - TABLE_Y)
      const shadowScale = THREE.MathUtils.clamp(1.2 - height * 2.6, 0.2, 1.2)
      const shadowOpacity = THREE.MathUtils.clamp(0.32 - height * 0.45, 0.05, 0.32)
      ball.shadow.position.set(ball.mesh.position.x, TABLE_Y + 0.001, ball.mesh.position.z)
      ball.shadow.scale.set(shadowScale, shadowScale, shadowScale)
      ;(ball.shadow.material as THREE.MeshBasicMaterial).opacity = shadowOpacity

      // 超出范围销毁
      if (ball.mesh.position.z > 2.5 || ball.age > 4) {
        ball.dead = true
        toRemove.push(ball)
      }
    })

    // 清理死亡球
    toRemove.forEach(ball => {
      this.cleanupBall(ball)
    })
    this.balls = this.balls.filter(b => !b.dead)
  }

  private applyBounce(ball: BallState, factor = 1) {
    // 基础弹跳
    ball.velocity.y = Math.abs(ball.velocity.y) * 0.82 * factor
    ball.velocity.x *= 0.95
    ball.velocity.z *= 0.95

    // 旋转影响弹跳
    switch (ball.spin) {
      case 'topspin':
        ball.velocity.z *= 1.18   // 弹跳后更快冲向用户
        ball.velocity.y *= 0.75   // 压低弹跳
        break
      case 'backspin':
        ball.velocity.z *= 0.72   // 弹跳后减速
        ball.velocity.y *= 1.1
        break
      case 'sidespin_left':
        ball.velocity.x -= 0.3
        break
      case 'sidespin_right':
        ball.velocity.x += 0.3
        break
    }
  }

  private calcMaxBounces(speed: number) {
    if (speed >= 1.25) return 1
    if (speed >= 1.05) return 2
    if (speed >= 0.9) return 3
    return 4
  }

  clear() {
    this.balls.forEach(ball => this.cleanupBall(ball))
    this.balls = []
  }

  private cleanupBall(ball: BallState) {
    this.scene.remove(ball.mesh)
    if (ball.mesh.material instanceof THREE.Material) {
      ball.mesh.material.dispose()
    } else if (Array.isArray(ball.mesh.material)) {
      ball.mesh.material.forEach(m => m.dispose())
    }
    ball.trail.forEach(t => {
      this.scene.remove(t)
      t.geometry.dispose()
      if (t.material instanceof THREE.Material) {
        t.material.dispose()
      } else if (Array.isArray(t.material)) {
        t.material.forEach(m => m.dispose())
      }
    })
    this.scene.remove(ball.shadow)
    ball.shadow.geometry.dispose()
    if (ball.shadow.material instanceof THREE.Material) {
      ball.shadow.material.dispose()
    } else if (Array.isArray(ball.shadow.material)) {
      ball.shadow.material.forEach(m => m.dispose())
    }
  }

}
