import React from 'react'
import type { ModeName } from '../modes/TrainingModes'

interface Props {
  running: boolean
  bpm: number
  mode: ModeName
  ballCount: number
  singleZone: 'forehand' | 'center' | 'backhand'
  threePointRatio: { forehand: number; center: number; backhand: number }
  rhythmPattern: 'steady' | 'swing' | 'triplet'
  shotModel: 'serve' | 'return'
  arcHeight: number
  nearArcHeight: number
  startBehind: number
  onStart: () => void
  onStop: () => void
  onBPMChange: (bpm: number) => void
  onModeChange: (mode: ModeName) => void
  onSingleZoneChange: (zone: 'forehand' | 'center' | 'backhand') => void
  onThreePointRatioChange: (ratio: { forehand: number; center: number; backhand: number }) => void
  onPatternChange: (pattern: 'steady' | 'swing' | 'triplet') => void
  onShotModelChange: (model: 'serve' | 'return') => void
  onArcHeightChange: (v: number) => void
  onNearArcHeightChange: (v: number) => void
  onStartBehindChange: (v: number) => void
}

const MODES: { value: ModeName; label: string; desc: string }[] = [
  { value: 'single', label: '单点固定', desc: '热身 · 稳定节奏' },
  { value: 'three_point', label: '三点移动', desc: '正手 / 中路 / 反手交替' },
  { value: 'speed_ramp', label: '速度递增', desc: '每10球 +5 BPM' },
  { value: 'sudden_switch', label: '突发变线', desc: '连续3次后突然换侧' },
]

