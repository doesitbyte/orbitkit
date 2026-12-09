import { useState } from 'react'
import { engine, world } from '../engine'
import { Kind } from '../sim/bodies'
import { useUI } from '../store/ui'

interface Node {
  id: number
  name: string
  color: string
  kind: Kind
  depth: number
  hasChildren: boolean
}

const css = (r: number, g: number, b: number) => `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`

/** Flatten the parent hierarchy into an indented list, children ordered by distance. */
function buildTree(collapsed: Set<number>): Node[] {
  const n = world.count
  const parent = engine.hierarchy.parent
  if (parent.length !== n) return []
  const children: number[][] = Array.from({ length: n + 1 }, () => [])
  for (let i = 0; i < n; i++) {
    const p = parent[i]
    children[p >= 0 && p < n ? p : n].push(i)
  }
  const dist = (i: number, p: number) =>
    p >= n ? world.mass[i] * -1 : Math.hypot(world.pos[i * 3] - world.pos[p * 3], world.pos[i * 3 + 1] - world.pos[p * 3 + 1], world.pos[i * 3 + 2] - world.pos[p * 3 + 2])
  const out: Node[] = []
  const visit = (i: number, depth: number) => {
    const id = world.ids[i]
    const kids = children[i]
    out.push({
      id,
      name: world.names[i],
      color: world.kind[i] === Kind.BlackHole ? '#000' : css(world.color[i * 3], world.color[i * 3 + 1], world.color[i * 3 + 2]),
      kind: world.kind[i] as Kind,
      depth,
      hasChildren: kids.length > 0,
    })
    if (collapsed.has(id)) return
    kids.sort((a, b) => dist(a, i) - dist(b, i))
    for (const c of kids) visit(c, depth + 1)
  }
  const roots = children[n].sort((a, b) => dist(a, n) - dist(b, n))
  for (const r of roots) visit(r, 0)
  return out
}

export function BodyList() {
  useUI((s) => s.tick)
  const selectedId = useUI((s) => s.selectedId)
  const focusId = useUI((s) => s.focusId)
  const [open, setOpen] = useState(true)
  const [collapsed, setCollapsed] = useState<Set<number>>(() => new Set())
  const ui = useUI.getState()
  const nodes = open ? buildTree(collapsed) : []

  const toggle = (id: number) => {
    const next = new Set(collapsed)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setCollapsed(next)
  }

  return (
    <div className="panel bodylist" style={open ? undefined : { flex: 'none' }}>
      <div className="bodylist-head section-title">
        <span>Bodies ({world.count})</span>
        <button className="icon-btn" style={{ width: 24, height: 20 }} onClick={() => setOpen(!open)} aria-label={open ? 'Collapse list' : 'Expand list'}>
          {open ? '−' : '+'}
        </button>
      </div>
      {open && (
        <div className="bodylist-items">
          {nodes.length === 0 && <div className="dim" style={{ padding: '4px 8px', fontSize: 12 }}>Empty. Pick a body type and place something.</div>}
          {nodes.map((n) => (
            <div
              key={n.id}
              className={`body-row${n.id === selectedId ? ' selected' : ''}`}
              style={{ paddingLeft: 6 + n.depth * 14 }}
              onClick={() => ui.select(n.id)}
              onDoubleClick={() => {
                ui.select(n.id)
                ui.focus(n.id)
              }}
              title="Click to select, double-click to follow"
            >
              <span
                style={{ width: 10, cursor: n.hasChildren ? 'pointer' : 'default', color: 'var(--text-dim)', fontSize: 9 }}
                onClick={(e) => {
                  if (!n.hasChildren) return
                  e.stopPropagation()
                  toggle(n.id)
                }}
              >
                {n.hasChildren ? (collapsed.has(n.id) ? '▸' : '▾') : ''}
              </span>
              <span className="swatch" style={{ background: n.color, boxShadow: n.kind === Kind.BlackHole ? '0 0 0 2px #ff9a40' : undefined }} />
              <span className="name">{n.name}</span>
              {n.id === focusId && <span className="focus-dot" title="Following">◉</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
