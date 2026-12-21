import argparse
from pathlib import Path
from ultralytics import YOLO
ROOT=Path(__file__).resolve().parents[1]; p=argparse.ArgumentParser(); p.add_argument("issue",choices=["garbage","tree","drainage"]); p.add_argument("--model",type=Path); p.add_argument("--data",type=Path); p.add_argument("--device",default=None); a=p.parse_args(); model=a.model or ROOT/"models"/a.issue/"best.pt"; data=a.data or ROOT/"datasets"/a.issue/"data.yaml"
if not model.is_file() or not data.is_file(): p.error("Both trained model and data.yaml are required.")
print(YOLO(str(model)).val(data=str(data),device=a.device))
