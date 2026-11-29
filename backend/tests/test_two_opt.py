import random
import unittest

from dairy_core.routing.base import route_length
from dairy_core.routing.brute_force import BruteForceSolver
from dairy_core.routing.nearest_2opt import TwoOptSolver
from dairy_core.routing.nearest_neighbour import NearestNeighbourSolver


class TestTwoOptRoundTrip(unittest.TestCase):
    def setUp(self):
        self.two_opt = TwoOptSolver()
        self.nn = NearestNeighbourSolver()
        self.brute = BruteForceSolver()
        self.four_stop_matrix = [
            [0, 8, 10, 11, 12],
            [8, 0, 10, 7, 9],
            [10, 10, 0, 7, 12],
            [11, 7, 7, 0, 5],
            [12, 9, 12, 5, 0],
        ]

    def test_worked_example_improves_42_to_39(self):
        order, total_km = self.two_opt.solve(self.four_stop_matrix)
        self.assertEqual(order, [0, 1, 4, 3, 2, 0])
        self.assertAlmostEqual(total_km, 39.0, places=9)

    def test_never_worse_than_nearest_neighbour_on_random_matrices(self):
        rng = random.Random(42)
        for _ in range(30):
            size = rng.randint(2, 8)
            mat = [[0.0] * size for _ in range(size)]
            for i in range(size):
                for j in range(i + 1, size):
                    d = round(rng.uniform(1.0, 20.0), 2)
                    mat[i][j] = d
                    mat[j][i] = d

            _, nn_km = self.nn.solve(mat)
            order, opt_km = self.two_opt.solve(mat)

            self.assertLessEqual(opt_km, nn_km + 1e-9)
            self.assertAlmostEqual(opt_km, route_length(mat, order), places=9)
            self.assertEqual(order[0], 0)
            self.assertEqual(order[-1], 0)
            self.assertEqual(sorted(order[1:-1]), list(range(1, size)))

    def test_small_edge_cases(self):
        self.assertEqual(self.two_opt.solve([[0.0]]), ([0], 0.0))
        self.assertEqual(self.two_opt.solve([[0.0, 5.0], [5.0, 0.0]]), ([0, 1, 0], 10.0))


if __name__ == "__main__":
    unittest.main()