import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("api", "0001_initial"),
    ]

    operations = [
        migrations.RenameModel(
            old_name="Visit",
            new_name="Stop",
        ),
        migrations.AlterField(
            model_name="stop",
            name="cafe",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.CASCADE,
                related_name="stops",
                to="api.cafe",
            ),
        ),
        migrations.CreateModel(
            name="RoutePlan",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("date", models.DateField(unique=True)),
                ("solver", models.CharField(max_length=50)),
                ("stop_order", models.JSONField(default=list)),
                ("km", models.FloatField()),
                ("fuel_cost", models.FloatField()),
            ],
        ),
    ]
