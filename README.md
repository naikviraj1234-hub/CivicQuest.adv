# CivicQuest AI

CivicQuest is a React/Vite civic-report app with an Express + SQLite API and a local FastAPI/Ultralytics AI service.

## Architecture

| Concern | Implementation |
| --- | --- |
| Pothole evidence | Existing supplied YOLO model at `models/best.pt` (class `pothole`) |
| Garbage evidence | Separate YOLO detector: `models/garbage/best.pt` |
| Tree evidence | Separate YOLO detector: `models/tree/best.pt`, then GPS + ORB visual similarity + submission history |
| Drainage evidence | Separate YOLO detector: `models/drainage/best.pt` |
| Persistence | SQLite `tree_records`, `tree_verifications`, and `water_observations` tables |

The original pothole model is untouched. It is a `detect` model whose only class is `pothole`. The legacy `POST /detect` endpoint remains available; `POST /analyze/{issue_type}` is the shared interface.

## Install and run

```powershell
cd C:\projects\CivicQuest.yash\CivicQuest
python -m pip install -r ai_service/requirements.txt
npm install
npm run ai
# second terminal
npm run server
# third terminal
npm run dev
```

AI runs on port 8001 and the API on 4000. Check model state with `GET http://127.0.0.1:8001/health`.

## Model configuration

Optional environment variables: `POTHOLE_MODEL_PATH`, `GARBAGE_MODEL_PATH`, `TREE_MODEL_PATH`, `DRAINAGE_MODEL_PATH`, `CIVIC_AI_CONFIDENCE` (default `0.40`), `TREE_GPS_DISTANCE_METERS` (default `35`), and `TREE_SIMILARITY_THRESHOLD` (default `0.35`).

Only pothole weights are provided. The other categories create **pending** reports with `verification_status: model_unavailable`; this intentionally avoids fabricated approvals. Place trained weights at the paths above to enable automatic validation.

## Datasets and training

Put images under `datasets/<issue>/images/{train,val,test}` and matching YOLO labels under `labels/{train,val,test}`. Each line is `class_id x_center y_center width height`, with all coordinates normalized to 0–1. Class lists are in `data.yaml`; annotation guidance is in [datasets/README.md](datasets/README.md).

Include negative images (selfies, people, animals, vehicles, ordinary roads/buildings/landscapes) with empty/no label files. This lets the detectors reject irrelevant uploads rather than misclassifying them as civic evidence.

```powershell
python ai_service/train.py garbage --epochs 100 --imgsz 640 --batch 16 --device 0
python ai_service/train.py tree --epochs 100 --imgsz 640 --batch 16 --device 0
python ai_service/train.py drainage --epochs 100 --imgsz 640 --batch 16 --device 0
python ai_service/validate.py garbage --model runs/garbage/weights/best.pt
```

Copy each trained `best.pt` to `models/<issue>/best.pt`, or configure an environment path. Training/validation and inference are separate.

## API and output

Multipart `POST /quests` accepts `title`, `description`, `category`, `photo`, `latitude`, and `longitude`. Categories: `road_damage`, `garbage_collection`, `tree_plantation`, `water_leakage`, `drainage_blockage`, `stagnant_water`, `drain_overflow`.

```json
{"issue_type":"garbage","valid":true,"confidence":0.91,"detections":[{"class_name":"garbage_pile","confidence":0.91,"bbox":[12,34,210,180]}],"location":{"latitude":18.52,"longitude":73.86},"verification_status":"evidence_detected","message":"garbage pile detected"}
```

`valid: false` with `category_mismatch` or `insufficient_evidence` rejects the upload: a selected category is never trusted by itself.

Trained tree reports create IDs like `TREE_000123`. Submit follow-up evidence with multipart `POST /trees/TREE_000123/verify` (`photo`, `latitude`, `longitude`). It combines tree detection, GPS distance, local-feature similarity, condition, and history. Similarity is probabilistic—not identity proof—and GPS alone never approves a match.

Drainage images can detect `stagnant_water`, but one image only returns `stagnation_status: suspected`. The API stores nearby valid observations; the current observation plus two prior observations in seven days returns `persistent`. It never claims multi-day stagnation from one image.

## Limits and future work

Garbage, tree, and drainage automatic detection requires curated, locally relevant training data. Tree health/care assessment is bounded by its condition labels; a dedicated health/re-identification model can later replace the ORB fallback. Add future civic models by adding a dataset YAML, model path, evidence classes, and category mapping in `ai_service/civic_ai.py` and `server/index.js`.
