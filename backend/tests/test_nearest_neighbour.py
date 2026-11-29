import unittest
from dairy_core.routing.base import RouteSolver, route_length
from dairy_core.routing.nearest_neighbour import NearestNeighbourSolver
from dairy_core.routing.brute_force import BruteForceSolver


class TestNearestNeighbourRoundTrip(unittest.TestCase):
    def setUp(self):
        self.solver = NearestNeighbourSolver()
        # Worked 4-stop matrix from Section 7
        self.four_stop_matrix = [
            [0, 8, 10, 11, 12],
            [8, 0, 10, 7, 9],
            [10, 10, 0, 7, 12],
            [11, 7, 7, 0, 5],
            [12, 9, 12, 5, 0],
        ]

    def test_worked_example_round_trip(self):
        order, total_km = self.solver.solve(self.four_stop_matrix)
        self.assertEqual(order, [0, 1, 3, 4, 2, 0])
        self.assertAlmostEqual(total_km, 42.0, places=9)

    def test_one_cafe(self):
        # 0 -> 1 -> 0 (there and back)
        matrix = [[0.0, 5.2], [5.2, 0.0]]
        order, total_km = self.solver.solve(matrix)
        self.assertEqual(order, [0, 1, 0])
        self.assertAlmostEqual(total_km, 10.4, places=9)

    def test_no_cafes(self):
        order, total_km = self.solver.solve([[0.0]])
        self.assertEqual(order, [0])
        self.assertEqual(total_km, 0.0)

    def test_tie_breaking(self):
        # Depot 0 is equally close (5.0 km) to Cafe 1 and Cafe 2
        tie_matrix = [
            [0.0, 5.0, 5.0],
            [5.0, 0.0, 2.0],
            [5.0, 2.0, 0.0],
        ]
        order, _ = self.solver.solve(tie_matrix)
        # Enforces lowest index tie rule -> picks 1 before 2, then returns to 0
        self.assertEqual(order, [0, 1, 2, 0])

    def test_reported_distance_matches_route_length(self):
        order, reported_km = self.solver.solve(self.four_stop_matrix)
        calculated_km = route_length(self.four_stop_matrix, order)
        self.assertAlmostEqual(reported_km, calculated_km, places=9)

    def test_bad_input(self):
        with self.assertRaises(ValueError):
            self.solver.solve([])
        with self.assertRaises(ValueError):
            self.solver.solve([[0, 1], [1]])

    def test_cannot_instantiate_base_class(self):
        with self.assertRaises(TypeError):
            RouteSolver()

    def test_nn_is_suboptimal_to_brute_force(self):
        brute = BruteForceSolver()
        _, brute_km = brute.solve(self.four_stop_matrix)
        _, nn_km = self.solver.solve(self.four_stop_matrix)
        # Proves greedy NN (42 km) is suboptimal to Brute Force (39 km)
        self.assertEqual(nn_km, 42.0)
        self.assertEqual(brute_km, 39.0)
        self.assertGreater(nn_km, brute_km)


if __name__ == "__main__":
    unittest.main()