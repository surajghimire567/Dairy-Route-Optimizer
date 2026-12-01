from django.urls import path
from .views import ImportView, list_cafes, list_dates, plan_route, save_route

urlpatterns = [
    path("import/", ImportView.as_view(), name="import-workbook"),
    path("routes/plan/", plan_route, name="plan-route"),
    path("routes/save/", save_route, name="save-route"),
    path("dates/", list_dates, name="list-dates"),
    path("cafes/", list_cafes, name="list-cafes"),
]