export const ControlPanel: React.FC<Props> = ({
  running, bpm, mode, ballCount,
  singleZone, threePointRatio, rhythmPattern,
  shotModel, arcHeight, nearArcHeight, startBehind,
  onStart, onStop, onBPMChange, onModeChange,
  onSingleZoneChange, onThreePointRatioChange, onPatternChange,
  onShotModelChange, onArcHeightChange, onNearArcHeightChange, onStartBehindChange,
}) => {
  return (
    <div style={styles.panel}>
      {/* 标题 */}
      <div style={styles.title}>乒乓节奏训练</div>

      {/* 球计数 */}
      <div style={styles.counter}>{ballCount}</div>
      <div style={styles.counterLabel}>来球数</div>

      {/* BPM 控制 */}
      <div style={styles.section}>
        <div style={styles.label}>
          节奏 BPM
          <span style={styles.bpmValue}>{bpm}</span>
        </div>
        <input
          type="range"
          min={40}
          max={140}
          value={bpm}
          onChange={e => onBPMChange(Number(e.target.value))}
          style={styles.slider}
          disabled={running && mode === 'speed_ramp'}
        />
        <div style={styles.bpmHints}>
          <span>40</span><span>慢</span><span>中</span><span>快</span><span>140</span>
        </div>
      </div>

      {/* 节奏模式 */}
      <div style={styles.section}>
        <div style={styles.label}>节奏模式</div>
        <div style={styles.row}>
          {([
            { value: 'steady', label: '固定' },
            { value: 'swing', label: '快慢' },
            { value: 'triplet', label: '三连' },
          ] as const).map(p => (
            <button
              key={p.value}
              onClick={() => !running && onPatternChange(p.value)}
              style={{
                ...styles.miniBtn,
                background: rhythmPattern === p.value ? 'rgba(50,180,100,0.25)' : 'rgba(255,255,255,0.05)',
                borderColor: rhythmPattern === p.value ? '#32b464' : 'rgba(255,255,255,0.15)',
                cursor: running ? 'not-allowed' : 'pointer',
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* 轨迹模型 */}
      <div style={styles.section}>
        <div style={styles.label}>来球模型</div>
        <div style={styles.row}>
          {([
            { value: 'return', label: '直接落我桌' },
            { value: 'serve', label: '对方先一跳' },
          ] as const).map(p => (
            <button
              key={p.value}
              onClick={() => !running && onShotModelChange(p.value)}
              style={{
                ...styles.miniBtn,
                background: shotModel === p.value ? 'rgba(50,180,100,0.25)' : 'rgba(255,255,255,0.05)',
                borderColor: shotModel === p.value ? '#32b464' : 'rgba(255,255,255,0.15)',
                cursor: running ? 'not-allowed' : 'pointer',
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* 轨迹参数 */}
      <div style={styles.section}>
        <div style={styles.label}>弧线高度（来球）</div>
        <input
          type="range"
          min={0}
          max={0.30}
          step={0.01}
          value={arcHeight}
          onChange={e => onArcHeightChange(Number(e.target.value))}
          style={styles.slider}
        />
        <div style={styles.hintSmall}>{arcHeight === 0 ? '贴网' : arcHeight <= 0.05 ? '低平' : arcHeight <= 0.12 ? '中弧线' : '高弧线'} · 过网 +{(arcHeight * 100).toFixed(0)}cm</div>
      </div>
      <div style={styles.section}>
        <div style={styles.label}>弧线高度（发球）</div>
        <input
          type="range"
          min={0}
          max={0.25}
          step={0.01}
          value={nearArcHeight}
          onChange={e => onNearArcHeightChange(Number(e.target.value))}
          style={styles.slider}
        />
        <div style={styles.hintSmall}>{nearArcHeight === 0 ? '贴网' : nearArcHeight <= 0.05 ? '低平' : nearArcHeight <= 0.10 ? '中弧线' : '高弧线'} · 过网 +{(nearArcHeight * 100).toFixed(0)}cm</div>
      </div>
      <div style={styles.section}>
        <div style={styles.label}>起球位置</div>
        <input
          type="range"
          min={0.2}
          max={1.0}
          step={0.05}
          value={startBehind}
          onChange={e => onStartBehindChange(Number(e.target.value))}
          style={styles.slider}
        />
        <div style={styles.hintSmall}>距端线 {startBehind.toFixed(2)} m</div>
      </div>

      {/* 模式选择 */}
      <div style={styles.section}>
        <div style={styles.label}>训练模式</div>
        {MODES.map(m => (
          <div
            key={m.value}
            onClick={() => !running && onModeChange(m.value)}
            style={{
              ...styles.modeBtn,
              background: mode === m.value ? 'rgba(50,180,100,0.25)' : 'rgba(255,255,255,0.05)',
              borderColor: mode === m.value ? '#32b464' : 'rgba(255,255,255,0.15)',
              cursor: running ? 'not-allowed' : 'pointer',
              opacity: running && mode !== m.value ? 0.4 : 1,
            }}
          >
            <span style={styles.modeName}>{m.label}</span>
            <span style={styles.modeDesc}>{m.desc}</span>
          </div>
        ))}
      </div>

      {/* 单点模式配置 */}
      {mode === 'single' && (
        <div style={styles.section}>
          <div style={styles.label}>落点区域</div>
          <div style={styles.row}
          >
            {(['forehand', 'center', 'backhand'] as const).map(z => (
              <button
                key={z}
                onClick={() => !running && onSingleZoneChange(z)}
                style={{
                  ...styles.miniBtn,
                  background: singleZone === z ? 'rgba(50,180,100,0.25)' : 'rgba(255,255,255,0.05)',
                  borderColor: singleZone === z ? '#32b464' : 'rgba(255,255,255,0.15)',
                  cursor: running ? 'not-allowed' : 'pointer',
                }}
              >
                {z === 'forehand' ? '正手' : z === 'center' ? '中路' : '反手'}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 三点模式配置 */}
      {mode === 'three_point' && (
        <div style={styles.section}>
          <div style={styles.label}>落点比例</div>
          {(['forehand', 'center', 'backhand'] as const).map(k => (
            <div key={k} style={styles.ratioRow}>
              <span style={styles.ratioLabel}>{k === 'forehand' ? '正手' : k === 'center' ? '中路' : '反手'}</span>
              <input
                type="range"
                min={1}
                max={5}
                value={threePointRatio[k]}
                onChange={e => {
                  if (running) return
                  onThreePointRatioChange({
                    ...threePointRatio,
                    [k]: Number(e.target.value),
                  })
                }}
                style={styles.slider}
                disabled={running}
              />
              <span style={styles.ratioValue}>{threePointRatio[k]}</span>
            </div>
          ))}
        </div>
      )}

      {/* 开始/停止 */}
      <button
        onClick={running ? onStop : onStart}
        style={{
          ...styles.mainBtn,
          background: running
            ? 'linear-gradient(135deg, #c0392b, #e74c3c)'
            : 'linear-gradient(135deg, #27ae60, #2ecc71)',
        }}
      >
        {running ? '■ 停止训练' : '▶ 开始训练'}
      </button>

      {/* 提示 */}
      {!running && (
        <div style={styles.hint}>选择模式后点击开始</div>
      )}
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  panel: {
    position: 'fixed',
    right: 12,
    top: 12,
    width: 220,
    maxHeight: 'calc(100vh - 24px)',
    overflowY: 'auto',
    background: 'rgba(10, 14, 20, 0.88)',
    backdropFilter: 'blur(12px)',
    border: '1px solid rgba(255,255,255,0.12)',
    borderRadius: 16,
    padding: '20px 16px',
    color: '#fff',
    fontFamily: '-apple-system, "PingFang SC", sans-serif',
    zIndex: 100,
    userSelect: 'none',
  },
  title: {
    fontSize: 15,
    fontWeight: 600,
    textAlign: 'center',
    color: '#aee',
    marginBottom: 16,
    letterSpacing: 2,
  },
  counter: {
    fontSize: 52,
    fontWeight: 700,
    textAlign: 'center',
    color: '#2ecc71',
    lineHeight: 1,
    fontVariantNumeric: 'tabular-nums',
  },
  counterLabel: {
    fontSize: 11,
    color: '#888',
    textAlign: 'center',
    marginBottom: 18,
    marginTop: 2,
  },
  section: {
    marginBottom: 16,
  },
  label: {
    fontSize: 12,
    color: '#aaa',
    marginBottom: 8,
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bpmValue: {
    fontSize: 20,
    fontWeight: 700,
    color: '#fff',
  },
  slider: {
    width: '100%',
    accentColor: '#2ecc71',
    cursor: 'pointer',
  },
  bpmHints: {
    display: 'flex',
    justifyContent: 'space-between',
    fontSize: 10,
    color: '#555',
    marginTop: 4,
  },
  row: {
    display: 'flex',
    gap: 6,
  },
  miniBtn: {
    flex: 1,
    padding: '6px 0',
    borderRadius: 6,
    border: '1px solid',
    fontSize: 11,
    color: '#ddd',
    background: 'rgba(255,255,255,0.05)',
  },
  ratioRow: {
    display: 'grid',
    gridTemplateColumns: '36px 1fr 18px',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  ratioLabel: {
    fontSize: 11,
    color: '#888',
  },
  ratioValue: {
    fontSize: 11,
    color: '#aaa',
    textAlign: 'right',
  },
  modeBtn: {
    display: 'flex',
    flexDirection: 'column',
    padding: '8px 10px',
    borderRadius: 8,
    border: '1px solid',
    marginBottom: 6,
    transition: 'all 0.15s',
  },
  modeName: {
    fontSize: 13,
    fontWeight: 600,
    color: '#eee',
  },
  modeDesc: {
    fontSize: 10,
    color: '#888',
    marginTop: 2,
  },
  mainBtn: {
    width: '100%',
    padding: '12px 0',
    border: 'none',
    borderRadius: 10,
    color: '#fff',
    fontSize: 14,
    fontWeight: 700,
    cursor: 'pointer',
    letterSpacing: 1,
    marginTop: 4,
  },
  hint: {
    textAlign: 'center',
    fontSize: 11,
    color: '#555',
    marginTop: 10,
  },
  hintSmall: {
    fontSize: 10,
    color: '#666',
    marginTop: 4,
    textAlign: 'right',
  },
}
