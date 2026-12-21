"""Train drainage only after the single CPU tree build finishes."""
from __future__ import annotations
import os,shutil,time
from pathlib import Path
from ultralytics import YOLO
ROOT=Path(__file__).resolve().parents[1]; TREE=ROOT/"models"/"tree"/"best.pt"; DATA=ROOT/"datasets"/"drainage"/"data.yaml"; OUT=ROOT/"models"/"drainage"/"best.pt"
while not TREE.is_file(): print("Waiting for tree model to finish before starting drainage training.",flush=True); time.sleep(60)
device=os.getenv("CIVIC_DRAINAGE_DEVICE","cpu")
YOLO(os.getenv("CIVIC_DRAINAGE_BASE_MODEL","yolo11n.pt")).train(data=str(DATA),epochs=int(os.getenv("CIVIC_DRAINAGE_EPOCHS","20")),imgsz=int(os.getenv("CIVIC_DRAINAGE_IMGSZ","512")),batch=int(os.getenv("CIVIC_DRAINAGE_BATCH","4")),device=device,project=str(ROOT/"runs"),name="drainage",exist_ok=True,patience=6)
trained=ROOT/"runs"/"drainage"/"weights"/"best.pt"
if not trained.is_file(): raise RuntimeError("Drainage training ended without best.pt")
metrics=YOLO(str(trained)).val(data=str(DATA),split="test",device=device); OUT.parent.mkdir(parents=True,exist_ok=True); shutil.copy2(trained,OUT); print(f"Installed drainage model: {OUT}"); print(metrics)
