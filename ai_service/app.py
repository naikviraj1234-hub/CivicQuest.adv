"""CivicQuest's local, modular visual-verification API."""
from __future__ import annotations
import os
import json
import urllib.error
import urllib.request
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Annotated
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
import uvicorn
try:  # Supports both `python ai_service/app.py` and `uvicorn ai_service.app:app`.
    from .civic_ai import CivicAI, SUPPORTED_ISSUES
except ImportError:
    from civic_ai import CivicAI, SUPPORTED_ISSUES

ROOT = Path(__file__).resolve().parents[1]
ai = CivicAI(ROOT)
app = FastAPI(title="CivicQuest AI", version="2.0")

async def save_upload(photo: UploadFile) -> str:
    if not (photo.content_type or "").startswith("image/"):
        raise HTTPException(status_code=400, detail="photo must be an image")
    suffix = Path(photo.filename or "image.jpg").suffix or ".jpg"
    with NamedTemporaryFile(suffix=suffix, delete=False) as f:
        f.write(await photo.read())
        return f.name

@app.get("/health")
def health(): return {"status": "ok", "models": ai.model_status(), "supported_issues": sorted(SUPPORTED_ISSUES)}

@app.post("/analyze/{issue_type}")
async def analyze(issue_type: str, photo: Annotated[UploadFile, File(...)]) -> dict:
    if issue_type not in SUPPORTED_ISSUES: raise HTTPException(404, f"Unsupported issue type: {issue_type}")
    temporary_path = await save_upload(photo)
    try: return ai.analyze(issue_type, temporary_path)
    finally: Path(temporary_path).unlink(missing_ok=True)

# Compatibility endpoint retained for the existing Express pothole route.
@app.post("/detect")
async def detect(photo: Annotated[UploadFile, File(...)]) -> dict:
    temporary_path = await save_upload(photo)
    try:
        result = ai.analyze("pothole", temporary_path)
        return {"detected": result["valid"], "class_name": "pothole", "threshold": result["threshold"], "count": len(result["detections"]), "best_confidence": result["confidence"], "detections": result["detections"]}
    finally: Path(temporary_path).unlink(missing_ok=True)

@app.post("/tree/verify")
async def verify_tree(original_photo: Annotated[UploadFile, File(...)], new_photo: Annotated[UploadFile, File(...)], original_latitude: Annotated[float, Form(...)], original_longitude: Annotated[float, Form(...)], new_latitude: Annotated[float, Form(...)], new_longitude: Annotated[float, Form(...)]) -> dict:
    original_path, new_path = await save_upload(original_photo), await save_upload(new_photo)
    try: return ai.verify_same_tree(original_path, new_path, (original_latitude, original_longitude), (new_latitude, new_longitude))
    finally:
        Path(original_path).unlink(missing_ok=True); Path(new_path).unlink(missing_ok=True)

@app.post("/verify-completion/{issue_type}")
async def verify_completion(issue_type: str, original_photo: Annotated[UploadFile, File(...)], new_photo: Annotated[UploadFile, File(...)]) -> dict:
    if issue_type not in {"pothole", "garbage"}:
        raise HTTPException(400, "Local completion verification supports pothole and garbage quests.")
    original_path, new_path = await save_upload(original_photo), await save_upload(new_photo)
    try:
        result = ai.verify_cleanup(issue_type, original_path, new_path)
        if result["before"]["verification_status"] == "model_unavailable" or result["after"]["verification_status"] == "model_unavailable":
            raise HTTPException(503, f"The local {issue_type} model is unavailable.")
        return result
    finally:
        Path(original_path).unlink(missing_ok=True); Path(new_path).unlink(missing_ok=True)

@app.post("/compare-progress")
async def compare_progress(previous_photo: Annotated[UploadFile, File(...)], today_photo: Annotated[UploadFile, File(...)]) -> dict:
    previous_path, today_path = await save_upload(previous_photo), await save_upload(today_photo)
    try:
        similarity = ai.compare_scenes(previous_path, today_path)
        return {"scene_similarity": similarity, "same_site_likely": similarity >= float(os.getenv("PROGRESS_SCENE_SIMILARITY_THRESHOLD", "0.08"))}
    finally:
        Path(previous_path).unlink(missing_ok=True); Path(today_path).unlink(missing_ok=True)

def run_local() -> None:
    port = int(os.getenv("YOLO_PORT", "8001"))
    health_url = f"http://127.0.0.1:{port}/health"
    try:
        with urllib.request.urlopen(health_url, timeout=1.5) as response:
            existing = json.loads(response.read().decode("utf-8"))
            if response.status == 200 and existing.get("status") == "ok" and "supported_issues" in existing:
                print(f"CivicQuest AI is already running at http://127.0.0.1:{port}; reuse that instance.")
                return
            raise SystemExit(f"Port {port} is in use by another service, not CivicQuest AI.")
    except urllib.error.HTTPError as error:
        raise SystemExit(f"Port {port} is in use, but its health endpoint is incompatible (HTTP {error.code}).") from error
    except urllib.error.URLError:
        # A refused connection means the port is available; start the model service.
        pass

    try:
        uvicorn.run(app, host="127.0.0.1", port=port)
    except OSError as error:
        if getattr(error, "winerror", None) == 10048 or getattr(error, "errno", None) in {48, 98, 10048}:
            raise SystemExit(f"Port {port} became occupied while CivicQuest AI was starting. Reuse the running service or set YOLO_PORT to a free port and update YOLO_SERVICE_URL.") from error
        raise

if __name__ == "__main__": run_local()
