"""Reusable Ultralytics training entry point for new CivicQuest detectors."""
import argparse
from pathlib import Path
from ultralytics import YOLO
ROOT=Path(__file__).resolve().parents[1]; p=argparse.ArgumentParser(); p.add_argument("issue",choices=["garbage","tree","drainage"]); p.add_argument("--data",type=Path); p.add_argument("--model",default="yolo11n.pt"); p.add_argument("--epochs",type=int,default=100); p.add_argument("--imgsz",type=int,default=640); p.add_argument("--batch",type=int,default=16); p.add_argument("--device",default=None); p.add_argument("--project",type=Path,default=ROOT/"runs"); p.add_argument("--name",default=None); a=p.parse_args(); data=a.data or ROOT/"datasets"/a.issue/"data.yaml"
if not data.is_file(): p.error(f"Dataset config not found: {data}")
YOLO(a.model).train(data=str(data),epochs=a.epochs,imgsz=a.imgsz,batch=a.batch,device=a.device,project=str(a.project),name=a.name or a.issue)
