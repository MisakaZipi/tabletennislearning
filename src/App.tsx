import { useEffect, useRef, useState, useCallback } from 'react'
import * as THREE from 'three'
import { SceneBuilder } from './core/SceneBuilder'
import { CameraController } from './core/CameraController'
import { BallEngine } from './engine/BallEngine'
import { SoundManager } from './engine/SoundManager'
import { RhythmEngine } from './engine/RhythmEngine'
import {
  SinglePointMode, ThreePointMode, SpeedRampMode, SuddenSwitchMode
} from './modes/TrainingModes'
import { ControlPanel } from './ui/ControlPanel'
import type { ModeName } from './modes/TrainingModes'

function FPSCounter() {
  const [fps, setFps] = useState(0)
  const ref = useRef({ count: 0, last: performance.now() })
  useEffect(() => {
    let id: number
    const tick = () => {
      ref.current.count++
      const now = performance.now()
      if (now - ref.current.last >= 1000) {
        setFps(ref.current.count)
        ref.current.count = 0
        ref.current.last = now
      }
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [])
  return (
    <div style={{
      position: 'fixed', left: 12, bottom: 12,
      color: 'rgba(255,255,255,0.25)', fontSize: 11,
      fontFamily: 'monospace', pointerEvents: 'none',
    }}>
      {fps} fps
    </div>
  )
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stateRef = useRef<{
    renderer: THREE.WebGLRenderer | null
    scene: THREE.Scene | null
    camera: CameraController | null
    ball: BallEngine | null
    sound: SoundManager | null
    rhythm: RhythmEngine | null
    animId: number | null
    ballCount: number
  }>({
    renderer: null, scene: null, camera: null,
    ball: null, sound: null, rhythm: null,
    animId: null, ballCount: 0,
  })

  const [running, setRunning] = useState(false)
  const [bpm, setBpm] = useState(70)
  const [mode, setMode] = useState<ModeName>('three_point')
  const [ballCount, setBallCount] = useState(0)
  const [started, setStarted] = useState(false)
  const [singleZone, setSingleZone] = useState<'forehand' | 'center' | 'backhand'>('center')
  const [threePointRatio, setThreePointRatio] = useState({ forehand: 1, center: 1, backhand: 1 })
  const [rhythmPattern, setRhythmPattern] = useState<'steady' | 'swing' | 'triplet'>('steady')
  const [shotModel, setShotModel] = useState<'serve' | 'return'>('return')
  const [arcHeight, setArcHeight] = useState(0.06)
  const [nearArcHeight, setNearArcHeight] = useState(0.04)
  const [startBehind, setStartBehind] = useState(0.40)

  const modesRef = useRef({
    single: new SinglePointMode(),
    three_point: new ThreePointMode(),
    speed_ramp: new SpeedRampMode(60, 130, 5, 10),
    sudden_switch: new SuddenSwitchMode(),
  })

  const bpmRef = useRef(bpm)
  const modeRef = useRef(mode)
  useEffect(() => { bpmRef.current = bpm }, [bpm])
  useEffect(() => { modeRef.current = mode }, [mode])

  useEffect(() => {
    modesRef.current.single.setZone(singleZone)
  }, [singleZone])

  useEffect(() => {
    modesRef.current.three_point.setRatio(
      threePointRatio.forehand,
      threePointRatio.center,
      threePointRatio.backhand
    )
  }, [threePointRatio])

  useEffect(() => {
    const patternMap: Record<typeof rhythmPattern, number[]> = {
      steady: [1],
      swing: [0.5, 1.5],
      triplet: [0.67, 0.67, 0.67],
    }
    stateRef.current.rhythm?.setPattern(patternMap[rhythmPattern])
  }, [rhythmPattern])

  useEffect(() => {
    const canvas = canvasRef.current!
    const w = window.innerWidth
    const h = window.innerHeight

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
    renderer.setSize(w, h)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setClearColor(0x0a0c12)

    const scene = new THREE.Scene()
    scene.fog = new THREE.FogExp2(0x0a0c12, 0.07)

    const cameraCtrl = new CameraController(w, h)
    const sceneBuilder = new SceneBuilder(scene, renderer)
    sceneBuilder.build()

    const ballEngine = new BallEngine(scene)
    const soundManager = new SoundManager()

    ballEngine.setOnBounce((x, z) => {
      soundManager.playBounce(x, z)
    })

    stateRef.current.renderer = renderer
    stateRef.current.scene = scene
    stateRef.current.camera = cameraCtrl
    stateRef.current.ball = ballEngine
    stateRef.current.sound = soundManager

    let lastTime = performance.now()
    const loop = (now: number) => {
      const delta = Math.min((now - lastTime) / 1000, 0.05)
      lastTime = now
      cameraCtrl.update(delta)
      ballEngine.update(delta)
      renderer.render(scene, cameraCtrl.camera)
      stateRef.current.animId = requestAnimationFrame(loop)
    }
    stateRef.current.animId = requestAnimationFrame(loop)

    const onResize = () => {
      const nw = window.innerWidth
      const nh = window.innerHeight
      renderer.setSize(nw, nh)
      cameraCtrl.onResize(nw, nh)
    }
    window.addEventListener('resize', onResize)

    return () => {
      window.removeEventListener('resize', onResize)
      if (stateRef.current.animId) cancelAnimationFrame(stateRef.current.animId)
      renderer.dispose()
      stateRef.current.sound?.dispose()
    }
  }, [])

  const handleStart = useCallback(() => {
    const s = stateRef.current
    if (!s.sound || !s.ball) return

    s.sound.init()
    s.sound.resume()

    const ctx = s.sound.getContext() as AudioContext
    const patternMap: Record<typeof rhythmPattern, number[]> = {
      steady: [1],
      swing: [0.5, 1.5],
      triplet: [0.67, 0.67, 0.67],
    }
    const rhythm = new RhythmEngine(ctx, bpmRef.current, patternMap[rhythmPattern])

    s.ball.onBallDead = () => {
      rhythm.ballDidDie()
    }

    rhythm.setOnHit(({ scheduledTime, index }) => {
      const currentMode = modeRef.current
      const modes = modesRef.current
      let config

      if (currentMode === 'single') {
        config = modes.single.next(index)
      } else if (currentMode === 'three_point') {
        config = modes.three_point.next(index)
      } else if (currentMode === 'speed_ramp') {
        const result = modes.speed_ramp.next(index) as ReturnType<typeof modes.speed_ramp.next>
        config = result
        if (result.newBPM) {
          rhythm.setBPM(result.newBPM)
          setBpm(result.newBPM)
        }
      } else {
        config = modes.sudden_switch.next(index)
      }

      const audioCtx = s.sound!.getContext() as AudioContext
      const delayMs = Math.max(0, (scheduledTime - audioCtx.currentTime) * 1000 - 5)

      setTimeout(() => {
        s.ball?.spawn({
          ...config,
          model: shotModel,
          arcHeight,
          nearArcHeight,
          startZ: -(2.5 / 2 + startBehind),
        })
        s.sound?.playHit(config!.targetX, config!.targetZ)
        s.ballCount++
        setBallCount(s.ballCount)
      }, delayMs)
    })

    s.rhythm = rhythm
    s.ballCount = 0
    setBallCount(0)
    modesRef.current.speed_ramp.reset()
    rhythm.start()
    setRunning(true)
    setStarted(true)
  }, [rhythmPattern, shotModel, arcHeight, nearArcHeight, startBehind])

  const handleStop = useCallback(() => {
    stateRef.current.rhythm?.stop()
    stateRef.current.rhythm = null
    stateRef.current.ball?.clear()
    if (stateRef.current.ball) {
      stateRef.current.ball.onBallDead = undefined
    }
    setRunning(false)
  }, [])

  const handleBPMChange = useCallback((newBpm: number) => {
    setBpm(newBpm)
    bpmRef.current = newBpm
    stateRef.current.rhythm?.setBPM(newBpm)
  }, [])

  const handleModeChange = useCallback((newMode: ModeName) => {
    setMode(newMode)
    modeRef.current = newMode
  }, [])

  return (
    <>
      <canvas
        ref={canvasRef}
        style={{ display: 'block', width: '100vw', height: '100vh' }}
      />
      <ControlPanel
        running={running}
        bpm={bpm}
        mode={mode}
        ballCount={ballCount}
        singleZone={singleZone}
        threePointRatio={threePointRatio}
        rhythmPattern={rhythmPattern}
        shotModel={shotModel}
        arcHeight={arcHeight}
        nearArcHeight={nearArcHeight}
        startBehind={startBehind}
        onStart={handleStart}
        onStop={handleStop}
        onBPMChange={handleBPMChange}
        onModeChange={handleModeChange}
        onSingleZoneChange={setSingleZone}
        onThreePointRatioChange={setThreePointRatio}
        onPatternChange={setRhythmPattern}
        onShotModelChange={setShotModel}
        onArcHeightChange={setArcHeight}
        onNearArcHeightChange={setNearArcHeight}
        onStartBehindChange={setStartBehind}
      />
      {!started && (
        <div style={{
          position: 'fixed', inset: 0,
          display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center',
          pointerEvents: 'none',
          color: 'rgba(255,255,255,0.3)',
          fontFamily: '-apple-system, "PingFang SC", sans-serif',
          fontSize: 14,
          letterSpacing: 3,
          gap: 8,
        }}>
          <div style={{ fontSize: 36 }}>🏓</div>
          <div>选择训练模式，点击开始训练</div>
        </div>
      )}
      <FPSCounter />
    </>
  )
}
