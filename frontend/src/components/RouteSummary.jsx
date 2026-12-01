export default function RouteSummary({ plan }) {
  return (
    <section className="summary-row" aria-label="Route summary">
      <article className="summary-card"><span>DATE</span><strong>{plan.date}</strong></article>
      <article className="summary-card"><span>STOPS</span><strong>{plan.n_stops}</strong></article>
      <article className="summary-card"><span>HELD–KARP SAVING VS NEAREST</span><strong>{Number(plan.saving_km).toFixed(2)} km</strong></article>
    </section>
  )
}
