import io
import os
import sqlite3
from datetime import datetime
from pathlib import Path
from typing import List

import numpy as np
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from PIL import Image

import torch
from transformers import CLIPModel, CLIPProcessor

# ---------- Paths & setup ----------

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "med_guardian.db"
IMAGES_DIR = BASE_DIR / "images"
EMB_DIR = BASE_DIR / "embeddings"

IMAGES_DIR.mkdir(exist_ok=True)
EMB_DIR.mkdir(exist_ok=True)

app = FastAPI(title="MedGuardian API v4 (CLIP ViT-B/32)")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DEVICE = "cpu"  # for your Mac M3 Air we keep it CPU

print("[CLIP] Loading model openai/clip-vit-base-patch32 on", DEVICE)
CLIP_MODEL = CLIPModel.from_pretrained("openai/clip-vit-base-patch32").to(DEVICE)
CLIP_PROCESSOR = CLIPProcessor.from_pretrained("openai/clip-vit-base-patch32")
CLIP_MODEL.eval()


# ---------- DB helpers ----------

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    cur = conn.cursor()
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS medicines (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            time TEXT NOT NULL,
            instructions TEXT,
            image_path TEXT NOT NULL,
            embedding_path TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        """
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            medicine_id INTEGER NOT NULL,
            taken_at TEXT NOT NULL,
            is_correct INTEGER NOT NULL,
            score REAL,
            FOREIGN KEY (medicine_id) REFERENCES medicines(id)
        );
        """
    )
    conn.commit()
    conn.close()


# ---------- Image / embedding helpers ----------

def read_image_from_bytes(data: bytes) -> Image.Image:
    return Image.open(io.BytesIO(data)).convert("RGB")


def compute_clip_embedding(image: Image.Image) -> np.ndarray:
    """
    Use CLIP ViT-B/32 to get a robust image embedding.
    Output is L2-normalized vector (so dot product = cosine similarity).
    """
    image = image.convert("RGB")
    inputs = CLIP_PROCESSOR(images=image, return_tensors="pt").to(DEVICE)

    with torch.no_grad():
        feats = CLIP_MODEL.get_image_features(**inputs)

    emb = feats[0].cpu().numpy().astype("float32")
    norm = np.linalg.norm(emb) + 1e-8
    emb = emb / norm
    return emb


def cosine_to_score(cosine: float) -> float:
    """
    CLIP cosine similarity is in [-1, 1]. UI expects 0..1,
    so map linearly: -1 -> 0, 1 -> 1.
    """
    return float((cosine + 1.0) / 2.0)


# ---------- Pydantic models ----------

class Medicine(BaseModel):
    id: int
    name: str
    time: str
    instructions: str | None = None
    image_path: str


class HistoryItem(BaseModel):
    id: int
    medicine_id: int
    medicine_name: str
    taken_at: str
    is_correct: bool
    score: float | None


# ---------- FastAPI lifecycle ----------

@app.on_event("startup")
def startup_event():
    init_db()


# ---------- Endpoints ----------

@app.get("/api/medicines", response_model=List[Medicine])
def list_medicines():
    conn = get_db()
    cur = conn.cursor()
    cur.execute("SELECT id, name, time, instructions, image_path FROM medicines ORDER BY time;")
    rows = cur.fetchall()
    conn.close()
    return [
        Medicine(
            id=row["id"],
            name=row["name"],
            time=row["time"],
            instructions=row["instructions"],
            image_path=row["image_path"],
        )
        for row in rows
    ]


