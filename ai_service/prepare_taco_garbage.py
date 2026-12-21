"""Build CivicQuest's garbage YOLO dataset from the official downloaded TACO data.

Run only after `datasets/taco_source/TACO-master/download.py` has completed.
All reviewed TACO waste categories are intentionally merged to the one civic
evidence class, `garbage`; TACO does not annotate irrelevant scenes as objects.
"""
from __future__ import annotations

import json
import random
import shutil
from collections import defaultdict
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "datasets" / "taco_source" / "TACO-master" / "data"
TARGET = ROOT / "datasets" / "garbage"
SPLITS = {"train": .70, "val": .20, "test": .10}
SEED = 20260822


def valid_image(path: Path) -> tuple[int, int] | None:
    try:
        with Image.open(path) as image:
            image.verify()
        with Image.open(path) as image:
            width, height = image.size
        return (width, height) if width > 1 and height > 1 else None
    except Exception:
        return None


def main() -> None:
    annotation_path = SOURCE / "annotations.json"
    if not annotation_path.is_file():
        raise SystemExit(f"Missing official TACO annotations: {annotation_path}")
    coco = json.loads(annotation_path.read_text(encoding="utf-8"))
    annotations = defaultdict(list)
    for annotation in coco["annotations"]:
        x, y, width, height = annotation["bbox"]
        if width > 1 and height > 1:
            annotations[annotation["image_id"]].append((x, y, width, height))

    records = []
    missing = 0
    for image in coco["images"]:
        source = SOURCE / image["file_name"]
        size = valid_image(source)
        if size is None:
            missing += 1
            continue
        boxes = annotations[image["id"]]
        if not boxes:
            continue
        # TACO's downloader may use Flickr's 640px representation. Boxes are
        # stored in original-image coordinates, so retain that source size for
        # a correct coordinate transform during YOLO conversion.
        original_size = (float(image["width"]), float(image["height"]))
        records.append((image, source, size, original_size, boxes))
    # Flickr may retire a small number of old images. A 95% retrieval rate is
    # sufficient after failures have been recorded by download_taco_resilient.
    expected = len(coco["images"])
    minimum = int(expected * .95)
    if len(records) < minimum:
        raise SystemExit(f"Only {len(records)}/{expected} valid labelled images found; need at least {minimum}. Continue the official TACO download first.")

    random.Random(SEED).shuffle(records)
    train_end = int(len(records) * SPLITS["train"])
    val_end = train_end + int(len(records) * SPLITS["val"])
    grouped = {"train": records[:train_end], "val": records[train_end:val_end], "test": records[val_end:]}
    for split, items in grouped.items():
        image_dir, label_dir = TARGET / "images" / split, TARGET / "labels" / split
        image_dir.mkdir(parents=True, exist_ok=True); label_dir.mkdir(parents=True, exist_ok=True)
        for image, source, (iw, ih), (original_w, original_h), boxes in items:
            # Prefix avoids collisions between TACO's numbered batch folders.
            stem = image["file_name"].replace("/", "_").rsplit(".", 1)[0]
            suffix = source.suffix.lower() if source.suffix.lower() in {".jpg", ".jpeg", ".png"} else ".jpg"
            output_image = image_dir / f"{stem}{suffix}"
            shutil.copy2(source, output_image)
            lines = []
            for x, y, width, height in boxes:
                x, y = x * iw / original_w, y * ih / original_h
                width, height = width * iw / original_w, height * ih / original_h
                cx, cy = (x + width / 2) / iw, (y + height / 2) / ih
                nw, nh = width / iw, height / ih
                if 0 < cx < 1 and 0 < cy < 1 and 0 < nw <= 1 and 0 < nh <= 1:
                    lines.append(f"0 {cx:.6f} {cy:.6f} {nw:.6f} {nh:.6f}")
            (label_dir / f"{stem}.txt").write_text("\n".join(lines), encoding="utf-8")
    print({split: len(items) for split, items in grouped.items()}, f"skipped_missing_or_corrupt={missing}")


if __name__ == "__main__":
    main()
