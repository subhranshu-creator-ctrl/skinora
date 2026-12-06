from __future__ import annotations

from app.schemas.api import RecommendationRequest, RoutinePlan


COSMETIC_DISCLAIMER = (
    "Rule-based personal-care guidance derived strictly from validated capture metrics "
    "and your profile. Not a medical diagnosis. Consult a qualified dermatologist for "
    "persistent, painful, or worsening skin or scalp symptoms."
)


def build_recommendations(req: RecommendationRequest) -> RoutinePlan:
    """
    Phase 9 Python rule-driven recommendation engine.
    Uses only validated domain inputs and questionnaire context (never LLM hallucination).
    """
    concerns_lower = " ".join(c.lower() for c in req.detected_concerns)

    if req.domain == "hair":
        hair_type = (req.hair_type or "Balanced").strip()
        hair_lower = hair_type.lower()

        morning = [
            "Detangle gently from mid-lengths to ends using a wide-tooth comb.",
            "Apply a lightweight protective leave-in mist before heat or sun exposure.",
        ]
        evening = [
            "Keep scalp clean without harsh daily stripping; avoid sleeping with tightly pulled hair.",
            "Massage scalp lightly with fingertips for 2-3 minutes to encourage surface comfort.",
        ]
        weekly = [
            "Cleanse scalp thoroughly with a gentle sulfate-free shampoo matched to your wash rhythm.",
            "Condition mid-lengths to ends for 3-5 minutes and rinse with lukewarm water.",
        ]

        type_specific: list[str] = []
        if "dry" in hair_lower or "flak" in hair_lower:
            type_specific.append("Dry/flaky profile: prioritize soothing scalp hydration and avoid scalding hot water.")
        elif "oily" in hair_lower:
            type_specific.append("Oily scalp profile: cleanse crown thoroughly on wash days and keep heavy oils off the roots.")
        elif "curl" in hair_lower or "textur" in hair_lower:
            type_specific.append("Textured/curly profile: layer moisture on damp strands to minimize mechanical breakage.")
        else:
            type_specific.append("Maintain a consistent gentle wash cadence and avoid tight tension styling along the hairline.")

        concern_specific: list[str] = []
        if "uneven lighting" in concerns_lower or "blurry" in concerns_lower:
            concern_specific.append("Capture standardized close-up daylight photos to monitor progress over time.")
        if "damage" in concerns_lower or "frizz" in concerns_lower:
            concern_specific.append("Reduce direct high-heat styling and apply smoothing conditioner on mid-lengths.")
        if not concern_specific:
            concern_specific.append("Complete trained hair-model evaluation or add a close-up scalp check-in for targeted insights.")

        return RoutinePlan(
            morning_routine=morning,
            evening_routine=evening,
            weekly_routine=weekly,
            type_specific=type_specific,
            concern_specific=concern_specific,
            disclaimer=COSMETIC_DISCLAIMER,
        )

    # Skin domain rule engine
    skin_type = (req.skin_type or "Balanced").strip()
    skin_lower = skin_type.lower()

    morning = [
        "Cleanse gently with lukewarm water or a pH-balanced mild cleanser.",
        "Apply hydrating humectant serum onto slightly damp skin.",
        "Finish with broad-spectrum SPF 30+ daily UV protection.",
    ]
    evening = [
        "Remove daily sunscreen and surface buildup gently without abrasive scrubbing.",
        "Apply a barrier-supporting moisturizer tailored to your skin type.",
    ]
    weekly = [
        "Track consistent front-lit check-ins in even natural daylight once weekly.",
    ]

    type_specific: list[str] = []
    if "oily" in skin_lower:
        type_specific.append("Oily skin focus: favor lightweight, non-comedogenic gel-cream hydration.")
    elif "dry" in skin_lower:
        type_specific.append("Dry skin focus: layer ceramide and glycerin-rich barrier hydration morning and night.")
    elif "sensitive" in skin_lower:
        type_specific.append("Sensitive skin focus: keep routine fragrance-free and introduce one product at a time.")
    elif "combination" in skin_lower:
        type_specific.append("Combination focus: keep lightweight hydration on the T-zone and richer barrier care on cheeks.")
    else:
        type_specific.append("Balanced focus: maintain gentle cleansing, daily hydration, and UV protection.")

    concern_specific: list[str] = []
    if "redness" in concerns_lower or "erythema" in concerns_lower:
        concern_specific.append("Elevated visible redness signal: prioritize calm, soothing care (panthenol, centella, niacinamide) and daily SPF.")
    if "rough" in concerns_lower or "texture" in concerns_lower:
        concern_specific.append("Elevated surface texture variance: avoid harsh physical scrubs; maintain steady hydration.")
    if not concern_specific:
        concern_specific.append("Trained blemish and pigmentation neural modules will unlock lesion-specific guidance once domain weights are trained.")

    return RoutinePlan(
        morning_routine=morning,
        evening_routine=evening,
        weekly_routine=weekly,
        type_specific=type_specific,
        concern_specific=concern_specific,
        disclaimer=COSMETIC_DISCLAIMER,
    )
