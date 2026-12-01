from django.urls import path
from .views import ImportView, list_dates, plan_route

urlpatterns = [
    path("import/", ImportView.as_view(), name="import-workbook"),
    path("routes/plan/", plan_route, name="plan-route"),
    path("dates/", list_dates, name="list-dates"),
]
