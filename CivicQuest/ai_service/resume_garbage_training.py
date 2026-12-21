"""Resume the interrupted official TACO garbage run from its saved checkpoint."""
from pathlib import Path
import shutil
from ultralytics import YOLO
ROOT=Path(__file__).resolve().parents[1]
run=ROOT/'runs'/'garbage_taco'; checkpoint=run/'weights'/'last.pt'; output=ROOT/'models'/'garbage'/'best.pt'; data=ROOT/'datasets'/'garbage'/'data.yaml'
if not checkpoint.is_file(): raise RuntimeError(f'Missing checkpoint: {checkpoint}')
YOLO(str(checkpoint)).train(resume=True)
best=run/'weights'/'best.pt'
if not best.is_file(): raise RuntimeError('Training finished without best.pt')
metrics=YOLO(str(best)).val(data=str(data),split='test',device='cpu')
output.parent.mkdir(parents=True,exist_ok=True); shutil.copy2(best,output)
print(f'Installed fully trained garbage model: {output}'); print(metrics)
