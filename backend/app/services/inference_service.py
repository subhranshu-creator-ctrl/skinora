from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np

from app.registry.model_registry import get_model_entry

try:
    import onnxruntime as ort  # type: ignore
except Exception:
    ort = None  # type: ignore


class InferenceService:
    """
    Centralized ONNX Runtime / PyTorch inference executor.
    Strictly checks the ModelRegistry BEFORE executing any neural model:
    - Never loads random/untrained ImageNet checkpoints as skin or hair classifiers.
    - Returns structured `awaiting_trained_weights` metadata unless a validated checkpoint exists.
    """

    def __init__(self) -> None:
        self._onnx_sessions: dict[str, Any] = {}

    def runtime_summary(self) -> dict[str, Any]:
        torch_available = False
        torch_version = None
        try:
            import torch

            torch_available = True
            torch_version = torch.__version__
        except Exception:
            pass

        mediapipe_available = False
        try:
            import mediapipe as mp  # type: ignore

            mediapipe_available = True
            _ = mp.__name__
        except Exception:
            pass

        return {
            "onnxruntime_available": ort is not None,
            "onnxruntime_version": getattr(ort, "__version__", None) if ort else None,
            "pytorch_available": torch_available,
            "pytorch_version": torch_version,
            "mediapipe_available": mediapipe_available,
        }

    def run_onnx_if_ready(
        self, model_name: str, input_tensor: np.ndarray
    ) -> tuple[bool, np.ndarray | None, str]:
        entry = get_model_entry(model_name)
        if entry is None:
            return False, None, f"Model '{model_name}' is not registered."

        if entry.training_status != "production_ready":
            return (
                False,
                None,
                f"Model '{model_name}' ({entry.architecture}) status is '{entry.training_status}'; trained and validated domain weights are required before inference.",
            )

        weights_file = Path(entry.weights_path)
        if not weights_file.exists() or weights_file.suffix != ".onnx" or ort is None:
            return False, None, f"ONNX runtime or checkpoint unavailable for '{model_name}'."

        session = self._onnx_sessions.get(model_name)
        if session is None:
            session = ort.InferenceSession(
                str(weights_file), providers=["CPUExecutionProvider"]
            )
            self._onnx_sessions[model_name] = session

        input_name = session.get_inputs()[0].name
        outputs = session.run(None, {input_name: input_tensor.astype(np.float32)})
        return True, outputs[0], "validated_onnx_inference"


inference_service = InferenceService()
