from __future__ import annotations

import os
from typing import Any

import httpx

from app.schemas.api import RecommendationRequest, RoutinePlan


COSMETIC_DISCLAIMER = (
    "Rule-based personal-care guidance derived strictly from validated capture metrics "
    "and your profile. Not a medical diagnosis. Consult a qualified dermatologist for "
    "persistent, painful, or worsening skin or scalp symptoms."
)

# Deterministic SKINBEAUTY formulation-category catalogue (matches ProductsSection upcoming lineup)
SKINBEAUTY_PRODUCT_CATALOGUE: list[dict[str, Any]] = [
    {
        "id": "sb-skin-cleanser-amino",
        "name": "Amino Balance Gentle Gel Cleanser",
        "domain": "skin",
        "category": "Cleanser",
        "key_ingredients": ["Amino Surfactants", "Panthenol", "Glycerin"],
        "targets": ["balanced", "oily", "combination", "sensitive", "dry", "redness"],
        "catalog_status": "upcoming_store_release",
    },
    {
        "id": "sb-skin-serum-calm",
        "name": "Barrier Calm Niacinamide & Centella Serum",
        "domain": "skin",
        "category": "Serum",
        "key_ingredients": ["Niacinamide", "Centella Asiatica", "Panthenol"],
        "targets": ["redness", "erythema", "oily", "combination", "sensitive", "delta_e"],
        "catalog_status": "upcoming_store_release",
    },
    {
        "id": "sb-skin-cream-ceramide",
        "name": "Ceramide Lipid Recovery Emulsion",
        "domain": "skin",
        "category": "Moisturizer",
        "key_ingredients": ["Ceramides NP/AP/EOP", "Squalane", "Hyaluronic Acid"],
        "targets": ["dry", "sensitive", "texture", "balanced"],
        "catalog_status": "upcoming_store_release",
    },
    {
        "id": "sb-skin-spf-mineral",
        "name": "Broad-Spectrum Invisible Mineral Veil SPF 50",
        "domain": "skin",
        "category": "Sun Protection",
        "key_ingredients": ["Zinc Oxide", "Vitamin E", "Bisabolol"],
        "targets": ["balanced", "oily", "dry", "combination", "sensitive", "delta_e", "redness"],
        "catalog_status": "upcoming_store_release",
    },
    {
        "id": "sb-hair-cleanser-scalp",
        "name": "Sulfate-Free Botanical Scalp Clarity Shampoo",
        "domain": "hair",
        "category": "Scalp Cleanser",
        "key_ingredients": ["Piroctone Olamine", "Salicylic Acid", "Niacinamide"],
        "targets": ["oily", "flak", "scalp", "balanced"],
        "catalog_status": "upcoming_store_release",
    },
    {
        "id": "sb-hair-tonic-follicular",
        "name": "Rosemary & Copper Peptide Follicular Tonic",
        "domain": "hair",
        "category": "Scalp Serum",
        "key_ingredients": ["Rosemary Extract", "Tripeptide-1", "Caffeine"],
        "targets": ["thinning", "density", "balanced", "dry"],
        "catalog_status": "upcoming_store_release",
    },
    {
        "id": "sb-hair-conditioner-silk",
        "name": "Amino-Lipid Mid-Length Smoothing Conditioner",
        "domain": "hair",
        "category": "Conditioner",
        "key_ingredients": ["Hydrolyzed Silk Amino Acids", "Camellia Seed Oil", "Panthenol"],
        "targets": ["curl", "textur", "damage", "frizz", "dry"],
        "catalog_status": "upcoming_store_release",
    },
]


