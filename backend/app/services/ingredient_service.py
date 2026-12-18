from __future__ import annotations

from app.schemas.api import IngredientGuidanceItem, SkinConcernDetail, SkinProfileContext

_INGREDIENTS_CATALOG: list[dict] = [
    {
        "ingredient_id": "niacinamide",
        "name": "Niacinamide (Vitamin B3)",
        "sensitivity_keys": ("niacinamide", "vitamin b3"),
        "purpose": "Balances surface sebum, reinforces lipid barrier synthesis, and supports uneven tone.",
        "potential_benefits": "Helps minimize visible pore prominence, soften mild surface redness, and promote smoother tone.",
        "suitable_goals": ["Pore balance", "Uneven tone", "Redness support", "Oil control"],
        "how_to_introduce": "Start with a 2-5% concentration once daily in the morning or evening for 2 weeks before considering stronger formulas.",
        "potential_irritation": "High concentrations (10%+) can occasionally cause temporary warmth or tingling on reactive skin.",
        "compatibility_notes": "Pairs smoothly with Hyaluronic Acid, Ceramides, Panthenol, Salicylic Acid, and Azelaic Acid.",
        "concern_triggers": ("pore", "redness", "blemish", "pigment", "tone"),
    },
    {
        "ingredient_id": "hyaluronic_acid",
        "name": "Hyaluronic Acid",
        "sensitivity_keys": ("hyaluronic",),
        "purpose": "Attracts and binds water in the uppermost skin layers as a lightweight humectant.",
        "potential_benefits": "Temporarily plumps fine surface dehydration lines and eases tightness without heavy oils.",
        "suitable_goals": ["Hydration", "Plumping", "Dryness relief", "All skin types"],
        "how_to_introduce": "Apply 2-3 drops onto slightly damp skin right after cleansing, then seal immediately with moisturizer.",
        "potential_irritation": "Very low irritation risk; applying onto completely dry air without moisturizer can pull surface moisture.",
        "compatibility_notes": "Universal compatibility; layers safely alongside every cleanser, sunscreen, and treatment.",
        "concern_triggers": ("dry", "texture", "eye", "redness"),
    },
    {
        "ingredient_id": "salicylic_acid",
        "name": "Salicylic Acid (BHA)",
        "sensitivity_keys": ("salicylic", "bha", "aha/bha", "ahas / bhas", "exfoliant"),
        "purpose": "Oil-soluble beta-hydroxy exfoliant that clears sebum and buildup inside pores.",
        "potential_benefits": "Reduces visible T-zone congestion, blackheads, and blemish-like clogged pore appearance.",
        "suitable_goals": ["Blemish-prone skin", "Oily T-zone", "Pore congestion"],
        "how_to_introduce": "Introduce at 0.5-2% just 1-2 evenings per week; never layer on the same night as Retinoids.",
        "potential_irritation": "Overuse can cause peeling, barrier stinging, or rebound dryness.",
        "compatibility_notes": "Avoid combining in the same evening with Retinoids or strong Vitamin C; follow with Panthenol or Ceramides.",
        "concern_triggers": ("blemish", "pore"),
    },
    {
        "ingredient_id": "azelaic_acid",
        "name": "Azelaic Acid",
        "sensitivity_keys": ("azelaic",),
        "purpose": "Gentle multi-tasking dicarboxylic acid that calms visible redness and refines uneven pigmentation.",
        "potential_benefits": "Helps brighten post-blemish marks and ease visible redness while remaining gentle on sensitive skin.",
        "suitable_goals": ["Redness appearance", "Post-blemish marks", "Uneven tone"],
        "how_to_introduce": "Apply a pea-sized amount 2-3 evenings a week on dry skin after moisturizing (buffering) before building up.",
        "potential_irritation": "Mild temporary itching or prickling during the first week of use, especially on damp skin.",
        "compatibility_notes": "Combines well with Niacinamide and Ceramides; separate from Retinoids when starting out.",
        "concern_triggers": ("redness", "pigment", "spot", "blemish"),
    },
    {
        "ingredient_id": "vitamin_c",
        "name": "Vitamin C (L-Ascorbic / Derivatives)",
        "sensitivity_keys": ("vitamin c", "ascorbic"),
        "purpose": "Antioxidant brightener that helps defend surface skin against daytime environmental stress.",
        "potential_benefits": "Supports brighter overall clarity and complements broad-spectrum sunscreen against dullness and dark spots.",
        "suitable_goals": ["Brightness", "Dark spot appearance", "Surface clarity"],
        "how_to_introduce": "Begin every other morning with a gentle derivative (or 10% stabilized formula) prior to moisturizer and SPF.",
        "potential_irritation": "Low-pH L-ascorbic acid can sting compromised or highly sensitive barriers.",
        "compatibility_notes": "Best kept in the Morning Routine under SPF; separate from evening Salicylic Acid or Retinoids.",
        "concern_triggers": ("pigment", "spot", "tone", "eye"),
    },
    {
        "ingredient_id": "retinoids",
        "name": "Retinoids (Retinol / Retinal)",
        "sensitivity_keys": ("retinoid", "retinol", "retinal", "tretinoin"),
        "purpose": "Vitamin A derivatives that support gradual surface cell turnover and refined skin texture.",
        "potential_benefits": "Improves visual smoothness, fine line appearance, and persistent pore unevenness over months.",
        "suitable_goals": ["Texture smoothing", "Fine lines", "Mature / resilient skin renewal"],
        "how_to_introduce": "Start 1-2 evenings weekly using a low strength (0.1-0.3%) sandwiched between moisturizer layers; use only at night.",
        "potential_irritation": "Can cause flaking, peeling, sun sensitivity, and temporary redness if rushed. Avoid during pregnancy.",
        "compatibility_notes": "Never stack on the same night with Salicylic Acid/AHAs; always pair with daily morning SPF 30+.",
        "concern_triggers": ("texture", "blemish", "pore"),
    },
    {
        "ingredient_id": "ceramides",
        "name": "Ceramides",
        "sensitivity_keys": ("ceramide",),
        "purpose": "Skin-identical lipids that rebuild and seal the protective outer moisture barrier.",
        "potential_benefits": "Reduces moisture loss, softens rough dry patches, and improves tolerance of active skincare steps.",
        "suitable_goals": ["Barrier repair", "Dryness relief", "Sensitive / reactive skin"],
        "how_to_introduce": "Use freely morning and night inside your daily moisturizer — no ramp-up period required.",
        "potential_irritation": "Virtually non-irritating and well tolerated even on sensitized barriers.",
        "compatibility_notes": "Pairs safely with every ingredient, especially helping buffer Retinoids or exfoliating acids.",
        "concern_triggers": ("dry", "redness", "texture"),
    },
    {
        "ingredient_id": "panthenol",
        "name": "Panthenol (Pro-Vitamin B5)",
        "sensitivity_keys": ("panthenol", "b5"),
        "purpose": "Soothing humectant and barrier conditioner that calms transient surface discomfort.",
        "potential_benefits": "Leaves stressed or flaky areas feeling supple, calm, and less tight after cleansing.",
        "suitable_goals": ["Soothing redness", "Barrier comfort", "Post-active recovery"],
        "how_to_introduce": "Incorporate daily in soothing toners, serums, or moisturizers both AM and PM.",
        "potential_irritation": "Minimal risk; suited to beginner and reactive routines.",
        "compatibility_notes": "Compatible with all routines and helps offset irritation when introducing actives.",
        "concern_triggers": ("redness", "dry", "sensitive", "texture"),
    },
]


