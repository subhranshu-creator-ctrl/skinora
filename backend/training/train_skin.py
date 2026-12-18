"""
SKINBEAUTY Skin Model Training Pipeline.
Supports ConvNeXt-Tiny (texture/redness), EfficientNet-B0 (skin type), EfficientNetV2-S (overall),
with dataset license & expert annotation enforcement, split evaluation, subgroup fairness audit,
checkpointing, and ONNX export.

Usage:
  backend\\.venv\\Scripts\\python -m training.train_skin \\
    --manifest path/to/manifest.csv \\
    --dataset-root path/to/dataset \\
    --task skin_type \\
    --architecture efficientnet_b0 \\
    --num-classes 4 \\
    --epochs 25
"""
from __future__ import annotations

import argparse
from pathlib import Path

import torch
import torch.nn as nn
from torch.utils.data import DataLoader
from torchvision import models, transforms

from training.datasets import LicensedBeautyDataset, validate_manifest_csv, write_validation_manifest
from training.metrics import compute_classification_metrics, evaluate_across_subgroups


def build_skin_backbone(arch: str, num_classes: int) -> nn.Module:
    if arch == "convnext_tiny":
        net = models.convnext_tiny(weights=None)
        net.classifier[2] = nn.Linear(net.classifier[2].in_features, num_classes)
        return net
    if arch == "efficientnet_b0":
        net = models.efficientnet_b0(weights=None)
        net.classifier[1] = nn.Linear(net.classifier[1].in_features, num_classes)
        return net
    if arch == "efficientnet_b2":
        net = models.efficientnet_b2(weights=None)
        net.classifier[1] = nn.Linear(net.classifier[1].in_features, num_classes)
        return net
    if arch == "efficientnetv2_s":
        net = models.efficientnet_v2_s(weights=None)
        net.classifier[1] = nn.Linear(net.classifier[1].in_features, num_classes)
        return net
    raise ValueError(f"Unsupported skin backbone architecture: {arch}")


def export_to_onnx(model: nn.Module, onnx_path: Path, input_size: int = 224) -> None:
    model.eval()
    dummy = torch.randn(1, 3, input_size, input_size)
    onnx_path.parent.mkdir(parents=True, exist_ok=True)
    torch.onnx.export(
        model,
        dummy,
        str(onnx_path),
        input_names=["input"],
        output_names=["logits"],
        dynamic_axes={"input": {0: "batch"}, "logits": {0: "batch"}},
        opset_version=17,
    )


def train_skin_model(
    *,
    manifest_csv: Path,
    dataset_root: Path,
    model_name: str,
    arch: str,
    num_classes: int,
    epochs: int,
    batch_size: int,
    lr: float,
    output_dir: Path,
    dataset_name: str,
) -> dict:
    samples = validate_manifest_csv(manifest_csv, dataset_root)
    train_samples = [s for s in samples if s.split == "train"]
    val_samples = [s for s in samples if s.split == "val"]
    test_samples = [s for s in samples if s.split == "test"]
    if not train_samples or not val_samples or not test_samples:
        raise ValueError("Manifest must contain non-empty train, val, and test splits.")

    tf_train = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.RandomHorizontalFlip(p=0.5),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])
    tf_eval = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])

    train_loader = DataLoader(LicensedBeautyDataset(train_samples, tf_train), batch_size=batch_size, shuffle=True)
    test_loader = DataLoader(LicensedBeautyDataset(test_samples, tf_eval), batch_size=batch_size, shuffle=False)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = build_skin_backbone(arch, num_classes).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)
    criterion = nn.CrossEntropyLoss()

    for _epoch in range(epochs):
        model.train()
        for batch in train_loader:
            x = batch["image"].to(device)
            y = batch["label"].to(device)
            optimizer.zero_grad()
            loss = criterion(model(x), y)
            loss.backward()
            optimizer.step()

    # Evaluate on held-out test set & audit across demographic subgroups
    model.eval()
    y_true: list[int] = []
    y_pred: list[int] = []
    meta_rows: list[dict[str, str]] = []
    with torch.no_grad():
        for batch in test_loader:
            x = batch["image"].to(device)
            preds = torch.argmax(model(x), dim=1).cpu().tolist()
            y_pred.extend(preds)
            y_true.extend(batch["label"].tolist())
            for i in range(len(preds)):
                meta_rows.append({
                    "fitzpatrick_tone": batch["fitzpatrick_tone"][i],
                    "age_group": batch["age_group"][i],
                    "hair_type": batch["hair_type"][i],
                    "lighting_condition": batch["lighting_condition"][i],
                })

    metrics = compute_classification_metrics(y_true, y_pred, num_classes)
    subgroup_metrics = evaluate_across_subgroups(y_true, y_pred, meta_rows, num_classes)

    ckpt_path = output_dir / f"{model_name}.pt"
    onnx_path = output_dir / f"{model_name}.onnx"
    output_dir.mkdir(parents=True, exist_ok=True)
    torch.save(model.state_dict(), ckpt_path)
    export_to_onnx(model.cpu(), onnx_path, 224)
    manifest_out = write_validation_manifest(
        weights_path=onnx_path,
        model_name=model_name,
        architecture=arch,
        dataset_name=dataset_name,
        metrics=metrics,
        subgroup_metrics=subgroup_metrics,
    )
    return {
        "checkpoint": str(ckpt_path),
        "onnx": str(onnx_path),
        "manifest": str(manifest_out),
        "metrics": metrics,
        "subgroup_metrics": subgroup_metrics,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train validated SKINBEAUTY skin model.")
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--dataset-root", type=Path, required=True)
    parser.add_argument("--model-name", type=str, required=True)
    parser.add_argument("--architecture", type=str, required=True, choices=["convnext_tiny", "efficientnet_b0", "efficientnetv2_s"])
    parser.add_argument("--num-classes", type=int, required=True)
    parser.add_argument("--epochs", type=int, default=20)
    parser.add_argument("--batch-size", type=int, default=16)
    parser.add_argument("--lr", type=float, default=3e-4)
    parser.add_argument("--output-dir", type=Path, default=Path("backend/weights/skin"))
    parser.add_argument("--dataset-name", type=str, default="licensed_skin_dataset")
    args = parser.parse_args()

    res = train_skin_model(
        manifest_csv=args.manifest,
        dataset_root=args.dataset_root,
        model_name=args.model_name,
        arch=args.architecture,
        num_classes=args.num_classes,
        epochs=args.epochs,
        batch_size=args.batch_size,
        lr=args.lr,
        output_dir=args.output_dir,
        dataset_name=args.dataset_name,
    )
    print(res)
