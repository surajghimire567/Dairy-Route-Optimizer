from django.contrib import admin
from .models import Cafe, RoutePlan, Stop


@admin.register(Cafe)
class CafeAdmin(admin.ModelAdmin):
    list_display = ("name", "lat", "lng", "is_active")
    list_editable = ("lat", "lng", "is_active")
    search_fields = ("name",)


@admin.register(Stop)
class StopAdmin(admin.ModelAdmin):
    list_display = ("cafe", "date", "kg")


@admin.register(RoutePlan)
class RoutePlanAdmin(admin.ModelAdmin):
    list_display = ("date", "route_type", "solver", "km", "fuel_cost", "created_time")
    list_filter = ("route_type", "solver")
