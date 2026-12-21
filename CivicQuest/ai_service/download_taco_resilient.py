"""Fault-tolerant downloader for official TACO image URLs.

Unlike the upstream helper, an unavailable Flickr file is recorded and skipped
so one bad URL cannot prevent the rest of the dataset from downloading.
"""
from __future__ import annotations
import json
from pathlib import Path
from time import sleep
import requests
from PIL import Image
from io import BytesIO

ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/"datasets"/"taco_source"/"TACO-master"/"data"
FAILED=DATA/"download_failures.txt"

def main():
    images=json.loads((DATA/"annotations.json").read_text(encoding="utf-8"))["images"]
    failures=[]; session=requests.Session()
    for index, item in enumerate(images, 1):
        target=DATA/item["file_name"]
        if target.is_file() and target.stat().st_size > 0: continue
        target.parent.mkdir(parents=True,exist_ok=True)
        error=None
        # Prefer the dataset's 640px mirror to avoid fragile original-only URLs.
        for url in (item.get("flickr_640_url"), item.get("flickr_url")):
            if not url: continue
            for _ in range(3):
                try:
                    response=session.get(url,timeout=25); response.raise_for_status()
                    with Image.open(BytesIO(response.content)) as image:
                        image.load(); image.save(target)
                    error=None; break
                except Exception as exc: error=str(exc); sleep(1)
            if error is None: break
        if error is not None:
            failures.append(f"{item['file_name']}\t{error}")
        if index % 25 == 0: print(f"TACO download {index}/{len(images)}; failures={len(failures)}",flush=True)
    FAILED.write_text("\n".join(failures),encoding="utf-8")
    print(f"Finished. downloaded={sum(1 for x in images if (DATA/x['file_name']).is_file())}/{len(images)} failures={len(failures)}")
if __name__=="__main__": main()
