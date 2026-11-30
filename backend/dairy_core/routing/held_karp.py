from typing import List, Sequence, Tuple
from .base import RouteSolver, route_length
from .nearest_2opt import TwoOptSolver


class HeldKarpSolver(RouteSolver):
    """
    Exact Traveling Salesperson Problem (TSP) solver using Held-Karp Dynamic Programming.
    Finds the absolute optimal round-trip path starting and ending at depot 0.
    
    Uses bitmasks to represent subsets of visited cafe stops:
    - Cafe index j (1..N-1) corresponds to bit (j - 1).
    - Subsets are filled in increasing order of subset size.
    - Safety guard: Capped at N <= 11 nodes (depot 0 + max 10 cafes).
      Falls back to 2-opt for N > 11.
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

        # Base edge cases: 0 cafes or 1 cafe
        if n_nodes == 1:
            return [0], 0.0
        if n_nodes == 2:
            return [0, 1, 0], route_length(distance_matrix, [0, 1, 0])

        # Safety Guard: Fall back to 2-opt if n_cafes > 10 (n_nodes > 11)
        if n_nodes > 11:
            two_opt = TwoOptSolver()
            return two_opt.solve(distance_matrix)

        n_cafes = n_nodes - 1
        num_subsets = 1 << n_cafes

        # dp[mask][j] stores (min_distance, parent_k)
        dp = {}

        # 1. Base Cases: Subsets of size 1 (Direct legs from Depot 0 -> Cafe j)
        for j in range(1, n_nodes):
            mask = 1 << (j - 1)
            dp[(mask, j)] = (distance_matrix[0][j], 0)

        # 2. Iterate subsets by increasing subset size (from size 2 to n_cafes)
        for subset_size in range(2, n_cafes + 1):
            for mask in range(1, num_subsets):
                # Count set bits in mask
                if bin(mask).count("1") != subset_size:
                    continue

                # Find all cafe stops j present in current subset mask
                for j in range(1, n_nodes):
                    if not (mask & (1 << (j - 1))):
                        continue

                    # Subset without cafe j
                    prev_mask = mask ^ (1 << (j - 1))
                    best_dist = float("inf")
                    best_parent = -1

                    # Evaluate all candidate previous cafes k in prev_mask
                    for k in range(1, n_nodes):
                        if not (prev_mask & (1 << (k - 1))):
                            continue

                        cost = dp[(prev_mask, k)][0] + distance_matrix[k][j]
                        if cost < best_dist:
                            best_dist = cost
                            best_parent = k

                    dp[(mask, j)] = (best_dist, best_parent)

        # 3. Final Step: Full subset (all 1s bitmask) -> Close loop back to Depot 0
        full_mask = num_subsets - 1
        min_tour_cost = float("inf")
        last_cafe = -1

        for j in range(1, n_nodes):
            total_cost = dp[(full_mask, j)][0] + distance_matrix[j][0]
            if total_cost < min_tour_cost:
                min_tour_cost = total_cost
                last_cafe = j

        # 4. Backtrack parent pointers to reconstruct optimal route order
        curr_mask = full_mask
        curr_node = last_cafe
        cafes_order = []

        while curr_node != 0:
            cafes_order.append(curr_node)
            parent = dp[(curr_mask, curr_node)][1]
            curr_mask = curr_mask ^ (1 << (curr_node - 1))
            curr_node = parent

        # Order was reconstructed backwards (last cafe -> first cafe)
        cafes_order.reverse()
        full_order = [0] + cafes_order + [0]

        total_km = route_length(distance_matrix, full_order)
        return full_order, total_km