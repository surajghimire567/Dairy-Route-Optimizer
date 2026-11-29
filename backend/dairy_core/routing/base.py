from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import List, Sequence, Tuple


@dataclass
class RouteResult:
    order: List[int]
    distance: float


def route_length(matrix: Sequence[Sequence[float]], order: Sequence[int]) -> float:
    """
    Compute total length of an open path starting at order[0]:
    order[0] -> order[1] -> ... -> order[-1] (no return leg).
    """
    if len(order) <= 1:
        return 0.0

    total = 0.0
    for i in range(len(order) - 1):
        total += matrix[order[i]][order[i + 1]]
    total += matrix[order[-1]][order[0]]
    return float(total)


class RouteSolver(ABC):
    @abstractmethod
    def solve(self, distance_matrix: Sequence[Sequence[float]]) -> Tuple[List[int], float]:
        raise NotImplementedError