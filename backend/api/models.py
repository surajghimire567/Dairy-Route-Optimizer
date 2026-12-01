from django.db import models


class Cafe(models.Model):
    name = models.CharField(max_length=255, unique=True)
    lat = models.FloatField(null=True, blank=True)
    lng = models.FloatField(null=True, blank=True)
    is_active = models.BooleanField(default=True)

    def __str__(self):
        return self.name


class Stop(models.Model):
    cafe = models.ForeignKey(Cafe, on_delete=models.CASCADE, related_name="stops")
    date = models.DateField()
    kg = models.FloatField(null=True, blank=True)

    def __str__(self):
        return f"{self.date} - {self.cafe.name}"

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["cafe", "date"], name="unique_cafe_stop_per_day"
            ),
        ]


class RoutePlan(models.Model):
    date = models.DateField(unique=True)
    solver = models.CharField(max_length=50)
    stop_order = models.JSONField()
    km = models.FloatField()
    fuel_cost = models.FloatField()
    created_time = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"RoutePlan {self.date} - {self.km} km"
