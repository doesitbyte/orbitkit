import { engine, world } from '../engine'
import { MAX_SPEED, MIN_SPEED, useUI } from '../store/ui'
import { fmtSimTime, fmtSpeed } from './format'

const LOG_MIN = Math.log10(MIN_SPEED)
const LOG_MAX = Math.log10(MAX_SPEED)

export function TimeBar() {
  const playing = useUI((s) => s.playing)
  const speed = useUI((s) => s.speed)
  const slowed = useUI((s) => s.simSlowed)
  const editing = useUI((s) => s.editing)
  useUI((s) => s.tick) // re-render as time passes
  const { togglePlaying, setSpeed } = useUI.getState()

  return (
    <div className="panel timebar">
      <button className="icon-btn" onClick={togglePlaying} title={playing ? 'Pause (Space)' : 'Play (Space)'} aria-label={playing ? 'Pause' : 'Play'}>
        {playing ? '❚❚' : '▶'}
      </button>
      <button className="icon-btn" onClick={() => engine.step()} disabled={playing} title="Step one frame (.)" aria-label="Step">
        ▶❙
      </button>
      <div className="timebar-clock num" title="Simulated time since this system started">
        {fmtSimTime(world.time)}
      </div>
      <input
        className="speed-slider"
        type="range"
        min={0}
        max={1000}
        value={((Math.log10(speed) - LOG_MIN) / (LOG_MAX - LOG_MIN)) * 1000}
        onChange={(e) => setSpeed(10 ** (LOG_MIN + (Number(e.target.value) / 1000) * (LOG_MAX - LOG_MIN)))}
        title="Simulation speed ([ and ])"
        aria-label="Simulation speed"
      />
      <div className="timebar-speed num">{fmtSpeed(speed)}</div>
      {editing && <div className="badge">paused while editing</div>}
      {slowed && !editing && (
        <div className="badge warn" title="Too much physics for one frame; the simulation is running slower than requested">
          sim slowed to keep up
        </div>
      )}
    </div>
  )
}
