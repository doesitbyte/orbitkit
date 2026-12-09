import { useState } from 'react'
import { engine, world } from '../engine'
import { BLACK_HOLE_COLOR, type BodyInit, KIND_LABEL, KIND_ORDER, Kind, type RGB, type Vec3, blackHoleRadius, starColor } from '../sim/bodies'
import { circularVelocity, elementsOf, orbitNormal, posOf, velOf } from '../sim/orbit'
import { useUI } from '../store/ui'
import {
  type FieldUnit,
  fmtAngle,
  fmtDistance,
  fmtDuration,
  fmtMass,
  fmtNum,
  fmtSpeedKms,
  massUnit,
  positionUnit,
  radiusUnit,
  velocityUnit,
} from './format'

const toHex = (c: RGB) =>
  `#${c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`
const fromHex = (h: string): RGB => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255]

/**
 * A number input that shows the live value until focused. While focused the simulation pauses
 * (so the value can't change under you); Enter or blur applies, Escape cancels.
 */
function NumberField({
  value,
  unit,
  onCommit,
  min,
  digits = 6,
}: {
  value: number
  unit: FieldUnit
  onCommit: (sim: number) => void
  min?: number
  digits?: number
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? fmtNum(unit.toDisplay(value), digits).replace(/,/g, '')
  const commit = () => {
    if (draft !== null) {
      const v = Number(draft)
      if (Number.isFinite(v) && (min === undefined || v > min)) onCommit(unit.fromDisplay(v))
    }
    setDraft(null)
    useUI.getState().setEditing(false)
  }
  return (
    <input
      type="text"
      inputMode="decimal"
      className="num"
      value={shown}
      onFocus={(e) => {
        useUI.getState().setEditing(true)
        setDraft(shown)
        requestAnimationFrame(() => e.target.select())
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') {
          setDraft(null)
          useUI.getState().setEditing(false)
          requestAnimationFrame(() => (e.target as HTMLInputElement).blur())
        }
      }}
    />
  )
}

function UnitInput(props: { value: number; unit: FieldUnit; onCommit: (v: number) => void; min?: number }) {
  return (
    <div className="unit-input">
      <NumberField {...props} />
      <span>{props.unit.label}</span>
    </div>
  )
}

function VecField({ value, unit, onCommit }: { value: Vec3; unit: FieldUnit; onCommit: (v: Vec3) => void }) {
  return (
    <div>
      <div className="vec3">
        {[0, 1, 2].map((a) => (
          <NumberField
            key={a}
            digits={4}
            value={value[a]}
            unit={unit}
            onCommit={(v) => {
              const next: Vec3 = [...value]
              next[a] = v
              onCommit(next)
            }}
          />
        ))}
      </div>
    </div>
  )
}

