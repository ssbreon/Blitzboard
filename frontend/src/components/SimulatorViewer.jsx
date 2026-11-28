import { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Download, Pause, Play, RotateCcw, X } from 'lucide-react'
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
  const [simReady, setSimReady] = useState(false)
  const [simState, setSimState] = useState('idle')
  const [speed, setSpeed] = useState(1)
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

  if (!open) return null

  return (
    <div className="simulator-viewer-backdrop" role="dialog" aria-modal="true" aria-label="3D Play Simulator">
      <div className="simulator-viewer-dialog">
        <header className="simulator-viewer-header">
          <div className="simulator-viewer-title">
            <h2>3D Play Simulator</h2>
            <span className="simulator-viewer-badge">{record?.name || 'Untitled Play'}</span>
            <span className="simulator-viewer-status">{simReady ? `Unity: ${simState}` : 'Awaiting WebGL build'}</span>
          </div>
          <div className="simulator-viewer-actions">
            <button type="button" className="secondary-button" onClick={handleCopyJson} title="Copy simulation JSON for Unity Editor">
              <Copy size={15} aria-hidden="true" />
              <span>{copied ? 'Copied!' : 'Copy JSON'}</span>
            </button>
            <button type="button" className="secondary-button" onClick={handleDownloadJson} title="Download simulation JSON fixture">
              <Download size={15} aria-hidden="true" />
              <span>Download JSON</span>
            </button>
            <DialogCloseButton onClick={onClose} label="Close 3D simulator" />
          </div>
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

        <footer className="simulator-viewer-controls">
          <div className="simulator-viewer-playback">
            <button
              type="button"
              onClick={() => postToUnity(simState === 'playing' ? 'PauseSimulation' : 'PlaySimulation')}
              disabled={!simReady}
            >
              {simState === 'playing' ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
              <span>{simState === 'playing' ? 'Pause' : 'Play'}</span>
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
        </footer>
      </div>
    </div>
  )
}
