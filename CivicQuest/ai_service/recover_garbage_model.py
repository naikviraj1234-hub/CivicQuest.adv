"""Validate and install the latest saved garbage checkpoint after interruption."""
from pathlib import Path
import shutil
from ultralytics import YOLO
ROOT=Path(__file__).resolve().parents[1]
checkpoint=ROOT/'runs'/'garbage_taco'/'weights'/'best.pt'; output=ROOT/'models'/'garbage'/'best.pt'; data=ROOT/'datasets'/'garbage'/'data.yaml'
if not checkpoint.is_file(): raise RuntimeError(f'Missing checkpoint: {checkpoint}')
metrics=YOLO(str(checkpoint)).val(data=str(data),split='test',device='cpu')
output.parent.mkdir(parents=True,exist_ok=True); shutil.copy2(checkpoint,output)
print(f'Installed recovered garbage model: {output}'); print(metrics)
