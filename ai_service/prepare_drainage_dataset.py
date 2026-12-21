"""Create a semantically safe CivicQuest drainage detection dataset.

Uses reviewed stagnant-water segmentation and spilled-water detection labels.
The provided drain-blockage dataset is deliberately excluded: its five class
names are corrupted in the source YAML, so assigning meanings would be unsafe.
"""
from __future__ import annotations
import shutil
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
SOURCES={"stagnant": (ROOT/"datasets"/"drainage_sources"/"stagnant", 0), "accumulation": (ROOT/"datasets"/"drainage_sources"/"leakage", 1)}
TARGET=ROOT/"datasets"/"drainage"
SPLITS={"train":"train","valid":"val","test":"test"}

def to_box(parts: list[str]) -> str | None:
    # Detection labels are class + center/width/height; segmentation labels are
    # class + x/y polygon pairs. Convert polygons to their normalized envelope.
    if len(parts)==5: return " ".join(parts)
    coords=[float(v) for v in parts[1:]]
    if len(coords)<6 or len(coords)%2: return None
    xs,ys=coords[::2],coords[1::2]; left,right=max(0,min(xs)),min(1,max(xs)); top,bottom=max(0,min(ys)),min(1,max(ys)); width,right_height=right-left,bottom-top
    if width<=0 or right_height<=0: return None
    return f"{{class_id}} {(left+right)/2:.6f} {(top+bottom)/2:.6f} {width:.6f} {right_height:.6f}"

def main():
    for split in SPLITS.values():
        (TARGET/"images"/split).mkdir(parents=True,exist_ok=True); (TARGET/"labels"/split).mkdir(parents=True,exist_ok=True)
    totals={"train":0,"val":0,"test":0}
    for source_name,(source,class_id) in SOURCES.items():
        for source_split,target_split in SPLITS.items():
            for image in (source/source_split/"images").iterdir():
                if not image.is_file() or image.suffix.lower() not in {".jpg",".jpeg",".png"}: continue
                stem=f"{source_name}_{image.stem}"; destination=TARGET/"images"/target_split/f"{stem}{image.suffix.lower()}"; shutil.copy2(image,destination)
                source_label=source/source_split/"labels"/f"{image.stem}.txt"; lines=[]
                if source_label.is_file():
                    for line in source_label.read_text(encoding="utf-8").splitlines():
                        converted=to_box(line.split())
                        if converted: lines.append(converted.format(class_id=class_id))
                (TARGET/"labels"/target_split/f"{stem}.txt").write_text("\n".join(lines),encoding="utf-8")
                totals[target_split]+=1
    print(totals)
if __name__=="__main__": main()
