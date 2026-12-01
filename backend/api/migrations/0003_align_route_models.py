import django.utils.timezone
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("api", "0002_stop_routeplan"),
    ]

    operations = [
        migrations.AlterField(
            model_name="cafe",
            name="name",
            field=models.CharField(max_length=255, unique=True),
        ),
        migrations.RenameField(
            model_name="cafe",
            old_name="latitude",
            new_name="lat",
        ),
        migrations.RenameField(
            model_name="cafe",
            old_name="longitude",
            new_name="lng",
        ),
        migrations.AddField(
            model_name="cafe",
            name="is_active",
            field=models.BooleanField(default=True),
        ),
        migrations.AddField(
            model_name="stop",
            name="kg",
            field=models.FloatField(blank=True, null=True),
        ),
        migrations.RemoveConstraint(
            model_name="stop",
            name="unique_cafe_per_day",
        ),
        migrations.AddConstraint(
            model_name="stop",
            constraint=models.UniqueConstraint(
                fields=("cafe", "date"), name="unique_cafe_stop_per_day"
            ),
        ),
        migrations.AlterField(
            model_name="routeplan",
            name="stop_order",
            field=models.JSONField(),
        ),
        migrations.AddField(
            model_name="routeplan",
            name="created_time",
            field=models.DateTimeField(
                auto_now_add=True,
                default=django.utils.timezone.now,
            ),
            preserve_default=False,
        ),
    ]
