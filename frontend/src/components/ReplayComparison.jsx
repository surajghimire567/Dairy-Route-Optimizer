import { useMemo, useState } from 'react'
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

export default function ReplayComparison({ nodes, savedRoute, manualRoute, optimizedRoute, manualDirty }) {
  const [view, setView] = useState('both')
  const mine = savedRoute ?? manualRoute
  const mineOrder = mine?.order
  const optimizedOrder = optimizedRoute?.order
  const mineLabel = savedRoute ? 'Mine · Saved actual' : 'Mine · Entered order'

  const routes = useMemo(() => {
    const mineLayer = mineOrder?.length > 1
      ? { id: 'mine', order: mineOrder, color: '#c4560d', dashed: true, label: mineLabel }
      : null
    const optimizedLayer = optimizedOrder?.length > 1
      ? { id: 'optimized', order: optimizedOrder, color: '#167d68', label: 'Optimized · Held–Karp' }
      : null
    if (view === 'mine' && mineLayer) return [mineLayer]
    if (view === 'optimized' && optimizedLayer) return [optimizedLayer]
    return [mineLayer, optimizedLayer].filter(Boolean)
  }, [mineOrder, mineLabel, optimizedOrder, view])

  const isUnavailable = (id) => (id === 'mine' && !(mineOrder?.length > 1))
    || (id === 'optimized' && !(optimizedOrder?.length > 1))
  const currentView = isUnavailable(view) ? 'both' : view

  return (
    <section aria-labelledby="replay-map-title">
      <div className="map-heading replay-map-heading">
        <div>
          <p className="eyebrow">ROAD VIEW</p>
          <h2 id="replay-map-title">Your route vs. Held–Karp</h2>
        </div>
        <div className="mode-tabs replay-map-toggle" role="group" aria-label="Show routes on map">
          {VIEWS.map(([id, label]) => (
            <button key={id} type="button" className={currentView === id ? 'selected' : ''}
              aria-pressed={currentView === id}
              disabled={isUnavailable(id)}
              onClick={() => setView(id)}>{label}</button>
          ))}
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
      <RouteMap nodes={nodes} routes={routes} />
    </section>
  )
}
