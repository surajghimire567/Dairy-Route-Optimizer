# Dairy Route Optimizer

Django REST API and React route planner for dairy deliveries. The delivery
workbook stays on the backend at `backend/data/cafe_data.xlsx`; the React app
gets delivery dates, cafe choices, and route results through the API. The
frontend has separate future-planning and past-replay modes; it does not upload
the workbook.

## Requirements

- Python 3.12+
- Node.js 22.12+
- Supabase PostgreSQL connection details

## Configure Supabase

Create or update the project-root `.env` using `.env.example` as a guide.
Enter the database host, name, user, and password from the Supabase connection
details. Keep `DB_ENGINE=django.db.backends.postgresql` and
`DB_SSLMODE=require`. Do not replace an existing `.env` or commit it.

The project-root `.env` takes precedence over `backend/.env`. To verify the
active target without printing the password, run this from `backend`:

```bash
python manage.py shell -c "from django.conf import settings; d=settings.DATABASES['default']; print(d['ENGINE'], d['NAME'], d.get('HOST'))"
```

## Start the backend

```bash
cd backend
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
```

This release adds a route-plan schema migration for saved actual and planned
sequences. First confirm `python manage.py migrate --plan` points at the
intended Supabase database. If it lists every migration, stop and fix the
connection. If it lists only the new API migration, run:

```bash
python manage.py migrate
```

Import the backend workbook into the configured database:

```bash
python manage.py import_workbook
```

The command defaults to `backend/data/cafe_data.xlsx` and is safe to repeat;
existing cafe/date stops are not duplicated. To import a different backend
file, pass `--file "path/to/workbook.xlsx"`.

Then run Django:

```bash
python manage.py runserver
```

## Start the frontend

In a second terminal:

```bash
cd frontend
npm ci
npm run dev
```

Open the Vite address shown in the terminal, usually
`http://localhost:5173`. The default API address is
`http://127.0.0.1:8000/api`. To change it, copy `frontend/.env.example` to
`frontend/.env.local` and set `VITE_API_BASE_URL` to the API's base URL,
including `/api`.

For future planning, select active cafes, arrange your own sequence, compare
it with the algorithms, and save the selected route as the plan. For past
replay, the app includes every cafe with a stop on that date, even if it is now
dormant. Enter the actual stop order and save it to compare that route with
the algorithm results.

For a deployed frontend, set `VITE_API_BASE_URL` to the public HTTPS API URL,
and set the backend's `CORS_ALLOWED_ORIGINS` to the exact frontend origin.
When `DEBUG=true`, CORS is open for local development by default; turn `DEBUG`
off and configure explicit allowed origins in deployment.

## Cafe coordinates

The workbook contains delivery dates, cafe names, and quantities, but no GPS
coordinates. After importing, sign in at `/admin/` and enter each cafe's
latitude and longitude. Route planning will identify cafes with missing
coordinates instead of guessing them.

## API

- `GET /api/dates/` — dates with delivery history, including dormant cafes
- `GET /api/cafes/` — cafe IDs, locations, and active status
- `POST /api/routes/plan/` — JSON body such as `{"date":"2026-01-01"}`
- `POST /api/routes/save/` — save a selected planned or actual stop order
- `/admin/` — manage cafes and their coordinates

The distance matrix uses GPS straight-line distance adjusted by a road factor;
OSRM supplies the displayed road geometry. Distances are estimates. Held–Karp
is exact but has exponential runtime and memory use as stops increase.

## Tests

From `backend`, install the development dependencies and run the suite:

```bash
pip install -r requirements-dev.txt
pytest -q
```
