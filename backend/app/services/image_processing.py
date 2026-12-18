"""Compatibility facade re-exporting preprocessing & validation services."""
from __future__ import annotations

from app.services.preprocessing_service import PreprocessedImage
from app.services.validation_service import (
    BLUR_REJECT_THRESHOLD,
    BLUR_SHARP_THRESHOLD,
    BRISQUE_REJECT_THRESHOLD,
    BRIGHT_MEAN_THRESHOLD,
    CLIPPED_RATIO_THRESHOLD,
    DARK_MEAN_THRESHOLD,
    MIN_HEIGHT,
    MIN_WIDTH,
    compute_brisque_assessment,
    validate_and_preprocess_image,
)

__all__ = [
    "BLUR_REJECT_THRESHOLD",
    "BLUR_SHARP_THRESHOLD",
    "BRISQUE_REJECT_THRESHOLD",
    "BRIGHT_MEAN_THRESHOLD",
    "CLIPPED_RATIO_THRESHOLD",
    "DARK_MEAN_THRESHOLD",
    "MIN_HEIGHT",
    "MIN_WIDTH",
    "PreprocessedImage",
    "compute_brisque_assessment",
    "validate_and_preprocess_image",
]
