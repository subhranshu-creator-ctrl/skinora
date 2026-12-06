from __future__ import annotations

from collections import defaultdict
from typing import Sequence

import numpy as np


def compute_confusion_matrix(
    y_true: Sequence[int], y_pred: Sequence[int], num_classes: int
) -> list[list[int]]:
    cm = np.zeros((num_classes, num_classes), dtype=int)
    for t, p in zip(y_true, y_pred):
        if 0 <= t < num_classes and 0 <= p < num_classes:
            cm[t, p] += 1
    return cm.tolist()


def compute_classification_metrics(
    y_true: Sequence[int], y_pred: Sequence[int], num_classes: int
) -> dict:
    cm = np.array(compute_confusion_matrix(y_true, y_pred, num_classes), dtype=float)
    tp = np.diag(cm)
    fp = np.sum(cm, axis=0) - tp
    fn = np.sum(cm, axis=1) - tp

    precision = np.divide(tp, tp + fp, out=np.zeros_like(tp), where=(tp + fp) > 0)
    recall = np.divide(tp, tp + fn, out=np.zeros_like(tp), where=(tp + fn) > 0)
    f1 = np.divide(
        2 * precision * recall,
        precision + recall,
        out=np.zeros_like(tp),
        where=(precision + recall) > 0,
    )
    accuracy = float(np.sum(tp) / max(np.sum(cm), 1.0))
    return {
        "accuracy": round(accuracy, 4),
        "macro_precision": round(float(np.mean(precision)), 4),
        "macro_recall": round(float(np.mean(recall)), 4),
        "macro_f1": round(float(np.mean(f1)), 4),
        "confusion_matrix": cm.astype(int).tolist(),
    }


def compute_segmentation_dice_iou(
    pred_mask: np.ndarray, true_mask: np.ndarray, eps: float = 1e-6
) -> dict[str, float]:
    pred_bin = (pred_mask > 0.5).astype(np.float32)
    true_bin = (true_mask > 0.5).astype(np.float32)
    inter = float(np.sum(pred_bin * true_bin))
    union = float(np.sum(pred_bin) + np.sum(true_bin) - inter)
    dice = (2.0 * inter + eps) / (float(np.sum(pred_bin) + np.sum(true_bin)) + eps)
    iou = (inter + eps) / (union + eps)
    return {"dice": round(dice, 4), "iou": round(iou, 4)}


def compute_regression_mae(y_true: Sequence[float], y_pred: Sequence[float]) -> float:
    arr_t = np.asarray(y_true, dtype=float)
    arr_p = np.asarray(y_pred, dtype=float)
    if arr_t.size == 0:
        return 0.0
    return round(float(np.mean(np.abs(arr_t - arr_p))), 4)


def compute_detection_map(
    precisions: Sequence[float], recalls: Sequence[float]
) -> float:
    """Computes interpolated Average Precision / mAP summary over precision-recall points."""
    if not precisions or not recalls:
        return 0.0
    order = np.argsort(recalls)
    r = np.asarray(recalls, dtype=float)[order]
    p = np.asarray(precisions, dtype=float)[order]
    mrec = np.concatenate(([0.0], r, [1.0]))
    mpre = np.concatenate(([0.0], p, [0.0]))
    for i in range(mpre.size - 1, 0, -1):
        mpre[i - 1] = max(mpre[i - 1], mpre[i])
    idx = np.where(mrec[1:] != mrec[:-1])[0]
    ap = float(np.sum((mrec[idx + 1] - mrec[idx]) * mpre[idx + 1]))
    return round(ap, 4)


def evaluate_across_subgroups(
    y_true: Sequence[int],
    y_pred: Sequence[int],
    metadata_list: Sequence[dict[str, str]],
    num_classes: int,
) -> dict[str, dict[str, dict]]:
    """
    Evaluates model fairness separately across:
    fitzpatrick_tone, age_group, hair_type, lighting_condition.
    """
    dimensions = ("fitzpatrick_tone", "age_group", "hair_type", "lighting_condition")
    results: dict[str, dict[str, dict]] = {}
    for dim in dimensions:
        buckets: dict[str, tuple[list[int], list[int]]] = defaultdict(lambda: ([], []))
        for t, p, meta in zip(y_true, y_pred, metadata_list):
            key = meta.get(dim, "unspecified")
            buckets[key][0].append(t)
            buckets[key][1].append(p)
        results[dim] = {
            bucket_name: {
                "sample_count": len(vals[0]),
                **compute_classification_metrics(vals[0], vals[1], num_classes),
            }
            for bucket_name, vals in buckets.items()
        }
    return results
