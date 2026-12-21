"""Inference and evidence-verification primitives; training stays separate."""
from __future__ import annotations
import math, os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
import cv2
from ultralytics import YOLO

SUPPORTED_ISSUES = {"pothole", "garbage", "tree", "drainage"}
DEFAULT_MODELS = {"pothole": "models/best.pt", "garbage": "models/garbage/best.pt", "tree": "models/tree/best.pt", "drainage": "models/drainage/best.pt"}
ISSUE_CLASSES = {
 "pothole": {"pothole"},
 "garbage": {"garbage", "garbage_pile", "dumped_waste", "overflowing_bin", "garbage_bin", "roadside_waste"},
 "tree": {"tree", "trees", "sapling", "damaged_tree", "dead_tree"},
 "drainage": {"stagnant_water", "water_accumulation", "flooded_area", "drain_blockage", "drain_overflow", "water_leakage", "broken_pipe", "abnormal_discharge", "garbage_blocking_drain"},
}
def now(): return datetime.now(timezone.utc).isoformat()

class CivicAI:
 def __init__(self, root: Path):
  self.root, self.confidence, self.models = root, float(os.getenv("CIVIC_AI_CONFIDENCE", "0.40")), {}
  self.paths = {issue: Path(os.getenv(f"{issue.upper()}_MODEL_PATH", root / default)) for issue, default in DEFAULT_MODELS.items()}
 def model_status(self): return {issue: {"path": str(path), "available": path.is_file(), "loaded": issue in self.models} for issue, path in self.paths.items()}
 def _model(self, issue):
  if issue not in self.models and self.paths[issue].is_file(): self.models[issue] = YOLO(str(self.paths[issue]))
  return self.models.get(issue)
 def base(self, issue, valid, confidence, detections, status, message):
  out = {"issue_type": issue, "valid": valid, "confidence": confidence, "detections": detections, "location": None, "timestamp": now(), "verification_status": status, "message": message, "threshold": self.confidence}
  if issue == "drainage": out["stagnation_status"] = "suspected" if valid and any(d["class_name"] in {"stagnant_water", "water_accumulation"} for d in detections) else "not_applicable"
  return out
 def analyze(self, issue, image_path):
  model = self._model(issue)
  if model is None: return self.base(issue, False, 0, [], "model_unavailable", "No trained model is installed; send for manual verification.")
  result = model.predict(image_path, conf=self.confidence, verbose=False)[0]; detections=[]
  for box in result.boxes:
   cid=int(box.cls[0].item()); name=str(result.names[cid]).lower().strip().replace(" ", "_")
   detections.append({"class_id":cid,"class_name":name,"confidence":round(float(box.conf[0].item()),4),"bbox":[round(float(v),1) for v in box.xyxy[0].tolist()]})
  detections.sort(key=lambda d:d["confidence"], reverse=True); evidence=[d for d in detections if d["class_name"] in ISSUE_CLASSES[issue]]
  if evidence: return self.base(issue, True, evidence[0]["confidence"], detections, "evidence_detected", f"{evidence[0]['class_name'].replace('_',' ')} detected")
  status="category_mismatch" if detections else "insufficient_evidence"; msg="Detected objects do not support this civic category." if detections else "No qualifying civic evidence detected; image may be irrelevant or unclear."
  return self.base(issue, False, 0, detections, status, msg)
 def verify_same_tree(self, original_path, new_path, original_location, new_location):
  original,current=self.analyze("tree",original_path),self.analyze("tree",new_path); distance=haversine(*original_location,*new_location); limit=float(os.getenv("TREE_GPS_DISTANCE_METERS","35")); similarity=orb_similarity(original_path,new_path) if original["valid"] and current["valid"] else 0; threshold=float(os.getenv("TREE_SIMILARITY_THRESHOLD","0.35")); same=original["valid"] and current["valid"] and distance<=limit and similarity>=threshold
  classes={d["class_name"] for d in current["detections"]}; condition="dead_or_dried" if "dead_tree" in classes else "damaged" if "damaged_tree" in classes else "present" if current["valid"] else "insufficient_visual_evidence"; status="SURVIVING" if same and condition=="present" else "NEEDS_ATTENTION" if same else "INSUFFICIENT_EVIDENCE"
  return {"issue_type":"tree","valid":current["valid"],"verification_status":"same_tree_likely" if same else "manual_review","same_tree_likely":same,"visual_similarity":round(similarity,4),"similarity_threshold":threshold,"gps_distance_meters":round(distance,2),"gps_distance_threshold_meters":limit,"condition":condition,"current_status":status,"original_detection":original,"current_detection":current,"message":"Similarity is probabilistic and cannot guarantee exact tree identity."}
 def verify_cleanup(self, issue, original_path, new_path):
  before, after = self.analyze(issue, original_path), self.analyze(issue, new_path)
  similarity = orb_similarity(original_path, new_path)
  threshold = float(os.getenv("PROOF_SCENE_SIMILARITY_THRESHOLD", "0.08"))
  same_scene = similarity >= threshold
  improved = before["valid"] and not after["valid"]
  approved = before["valid"] and not after["valid"] and same_scene
  reason = "The reported issue is no longer detected and the photos appear to show the same scene." if approved else "Could not verify both the original issue and its removal in a matching scene."
  return {"approved": approved, "reason": reason, "issue_type": issue, "before_issue_detected": before["valid"], "after_issue_detected": after["valid"], "visual_similarity": round(similarity, 4), "similarity_threshold": threshold, "same_scene": same_scene, "improved": improved, "before": before, "after": after}
 def compare_scenes(self, previous_path, today_path):
  return round(orb_similarity(previous_path, today_path), 4)
 def compare_scenes(self, previous_path, today_path):
  return round(orb_similarity(previous_path, today_path), 4)
def haversine(lat1,lon1,lat2,lon2):
 r=6371000; a=math.sin(math.radians(lat2-lat1)/2)**2+math.cos(math.radians(lat1))*math.cos(math.radians(lat2))*math.sin(math.radians(lon2-lon1)/2)**2; return r*2*math.atan2(math.sqrt(a),math.sqrt(1-a))
def orb_similarity(a,b):
 first,second=cv2.imread(a,cv2.IMREAD_GRAYSCALE),cv2.imread(b,cv2.IMREAD_GRAYSCALE)
 if first is None or second is None:return 0.0
 orb=cv2.ORB_create(nfeatures=1000);_,d1=orb.detectAndCompute(first,None);_,d2=orb.detectAndCompute(second,None)
 if d1 is None or d2 is None:return 0.0
 matches=cv2.BFMatcher(cv2.NORM_HAMMING).knnMatch(d1,d2,k=2); good=sum(1 for p in matches if len(p)==2 and p[0].distance<.75*p[1].distance); return min(1.0,good/max(20,min(len(d1),len(d2))))
