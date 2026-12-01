export default function RouteLoadingSkeletons() {
  return (
    <section className="results-loading" role="status" aria-label="Comparing routes">
      <span className="visually-hidden">Comparing routes. Results are loading.</span>
      <div className="skeleton-card-grid" aria-hidden="true">
        {[0, 1, 2].map((item) => <div className="skeleton-card" key={item}><i /><i /><i /></div>)}
      </div>
      <div className="skeleton-map" aria-hidden="true"><i /><i /><i /></div>
    </section>
  )
}
