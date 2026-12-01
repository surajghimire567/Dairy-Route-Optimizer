from typing import List, Sequence, Tuple
from .base import RouteSolver, route_length


class NearestNeighbourSolver(RouteSolver):
    """
    Greedy round-trip heuristic starting and ending at depot 0.
    At each step, jumps to the closest unvisited stop.
    Ties go to the stop with the lowest node index.
    """

    def solve(self, distance_matrix: Sequence[Sequence[float]]) -> Tuple[List[int], float]:
        n_nodes = len(distance_matrix)
        if n_nodes == 0:
            raise ValueError("Distance matrix cannot be empty.")

        for row in distance_matrix:
            if len(row) != n_nodes:
                raise ValueError("Distance matrix must be square.")
            if any(val < 0 for val in row):
                raise ValueError("Distance matrix cannot contain negative values.")

        if n_nodes == 1:
            return [0], 0.0

        current = 0
        unvisited = set(range(1, n_nodes))
        order = [0]

        while unvisited:
            next_node = min(sorted(unvisited), key=lambda j: distance_matrix[current][j])
            order.append(next_node)
            unvisited.remove(next_node)
            current = next_node
        order.append(0)
        total_km = route_length(distance_matrix, order)
        return order, total_km