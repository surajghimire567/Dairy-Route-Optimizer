import { useEffect, useState } from 'react'
import RouteReplayMap from './components/RouteReplayMap.jsx'
import './App.css'

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api').replace(/\/+$/, '')
const SOLVERS = [
  ['held_karp', 'Held-Karp'],
  ['two_opt', '2-opt'],
  ['nearest_neighbour', 'Nearest neighbour'],
]

function describeFetchError(fetchError) {
  if (fetchError instanceof TypeError) {
    return `Cannot reach the API at ${API_BASE}. Start the Django server and check the frontend API URL and backend CORS settings.`
  }
  return fetchError.message
}

function App() {
  const [dates, setDates] = useState([])
  const [selectedDate, setSelectedDate] = useState('')
  const [plan, setPlan] = useState(null)
  const [selectedSolver, setSelectedSolver] = useState('held_karp')
  const [loadingDates, setLoadingDates] = useState(true)
  const [loadingPlan, setLoadingPlan] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    fetch(`${API_BASE}/dates/`, { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Could not load delivery dates.')
        return data
      })
      .then((data) => {
        const availableDates = Array.isArray(data.dates) ? data.dates : []
        setDates(availableDates)
        setSelectedDate((currentDate) => currentDate || availableDates[0] || '')
      })
      .catch((fetchError) => {
        if (fetchError.name !== 'AbortError') setError(describeFetchError(fetchError))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDates(false)
      })

    return () => controller.abort()
  }, [])

  async function handlePlanRoute(event) {
    event.preventDefault()
    if (!selectedDate) {
      setError('Choose a delivery date first.')
      return
    }

    setLoadingPlan(true)
    setError('')
    setPlan(null)
    try {
      const response = await fetch(`${API_BASE}/routes/plan/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: selectedDate }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Could not plan this route.')
      setPlan(data)
    } catch (fetchError) {
      setError(describeFetchError(fetchError))
    } finally {
      setLoadingPlan(false)
    }
  }

  const activeSolver = plan?.solvers?.[selectedSolver]

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Dairy Route Optimizer home">
          <span className="brand-mark" aria-hidden="true">D</span>
          <span>Dairy Route Optimizer</span>
        </a>
        <span className="topbar-note">DELIVERY PLANNING</span>
      </header>

      <section className="intro">
        <p className="eyebrow">ROUTE WORKSPACE</p>
        <h1>Plan a better delivery day.</h1>
        <p className="intro-copy">
          Compare route strategies and view the selected drive across your delivery stops.
        </p>
      </section>

      <section className="planner-card" aria-labelledby="planner-title">
        <div>
          <p className="eyebrow">DELIVERY DATE</p>
          <h2 id="planner-title">Choose the day to plan</h2>
        </div>
        <form className="date-form" onSubmit={handlePlanRoute}>
          <label htmlFor="delivery-date">Date</label>
          <div className="date-controls">
            <input
              id="delivery-date"
              type="date"
              value={selectedDate}
              onChange={(event) => setSelectedDate(event.target.value)}
              aria-describedby="dates-help"
            />
            <button type="submit" disabled={loadingPlan || !selectedDate}>
              {loadingPlan ? 'Planning…' : 'Plan route'}
            </button>
          </div>
          <p id="dates-help" className="helper-text">
            {loadingDates
              ? 'Loading dates from the backend…'
              : dates.length > 0
                ? `${dates.length} delivery ${dates.length === 1 ? 'date' : 'dates'} available`
                : 'No imported delivery dates yet. Enter a date after uploading your workbook.'}
          </p>
        </form>
      </section>

      {error && <p className="alert" role="alert">{error}</p>}

      {plan && (
        <>
          <section className="summary-row" aria-label="Route summary">
            <article className="summary-card">
              <span>DELIVERY DATE</span>
              <strong>{plan.date}</strong>
            </article>
            <article className="summary-card">
              <span>ACTIVE STOPS</span>
              <strong>{plan.n_stops}</strong>
            </article>
            <article className="summary-card">
              <span>HELD-KARP SAVING</span>
              <strong>{Number(plan.saving_km).toFixed(2)} km</strong>
            </article>
          </section>

          <section className="results-section" aria-labelledby="results-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow">COMPARE STRATEGIES</p>
                <h2 id="results-title">Route results</h2>
              </div>
              <label className="solver-picker">
                Show on map
                <select
                  value={selectedSolver}
                  onChange={(event) => setSelectedSolver(event.target.value)}
                >
                  {SOLVERS.map(([key, label]) => (
                    <option key={key} value={key}>{label}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="solver-grid">
              {SOLVERS.map(([key, label]) => {
                const result = plan.solvers?.[key]
                if (!result) return null
                return (
                  <button
                    className={`solver-card ${selectedSolver === key ? 'selected' : ''}`}
                    key={key}
                    type="button"
                    aria-pressed={selectedSolver === key}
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
                <h2>{SOLVERS.find(([key]) => key === selectedSolver)?.[1]} route</h2>
              </div>
              <span className="map-distance">
                {activeSolver ? `${Number(activeSolver.distance).toFixed(2)} km` : ''}
              </span>
            </div>
            <RouteReplayMap nodes={plan.nodes} routeOrder={activeSolver?.order || []} />
          </section>
        </>
      )}

      <footer className="footer-note">Route distances are estimates; road directions come from OSRM.</footer>
    </main>
  )
}

export default App
