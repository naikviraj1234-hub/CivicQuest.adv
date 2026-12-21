"""End-to-end unattended TACO -> CivicQuest garbage-model build.

The official TACO downloader must already be running in taco_source. This
waits for all reviewed images, converts the dataset, trains a small YOLO model
on the local CPU/GPU, validates it, and installs the resulting weight.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

from ultralytics import YOLO

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "datasets" / "taco_source" / "TACO-master" / "data"
DATA = ROOT / "datasets" / "garbage" / "data.yaml"
OUT = ROOT / "models" / "garbage" / "best.pt"


def image_count() -> int:
    return sum(1 for path in SOURCE.rglob("*") if path.suffix.lower() in {".jpg", ".jpeg", ".png"})


def main() -> None:
    expected = len(json.loads((SOURCE / "annotations.json").read_text(encoding="utf-8"))["images"])
    minimum = int(expected * .95)
    while image_count() < minimum:
        print(f"Waiting for official TACO download: {image_count()}/{expected} images (need {minimum})", flush=True)
        time.sleep(30)
    subprocess.run([sys.executable, str(ROOT / "ai_service" / "prepare_taco_garbage.py")], check=True, cwd=ROOT)
    # CPU-safe defaults. CIVIC_GARBAGE_DEVICE=0 can be used on a CUDA machine.
    device = os.getenv("CIVIC_GARBAGE_DEVICE", "cpu")
    model = YOLO(os.getenv("CIVIC_GARBAGE_BASE_MODEL", "yolo11n.pt"))
    model.train(data=str(DATA), epochs=int(os.getenv("CIVIC_GARBAGE_EPOCHS", "35")), imgsz=int(os.getenv("CIVIC_GARBAGE_IMGSZ", "640")), batch=int(os.getenv("CIVIC_GARBAGE_BATCH", "4")), device=device, project=str(ROOT / "runs"), name="garbage_taco", exist_ok=True, patience=10)
    trained = ROOT / "runs" / "garbage_taco" / "weights" / "best.pt"
    if not trained.is_file():
        raise RuntimeError("Training completed without a best.pt weight")
    metrics = YOLO(str(trained)).val(data=str(DATA), split="test", device=device)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(trained, OUT)
    print(f"Installed garbage model: {OUT}")
    print(metrics)


if __name__ == "__main__":
    main()
