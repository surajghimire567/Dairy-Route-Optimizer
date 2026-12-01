import { useCallback, useId, useMemo, useState } from 'react'
import RouteMap from './RouteMap.jsx'

const VIEWS = [['mine', 'Mine'], ['optimized', 'Optimized'], ['both', 'Both']]

const km = (value) => Number.isFinite(value) ? `${value.toFixed(2)} km` : '—'
const difference = (mine, other) => Number.isFinite(mine) && Number.isFinite(other) ? mine - other : NaN
const signed = (value, decimals = 2) => {
  if (!Number.isFinite(value)) return '—'
  const rounded = Number(value.toFixed(decimals))
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(decimals)}`
}

function ReplayDifference({ mine, optimized }) {
  const mineKm = mine?.distance
  const optimizedKm = optimized?.distance
  const extraKm = difference(mineKm, optimizedKm)
  const extraPercent = optimizedKm > 0 ? extraKm / optimizedKm * 100 : NaN
  const fuelDifference = difference(mine?.fuel_cost, optimized?.fuel_cost)

  return (
    <div className="summary-card replay-difference">
      <h3>Route difference</h3>
      <dl>
        <div><dt>You</dt><dd>{km(mineKm)}</dd></div>
        <div><dt>Optimized</dt><dd>{km(optimizedKm)}</dd></div>
        <div><dt>{extraKm < 0 ? 'Distance difference' : 'Extra distance'}</dt>
          <dd>
            {Number.isFinite(extraKm) ? `${signed(extraKm)} km` : '—'}
            {Number.isFinite(extraPercent) && ` (${signed(extraPercent, 1)}%)`}
          </dd>
        </div>
        <div><dt>Est. fuel cost difference</dt><dd>{Number.isFinite(fuelDifference) ? `≈ ${signed(fuelDifference)}` : '—'}</dd></div>
      </dl>
      <p className="helper-text">
        Differences are your route minus Held–Karp. Distances are straight-line estimates, not road distances.
      </p>
    </div>
  )
}

export default function ReplayComparison({
  nodes,
  savedRoute,
  manualRoute,
  optimizedRoute,
  manualDirty,
  highlightedNodeId,
  onHighlightNode,
}) {
  const [view, setView] = useState('both')
  const [layout, setLayout] = useState('overlay')
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [resetToken, setResetToken] = useState(0)
  const [animationComplete, setAnimationComplete] = useState(false)
  const syncId = useId()
  const mine = savedRoute ?? manualRoute
  const mineOrder = mine?.order
  const optimizedOrder = optimizedRoute?.order
  const mineLabel = savedRoute ? 'Mine · Saved actual' : 'Mine · Entered order'
  const mineLayer = useMemo(() => mineOrder?.length > 1
    ? { id: 'mine', order: mineOrder, color: '#c4560d', dashed: true, label: mineLabel, distance: mine?.distance }
    : null, [mineOrder, mineLabel, mine?.distance])
  const optimizedLayer = useMemo(() => optimizedOrder?.length > 1
    ? { id: 'optimized', order: optimizedOrder, color: '#167d68', label: 'Optimized · Held–Karp', distance: optimizedRoute?.distance }
    : null, [optimizedOrder, optimizedRoute?.distance])

  const routes = useMemo(() => {
    if (view === 'mine' && mineLayer) return [mineLayer]
    if (view === 'optimized' && optimizedLayer) return [optimizedLayer]
    return [mineLayer, optimizedLayer].filter(Boolean)
  }, [mineLayer, optimizedLayer, view])
  const isUnavailable = (id) => (id === 'mine' && !(mineOrder?.length > 1))
    || (id === 'optimized' && !(optimizedOrder?.length > 1))
  const currentView = isUnavailable(view) ? 'both' : view
  const animation = useMemo(() => ({ playing, speed, resetToken }), [playing, speed, resetToken])
  const stopAnimation = useCallback(() => {
    setPlaying(false)
    setAnimationComplete(true)
  }, [])
  const toggleAnimation = () => {
    if (playing) {
      setPlaying(false)
      return
    }
    if (animationComplete) {
      setResetToken((value) => value + 1)
      setAnimationComplete(false)
    }
    setPlaying(true)
  }
  const resetAnimation = () => {
    setPlaying(false)
    setAnimationComplete(false)
    setResetToken((value) => value + 1)
  }
  const stopRows = useMemo(() => {
    const nodeById = new Map(nodes.map((node) => [node.id, node]))
    const positionsFor = (route) => new Map((route?.order ?? []).slice(1, -1)
      .map((nodeId, index) => [nodeById.get(nodeId)?.cafe_id, index + 1])
      .filter(([cafeId]) => cafeId != null))
    const minePositions = positionsFor(mine)
    const optimalPositions = positionsFor(optimizedRoute)
    return nodes.filter((node) => node.cafe_id != null).map((node) => {
      const minePosition = minePositions.get(node.cafe_id) ?? null
      const optimalPosition = optimalPositions.get(node.cafe_id) ?? null
      return {
        id: node.cafe_id,
        name: node.name,
        minePosition,
        optimalPosition,
        delta: minePosition != null && optimalPosition != null ? optimalPosition - minePosition : null,
      }
    }).sort((left, right) => (
      (left.minePosition ?? Infinity) - (right.minePosition ?? Infinity)
      || (left.optimalPosition ?? Infinity) - (right.optimalPosition ?? Infinity)
      || left.name.localeCompare(right.name)
    ))
  }, [mine, nodes, optimizedRoute])
  const sideBySideRoutes = [mineLayer, optimizedLayer]

  return (
    <section aria-labelledby="replay-map-title">
      <div className="map-heading replay-map-heading">
        <div>
          <p className="eyebrow">ROAD VIEW</p>
          <h2 id="replay-map-title">Your route vs. Held–Karp</h2>
        </div>
        <div className="replay-control-groups">
          <div className="mode-tabs replay-map-toggle" role="group" aria-label="Show routes on map">
            {VIEWS.map(([id, label]) => (
              <button key={id} type="button" className={currentView === id ? 'selected' : ''}
                aria-pressed={currentView === id} disabled={isUnavailable(id)}
                onClick={() => { setView(id); setLayout('overlay') }}>{label}</button>
            ))}
          </div>
          <div className="mode-tabs replay-layout-toggle" role="group" aria-label="Map layout">
            <button type="button" className={layout === 'overlay' ? 'selected' : ''}
              aria-pressed={layout === 'overlay'} onClick={() => setLayout('overlay')}>Overlay</button>
            <button type="button" className={layout === 'side' ? 'selected' : ''}
              aria-pressed={layout === 'side'} onClick={() => setLayout('side')}>Side-by-side</button>
          </div>
        </div>
      </div>
      <ReplayDifference mine={mine} optimized={optimizedRoute} />
      <p className="helper-text replay-map-note">
        {savedRoute
          ? 'Mine uses the saved actual route for this date.'
          : 'No actual route was saved for this date. Mine uses the last compared entered order.'}
        {!savedRoute && manualDirty && ' Select “Update comparison for this order” to include your edits.'}
        {routes.length === 2 && ' The stop numbers on the map follow Mine.'}
      </p>
      <div className="replay-animation-controls" role="group" aria-label="Route replay controls">
        <button type="button" className="secondary-button" disabled={sideBySideRoutes.every((route) => !route)}
          onClick={toggleAnimation}>{playing ? 'Pause replay' : 'Play replay'}</button>
        <button type="button" className="secondary-button" disabled={sideBySideRoutes.every((route) => !route)}
          onClick={resetAnimation}>Reset</button>
        <label>Speed
          <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
            <option value={0.5}>0.5×</option>
            <option value={1}>1×</option>
            <option value={2}>2×</option>
            <option value={4}>4×</option>
          </select>
        </label>
        <span className="helper-text">Both routes move at the same speed.</span>
      </div>
      {layout === 'side' ? (
        <div className="replay-side-by-side">
          {sideBySideRoutes.map((route, index) => (
            <section key={route?.id ?? `missing-${index}`} aria-label={route?.label ?? 'Route unavailable'}>
              <h3>{route?.label ?? (index === 0 ? 'Mine' : 'Optimized')}</h3>
              {route
                ? <RouteMap nodes={nodes} routes={[route]} highlightedNodeId={highlightedNodeId}
                  onHighlightNode={onHighlightNode} syncId={syncId} animation={animation}
                  onAnimationComplete={stopAnimation} />
                : <p className="replay-map-unavailable">This route is not available for the selected date.</p>}
            </section>
          ))}
        </div>
      ) : (
        <RouteMap nodes={nodes} routes={routes} highlightedNodeId={highlightedNodeId}
          onHighlightNode={onHighlightNode} animation={animation} onAnimationComplete={stopAnimation} />
      )}
      <section className="stop-position-comparison" aria-labelledby="stop-position-title">
        <div>
          <h3 id="stop-position-title">Stop-by-stop order</h3>
          <p className="helper-text">Δ = optimal position minus your position. Rows with |Δ| ≥ 2 are highlighted.</p>
        </div>
        <div className="comparison-table-wrap">
          <table className="comparison-table">
            <thead><tr><th scope="col">Stop</th><th scope="col">Your position</th><th scope="col">Optimal position</th><th scope="col">Δ</th></tr></thead>
            <tbody>
              {stopRows.map((row) => (
                <tr key={row.id} className={Math.abs(row.delta ?? 0) >= 2 ? 'position-difference-large' : ''}>
                  <th scope="row">{row.name}</th>
                  <td>{row.minePosition ?? '—'}</td>
                  <td>{row.optimalPosition ?? '—'}</td>
                  <td>{row.delta == null ? '—' : `${row.delta > 0 ? '+' : ''}${row.delta}`}</td>
                </tr>
              ))}
              {!stopRows.length && <tr><td colSpan="4">No stops are available to compare.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  )
}