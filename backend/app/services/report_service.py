from __future__ import annotations

from app.schemas.api import RecommendationRequest, RoutinePlan
from app.services.recommendation_service import build_recommendations


def generate_domain_routine(
    *,
    domain: str,
    skin_type: str | None = None,
    hair_type: str | None = None,
    primary_goal: str | None = None,
    detected_concerns: list[str] | None = None,
) -> RoutinePlan:
    return build_recommendations(
        RecommendationRequest(
            domain="hair" if domain == "hair" else "skin",
            skin_type=skin_type,
            hair_type=hair_type,
            primary_goal=primary_goal,
            detected_concerns=detected_concerns or [],
        )
    )
