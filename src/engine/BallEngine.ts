import * as THREE from 'three'

export type SpinType = 'topspin' | 'backspin' | 'sidespin_left' | 'sidespin_right' | 'flat'

export interface BallConfig {
  targetX: number       // 对侧起点 X
  targetZ: number       // 对侧起点 Z (< 0)
  nearX?: number        // 我方台面落点 X
  nearZ?: number        // 我方台面落点 Z (> 0)
  model?: 'serve' | 'return'
  arcHeight?: number    // 弧高（m）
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
  angularVelocity: THREE.Vector3
  spin: SpinType
  bounceCount: number
  dead: boolean
  age: number
  phase: 'flying' | 'afterTable'
  hasPassedNet: boolean
}

// ─── 场景几何常量（与 SceneBuilder 一致）─────
const TABLE_Y = 0.76
const TABLE_THICKNESS = 0.04
const TABLE_SURFACE_Y = TABLE_Y              // 台面上表面 Y
const BALL_RADIUS = 0.02
const TABLE_WIDTH = 1.7
const TABLE_DEPTH = 2.5
const HALF_WIDTH = TABLE_WIDTH / 2
const HALF_DEPTH = TABLE_DEPTH / 2
const NET_TOP_Y = TABLE_Y + TABLE_THICKNESS + 0.1525  // 球网顶部 Y

// ─── 物理常量 ─────────────────────────────────
const GRAVITY = 9.8
const COR_TABLE = 0.88                 // 球台恢复系数
const COR_FLOOR = 0.35                 // 地面恢复系数

export class BallEngine {
  private scene: THREE.Scene
  private balls: BallState[] = []
  private ballGeometry: THREE.SphereGeometry
  private ballMaterial: THREE.MeshStandardMaterial
  private trailMaterial: THREE.MeshStandardMaterial
  private onBounce?: (x: number, z: number) => void
  public onBallDead?: () => void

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
    const model = config.model ?? 'return'
    const nearX = config.nearX ?? config.targetX
    const nearZ = Math.min(config.nearZ ?? 0.6, HALF_DEPTH - 0.08)
    const arcHeight = config.arcHeight ?? 0.28
    const nearArcHeight = config.nearArcHeight ?? 0.20

    let startX: number, startY: number, startZ: number
    let landX: number, landZ: number, arc: number

    if (model === 'serve') {
      // 发球：球从对面台面弹起后的位置出发
      // 弹起高度约 0.15~0.25m（真实发球弹起高度）
      startX = config.targetX + (Math.random() - 0.5) * 0.1
      startZ = config.targetZ
      startY = TABLE_SURFACE_Y + 0.15 + Math.random() * 0.10
      landX = nearX
      landZ = nearZ
      arc = nearArcHeight
    } else {
      // 来球：从对侧桌外飞来
      startX = config.targetX
      startZ = config.startZ ?? -(HALF_DEPTH + 0.35)
      startY = TABLE_SURFACE_Y + 0.18 + Math.random() * 0.08
      landX = nearX
      landZ = nearZ
      arc = arcHeight
    }

    // ★ 先计算初速度并验证过网，不过网就不生成球 ★
    const landY = TABLE_SURFACE_Y + BALL_RADIUS
    const velocity = this.calcParabolicVelocity(
      startX, startY, startZ,
      landX, landY, landZ,
      arc, config.speed
    )

    // 纯数学验证：球能不能过网
    if (!this.validateClearsNet(startX, startY, startZ, velocity)) {
      // 不过网，直接放弃，不创建任何3D对象
      this.onBallDead?.()
      return
    }

    const mesh = new THREE.Mesh(this.ballGeometry, this.ballMaterial.clone())
    mesh.position.set(startX, startY, startZ)
    mesh.castShadow = true
    this.scene.add(mesh)

    // 拖影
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