def build_ingredient_intelligence(
    *,
    concerns: list[SkinConcernDetail],
    profile: SkinProfileContext | None,
) -> list[IngredientGuidanceItem]:
    sens_text = " ".join(
        [*(profile.ingredient_sensitivities if profile else []), profile.product_reactions or "" if profile else ""]
    ).lower()
    sensitivity_level = (profile.sensitivity or "low").lower() if profile else "low"
    concern_text = " ".join(c.concern_name.lower() for c in concerns)
    goal_text = " ".join([profile.primary_goal or "", *(profile.secondary_goals or [])] if profile else []).lower()
    combined = f"{concern_text} {goal_text}"

    items: list[IngredientGuidanceItem] = []
    for entry in _INGREDIENTS_CATALOG:
        avoid = any(k in sens_text for k in entry["sensitivity_keys"])
        matched = any(t in combined for t in entry["concern_triggers"])

        if avoid:
            relevance = (
                f"Flagged against your reported sensitivity profile ({', '.join(profile.ingredient_sensitivities) if profile and profile.ingredient_sensitivities else 'sensitivities'}). "
                "Skip or consult a dermatologist before testing."
            )
        elif entry["ingredient_id"] in {"retinoids", "salicylic_acid"} and "high" in sensitivity_level:
            relevance = "Optional late-stage consideration only; due to high reported sensitivity, prioritize gentle barrier ingredients first."
        elif matched:
            relevance = "Aligned with your visible observations and profile goals; introduce one product at a time."
        else:
            relevance = "Educational reference for balanced general maintenance; not required immediately."

        items.append(
            IngredientGuidanceItem(
                ingredient_id=entry["ingredient_id"],
                name=entry["name"],
                purpose=entry["purpose"],
                potential_benefits=entry["potential_benefits"],
                suitable_goals=entry["suitable_goals"],
                how_to_introduce=entry["how_to_introduce"],
                potential_irritation=entry["potential_irritation"],
                compatibility_notes=entry["compatibility_notes"],
                personalized_relevance=relevance,
                avoid_due_to_sensitivity=avoid,
            )
        )

    # Sort non-flagged, relevant ingredients first
    items.sort(key=lambda i: (i.avoid_due_to_sensitivity, "not required" in i.personalized_relevance.lower()))
    return items
