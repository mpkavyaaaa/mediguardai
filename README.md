# MedGuardian – Smart Medication Assistant

This package contains a full-stack demo for **MedGuardian**, a local-first web app that:

- Reminds elderly users when it's time to take their medicines.
- Speaks out the instructions using the browser's text-to-speech.
- Lets caregivers upload a **reference photo** of each medicine strip/pill.
- Uses a lightweight computer-vision model to **compare a live camera image** against the saved reference and tell if it is the right or wrong medicine.
- Stores a **verification history** (correct/wrong, with timestamp).

## Tech stack

- **Frontend:** HTML, CSS, vanilla JavaScript
- **Backend:** Python + FastAPI, SQLite
- **AI / Vision:** ORB feature embedding + cosine similarity (OpenCV)

> Everything runs locally on your machine. No cloud, no external API keys required.

---

## How to run

### 1. Start the backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # On Windows: .venv\Scripts\activate
pip install --upgrade pip
pip install -r requirements.txt
uvicorn app:app --reload
```

The backend runs at: `http://127.0.0.1:8000`

You can quickly test it here: `http://127.0.0.1:8000/api/health`

### 2. Open the frontend

Simplest options:

- Open `frontend/index.html` directly in your browser (double-click the file), or
- Use a simple local server:

```bash
cd frontend
python -m http.server 5500
```

Then go to: `http://127.0.0.1:5500`

---

## Features you get out-of-the-box

- Add medicine with:
  - Name
  - Once-per-day time (HH:MM)
  - Spoken instructions (converted to voice)
  - Reference image of the pill/strip
- Reminder system:
  - Local time-based reminders with a glowing toast notification
  - Optional browser notification (if the user allows)
  - Voice reminder using text-to-speech
- Live camera verification:
  - Enable camera
  - Choose medicine
  - Capture & verify
  - See "Correct medicine" / "Wrong medicine" with similarity score
- History:
  - Last 100 verification events
  - Shows which medicine, when, and whether it was correct

You can customize the similarity threshold inside **`backend/app.py`** to make the matching stricter or more forgiving.
