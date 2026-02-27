import * as THREE from 'three'

export class CameraController {
  camera: THREE.PerspectiveCamera
  private t = 0

  constructor(width: number, height: number) {
    this.camera = new THREE.PerspectiveCamera(58, width / height, 0.01, 70)
    // 站在近端台边后方，眼高 165cm，能看到全台并留出距离
    this.camera.position.set(0, 1.65, 2.5)
    this.camera.lookAt(0, 0.82, -0.7)
  }

  update(deltaTime: number) {
    this.t += deltaTime
    // 轻微 idle 呼吸感晃动
    this.camera.position.y = 1.65 + Math.sin(this.t * 0.7) * 0.003
    this.camera.position.x = Math.sin(this.t * 0.45) * 0.002
  }

  onResize(width: number, height: number) {
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
  }
}
