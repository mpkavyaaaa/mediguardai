# MedGuardian Backend

FastAPI backend for the MedGuardian medication reminder and verification app.

## Setup

```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install --upgrade pip
pip install -r requirements.txt
```

## Run the server

```bash
uvicorn app:app --reload
```

The API will be available at `http://127.0.0.1:8000`.

Useful endpoints:

- `GET /api/health` – health check
- `GET /api/medicines` – list medicines
- `POST /api/medicines` – create medicine with reference image
- `DELETE /api/medicines/{id}` – delete medicine + history
- `GET /api/history` – last 100 verification events
- `POST /api/medicines/{id}/verify` – verify captured image for a medicine
