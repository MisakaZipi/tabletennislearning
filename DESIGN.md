# 乒乓节奏训练模拟器 — 设计文档

**项目名称：** Web Table Tennis Neuro Rhythm Simulator
**版本：** v1.0
**技术栈：** React 18 · Vite · Three.js · WebAudio API · TypeScript

---

## 一、项目定位

### 核心目标
在家通过网页进行乒乓球神经反应训练。用户面对屏幕，看着球从对侧台面弹起飞来，训练大脑对来球方向、旋转、节奏的预判能力。

### 不是什么
- 不是乒乓球游戏（无用户击球交互）
- 不是物理仿真（无马格努斯力、无精确流体力学）
- 不是 AI 对战（无实时对手决策）

### 训练原理
重复的视觉刺激 + 可控节奏 → 建立神经肌肉记忆 → 提升实战预判速度。
BPM 控制来球间隔，模拟真实对练中教练喂球节奏。

---

## 二、架构总览

```
┌─────────────────────────────────────────┐
│              React UI 层                │
│         ControlPanel.tsx                │
└────────────────┬────────────────────────┘
                 │ 事件回调
┌────────────────▼────────────────────────┐
│           main.tsx（协调层）             │
│  串联所有引擎，管理生命周期              │
└──┬──────────┬──────────┬────────────────┘
   │          │          │
┌──▼──┐  ┌───▼───┐  ┌───▼──────┐
│Core │  │Engine │  │  Modes   │
│层   │  │层     │  │  层      │
└──┬──┘  └───┬───┘  └───┬──────┘
   │          │          │
   │    Three.js Scene   │
   │    WebAudio API     │
   └──────────┴──────────┘
```

### 模块职责

| 模块 | 文件 | 职责 |
|------|------|------|
| 场景构建 | `core/SceneBuilder.ts` | 程序化生成球台、灯光、房间 |
| 摄像机 | `core/CameraController.ts` | 固定第一人称视角 + idle 微晃 |
| 球引擎 | `engine/BallEngine.ts` | 飞行轨迹、弹台物理、拖影渲染 |
| 节奏引擎 | `engine/RhythmEngine.ts` | WebAudio 高精度时序调度 |
| 音效 | `engine/SoundManager.ts` | 击球声、弹台声、3D 空间化 |
| 训练模式 | `modes/TrainingModes.ts` | 落点策略、节奏变化逻辑 |
| 控制面板 | `ui/ControlPanel.tsx` | BPM 调节、模式切换、计数显示 |

---

## 三、场景设计

### 球台规格（ITTF 标准）

| 参数 | 数值 |
|------|------|
| 长 | 2.74 m |
| 宽 | 1.525 m |
| 台面高 | 0.76 m |
| 台厚 | 0.04 m |
| 网高 | 0.1525 m |
| 球径 | 0.04 m（半径 0.02） |

所有几何体用 Three.js 程序化生成，无需外部模型文件。

### 摄像机参数

```
position: (0, 1.65, 1.45)   // 近端台边，站立眼高
lookAt:   (0, 0.82, -1.0)   // 略俯视对侧台面
fov: 60
```

idle 微晃公式：
```
y = 1.65 + sin(t × 0.7) × 0.003
x = sin(t × 0.45) × 0.002
```

### 灯光配置

| 类型 | 参数 | 作用 |
|------|------|------|
| HemisphereLight | sky: #d0d8f0, ground: #303030, intensity: 0.5 | 冷色调环境光 |
| DirectionalLight × 1 | color: #fff8e7, intensity: 1.4, pos: (-0.5, 5, -1.5) | 主顶灯，投阴影 |
| DirectionalLight × 1 | color: #d0e8ff, intensity: 0.5, pos: (2, 3, 1) | 侧面补光 |

阴影：`PCFSoftShadowMap`，分辨率 `1024 × 1024`。

---

## 四、球引擎设计

### 飞行轨迹

球生成于对侧台面落点上方，赋予初速度后做简化抛体运动。

```
重力加速度: 9.8 × 0.42（缩放，让视觉节奏舒适）
每帧: velocity.y -= g × deltaTime
每帧: position += velocity × deltaTime
```

重力缩放系数 `0.42` 是视觉调优的关键参数，使飞行时间约 0.7s，弧顶高度约台面上 35cm。

### 旋转类型对轨迹的影响

| 旋转 | 初速影响 | 弹跳影响 |
|------|------|------|
| topspin（上旋） | vz × 1.12, vy × 0.82 | vz × 1.18, vy × 0.75（压低加速） |
| backspin（下旋） | vz × 0.88, vy × 1.18 | vz × 0.72, vy × 1.1（偏高减速） |
| sidespin_left | vx -= 0.4 | vx -= 0.3 |
| sidespin_right | vx += 0.4 | vx += 0.3 |
| flat（平击） | 无修正 | 无修正 |

### 弹台检测

```
if position.y <= TABLE_Y + BALL_RADIUS:
    velocity.y = |velocity.y| × 0.82   // 弹性系数
    velocity.x × 0.97                   // 横向摩擦
    velocity.z × 0.97
    触发 onBounce 回调（播放音效）
```

### 拖影系统

