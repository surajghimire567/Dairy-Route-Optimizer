const SOLVERS = [
  ['held_karp', 'Held–Karp'],
  ['two_opt', '2-opt'],
  ['nearest_neighbour', 'Nearest neighbour'],
]

function distanceValue(route) {
  const value = Number(route?.distance)
  return Number.isFinite(value) ? value : null
}

function DistanceChart({ routes }) {
  const measured = routes.filter((item) => distanceValue(item.route) != null)
  if (measured.length < 2) return null
  const longest = Math.max(...measured.map((item) => distanceValue(item.route)), 0.01)
  return (
    <figure className="distance-chart" aria-labelledby="distance-chart-title">
      <figcaption id="distance-chart-title">Route distance comparison <span>straight-line estimates</span></figcaption>
      <ul>
        {measured.map((item) => {
          const distance = distanceValue(item.route)
          return (
            <li key={item.id}>
              <span>{item.label}</span>
              <div className="distance-bar-track" aria-hidden="true"><i style={{ width: `${Math.max(3, distance / longest * 100)}%` }} /></div>
              <strong>{distance.toFixed(2)} km</strong>
            </li>
          )
        })}
      </ul>
    </figure>
  )
}

export default function SolverCards({ plan, mode, selectedSolver, onSelect, showManualRoute, manualCafeOrder, manualDirty }) {
  const solvers = SOLVERS
    .map(([key, label]) => ({ id: key, label, route: plan.solvers?.[key] }))
    .filter(({ route }) => route)
  const bestDistance = Math.min(...solvers.map(({ route }) => distanceValue(route)).filter((value) => value != null))
  const chartRoutes = []
  if (showManualRoute && !manualDirty && plan.manual_route) {
    chartRoutes.push({ id: 'manual', label: 'Your entered order', route: plan.manual_route })
  }
  if (plan.saved_route) chartRoutes.push({ id: 'saved_route', label: mode === 'planning' ? 'Saved plan' : 'Saved actual', route: plan.saved_route })
  chartRoutes.push(...solvers)

  return (
    <>
      <div className="solver-grid">
        {showManualRoute && (
          <button className={`solver-card ${selectedSolver === 'manual' ? 'selected' : ''}`} type="button" onClick={() => onSelect('manual')}>
            <span>Your entered order</span>
            <strong>{manualDirty ? 'Update order' : `${Number(plan.manual_route.distance).toFixed(2)} km`}</strong>
            <small>{manualCafeOrder.length} cafes, in your sequence</small>
          </button>
        )}
        {plan.saved_route && (
          <button className={`solver-card ${selectedSolver === 'saved_route' ? 'selected' : ''}`} type="button" onClick={() => onSelect('saved_route')}>
            <span>{mode === 'planning' ? 'Saved plan' : 'Saved actual route'} · {plan.saved_route.solver}</span>
            <strong>{Number(plan.saved_route.distance).toFixed(2)} km</strong>
            <small>Previously saved for this date</small>
          </button>
        )}
        {solvers.map(({ id, label, route }) => {
          const distance = distanceValue(route)
          return (
            <button className={`solver-card ${selectedSolver === id ? 'selected' : ''}`} key={id} type="button" onClick={() => onSelect(id)}>
              <span className="solver-label">
                {label}
                {mode === 'planning' && id === 'held_karp' && <b className="recommended-badge">Recommended</b>}
                {distance != null && distance === bestDistance && <b className="best-badge">Best</b>}
              </span>
              <strong>{distance == null ? '—' : `${distance.toFixed(2)} km`}</strong>
              <small>Fuel estimate: {Number(route.fuel_cost).toFixed(2)}</small>
            </button>
          )
        })}
      </div>
      <DistanceChart routes={chartRoutes} />
    </>
  )
}