@app.post("/api/medicines")
async def add_medicine(
    name: str = Form(...),
    time: str = Form(...),
    instructions: str | None = Form(None),
    image: UploadFile = File(...),
):
    if len(time) != 5 or time[2] != ":":
        raise HTTPException(status_code=400, detail="Time must be in HH:MM format")

    raw = await image.read()
    try:
        pil_img = read_image_from_bytes(raw)
    except Exception:
        raise HTTPException(status_code=400, detail="Could not read image")

    # Save reference photo
    timestamp = datetime.utcnow().strftime("%Y%m%d%H%M%S%f")
    ext = os.path.splitext(image.filename)[1] or ".jpg"
    img_filename = f"med_{timestamp}{ext}"
    img_path = IMAGES_DIR / img_filename
    pil_img.save(img_path)

    # Compute and save CLIP embedding
    emb = compute_clip_embedding(pil_img)
    emb_filename = f"emb_{timestamp}.npy"
    emb_path = EMB_DIR / emb_filename
    np.save(emb_path, emb)

    conn = get_db()
    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO medicines (name, time, instructions, image_path, embedding_path, created_at)
        VALUES (?, ?, ?, ?, ?, ?);
        """,
        (
            name,
            time,
            instructions or "",
            str(img_path.name),
            str(emb_path.name),
            datetime.utcnow().isoformat(),
        ),
    )
    conn.commit()
    med_id = cur.lastrowid
    conn.close()

    return {"id": med_id, "message": "Medicine added successfully"}


@app.delete("/api/medicines/{medicine_id}")
def delete_medicine(medicine_id: int):
    conn = get_db()
    cur = conn.cursor()
    cur.execute("SELECT image_path, embedding_path FROM medicines WHERE id = ?;", (medicine_id,))
    row = cur.fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Medicine not found")

    img_path = IMAGES_DIR / row["image_path"]
    emb_path = EMB_DIR / row["embedding_path"]

    cur.execute("DELETE FROM medicines WHERE id = ?;", (medicine_id,))
    cur.execute("DELETE FROM history WHERE medicine_id = ?;", (medicine_id,))
    conn.commit()
    conn.close()

    if img_path.exists():
        img_path.unlink()
    if emb_path.exists():
        emb_path.unlink()

    return {"message": "Medicine and related history deleted"}


@app.get("/api/history", response_model=List[HistoryItem])
def get_history():
    conn = get_db()
    cur = conn.cursor()
    cur.execute(
        """
        SELECT h.id, h.medicine_id, h.taken_at, h.is_correct, h.score, m.name as medicine_name
        FROM history h
        JOIN medicines m ON h.medicine_id = m.id
        ORDER BY h.taken_at DESC
        LIMIT 100;
        """
    )
    rows = cur.fetchall()
    conn.close()
    return [
        HistoryItem(
            id=row["id"],
            medicine_id=row["medicine_id"],
            medicine_name=row["medicine_name"],
            taken_at=row["taken_at"],
            is_correct=bool(row["is_correct"]),
            score=row["score"],
        )
        for row in rows
    ]


@app.post("/api/medicines/{medicine_id}/verify")
async def verify_medicine(medicine_id: int, image: UploadFile = File(...)):
    conn = get_db()
    cur = conn.cursor()
    cur.execute(
        "SELECT id, name, time, instructions, image_path, embedding_path FROM medicines WHERE id = ?;",
        (medicine_id,),
    )
    row = cur.fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Medicine not found")

    raw = await image.read()
    try:
        pil_img = read_image_from_bytes(raw)
    except Exception:
        conn.close()
        raise HTTPException(status_code=400, detail="Could not read image")

    emb_path = EMB_DIR / row["embedding_path"]
    if not emb_path.exists():
        conn.close()
        raise HTTPException(status_code=500, detail="Reference embedding missing")

    ref_emb = np.load(emb_path).astype("float32")

    new_emb = compute_clip_embedding(pil_img)

    # If shapes mismatch (very unlikely), cut both to min dim
    if ref_emb.shape != new_emb.shape:
        min_len = min(ref_emb.size, new_emb.size)
        ref_emb = ref_emb.flatten()[:min_len]
        new_emb = new_emb.flatten()[:min_len]

    cosine = float(np.dot(ref_emb, new_emb))
    score = cosine_to_score(cosine)  # 0–1

    # Threshold: tuned to be accurate but not over-strict.
    # You can tweak this later based on real scores.
    threshold = 0.80
    is_match = score >= threshold

    cur.execute(
        """
        INSERT INTO history (medicine_id, taken_at, is_correct, score)
        VALUES (?, ?, ?, ?);
        """,
        (
            row["id"],
            datetime.utcnow().isoformat(),
            1 if is_match else 0,
            float(score),
        ),
    )
    conn.commit()
    conn.close()

    print(
        f"[VERIFY-CLIP] med={row['name']} cosine={cosine:.3f} score={score:.3f} "
        f"threshold={threshold} match={is_match}"
    )

    return JSONResponse(
        {
            "match": is_match,
            "score": float(score),
            "threshold": float(threshold),
            "medicine": {
                "id": row["id"],
                "name": row["name"],
                "time": row["time"],
                "instructions": row["instructions"],
            },
            "timestamp": datetime.utcnow().isoformat(),
            "backend": "clip_vit_b32",
        }
    )


@app.get("/api/health")
def health_check():
    return {"status": "ok", "backend": "clip_vit_b32"}
