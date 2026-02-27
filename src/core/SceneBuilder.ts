import * as THREE from 'three'

export class SceneBuilder {
  private scene: THREE.Scene
  private renderer: THREE.WebGLRenderer
  private readonly tableWidth = 1.7
  private readonly tableDepth = 2.5
  private readonly tableHeight = 0.76
  private readonly tableThickness = 0.04

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.scene = scene
    this.renderer = renderer
  }

  build() {
    this.setupRenderer()
    this.buildTable()
    this.buildNet()
    this.buildRoom()
    this.buildLights()
  }

  private setupRenderer() {
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.1
  }

  private buildTable() {
    // ITTF 标准: 2.74m(长) x 1.525m(宽) x 0.76m(高)
    const tableWidth = this.tableWidth
    const tableDepth = this.tableDepth
    const tableHeight = this.tableHeight
    const tableThickness = this.tableThickness

    // 台面
    const topGeo = new THREE.BoxGeometry(tableWidth, tableThickness, tableDepth)
    const topMat = new THREE.MeshStandardMaterial({
      color: 0x0f4aa8,
      roughness: 0.38,
      metalness: 0.03,
    })
    const tableTop = new THREE.Mesh(topGeo, topMat)
    tableTop.position.set(0, tableHeight - tableThickness / 2, 0)
    tableTop.receiveShadow = true
    tableTop.castShadow = false
    this.scene.add(tableTop)

    // 白色边线（贴在台面上方一点点）
    this.addLine(tableWidth, 0.008, tableDepth, tableHeight + 0.001, 0xffffff, 0.02) // 外框
    // 中线
    const centerLineGeo = new THREE.BoxGeometry(0.008, 0.001, tableDepth)
    const lineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 })
    const centerLine = new THREE.Mesh(centerLineGeo, lineMat)
    centerLine.position.set(0, tableHeight + 0.001, 0)
    this.scene.add(centerLine)

    // 中间横线（网的位置）
    const midLineGeo = new THREE.BoxGeometry(tableWidth, 0.001, 0.008)
    const midLine = new THREE.Mesh(midLineGeo, lineMat)
    midLine.position.set(0, tableHeight + 0.001, 0)
    this.scene.add(midLine)

    // 台腿 x4
    const legMat = new THREE.MeshStandardMaterial({ color: 0x133a6a, roughness: 0.7 })
    const legGeo = new THREE.BoxGeometry(0.06, tableHeight - tableThickness, 0.06)
    const legPositions = [
      [-tableWidth / 2 + 0.1, 0, -tableDepth / 2 + 0.1],
      [tableWidth / 2 - 0.1, 0, -tableDepth / 2 + 0.1],
      [-tableWidth / 2 + 0.1, 0, tableDepth / 2 - 0.1],
      [tableWidth / 2 - 0.1, 0, tableDepth / 2 - 0.1],
    ]
    legPositions.forEach(([x, , z]) => {
      const leg = new THREE.Mesh(legGeo, legMat)
      leg.position.set(x, (tableHeight - tableThickness) / 2, z)
      leg.castShadow = true
      leg.receiveShadow = true
      this.scene.add(leg)
    })

    // 台面侧边（深色边板）
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x0b2f5c, roughness: 0.6 })
    // 长边
    const longSideGeo = new THREE.BoxGeometry(tableWidth + 0.01, tableThickness * 0.6, 0.02)
    ;[-tableDepth / 2, tableDepth / 2].forEach(z => {
      const side = new THREE.Mesh(longSideGeo, sideMat)
      side.position.set(0, tableHeight - tableThickness * 0.7, z)
      this.scene.add(side)
    })
    // 短边
    const shortSideGeo = new THREE.BoxGeometry(0.02, tableThickness * 0.6, tableDepth)
    ;[-tableWidth / 2, tableWidth / 2].forEach(x => {
      const side = new THREE.Mesh(shortSideGeo, sideMat)
      side.position.set(x, tableHeight - tableThickness * 0.7, 0)
      this.scene.add(side)
    })
  }

  private addLine(w: number, h: number, d: number, y: number, color: number, border: number) {
    // 用 4 条细条模拟边框线
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.5 })
    const positions = [
      { geo: new THREE.BoxGeometry(w, h, border), pos: [0, y, d / 2] },
      { geo: new THREE.BoxGeometry(w, h, border), pos: [0, y, -d / 2] },
      { geo: new THREE.BoxGeometry(border, h, d), pos: [w / 2, y, 0] },
      { geo: new THREE.BoxGeometry(border, h, d), pos: [-w / 2, y, 0] },
    ]
    positions.forEach(({ geo, pos }) => {
      const mesh = new THREE.Mesh(geo, mat)
      mesh.position.set(pos[0], pos[1], pos[2])
      this.scene.add(mesh)
    })
  }

  private buildNet() {
    // 网柱
    const postMat = new THREE.MeshStandardMaterial({ color: 0xaaaaaa, roughness: 0.3, metalness: 0.6 })
    const postGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.1525 + 0.04, 8)
    ;[-this.tableWidth / 2, this.tableWidth / 2].forEach(x => {
      const post = new THREE.Mesh(postGeo, postMat)
      post.position.set(x, this.tableHeight + this.tableThickness + 0.1525 / 2, 0)
      post.castShadow = true
      this.scene.add(post)
    })

    // 网面 - 用半透明平面模拟
    const netGeo = new THREE.PlaneGeometry(this.tableWidth, 0.1525, 20, 8)
    const netMat = new THREE.MeshStandardMaterial({
      color: 0xdddddd,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.9,
      wireframe: false,
    })
    const net = new THREE.Mesh(netGeo, netMat)
    net.rotation.y = 0
    net.position.set(0, this.tableHeight + this.tableThickness + 0.1525 / 2, 0)
    this.scene.add(net)

    // 网顶横杆
    const topBarGeo = new THREE.CylinderGeometry(0.005, 0.005, this.tableWidth, 8)
    const topBar = new THREE.Mesh(topBarGeo, postMat)
    topBar.rotation.z = Math.PI / 2
    topBar.position.set(0, this.tableHeight + this.tableThickness + 0.1525, 0)
    this.scene.add(topBar)
  }

  private buildRoom() {
    // 地板
    const floorGeo = new THREE.PlaneGeometry(12, 12)
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x3b2f26,
      roughness: 0.85,
      metalness: 0.02,
    })
    const floor = new THREE.Mesh(floorGeo, floorMat)
    floor.rotation.x = -Math.PI / 2
    floor.position.y = 0
    floor.receiveShadow = true
    this.scene.add(floor)

    // 背景墙（对侧）
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x1c1f2a, roughness: 0.95 })
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(10, 5), wallMat)
    backWall.position.set(0, 2.5, -4)
    this.scene.add(backWall)

    // 侧墙
    const sideWall1 = new THREE.Mesh(new THREE.PlaneGeometry(8, 5), wallMat)
    sideWall1.rotation.y = Math.PI / 2
    sideWall1.position.set(-4, 2.5, 0)
    this.scene.add(sideWall1)

    const sideWall2 = new THREE.Mesh(new THREE.PlaneGeometry(8, 5), wallMat)
    sideWall2.rotation.y = -Math.PI / 2
    sideWall2.position.set(4, 2.5, 0)
    this.scene.add(sideWall2)

    // 天花板
    const ceilingGeo = new THREE.PlaneGeometry(10, 8)
    const ceilingMat = new THREE.MeshStandardMaterial({ color: 0x222228, roughness: 1 })
    const ceiling = new THREE.Mesh(ceilingGeo, ceilingMat)
    ceiling.rotation.x = Math.PI / 2
    ceiling.position.set(0, 5, 0)
    this.scene.add(ceiling)
  }

  private buildLights() {
    // 环境光 - 偏冷的室内感
    const ambient = new THREE.HemisphereLight(0xd0d8f0, 0x303030, 0.5)
    this.scene.add(ambient)

    // 主顶灯 1（偏对侧）
    const main = new THREE.DirectionalLight(0xfff8e7, 1.4)
    main.position.set(-0.5, 5, -1.5)
    main.castShadow = true
    main.shadow.mapSize.set(1024, 1024)
    main.shadow.camera.near = 0.1
    main.shadow.camera.far = 20
    main.shadow.camera.left = -3
    main.shadow.camera.right = 3
    main.shadow.camera.top = 3
    main.shadow.camera.bottom = -3
    main.shadow.bias = -0.001
    this.scene.add(main)

    // 补光 2（侧方）
    const fill = new THREE.DirectionalLight(0xd0e8ff, 0.5)
    fill.position.set(2, 3, 1)
    this.scene.add(fill)

    // 顶灯灯泡可见体（纯视觉）
    const bulbGeo = new THREE.SphereGeometry(0.06, 8, 8)
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff8e0 })
    ;[[-0.5, 4.8, -1.5], [0.5, 4.8, 1]].forEach(([x, y, z]) => {
      const bulb = new THREE.Mesh(bulbGeo, bulbMat)
      bulb.position.set(x, y, z)
      this.scene.add(bulb)
    })
  }
}
