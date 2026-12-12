import { DEFAULT_SETTINGS, type TrailMode, type Units, useUI } from '../store/ui'

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="settings-row" title={hint}>
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

export function SettingsBody() {
  const s = useUI((st) => st.settings)
  const update = useUI.getState().updateSettings

  return (
    <>
      <div className="settings-group">
        <div className="section-title">Display</div>
        <label className="settings-row" title="0 = true scale (planets become invisible specks); higher exaggerates sizes">
          <span>Body size {s.sizeScale === 0 ? '(true scale)' : `(×${(s.sizeScale * 100).toFixed(0)}%)`}</span>
          <input type="range" min={0} max={1} step={0.01} value={s.sizeScale} onChange={(e) => update({ sizeScale: Number(e.target.value) })} />
        </label>
        <label className="settings-row" title="Bodies are never drawn smaller than this on screen">
          <span>Minimum size ({s.minPixels.toFixed(1)} px)</span>
          <input type="range" min={0.5} max={8} step={0.5} value={s.minPixels} onChange={(e) => update({ minPixels: Number(e.target.value) })} />
        </label>
        <label className="settings-row">
          <span>Trails</span>
          <select value={s.trails} onChange={(e) => update({ trails: e.target.value as TrailMode })}>
            <option value="all">All bodies</option>
            <option value="selected">Selected only</option>
            <option value="off">Off</option>
          </select>
        </label>
        <Toggle label="Labels" checked={s.labels} onChange={(labels) => update({ labels })} />
        <Toggle
          label="Shadows and eclipses"
          hint="Moons and planets cast shadows on each other (uses the drawn sizes)"
          checked={s.shadows}
          onChange={(shadows) => update({ shadows })}
        />
        <Toggle label="Glow (bloom)" hint="Turn off on slower machines" checked={s.bloom} onChange={(bloom) => update({ bloom })} />
        <Toggle label="Starfield" checked={s.starfield} onChange={(starfield) => update({ starfield })} />
      </div>

      <div className="settings-group">
        <div className="section-title">Simulation</div>
        <Toggle
          label="Collisions"
          hint="Off: bodies pass through each other instead of merging"
          checked={s.collisions}
          onChange={(collisions) => update({ collisions })}
        />
        <Toggle
          label="Pause while placing"
          hint="Freeze time while the Place or Launch tool is active"
          checked={s.pauseWhilePlacing}
          onChange={(pauseWhilePlacing) => update({ pauseWhilePlacing })}
        />
        <Toggle
          label="Camera follows rotation"
          hint="When following a body, turn the camera with its orbit (the parent appears to circle it)"
          checked={s.followRotation}
          onChange={(followRotation) => update({ followRotation })}
        />
      </div>

      <div className="settings-group">
        <div className="section-title">Units</div>
        <label className="settings-row">
          <span>Show values in</span>
          <select value={s.units} onChange={(e) => update({ units: e.target.value as Units })}>
            <option value="friendly">Friendly (AU, km/s, Earth/solar masses)</option>
            <option value="si">SI (m, m/s, kg)</option>
          </select>
        </label>
      </div>

      <button onClick={() => update({ ...DEFAULT_SETTINGS })}>Reset to defaults</button>
    </>
  )
}