def _match_ingredients_and_products(
    *,
    domain: str,
    profile_text: str,
    concerns_lower: str,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    combined = f"{profile_text} {concerns_lower}".lower()
    ingredients: list[dict[str, Any]] = []

    if domain == "hair":
        if "dry" in combined or "flak" in combined:
            ingredients.append(
                {
                    "ingredient": "Piroctone Olamine + Panthenol",
                    "reason": "Supports scalp comfort while cleansing gently without stripping moisture.",
                }
            )
        if "oily" in combined:
            ingredients.append(
                {
                    "ingredient": "Salicylic Acid (low-dose rinse)",
                    "reason": "Helps lift excess root sebum on wash days.",
                }
            )
        if "curl" in combined or "textur" in combined or "damage" in combined or "frizz" in combined:
            ingredients.append(
                {
                    "ingredient": "Camellia Seed Oil + Hydrolyzed Amino Acids",
                    "reason": "Reduces mechanical friction and supports strand smoothness along mid-lengths.",
                }
            )
        if not ingredients:
            ingredients.append(
                {
                    "ingredient": "Rosemary Botanical Extract + Mild Amino Surfactants",
                    "reason": "Balanced baseline scalp and strand maintenance.",
                }
            )
    else:
        if "redness" in combined or "erythema" in combined or "sensitive" in combined:
            ingredients.append(
                {
                    "ingredient": "Centella Asiatica + Panthenol",
                    "reason": "Matched to visible redness/sensitivity signals for calm barrier comfort.",
                }
            )
        if "oily" in combined or "combination" in combined:
            ingredients.append(
                {
                    "ingredient": "Niacinamide (2-5%)",
                    "reason": "Balances surface sebum and supports even tone clarity.",
                }
            )
        if "dry" in combined or "texture" in combined or "rough" in combined:
            ingredients.append(
                {
                    "ingredient": "Ceramides + Glycerin / Hyaluronic Acid",
                    "reason": "Replenishes stratum corneum hydration and softens surface roughness.",
                }
            )
        if "delta-e" in combined or "variation" in combined or not ingredients:
            ingredients.append(
                {
                    "ingredient": "Broad-Spectrum Mineral UV Filters (SPF 30+)",
                    "reason": "Daily photoprotection to prevent tone contrast shifts.",
                }
            )

    matched_products: list[dict[str, Any]] = []
    for item in SKINBEAUTY_PRODUCT_CATALOGUE:
        if item["domain"] != domain:
            continue
        score = sum(1 for tag in item["targets"] if tag in combined)
        if score > 0 or len(matched_products) < 2:
            matched_products.append(
                {
                    "id": item["id"],
                    "name": item["name"],
                    "category": item["category"],
                    "key_ingredients": item["key_ingredients"],
                    "match_score": max(1, score),
                    "catalog_status": item["catalog_status"],
                }
            )
    matched_products.sort(key=lambda p: p["match_score"], reverse=True)
    return ingredients, matched_products[:3]


def explain_validated_results_with_llm(
    *,
    domain: str,
    routine: RoutinePlan,
    detected_concerns: list[str],
    telemetry_summary: str,
) -> str | None:
    """
    Optional server-side LLM explainer that strictly summarizes ONLY validated CV outputs
    and matched rule-based products/ingredients when GEMINI_API_KEY is available.
    Never invents unmeasured clinical diagnoses.
    """
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None

    prompt = (
        "Summarize ONLY the validated cosmetic skin/hair telemetry and rule-based care plan below "
        "in 2 concise, calm sentences. Do NOT invent diagnoses, probabilities, or concerns not listed.\n"
        f"Domain: {domain}\n"
        f"Validated telemetry: {telemetry_summary}\n"
        f"Validated observations: {', '.join(detected_concerns) or 'Baseline balanced check-in'}\n"
        f"Matched ingredients: {[i['ingredient'] for i in routine.matched_ingredients]}\n"
    )
    try:
        res = httpx.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={api_key}",
            json={
                "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": 0.2, "maxOutputTokens": 180},
            },
            timeout=8.0,
        )
        if res.status_code != 200:
            return None
        data = res.json()
        text = data.get("candidates", [{}])[0].get("content", {}).get("parts", [{}])[0].get("text")
        return text.strip() if isinstance(text, str) and text.strip() else None
    except Exception:
        return None


def build_recommendations(req: RecommendationRequest) -> RoutinePlan:
    """
    Phase 9 Python rule-driven recommendation engine.
    Matches ingredients & SKINBEAUTY product catalogue items strictly from validated inputs.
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

        matched_ingredients, matched_products = _match_ingredients_and_products(
            domain="hair",
            profile_text=hair_lower,
            concerns_lower=concerns_lower,
        )

        return RoutinePlan(
            morning_routine=morning,
            evening_routine=evening,
            weekly_routine=weekly,
            type_specific=type_specific,
            concern_specific=concern_specific,
            matched_ingredients=matched_ingredients,
            matched_products=matched_products,
            disclaimer=COSMETIC_DISCLAIMER,
        )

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
    if "delta-e" in concerns_lower or "tone variation" in concerns_lower:
        concern_specific.append("Visible inter-zone tone contrast: emphasize consistent broad-spectrum SPF 30+ and barrier-calm niacinamide.")
    if not concern_specific:
        concern_specific.append("Trained blemish and pigmentation neural modules will unlock lesion-specific guidance once domain weights are trained.")

    matched_ingredients, matched_products = _match_ingredients_and_products(
        domain="skin",
        profile_text=skin_lower,
        concerns_lower=concerns_lower,
    )

    return RoutinePlan(
        morning_routine=morning,
        evening_routine=evening,
        weekly_routine=weekly,
        type_specific=type_specific,
        concern_specific=concern_specific,
        matched_ingredients=matched_ingredients,
        matched_products=matched_products,
        disclaimer=COSMETIC_DISCLAIMER,
    )
