export default function RouteStepper({ cafeIds, cafeById, nodes }) {
  const nodeByCafeId = new Map(nodes.filter((node) => node.cafe_id != null).map((node) => [node.cafe_id, node]))
  return (
    <ol className="route-stepper" aria-label="Route sequence">
      <li className="depot-step"><span>S</span><strong>Start · Dairy</strong></li>
      {cafeIds.map((cafeId, index) => (
        <li key={cafeId}><span>{index + 1}</span><strong>{cafeById.get(cafeId)?.name || nodeByCafeId.get(cafeId)?.name || `Cafe ${cafeId}`}</strong></li>
      ))}
      <li className="depot-step"><span>↩</span><strong>Return · Dairy</strong></li>
    </ol>
  )
}
