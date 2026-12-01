import { useEffect, useMemo, useState } from 'react'
import RouteReplayMap from './components/RouteReplayMap.jsx'
import './App.css'

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api').replace(/\/+$/, '')
const TODAY = localDateString(new Date())
const SOLVERS = [
  ['held_karp', 'Held–Karp'],
  ['two_opt', '2-opt'],
  ['nearest_neighbour', 'Nearest neighbour'],
]

function localDateString(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function describeFetchError(fetchError) {
  if (fetchError instanceof TypeError) {
    return `Cannot reach the API at ${API_BASE}. Start Django and check the API URL and CORS settings.`
  }
  return fetchError.message
}

async function requestJson(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, options)
  let data
  try {
    data = await response.json()
  } catch {
    throw new Error(`The API returned an unreadable response (${response.status}).`)
  }
  if (!response.ok) throw new Error(data.error || `API request failed (${response.status}).`)
  return data
}

function App() {
  const [mode, setMode] = useState('planning')
  const [dates, setDates] = useState([])
  const [cafes, setCafes] = useState([])
  const [selectedDate, setSelectedDate] = useState(() => {
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    return localDateString(tomorrow)
  })
  const [selectedCafeIds, setSelectedCafeIds] = useState([])
  const [manualCafeOrder, setManualCafeOrder] = useState([])
  const [plan, setPlan] = useState(null)
  const [selectedSolver, setSelectedSolver] = useState('held_karp')
  const [loadingData, setLoadingData] = useState(true)
  const [loadingPlan, setLoadingPlan] = useState(false)
  const [savingRoute, setSavingRoute] = useState(false)
  const [manualDirty, setManualDirty] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const activeCafes = useMemo(() => cafes.filter((cafe) => cafe.is_active), [cafes])
  const cafeById = useMemo(() => new Map(cafes.map((cafe) => [cafe.id, cafe])), [cafes])

  useEffect(() => {
    let cancelled = false
    Promise.all([requestJson('/dates/'), requestJson('/cafes/')])
      .then(([dateData, cafeData]) => {
        if (cancelled) return
        const availableDates = Array.isArray(dateData.dates) ? dateData.dates : []
        setDates(availableDates)
        setCafes(Array.isArray(cafeData.cafes) ? cafeData.cafes : [])
      })
      .catch((fetchError) => {
        if (!cancelled) setError(describeFetchError(fetchError))
      })
      .finally(() => {
        if (!cancelled) setLoadingData(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  function changeMode(nextMode) {
    setMode(nextMode)
    setPlan(null)
    setError('')
    setMessage('')
    setManualCafeOrder([])
    setManualDirty(false)
    if (nextMode === 'replay') {
      setSelectedDate(dates[0] || '')
      setSelectedCafeIds([])
    } else {
      const tomorrow = new Date()
      tomorrow.setDate(tomorrow.getDate() + 1)
      setSelectedDate(localDateString(tomorrow))
      setSelectedCafeIds([])
    }
  }

  function toggleCafe(cafeId, checked) {
    setSelectedCafeIds((current) => {
      const next = checked
        ? [...current, cafeId]
        : current.filter((id) => id !== cafeId)
      return next
    })
    setManualCafeOrder((current) => {
      const next = checked
        ? [...current, cafeId]
        : current.filter((id) => id !== cafeId)
      return next
    })
    setPlan(null)
    setManualDirty(false)
  }

  function moveCafe(cafeId, delta) {
    setManualCafeOrder((current) => {
      const index = current.indexOf(cafeId)
      const destination = index + delta
      if (index < 0 || destination < 0 || destination >= current.length) return current
      const next = [...current]
      ;[next[index], next[destination]] = [next[destination], next[index]]
      return next
    })
    setManualDirty(true)
    setMessage('')
  }

  async function handlePlanRoute(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (!selectedDate) {
      setError('Choose a date first.')
      return
    }
    if (mode === 'planning' && selectedCafeIds.length === 0) {
      setError('Select at least one active cafe for the future route.')
      return
    }

    setLoadingPlan(true)
    try {
      const body = {
        date: selectedDate,
        mode,
      }
      if (manualCafeOrder.length > 0) body.manual_cafe_ids = manualCafeOrder
      if (mode === 'planning') body.cafe_ids = selectedCafeIds
      const data = await requestJson('/routes/plan/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      setPlan(data)
      setSelectedCafeIds(data.nodes.filter((node) => node.cafe_id).map((node) => node.cafe_id))
      if (manualCafeOrder.length === 0) {
        setManualCafeOrder(data.saved_route?.cafe_ids || data.manual_route.cafe_ids)
      }
      setManualDirty(false)
      if (data.saved_route) {
        setSelectedSolver('saved_route')
      } else if (mode === 'replay') {
        setSelectedSolver('manual')
      } else {
        setSelectedSolver('held_karp')
      }
    } catch (fetchError) {
      setError(describeFetchError(fetchError))
    } finally {
      setLoadingPlan(false)
    }
  }

  function idsForSelectedRoute() {
    if (selectedSolver === 'manual') return manualCafeOrder
    if (selectedSolver === 'saved_route') return plan?.saved_route?.cafe_ids || []
    const result = plan?.solvers?.[selectedSolver]
    if (!result) return []
    const nodeById = new Map(plan.nodes.map((node) => [node.id, node]))
    return result.order.slice(1, -1).map((nodeId) => nodeById.get(nodeId)?.cafe_id)
  }

  async function handleSaveRoute() {
    if (!plan) return
    const cafeIds = idsForSelectedRoute()
    setSavingRoute(true)
    setError('')
    setMessage('')
    try {
      const data = await requestJson('/routes/save/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: selectedDate,
          route_type: mode === 'planning' ? 'planned' : 'actual',
          solver: selectedSolver === 'saved_route'
            ? plan.saved_route.solver
            : selectedSolver,
          cafe_ids: cafeIds,
        }),
      })
      const nodeByCafeId = new Map(
        plan.nodes.filter((node) => node.cafe_id).map((node) => [node.cafe_id, node.id]),
      )
      const savedOrder = [0, ...data.cafe_ids.map((id) => nodeByCafeId.get(id)), 0]
      setPlan((current) => ({
        ...current,
        saved_route: {
          ...data,
          order: savedOrder,
        },
      }))
      setSelectedSolver('saved_route')
      setMessage(
        mode === 'planning'
          ? 'Future route saved as the plan for this date.'
          : 'Your actual route sequence was saved for this date.',
      )
    } catch (saveError) {
      setError(describeFetchError(saveError))
    } finally {
      setSavingRoute(false)
    }
  }

  const activeSolver =
    selectedSolver === 'manual'
      ? plan?.manual_route
      : selectedSolver === 'saved_route'
        ? plan?.saved_route
        : plan?.solvers?.[selectedSolver]
  const nodeIdByCafeId = new Map(
    (plan?.nodes || []).filter((node) => node.cafe_id).map((node) => [node.cafe_id, node.id]),
  )
  const manualMapOrder = [
    0,
    ...manualCafeOrder.map((cafeId) => nodeIdByCafeId.get(cafeId)).filter(Boolean),
    0,
  ]
  const displayedOrder = selectedSolver === 'manual' ? manualMapOrder : activeSolver?.order || []
  const displayedCafeOrder =
    selectedSolver === 'manual'
      ? manualCafeOrder
      : selectedSolver === 'saved_route'
        ? plan?.saved_route?.cafe_ids || []
        : (activeSolver?.order || [])
            .slice(1, -1)
            .map((nodeId) => plan?.nodes.find((node) => node.id === nodeId)?.cafe_id)
            .filter(Boolean)
  const routeTypeLabel = mode === 'planning' ? 'PLANNED ROUTE' : 'PAST REPLAY'

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Dairy Route Optimizer home">
          <span className="brand-mark" aria-hidden="true">D</span>
          <span>Dairy Route Optimizer</span>
        </a>
        <nav className="mode-tabs" aria-label="Route mode">
          <button
            type="button"
            className={mode === 'planning' ? 'selected' : ''}
            aria-pressed={mode === 'planning'}
            onClick={() => changeMode('planning')}
          >
            Plan future route
          </button>
          <button
            type="button"
            className={mode === 'replay' ? 'selected' : ''}
            aria-pressed={mode === 'replay'}
            onClick={() => changeMode('replay')}
          >
            Past replay
          </button>
        </nav>
      </header>

      <section className="intro">
        <p className="eyebrow">{routeTypeLabel}</p>
        <h1>{mode === 'planning' ? 'Plan the next delivery route.' : 'Replay a delivery day.'}</h1>
        <p className="intro-copy">
          {mode === 'planning'
            ? 'Select the active cafes expected for the day, compare routes, and save the route you will use.'
            : 'Replay all cafes delivered that day—including cafes now marked dormant—and compare your entered order with the solvers.'}
        </p>
      </section>

      <form className="planner-card route-input-card" onSubmit={handlePlanRoute}>
        <div className="date-block">
          <p className="eyebrow">{mode === 'planning' ? 'DELIVERY DATE' : 'HISTORICAL DATE'}</p>
          <h2>{mode === 'planning' ? 'When is the next delivery?' : 'Choose a day to replay'}</h2>
          {mode === 'planning' ? (
            <input
              type="date"
              min={TODAY}
              value={selectedDate}
              onChange={(event) => {
                setSelectedDate(event.target.value)
                setPlan(null)
              }}
              required
            />
          ) : (
            <select
              value={selectedDate}
              onChange={(event) => {
                setSelectedDate(event.target.value)
                setPlan(null)
                setManualCafeOrder([])
                setManualDirty(false)
              }}
              disabled={dates.length === 0}
              required
            >
              <option value="">Choose a delivery date</option>
              {dates.map((date) => <option key={date} value={date}>{date}</option>)}
            </select>
          )}
        </div>

        {mode === 'planning' && (
          <div className="cafe-picker">
            <p className="eyebrow">ACTIVE CAFES</p>
            <h2>Select expected stops</h2>
            <div className="cafe-checklist">
              {activeCafes.map((cafe) => (
                <label className="cafe-choice" key={cafe.id}>
                  <input
                    type="checkbox"
                    checked={selectedCafeIds.includes(cafe.id)}
                    onChange={(event) => toggleCafe(cafe.id, event.target.checked)}
                  />
                  <span>{cafe.name}</span>
                </label>
              ))}
              {!loadingData && activeCafes.length === 0 && (
                <p className="helper-text">No active cafes are available. Check cafe status in Django admin.</p>
              )}
            </div>
          </div>
        )}

        {mode === 'planning' && selectedCafeIds.length > 0 && (
          <div className="sequence-editor">
            <p className="eyebrow">YOUR VISIT ORDER</p>
            <p className="helper-text">Reorder stops with the arrows. Dairy is always the start and return.</p>
            <ol className="sequence-list">
              {manualCafeOrder.map((cafeId, index) => (
                <li key={cafeId}>
                  <span className="sequence-number">{index + 1}</span>
                  <span>{cafeById.get(cafeId)?.name || `Cafe ${cafeId}`}</span>
                  <div className="sequence-actions">
                    <button type="button" aria-label={`Move ${cafeById.get(cafeId)?.name} up`} disabled={index === 0} onClick={() => moveCafe(cafeId, -1)}>↑</button>
                    <button type="button" aria-label={`Move ${cafeById.get(cafeId)?.name} down`} disabled={index === manualCafeOrder.length - 1} onClick={() => moveCafe(cafeId, 1)}>↓</button>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}

        <button className="primary-button" type="submit" disabled={loadingPlan || loadingData}>
          {loadingPlan ? 'Comparing routes…' : mode === 'planning' ? 'Compare future routes' : 'Replay and compare'}
        </button>
      </form>

      {error && <p className="alert" role="alert">{error}</p>}
      {message && <p className="success-message" role="status">{message}</p>}

      {plan && (
        <>
          {mode === 'replay' && (
            <section className="sequence-editor replay-sequence">
              <div>
                <p className="eyebrow">ENTERED / ACTUAL ORDER</p>
                <h2>Set the route you took</h2>
                <p className="helper-text">All cafes with stops on this date are included, even if now dormant.</p>
              </div>
              <ol className="sequence-list">
                {manualCafeOrder.map((cafeId, index) => (
                  <li key={cafeId}>
                    <span className="sequence-number">{index + 1}</span>
                    <span>{cafeById.get(cafeId)?.name || plan.nodes.find((node) => node.cafe_id === cafeId)?.name}</span>
                    <div className="sequence-actions">
                      <button type="button" aria-label={`Move stop ${index + 1} up`} disabled={index === 0} onClick={() => moveCafe(cafeId, -1)}>↑</button>
                      <button type="button" aria-label={`Move stop ${index + 1} down`} disabled={index === manualCafeOrder.length - 1} onClick={() => moveCafe(cafeId, 1)}>↓</button>
                    </div>
                  </li>
                ))}
              </ol>
              <button
                className="secondary-button"
                type="button"
                disabled={loadingPlan || !manualDirty}
                onClick={() => handlePlanRoute({ preventDefault() {} })}
              >
                Update comparison for this order
              </button>
            </section>
          )}

          <section className="summary-row" aria-label="Route summary">
            <article className="summary-card">
              <span>DATE</span>
              <strong>{plan.date}</strong>
            </article>
            <article className="summary-card">
              <span>STOPS</span>
              <strong>{plan.n_stops}</strong>
            </article>
            <article className="summary-card">
              <span>HELD–KARP SAVING VS NEAREST</span>
              <strong>{Number(plan.saving_km).toFixed(2)} km</strong>
            </article>
          </section>

          <section className="results-section" aria-labelledby="results-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow">ROUTE COMPARISON</p>
                <h2 id="results-title">{mode === 'planning' ? 'Choose the route to use' : 'Your route vs. the algorithms'}</h2>
              </div>
              <label className="solver-picker">
                Show on map
                <select value={selectedSolver} onChange={(event) => setSelectedSolver(event.target.value)}>
                  <option value="manual">Your entered order</option>
                  {plan.saved_route && <option value="saved_route">{mode === 'planning' ? 'Saved plan' : 'Saved actual route'}</option>}
                  {SOLVERS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
            </div>

            <div className="solver-grid">
              <button
                className={`solver-card ${selectedSolver === 'manual' ? 'selected' : ''}`}
                type="button"
                onClick={() => setSelectedSolver('manual')}
              >
                <span>Your entered order</span>
                <strong>{manualDirty ? 'Update order' : `${Number(plan.manual_route.distance).toFixed(2)} km`}</strong>
                <small>{manualCafeOrder.length} cafes, in your sequence</small>
              </button>
              {plan.saved_route && (
                <button
                  className={`solver-card ${selectedSolver === 'saved_route' ? 'selected' : ''}`}
                  type="button"
                  onClick={() => setSelectedSolver('saved_route')}
                >
                  <span>{mode === 'planning' ? 'Saved plan' : 'Saved actual route'} · {plan.saved_route.solver}</span>
                  <strong>{Number(plan.saved_route.distance).toFixed(2)} km</strong>
                  <small>Previously saved for this date</small>
                </button>
              )}
              {SOLVERS.map(([key, label]) => {
                const result = plan.solvers?.[key]
                if (!result) return null
                return (
                  <button
                    className={`solver-card ${selectedSolver === key ? 'selected' : ''}`}
                    key={key}
                    type="button"
                    onClick={() => setSelectedSolver(key)}
                  >
                    <span>{label}</span>
                    <strong>{Number(result.distance).toFixed(2)} km</strong>
                    <small>Fuel estimate: {Number(result.fuel_cost).toFixed(2)}</small>
                  </button>
                )
              })}
            </div>

            <div className="map-heading">
              <div>
                <p className="eyebrow">ROAD VIEW</p>
                <h2>{selectedSolver === 'manual' ? 'Your entered route' : selectedSolver === 'saved_route' ? 'Saved route' : `${SOLVERS.find(([key]) => key === selectedSolver)?.[1]} route`}</h2>
              </div>
              <span className="map-distance">
                {activeSolver && !(selectedSolver === 'manual' && manualDirty)
                  ? `${Number(activeSolver.distance).toFixed(2)} km`
                  : 'Update order to refresh distance'}
              </span>
            </div>

            {activeSolver && (
              <RouteReplayMap nodes={plan.nodes} routeOrder={displayedOrder} />
            )}

            <ol className="route-stepper" aria-label="Route sequence">
              <li className="depot-step"><span>S</span><strong>Start · Dairy</strong></li>
              {displayedCafeOrder.map((cafeId, index) => (
                <li key={cafeId}><span>{index + 1}</span><strong>{cafeById.get(cafeId)?.name || plan.nodes.find((node) => node.cafe_id === cafeId)?.name}</strong></li>
              ))}
              <li className="depot-step"><span>↩</span><strong>Return · Dairy</strong></li>
            </ol>

            <div className="save-route-row">
              <p className="helper-text">
                {mode === 'planning'
                  ? 'Save the selected algorithm or your own stop order as the plan for this date.'
                  : 'Save your entered sequence as the actual route for this replay date.'}
              </p>
              <button className="primary-button" type="button" disabled={savingRoute || (selectedSolver === 'manual' && manualDirty)} onClick={handleSaveRoute}>
                {savingRoute ? 'Saving…' : mode === 'planning' ? 'Save selected route as plan' : 'Save route as actual'}
              </button>
            </div>
          </section>
        </>
      )}

      <footer className="footer-note">
        Route scores use GPS distance estimates; the map shows OSRM road geometry. Dairy is always the start and return.
      </footer>
    </main>
  )
}

export default App
