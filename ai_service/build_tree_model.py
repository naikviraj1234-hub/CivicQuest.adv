"""Train/install the tree detector after the CPU garbage build completes."""
from __future__ import annotations
import os, shutil, sys, time
from pathlib import Path
from ultralytics import YOLO
ROOT=Path(__file__).resolve().parents[1]
GARBAGE=ROOT/"models"/"garbage"/"best.pt"; DATA=ROOT/"datasets"/"tree"/"data.yaml"; OUT=ROOT/"models"/"tree"/"best.pt"
while not GARBAGE.is_file():
    print("Waiting for garbage model to finish before starting tree training.",flush=True); time.sleep(60)
device=os.getenv("CIVIC_TREE_DEVICE","cpu")
YOLO(os.getenv("CIVIC_TREE_BASE_MODEL","yolo11n.pt")).train(data=str(DATA),epochs=int(os.getenv("CIVIC_TREE_EPOCHS","20")),imgsz=int(os.getenv("CIVIC_TREE_IMGSZ","512")),batch=int(os.getenv("CIVIC_TREE_BATCH","4")),device=device,project=str(ROOT/"runs"),name="tree",exist_ok=True,patience=6)
trained=ROOT/"runs"/"tree"/"weights"/"best.pt"
if not trained.is_file(): raise RuntimeError("Tree training ended without best.pt")
metrics=YOLO(str(trained)).val(data=str(DATA),split="test",device=device)
OUT.parent.mkdir(parents=True,exist_ok=True); shutil.copy2(trained,OUT); print(f"Installed tree model: {OUT}"); print(metrics)