5 个半透明小球，跟随主球历史位置：
```
opacity[i] = (1 - i/5) × 0.18
radius[i] = 0.02 × (1 - i × 0.1)
```

---

## 五、节奏引擎设计

### 为什么不用 setInterval

浏览器 `setInterval` 受主线程阻塞影响，误差可达 10~50ms。
`AudioContext.currentTime` 是高精度硬件时钟，误差 < 1ms。

### 调度机制

```
提前窗口: 100ms
检查间隔: 25ms (setTimeout)

schedule():
  while nextHitTime < audioCtx.currentTime + 0.1:
    emit(nextHitTime)
    nextHitTime += (60 / BPM) × pattern[i]
  setTimeout(schedule, 25)
```

### 节奏模式（pattern 数组）

| 模式 | pattern | 效果 |
|------|---------|------|
| 固定节奏 | `[1]` | 每拍等间隔 |
| 快慢变节奏 | `[0.5, 1.5]` | 一快一慢交替 |
| 三连击 | `[0.67, 0.67, 0.67]` | 三连快球 |

### 发球时序对齐

RhythmEngine 触发事件时携带 `scheduledTime`（AudioContext 绝对时间），BallEngine 通过以下公式计算 setTimeout 延迟：

```
delayMs = max(0, (scheduledTime - audioCtx.currentTime) × 1000 - 5)
```

保证球的视觉出现与音效严格同步。

---

## 六、训练模式

### 落点区域定义

```
正手位: x = +0.38
中  路: x =  0.00
反手位: x = -0.38
对侧弹起 Z: -0.85（± 随机扰动 0.1）
```

### 模式一：单点固定

热身用。固定落点，稳定 BPM，纯上旋球。

### 模式二：三点移动

随机选取三个落点区域，约束条件：**不允许连续两次命中同一区域**。
支持配置正手:中路:反手的概率比例（默认 1:1:1）。

### 模式三：速度递增

```
初始 BPM: 60
每 10 球: +5 BPM
上限: 130 BPM
```

每次 BPM 变化时同步更新 RhythmEngine，无需重启节奏循环。

### 模式四：突发变线

```
同侧连续计数: sameCount
阈值: 3

if sameCount >= 3:
  强制切换到另一侧
  sameCount = 0
else:
  70% 概率继续同侧
  30% 概率随机换侧
```

训练目的：打破惯性预判，模拟对手突然变线。

---

## 七、音效系统

使用 WebAudio API 合成音效，无需音频文件。

### 击球声

```
OscillatorNode: sine, 1200Hz → 600Hz (60ms)
GainNode: 0.4 → 0 (80ms)
+ 白噪声 burst（模拟球拍摩擦感）
空间化: PannerNode.setPosition(x, 0.9, z)
```

### 弹台声

```
OscillatorNode: sine, 300Hz → 100Hz (50ms)
GainNode: 0.35 → 0 (70ms)
空间化: PannerNode.setPosition(落点 x, 0.76, 落点 z)
```

---

## 八、性能指标

| 指标 | 目标 | 现状 |
|------|------|------|
| 帧率 | 60 FPS | 中端 MacBook 稳定 60 |
| 节奏精度 | < 5ms | < 1ms（WebAudio） |
| 构建体积 | — | 707KB（含 Three.js） |
| 模块数量 | — | 37 个 |

---

## 九、目录结构

```
pingpang/
├── src/
│   ├── core/
│   │   ├── SceneBuilder.ts      # 球台 + 灯光 + 房间
│   │   └── CameraController.ts  # 固定视角 + idle 晃动
│   ├── engine/
│   │   ├── BallEngine.ts        # 飞行物理 + 拖影
│   │   ├── RhythmEngine.ts      # WebAudio 节拍调度
│   │   └── SoundManager.ts      # 音效合成 + 空间化
│   ├── modes/
│   │   └── TrainingModes.ts     # 4 个训练模式策略
│   ├── ui/
│   │   └── ControlPanel.tsx     # 控制面板
│   └── main.tsx                 # 入口 + 模块协调
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 十、未来升级路径

### v2.0 — 手机传感器交互

手机作为无线球拍，通过局域网 WebSocket 传输传感器数据：

```
手机浏览器（DeviceMotion + DeviceOrientation）
        ↓ WebSocket（局域网，延迟 1~3ms）
PC 浏览器（判断击球时机、正反手）
```

可识别维度：
- `gamma` 角度 → 正手 / 反手判断
- 加速度峰值 → 击球时机检测
- 峰值量级 → 力度估算

接口预留（当前为空实现）：
```typescript
rhythmEngine.onHitExpected((expectedTime, targetZone) => {
  // v2.0: 比对传感器数据，给出命中评分
})
```

### v3.0 — 数据分析

- 反应时间记录（来球可见 → 身体响应）
- 正反手命中率统计
- 训练历史热力图

### v4.0 — VR 模式

Three.js 原生支持 WebXR，现有场景可直接接入，摄像机替换为 VR 双目即可。

---

## 十一、开发与运行

```bash
# 安装依赖
npm install

# 开发模式（含热更新）
npm run dev
# → http://localhost:5173

# 生产构建
npm run build

# 类型检查
npx tsc --noEmit
```
