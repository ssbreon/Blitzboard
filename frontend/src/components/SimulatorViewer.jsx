import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Copy, Download, Eye, EyeOff, Pause, Play, Rewind, RotateCcw } from 'lucide-react'
import { buildSimulationPayload } from '../utils/simulatorContract'
import { DialogCloseButton } from './DialogCloseButton'

const SIMULATOR_IFRAME_SRC = '/simulator/index.html'
const PLAYBACK_SPEEDS = [0.5, 1, 1.5]

/**
 * Modal/drawer host for the Unity WebGL 3D simulator.
 * Communicates with the embedded Unity build over `window.postMessage` and also
 * lets coaches copy or download the v1.0 play JSON for Unity Editor testing.
 */
export function SimulatorViewer({ open, onClose, record, perspective, losPercent, markers, drawings }) {
  const iframeRef = useRef(null)
  const isScrubbingRef = useRef(false)
  const [simReady, setSimReady] = useState(false)
  const [simState, setSimState] = useState('idle')
  const [speed, setSpeed] = useState(1)
  const [showLabels, setShowLabels] = useState(true)
  const [timeline, setTimeline] = useState({ currentTime: 0, duration: 0 })
  const [warnings, setWarnings] = useState([])
  const [copied, setCopied] = useState(false)
  const [buildMissing, setBuildMissing] = useState(false)

  const payload = useMemo(
    () => buildSimulationPayload({ record, perspective, losPercent, markers, drawings }),
    [record, perspective, losPercent, markers, drawings],
  )
  const payloadJson = useMemo(() => JSON.stringify(payload, null, 2), [payload])

  useEffect(() => {
    if (!open) return undefined
    setSimReady(false)
    setSimState('idle')
    setTimeline({ currentTime: 0, duration: 0 })
    setWarnings([])
    setBuildMissing(false)

    // Probe whether a local WebGL build is present so we can show setup guidance if missing.
    let cancelled = false
    fetch(SIMULATOR_IFRAME_SRC, { method: 'HEAD' })
      .then((res) => {
        if (!cancelled && !res.ok) setBuildMissing(true)
      })
      .catch(() => {
        if (!cancelled) setBuildMissing(true)
      })
    return () => {
      cancelled = true
    }
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    function handleMessage(event) {
      if (event.source !== iframeRef.current?.contentWindow) return
      const data = event.data
      if (!data || typeof data !== 'object') return
      if (data.type === 'OnSimulatorReady') {
        setSimReady(true)
        setBuildMissing(false)
      } else if (data.type === 'OnPlayStateChanged' && typeof data.state === 'string') {
        setSimState(data.state)
      } else if (data.type === 'OnTimelineUpdate') {
        if (isScrubbingRef.current && !data.isScrubbing) return
        setTimeline({
          currentTime: typeof data.currentTime === 'number' ? data.currentTime : 0,
          duration: typeof data.duration === 'number' ? data.duration : 0,
        })
      } else if (data.type === 'OnRuleWarning' && data.warning) {
        setWarnings((current) => [...current, data.warning])
      }
    }
    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [open])

  function postToUnity(type, extra = {}) {
    const target = iframeRef.current?.contentWindow
    if (!target) return
    target.postMessage({ type, ...extra }, window.location.origin)
  }

  useEffect(() => {
    if (!open || !simReady) return
    postToUnity('LoadPlay', { payload })
  }, [open, simReady, payload])

  useEffect(() => {
    if (!open || !simReady) return
    postToUnity('SetPlaybackSpeed', { speed })
  }, [open, simReady, speed])

  useEffect(() => {
    if (!open || !simReady) return
    postToUnity('SetMarkerLabelsVisible', { visible: showLabels })
  }, [open, simReady, showLabels])

  async function handleCopyJson() {
    try {
      await navigator.clipboard.writeText(payloadJson)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard may be unavailable in non-HTTPS or headless environments.
    }
  }

  function handleDownloadJson() {
    const blob = new Blob([payloadJson], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${(record?.name || 'blitzboard-play').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.sim.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  useEffect(() => {
    if (!open) return undefined
    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  return createPortal(
    <div
      className="print-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="simulator-viewer-title"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <section className="print-dialog simulator-viewer-dialog">
        <header className="print-dialog-chrome print-dialog-header">
          <h2 id="simulator-viewer-title"><Play size={20} aria-hidden="true" />3D Play Simulator</h2>
          <span className="print-dialog-subject">{record?.name || 'Untitled Play'}</span>
          <span className="simulator-viewer-status">{simReady ? `Unity: ${simState}` : 'Awaiting WebGL build'}</span>
          <span className="simulator-viewer-camera-hint">Drag: Orbit · Shift+Drag: Pan · Scroll: Zoom · 1/2/3: Presets</span>
          <div className="simulator-viewer-actions">
            <button type="button" className="secondary-button" onClick={handleCopyJson} title="Copy simulation JSON for Unity Editor">
              <Copy size={15} aria-hidden="true" />
              <span>{copied ? 'Copied!' : 'Copy JSON'}</span>
            </button>
            <button type="button" className="secondary-button" onClick={handleDownloadJson} title="Download simulation JSON fixture">
              <Download size={15} aria-hidden="true" />
              <span>Download JSON</span>
            </button>
          </div>
          <DialogCloseButton onClick={onClose} />
        </header>

        <div className="simulator-viewer-stage">
          {buildMissing ? (
            <div className="simulator-viewer-placeholder">
              <h3>Unity WebGL Build Not Found</h3>
              <p>
                No compiled WebGL build was found at <code>frontend/public/simulator/index.html</code>.
              </p>
              <p>
                Build your <code>Blitzboard-Simulator</code> Unity project for WebGL into{' '}
                <code>frontend/public/simulator/</code>, or use <strong>Copy JSON</strong> / <strong>Download JSON</strong> above
                to test this play directly in Unity Editor Play Mode.
              </p>
              <details>
                <summary>Preview exported JSON payload ({payload.players.length} players)</summary>
                <pre>{payloadJson}</pre>
              </details>
            </div>
          ) : (
            <iframe
              ref={iframeRef}
              className="simulator-viewer-iframe"
              src={SIMULATOR_IFRAME_SRC}
              title="Blitzboard 3D Unity WebGL Simulator"
              allow="fullscreen"
            />
          )}
        </div>

        {warnings.length > 0 && (
          <div className="simulator-viewer-warnings" role="status">
            <strong>Rule warnings:</strong> {warnings.join(' · ')}
          </div>
        )}

        <footer className="dialog-actions simulator-viewer-controls">
          <div className="simulator-viewer-playback">
            <button
              type="button"
              className="primary-button"
              onClick={() => postToUnity(simState === 'playing' ? 'PauseSimulation' : 'PlaySimulation')}
              disabled={!simReady}
            >
              {simState === 'playing' ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
              <span>{simState === 'playing' ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => postToUnity('RewindSimulation', { seconds: 2 })}
              disabled={!simReady || timeline.duration <= 0}
              title="Rewind 2 seconds"
            >
              <Rewind size={15} aria-hidden="true" />
              <span>-2s</span>
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => postToUnity('ResetSimulation')}
              disabled={!simReady}
            >
              <RotateCcw size={15} aria-hidden="true" />
              <span>Reset</span>
            </button>
          </div>
          <div className="simulator-viewer-timeline">
            <input
              type="range"
              aria-label="Simulation timeline scrubber"
              min={0}
              max={Math.max(0.01, timeline.duration)}
              step={0.02}
              value={Math.min(timeline.currentTime, Math.max(0.01, timeline.duration))}
              disabled={!simReady || timeline.duration <= 0}
              onPointerDown={() => { isScrubbingRef.current = true }}
              onPointerUp={() => { isScrubbingRef.current = false }}
              onTouchStart={() => { isScrubbingRef.current = true }}
              onTouchEnd={() => { isScrubbingRef.current = false }}
              onBlur={() => { isScrubbingRef.current = false }}
              onChange={(event) => {
                const time = Number(event.target.value)
                setTimeline((prev) => ({ ...prev, currentTime: time }))
                postToUnity('SeekTimeline', { time })
              }}
            />
            <span className="simulator-viewer-time">
              {timeline.currentTime.toFixed(1)}s / {timeline.duration.toFixed(1)}s
            </span>
          </div>
          <div className="simulator-viewer-speed" role="group" aria-label="Playback speed">
            <span>Speed:</span>
            {PLAYBACK_SPEEDS.map((option) => (
              <button
                key={option}
                type="button"
                className={speed === option ? 'active' : 'secondary-button'}
                disabled={!simReady}
                onClick={() => {
                  setSpeed(option)
                  postToUnity('SetPlaybackSpeed', { speed: option })
                }}
              >
                {option}x
              </button>
            ))}
          </div>
          <button
            type="button"
            className={showLabels ? 'simulator-viewer-toggle active' : 'secondary-button simulator-viewer-toggle'}
            aria-pressed={showLabels}
            disabled={!simReady}
            title={showLabels ? 'Hide player marker labels' : 'Show player marker labels'}
            onClick={() => setShowLabels((prev) => !prev)}
          >
            {showLabels ? <Eye size={15} aria-hidden="true" /> : <EyeOff size={15} aria-hidden="true" />}
            <span>Labels</span>
          </button>
          <button type="button" className="dialog-create primary-button" onClick={onClose}>Close</button>
        </footer>
      </section>
    </div>,
    document.body,
  )
}
