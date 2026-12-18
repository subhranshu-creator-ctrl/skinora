from __future__ import annotations

from typing import Any

from app.schemas.api import ModuleAnalysisOutput


UNCERTAIN_CONFIDENCE_THRESHOLD = 0.60


def apply_confidence_gate(module: ModuleAnalysisOutput) -> ModuleAnalysisOutput:
    """
    Ensures neural predictions below the safety confidence threshold or lacking trained weights
    explicitly report insufficient evidence rather than overconfident claims.
    """
    if module.executed_mode == "trained_model" and module.confidence is not None:
        if module.confidence < UNCERTAIN_CONFIDENCE_THRESHOLD:
            return ModuleAnalysisOutput(
                module_id=module.module_id,
                task=module.task,
                architecture=module.architecture,
                model_status=module.model_status,
                executed_mode="awaiting_trained_weights",
                measurable_signals={
                    **module.measurable_signals,
                    "insufficient_evidence": True,
                    "raw_confidence": round(float(module.confidence), 4),
                },
                prediction=None,
                confidence=round(float(module.confidence), 4),
                note=(
                    f"Insufficient visual evidence (confidence {module.confidence:.2f} < "
                    f"{UNCERTAIN_CONFIDENCE_THRESHOLD:.2f}); please capture a clearer image in even daylight."
                ),
            )
    return module


def summarize_module_postprocessing(modules: list[ModuleAnalysisOutput]) -> dict[str, Any]:
    gated = [apply_confidence_gate(m) for m in modules]
    ready_count = sum(1 for m in gated if m.executed_mode == "trained_model")
    cv_count = sum(1 for m in gated if m.executed_mode == "cv_telemetry_only")
    pending_count = sum(1 for m in gated if m.executed_mode == "awaiting_trained_weights")
    return {
        "modules": gated,
        "trained_neural_modules_executed": ready_count,
        "cv_telemetry_modules_executed": cv_count,
        "awaiting_training_modules": pending_count,
    }