export function Inspector() {
  const selectedId = useUI((s) => s.selectedId)
  const units = useUI((s) => s.settings.units)
  useUI((s) => s.tick)
  const ui = useUI.getState()

  const i = selectedId !== null ? world.indexOf(selectedId) : -1
  if (i < 0 || selectedId === null) return null
  const body = world.bodyAt(i)
  const h = engine.hierarchy
  const p = i < h.parent.length ? h.parent[i] : -1
  const parentOk = p >= 0 && p < world.count
  const el = parentOk ? elementsOf(world, i, p) : null
  const ppos: Vec3 = parentOk ? posOf(world, p) : [0, 0, 0]
  const pvel: Vec3 = parentOk ? velOf(world, p) : [0, 0, 0]
  const relPos: Vec3 = [body.pos[0] - ppos[0], body.pos[1] - ppos[1], body.pos[2] - ppos[2]]
  const relVel: Vec3 = [body.vel[0] - pvel[0], body.vel[1] - pvel[1], body.vel[2] - pvel[2]]

  const posUnit = positionUnit(units, Math.hypot(...relPos))

  const update = (patch: Partial<Omit<BodyInit, 'id'>>) => {
    world.update(selectedId, patch)
    engine.refreshHierarchy()
    ui.bumpTick()
  }

  const setKind = (k: Kind) => {
    if (k === Kind.BlackHole) update({ kind: k, radius: blackHoleRadius(body.mass), color: [...BLACK_HOLE_COLOR] })
    else if (k === Kind.Star && body.kind !== Kind.Star) update({ kind: k, color: starColor(body.mass) })
    else update({ kind: k })
  }

  const circularize = () => {
    if (!parentOk) return
    const n = orbitNormal(world, i, h)
    update({ vel: circularVelocity(world, p, body.pos, n, true, body.mass) })
  }

  return (
    <div className="panel inspector" aria-label="Inspector">
      <div className="inspector-head">
        <input type="color" value={toHex(body.color)} onChange={(e) => update({ color: fromHex(e.target.value) })} title="Colour" disabled={body.kind === Kind.BlackHole} />
        <input
          type="text"
          defaultValue={body.name}
          key={`${selectedId}-${body.name}`}
          onFocus={() => ui.setEditing(true)}
          onBlur={(e) => {
            ui.setEditing(false)
            const v = e.target.value.trim()
            if (v && v !== body.name) update({ name: v.slice(0, 40) })
          }}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          aria-label="Name"
        />
        <button className="icon-btn" onClick={() => ui.select(null)} aria-label="Close inspector" title="Close (Esc)">
          ✕
        </button>
      </div>

      <div className="field-grid">
        <div className="label-cell">Type</div>
        <select value={body.kind} onChange={(e) => setKind(Number(e.target.value) as Kind)}>
          {KIND_ORDER.map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
        <div className="label-cell">Mass</div>
        <UnitInput
          value={body.mass}
          unit={massUnit(units, body.mass)}
          min={0}
          onCommit={(m) => update(body.kind === Kind.BlackHole ? { mass: m, radius: blackHoleRadius(m) } : { mass: m })}
        />
        <div className="label-cell">Radius</div>
        <UnitInput value={body.radius} unit={radiusUnit(units)} min={0} onCommit={(r) => update({ radius: r })} />
      </div>

      <div className="section-title">
        <span>{parentOk ? `Position & velocity relative to ${world.names[p]}` : 'Position & velocity'}</span>
      </div>
      <div className="field-grid">
        <div className="label-cell">Pos ({posUnit.label})</div>
        <VecField value={relPos} unit={posUnit} onCommit={(v) => update({ pos: [ppos[0] + v[0], ppos[1] + v[1], ppos[2] + v[2]] })} />
        <div className="label-cell">Vel ({velocityUnit(units).label})</div>
        <VecField value={relVel} unit={velocityUnit(units)} onCommit={(v) => update({ vel: [pvel[0] + v[0], pvel[1] + v[1], pvel[2] + v[2]] })} />
      </div>

      <div className="section-title">
        <span>Orbit</span>
        {el && <span className="badge" style={el.bound ? undefined : { background: 'rgba(255,122,122,.15)', color: '#ff9a8a' }}>{el.bound ? 'bound' : 'escaping'}</span>}
      </div>
      {el ? (
        <div className="stat-grid num">
          <span>Orbits</span>
          <span>{world.names[p]}</span>
          <span>Distance</span>
          <span>{fmtDistance(el.distance, units)}</span>
          <span>Speed</span>
          <span>{fmtSpeedKms(el.speed, units)}</span>
          <span>Period</span>
          <span>{fmtDuration(el.period, units)}</span>
          <span>Eccentricity</span>
          <span>{fmtNum(el.e, 3)}</span>
          <span>Inclination</span>
          <span>{fmtAngle(el.inclination)}</span>
          <span>Periapsis</span>
          <span>{fmtDistance(el.periapsis, units)}</span>
          <span>Apoapsis</span>
          <span>{fmtDistance(el.apoapsis, units)}</span>
        </div>
      ) : (
        <div className="dim" style={{ fontSize: 12 }}>
          Not orbiting anything heavier. {fmtMass(body.mass, units)}, moving at {fmtSpeedKms(Math.hypot(...body.vel), units)}.
        </div>
      )}

      <div className="button-row">
        <button onClick={() => ui.focus(selectedId)} title="Follow this body (F)">
          Focus
        </button>
        <button onClick={circularize} disabled={!parentOk} title="Set a circular orbit around its parent, keeping the plane and direction">
          Circularize
        </button>
        <button className="danger" onClick={() => engine.removeBody(selectedId)} title="Delete (Del)">
          Delete
        </button>
      </div>
    </div>
  )
}
