from __future__ import annotations

import csv
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

from PIL import Image
import torch
from torch.utils.data import Dataset


REQUIRED_COLUMNS = {"image_path", "label", "split", "dataset_license", "expert_reviewed"}
DEMOGRAPHIC_COLUMNS = ("fitzpatrick_tone", "age_group", "hair_type", "lighting_condition")


@dataclass
class DatasetSample:
    image_path: Path
    label: int
    split: str
    mask_path: Path | None
    fitzpatrick_tone: str
    age_group: str
    hair_type: str
    lighting_condition: str


def validate_manifest_csv(manifest_csv: Path, dataset_root: Path) -> list[DatasetSample]:
    """
    Loads and strictly validates dataset manifest:
    - Enforces properly licensed dataset provenance (`dataset_license`)
    - Enforces expert-reviewed annotation flag (`expert_reviewed == true`)
    - Enforces explicit train / val / test split assignment
    - Preserves demographic/lighting metadata for subgroup evaluation
    """
    if not manifest_csv.exists():
        raise FileNotFoundError(f"Dataset manifest not found: {manifest_csv}")

    samples: list[DatasetSample] = []
    with manifest_csv.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames is None:
            raise ValueError("Dataset manifest CSV is empty.")
        missing = REQUIRED_COLUMNS - set(reader.fieldnames)
        if missing:
            raise ValueError(f"Dataset manifest missing required columns: {sorted(missing)}")

        for row_idx, row in enumerate(reader, start=2):
            license_val = (row.get("dataset_license") or "").strip()
            if not license_val or license_val.lower() in {"unknown", "scraped", "internet"}:
                raise ValueError(
                    f"Row {row_idx}: dataset_license='{license_val}' rejected. "
                    "Arbitrary internet-scraped images are prohibited; use properly licensed datasets."
                )

            reviewed = (row.get("expert_reviewed") or "").strip().lower()
            if reviewed not in {"1", "true", "yes"}:
                raise ValueError(
                    f"Row {row_idx}: annotations must be expert_reviewed=true before training."
                )

            split = (row.get("split") or "").strip().lower()
            if split not in {"train", "val", "test"}:
                raise ValueError(f"Row {row_idx}: invalid split '{split}'. Expected train/val/test.")

            img_path = (dataset_root / row["image_path"]).resolve()
            if not img_path.exists():
                raise FileNotFoundError(f"Row {row_idx}: image file missing at {img_path}")

            mask_raw = (row.get("mask_path") or "").strip()
            mask_path = (dataset_root / mask_raw).resolve() if mask_raw else None
            if mask_path is not None and not mask_path.exists():
                raise FileNotFoundError(f"Row {row_idx}: mask file missing at {mask_path}")

            samples.append(
                DatasetSample(
                    image_path=img_path,
                    label=int(row["label"]),
                    split=split,
                    mask_path=mask_path,
                    fitzpatrick_tone=(row.get("fitzpatrick_tone") or "unspecified").strip(),
                    age_group=(row.get("age_group") or "unspecified").strip(),
                    hair_type=(row.get("hair_type") or "unspecified").strip(),
                    lighting_condition=(row.get("lighting_condition") or "unspecified").strip(),
                )
            )
    return samples


class LicensedBeautyDataset(Dataset):
    """PyTorch Dataset returning normalized tensors, labels/masks, and subgroup tags."""

    def __init__(
        self,
        samples: list[DatasetSample],
        transform: Callable[[Image.Image], torch.Tensor],
    ) -> None:
        self.samples = samples
        self.transform = transform

    def __len__(self) -> int:
        return len(self.samples)

    def __getitem__(self, idx: int) -> dict:
        sample = self.samples[idx]
        with Image.open(sample.image_path) as img:
            rgb = img.convert("RGB")
            x = self.transform(rgb)

        return {
            "image": x,
            "label": torch.tensor(sample.label, dtype=torch.long),
            "fitzpatrick_tone": sample.fitzpatrick_tone,
            "age_group": sample.age_group,
            "hair_type": sample.hair_type,
            "lighting_condition": sample.lighting_condition,
        }


def write_validation_manifest(
    *,
    weights_path: Path,
    model_name: str,
    architecture: str,
    dataset_name: str,
    metrics: dict,
    subgroup_metrics: dict,
) -> Path:
    manifest_path = weights_path.with_suffix(".manifest.json")
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "model_name": model_name,
        "architecture": architecture,
        "dataset": dataset_name,
        "validated": True,
        "metrics": metrics,
        "subgroup_evaluation": subgroup_metrics,
    }
    manifest_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return manifest_path