    // 阴影
    const shadowGeo = new THREE.CircleGeometry(BALL_RADIUS * 1.6, 24)
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    })
    const shadow = new THREE.Mesh(shadowGeo, shadowMat)
    shadow.rotation.x = -Math.PI / 2
    shadow.position.set(startX, TABLE_SURFACE_Y + 0.001, startZ)
    this.scene.add(shadow)

    // 角速度（仅用于视觉旋转，不影响轨迹）
    const angularVelocity = new THREE.Vector3(0, 0, 0)

    this.balls.push({
      mesh, trail, shadow,
      velocity,
      angularVelocity,
      spin: config.spin,
      bounceCount: 0,
      dead: false,
      age: 0,
      phase: 'flying',
      hasPassedNet: false,
    })
  }

  // ═══════════════════════════════════════════
  //  纯抛物线初速度计算
  //  水平匀速 + 垂直重力 = 球走直线不拐弯
  //
  //  关键：确保球在 z=0（球网）处的高度 > NET_TOP_Y
  //  球的高度公式：y(t) = sy + vy*t - 0.5*g*t²
  //  过网时间：t_net = (0 - sz) / vz（水平匀速）
  //  过网高度：y(t_net) 必须 > NET_TOP_Y + BALL_RADIUS
  // ═══════════════════════════════════════════
  private calcParabolicVelocity(
    sx: number, sy: number, sz: number,
    lx: number, ly: number, lz: number,
    arcHeight: number, speedMul: number,
  ): THREE.Vector3 {
    // arcHeight = 弧线最高点比球网顶高出多少（0=擦网，0.05=稍高，0.2=高弧线）
    // 过网最低高度
    const netClearY = NET_TOP_Y + BALL_RADIUS + 0.01

    // 水平总距离和过网比例
    const totalDistZ = lz - sz  // 正值（从负z飞向正z）
    const netFrac = (0 - sz) / totalDistZ  // 过网时走了总路程的多少比例

    // peakY = 球网高度 + 过网余量，同时不低于起点/落点
    let peakY = Math.max(
      netClearY + Math.max(arcHeight, 0.01),
      Math.max(sy, ly) + 0.01,
    )

    // 从 peakY 和 speedMul 反推 vy0, totalTime
    // 然后检查过网高度，如果不够就微调 peakY
    for (let attempt = 0; attempt < 10; attempt++) {
      const vy0 = Math.sqrt(2 * GRAVITY * Math.max(0.01, peakY - sy))
      const tUp = vy0 / GRAVITY
      const tDown = Math.sqrt(2 * Math.max(0.001, peakY - ly) / GRAVITY)
      const totalTime = (tUp + tDown) / speedMul
      const vy = vy0 * speedMul

      // 过网时间
      const tNet = totalTime * netFrac
      // 过网高度 y(tNet) = sy + vy*tNet - 0.5*g*tNet²
      const yAtNet = sy + vy * tNet - 0.5 * GRAVITY * tNet * tNet

      if (yAtNet >= netClearY) {
        // 过网！返回结果
        const vx = (lx - sx) / totalTime
        const vz = totalDistZ / totalTime
        return new THREE.Vector3(vx, vy, vz)
      }

      // 不够高，提高 peakY
      peakY += 0.03
    }

    // 兜底：用很高的弧线确保过网
    peakY = netClearY + 0.15
    const vy0 = Math.sqrt(2 * GRAVITY * Math.max(0.01, peakY - sy))
    const tUp = vy0 / GRAVITY
    const tDown = Math.sqrt(2 * Math.max(0.001, peakY - ly) / GRAVITY)
    const totalTime = (tUp + tDown) / speedMul
    const vx = (lx - sx) / totalTime
    const vz = totalDistZ / totalTime
    const vy = vy0 * speedMul
    return new THREE.Vector3(vx, vy, vz)
  }

  // ─── 纯数学验证球是否过网（不做模拟）──────
  private validateClearsNet(
    _sx: number, sy: number, sz: number,
    vel: THREE.Vector3,
  ): boolean {
    if (vel.z < 0.001) return false  // 球没有向正z移动
    // 过网时间
    const tNet = (0 - sz) / vel.z
    if (tNet < 0) return false
    // 过网高度
    const yAtNet = sy + vel.y * tNet - 0.5 * GRAVITY * tNet * tNet
    return yAtNet > NET_TOP_Y + BALL_RADIUS
  }

  // ─── 主更新循环 ──────────────────────────────
  update(deltaTime: number) {
    const toRemove: BallState[] = []

    for (const ball of this.balls) {
      if (ball.dead) {
        // ★ 已死亡但还未清理的球，直接加入移除列表
        toRemove.push(ball)
        continue
      }

      ball.age += deltaTime

      // 子步进物理
      this.stepPhysics(ball, deltaTime)

      // 更新视觉
      this.updateVisuals(ball, deltaTime)

      // 销毁条件
      const pos = ball.mesh.position
      const tooManyBounces = ball.bounceCount > 3
      const stuckOnTable = ball.bounceCount >= 2 && ball.velocity.length() < 0.5
      const outOfBounds = pos.z > 3.5 || pos.z < -4 || Math.abs(pos.x) > 4 || pos.y < -0.5
      const tooOld = ball.age > 4

      if (tooManyBounces || stuckOnTable || outOfBounds || tooOld || ball.dead) {
        ball.dead = true
        toRemove.push(ball)
      }
    }

    for (const ball of toRemove) {
      this.cleanupBall(ball)
    }
    this.balls = this.balls.filter(b => !b.dead)
  }

  // ─── 子步进物理（防穿模）───────────────────
  private stepPhysics(ball: BallState, dt: number) {
    const speed = ball.velocity.length()
    const maxStepSize = BALL_RADIUS * 0.8
    const moveDistance = speed * dt
    const numSteps = Math.max(1, Math.ceil(moveDistance / maxStepSize))
    const subDt = dt / numSteps

    for (let i = 0; i < numSteps; i++) {
      if (ball.dead) break

      // 只有重力作用于垂直方向，水平完全匀速
      ball.velocity.y -= GRAVITY * subDt

      const prevPos = ball.mesh.position.clone()
      ball.mesh.position.addScaledVector(ball.velocity, subDt)

      this.resolveTableCollision(ball, prevPos)
      this.resolveNetCollision(ball, prevPos)
      this.resolveFloorCollision(ball)
    }
  }

  // ─── 球台碰撞检测与响应 ─────────────────────
  private resolveTableCollision(ball: BallState, prevPos: THREE.Vector3) {
    const pos = ball.mesh.position
    const contactY = TABLE_SURFACE_Y + BALL_RADIUS

    // 球必须在下落中
    if (ball.velocity.y >= 0) return

    // 检查球心是否穿过了台面接触平面
    if (prevPos.y >= contactY && pos.y < contactY) {
      // 线性插值找精确碰撞点的 x, z
      const t = (contactY - prevPos.y) / (pos.y - prevPos.y)
      const hitX = prevPos.x + (pos.x - prevPos.x) * t
      const hitZ = prevPos.z + (pos.z - prevPos.z) * t

      // 球台范围：整张球台（包括对侧和近侧）
      if (Math.abs(hitX) <= HALF_WIDTH && Math.abs(hitZ) <= HALF_DEPTH) {
        // 碰撞！将球放回精确碰撞位置
        pos.x = hitX
        pos.y = contactY
        pos.z = hitZ

        this.applyTableBounce(ball)
        ball.bounceCount++
        // 只有在近端（z > 0）弹跳过才算 afterTable
        if (hitZ > 0) ball.phase = 'afterTable'
        this.onBounce?.(pos.x, pos.z)
        return
      }
    }

    // 安全兜底：球已在台面内且低于接触面（极端低帧率）
    if (pos.y < contactY &&
        pos.y > TABLE_SURFACE_Y - TABLE_THICKNESS &&
        Math.abs(pos.x) <= HALF_WIDTH &&
        Math.abs(pos.z) <= HALF_DEPTH &&
        ball.velocity.y < 0) {
      pos.y = contactY
      this.applyTableBounce(ball)
      ball.bounceCount++
      if (pos.z > 0) ball.phase = 'afterTable'
      this.onBounce?.(pos.x, pos.z)
    }
  }

  // ─── 球网碰撞检测与响应 ─────────────────────
  private resolveNetCollision(ball: BallState, prevPos: THREE.Vector3) {
    const pos = ball.mesh.position

    // 检查球是否穿过了 z=0 平面
    if ((prevPos.z < -BALL_RADIUS && pos.z > -BALL_RADIUS) ||
        (prevPos.z > BALL_RADIUS && pos.z < BALL_RADIUS)) {

      // 线性插值找碰撞点
      const dz = pos.z - prevPos.z
      if (Math.abs(dz) < 0.0001) return
      const t = -prevPos.z / dz
      const hitX = prevPos.x + (pos.x - prevPos.x) * t
      const hitY = prevPos.y + (pos.y - prevPos.y) * t

      // 碰撞点在球网范围内（台面宽度 + 少量余量，且低于网顶）
      if (Math.abs(hitX) <= HALF_WIDTH + 0.15 && hitY < NET_TOP_Y + BALL_RADIUS) {
        // 撞网！直接标记死亡，避免在台面上反复弹跳
        ball.dead = true
      } else {
        ball.hasPassedNet = true
      }
    }
  }

  // ─── 地面碰撞 ─────────────────────────────
  private resolveFloorCollision(ball: BallState) {
    if (ball.mesh.position.y < BALL_RADIUS && ball.velocity.y < 0) {
      ball.mesh.position.y = BALL_RADIUS
      ball.velocity.y = Math.abs(ball.velocity.y) * COR_FLOOR
    }
  }

  // ─── 球台弹跳 ─────────────────────────────
  private applyTableBounce(ball: BallState) {
    // 垂直反弹
    ball.velocity.y = Math.abs(ball.velocity.y) * COR_TABLE
    // 水平速度保持不变（球不拐弯）
  }

  // ─── 更新视觉效果 ──────────────────────────
  private updateVisuals(ball: BallState, deltaTime: number) {
    const speed = ball.velocity.length()
    ball.mesh.rotation.x += speed * deltaTime * 8
    ball.mesh.rotation.z += speed * deltaTime * 3

    // 拖影
    ball.trail.forEach((t, i) => {
      const lerpFactor = 0.15 + i * 0.05
      t.position.lerp(ball.mesh.position, lerpFactor)
      t.visible = ball.age > 0.05
      ;(t.material as THREE.MeshStandardMaterial).opacity = (1 - i / 5) * 0.18
    })

    // 阴影
    const height = Math.max(0, ball.mesh.position.y - TABLE_SURFACE_Y)
    const shadowScale = THREE.MathUtils.clamp(1.2 - height * 2.6, 0.2, 1.2)
    const shadowOpacity = THREE.MathUtils.clamp(0.32 - height * 0.45, 0.05, 0.32)
    ball.shadow.position.set(ball.mesh.position.x, TABLE_SURFACE_Y + 0.001, ball.mesh.position.z)
    ball.shadow.scale.set(shadowScale, shadowScale, shadowScale)
    ;(ball.shadow.material as THREE.MeshBasicMaterial).opacity = shadowOpacity
  }

  // ─── 清理 ───────────────────────────────────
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

    this.onBallDead?.()
  }
}
