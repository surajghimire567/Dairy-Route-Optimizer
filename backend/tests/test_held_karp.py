import random
import unittest

from dairy_core.routing.base import route_length
from dairy_core.routing.brute_force import BruteForceSolver
from dairy_core.routing.held_karp import HeldKarpSolver


class TestHeldKarpRoundTrip(unittest.TestCase):
    def setUp(self):
        self.solver = HeldKarpSolver()
        self.brute = BruteForceSolver()
        self.four_stop_matrix = [
            [0, 8, 10, 11, 12],
            [8, 0, 10, 7, 9],
            [10, 10, 0, 7, 12],
            [11, 7, 7, 0, 5],
            [12, 9, 12, 5, 0],
        ]

    def test_worked_example_matches_39km(self):
        order, total_km = self.solver.solve(self.four_stop_matrix)
        self.assertIn(order, [[0, 1, 4, 3, 2, 0], [0, 2, 3, 4, 1, 0]])
        self.assertAlmostEqual(total_km, 39.0, places=9)

    def test_held_karp_matches_brute_force_on_random_matrices(self):
        rng = random.Random(42)
        for _ in range(20):
            size = rng.randint(2, 7)
            mat = [[0.0] * size for _ in range(size)]
            for i in range(size):
                for j in range(i + 1, size):
                    d = round(rng.uniform(1.0, 20.0), 2)
                    mat[i][j] = d
                    mat[j][i] = d

            _, brute_km = self.brute.solve(mat)
            hk_order, hk_km = self.solver.solve(mat)

            self.assertAlmostEqual(hk_km, brute_km, places=9)
            self.assertAlmostEqual(hk_km, route_length(mat, hk_order), places=9)

    def test_solves_more_than_10_cafes(self):
        size = 12
        mat = [[0.0] * size for _ in range(size)]
        for i in range(size):
            for j in range(i + 1, size):
                mat[i][j] = mat[j][i] = 5.0

        order, distance = self.solver.solve(mat)
        self.assertEqual(order[0], 0)
        self.assertEqual(order[-1], 0)
        self.assertEqual(len(order), 13)
        self.assertAlmostEqual(distance, 60.0)

    def test_small_edge_cases(self):
        self.assertEqual(self.solver.solve([[0.0]]), ([0], 0.0))
        self.assertEqual(self.solver.solve([[0.0, 5.0], [5.0, 0.0]]), ([0, 1, 0], 10.0))


if __name__ == "__main__":
    unittest.main()