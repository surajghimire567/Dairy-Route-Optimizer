from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0003_align_route_models"),
    ]

    operations = [
        migrations.AlterField(
            model_name="routeplan",
            name="date",
            field=models.DateField(),
        ),
        migrations.AddField(
            model_name="routeplan",
            name="route_type",
            field=models.CharField(
                choices=[("planned", "Planned"), ("actual", "Actual")],
                default="planned",
                max_length=10,
            ),
        ),
        migrations.AddField(
            model_name="routeplan",
            name="cafe_order",
            field=models.JSONField(default=list),
        ),
        migrations.AddConstraint(
            model_name="routeplan",
            constraint=models.UniqueConstraint(
                fields=("date", "route_type"),
                name="unique_route_plan_type_per_day",
            ),
        ),
    ]