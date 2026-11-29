from typing import List, Sequence, Tuple

from .base import RouteSolver, route_length
from .nearest_neighbour import NearestNeighbourSolver


class TwoOptSolver(RouteSolver):
    """
    2-opt local search heuristic for round trips starting and ending at depot 0.
    Starts with NearestNeighbourSolver's tour [0, s1, s2, ..., sn, 0] and
    repeatedly reverses sub-segments of stops while doing so shortens total km.
    """

    def solve(self, distance_matrix: Sequence[Sequence[float]]) -> Tuple[List[int], float]:
        # 1. Start with the baseline Nearest Neighbour round trip: [0, s1, ..., sn, 0]
        nn_solver = NearestNeighbourSolver()
        best_order, _ = nn_solver.solve(distance_matrix)

        # Fewer than 3 stops (e.g., [0], [0, 1, 0], or [0, 1, 2, 0]) cannot be improved by 2-opt
        if len(best_order) <= 4:
            return best_order, route_length(distance_matrix, best_order)

        # 2. Repeat passes until a full pass finds no improving segment reversal (local optimum)
        improved = True
        n = len(best_order)  # includes starting 0 at index 0 and ending 0 at index n - 1

        while improved:
            improved = False
            # Keep depot 0 fixed at index 0 and index n - 1; reverse segments i..k within 1..n-2
            for i in range(1, n - 2):
                for k in range(i + 1, n - 1):
                    a, b = best_order[i - 1], best_order[i]
                    c, d = best_order[k], best_order[k + 1]

                    old_edges = distance_matrix[a][b] + distance_matrix[c][d]
                    new_edges = distance_matrix[a][c] + distance_matrix[b][d]
                    gain = old_edges - new_edges

                    # Use small epsilon (1e-9) to avoid infinite loops on floating-point ties
                    if gain > 1e-9:
                        best_order[i : k + 1] = reversed(best_order[i : k + 1])
                        improved = True

        total_km = route_length(distance_matrix, best_order)
        return best_order, total_km