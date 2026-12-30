from __future__ import annotations

import os
from typing import Any

import httpx

from app.schemas.api import (
    RecommendationRequest,
    RoutinePlan,
    RoutineStepDetail,
    SkinConcernDetail,
    SkinProfileContext,
    ThirtyDayPhase,
)

COSMETIC_DISCLAIMER = (
    "Rule-based personal-care guidance derived strictly from validated capture metrics "
    "and your profile. Not a medical diagnosis. Consult a qualified dermatologist for "
    "persistent, painful, or worsening skin or scalp symptoms."
)

# Deterministic GlowAi4U formulation-category catalogue (matches ProductsSection upcoming lineup)
GLOWAI4U_PRODUCT_CATALOGUE: list[dict[str, Any]] = [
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

# Backward-compatible module alias preserved for existing callers/tests.
SKINBEAUTY_PRODUCT_CATALOGUE = GLOWAI4U_PRODUCT_CATALOGUE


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
    for item in GLOWAI4U_PRODUCT_CATALOGUE:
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


def _has_sensitivity(profile: SkinProfileContext | None, *keywords: str) -> bool:
    if not profile:
        return False
    haystack = " ".join(
        [*profile.ingredient_sensitivities, profile.product_reactions or ""]
    ).lower()
    return any(k in haystack for k in keywords)


def build_skin_routines_and_30_day_plan(
    *,
    skin_type: str | None,
    concerns: list[SkinConcernDetail],
    profile: SkinProfileContext | None,
) -> tuple[RoutinePlan, list[ThirtyDayPhase]]:
    """
    Beginner-friendly AM/PM structured routines + active conflict avoidance + 30-day progressive plan.
    Never stacks multiple strong actives simultaneously; respects reported ingredient sensitivities.
    """
    skin_lower = (skin_type or "Balanced").strip().lower()
    sensitivity_high = bool(profile and "high" in (profile.sensitivity or "").lower()) or "sensitive" in skin_lower
    concern_text = " ".join(c.concern_name.lower() for c in concerns)

    avoid_vit_c = _has_sensitivity(profile, "vitamin c", "ascorbic")
    avoid_niacinamide = _has_sensitivity(profile, "niacinamide", "b3")
    avoid_salicylic = _has_sensitivity(profile, "salicylic", "bha", "aha", "exfoliant")
    avoid_azelaic = _has_sensitivity(profile, "azelaic")
    avoid_retinoid = _has_sensitivity(profile, "retinoid", "retinol", "retinal")

    top_concern_obs = (
        f"{concerns[0].concern_name} ({concerns[0].location})"
        if concerns
        else "Baseline visible skin balance"
    )
    # MORNING ROUTINE (Cleanse -> Optional Serum -> Moisturize -> Sunscreen)
    am_steps: list[RoutineStepDetail] = [
        RoutineStepDetail(
            step_number=1,
            step_name="Gentle Cleansing",
            category="Cleanse",
            identified_observation=f"Baseline surface oil & overnight residue ({skin_type or 'Balanced'} profile)",
            what_it_does="Removes overnight surface oil without stripping your natural barrier lipids.",
            why_recommended="Balanced cleansing prevents reactive dryness in dry zones and excess bounce-back shine.",
            product_characteristics="pH-balanced (5.0-5.5), sulfate-free, fragrance-free gel or milky cleanser",
            how_to_use="Massage a gentle cleanser with lukewarm water for 20-30 seconds, then rinse and pat dry.",
            frequency_of_use="Once every morning",
            precautions="Avoid hot water and harsh physical scrubs or alcohol-heavy washes.",
        )
    ]

    # Pick ONE safe AM serum/treatment aligned to top priority without irritating reactive skin
    if not sensitivity_high and not avoid_vit_c and ("pigment" in concern_text or "spot" in concern_text):
        am_treatment = RoutineStepDetail(
            step_number=2,
            step_name="Gentle Antioxidant Serum (Vitamin C Derivative or Niacinamide)",
            category="Treatment / Serum",
            identified_observation=top_concern_obs,
            what_it_does="Supports daytime radiance and helps soften dullness & uneven tone appearance.",
            why_recommended="Targeted tone support paired with UV protection addresses visible tone irregularity safely.",
            product_characteristics="Stabilized Vitamin C derivative (SAP/MAP/Ethyl Ascorbic) or 4-5% Niacinamide in airless packaging",
            how_to_use="Apply 2-3 drops onto clean, dry skin before moisturizer.",
            frequency_of_use="Every other morning initially, building to daily AM if comfortable",
            precautions="Do not layer on top of exfoliating acids in the morning; pause if stinging occurs.",
        )
    elif not avoid_niacinamide and ("pore" in concern_text or "oily" in skin_lower or "redness" in concern_text):
        am_treatment = RoutineStepDetail(
            step_number=2,
            step_name="Soothing Hydration & Balance Serum (Niacinamide 2-5% + Panthenol)",
            category="Treatment / Serum",
            identified_observation=top_concern_obs,
            what_it_does="Helps calm visible redness, lightly balance T-zone oil, and hold surface moisture.",
            why_recommended="Single-step gentle support suited to sensitive, combination, and redness-prone profiles.",
            product_characteristics="2-5% Niacinamide + Panthenol water-based serum without fragrance or drying alcohol",
            how_to_use="Pat 2-3 drops gently across slightly damp skin before applying moisturizer.",
            frequency_of_use="Once daily each morning",
            precautions="Stick to low/moderate percentages (<=5%) if reactive; skip any fragranced formulas.",
        )
    else:
        am_treatment = RoutineStepDetail(
            step_number=2,
            step_name="Hydrating Humectant Serum (Hyaluronic Acid + Panthenol)",
            category="Treatment / Serum",
            identified_observation=top_concern_obs,
            what_it_does="Binds surface water cleanly to soften tight, dehydrated, or fine textural cues.",
            why_recommended="Beginner-safe hydration boost without active irritation risk.",
            product_characteristics="Multi-weight Hyaluronic Acid + Glycerin/Panthenol oil-free humectant serum",
            how_to_use="Press lightly onto damp skin immediately after cleansing.",
            frequency_of_use="Daily each morning",
            precautions="Always lock in immediately with moisturizer so moisture does not evaporate.",
        )
    am_steps.append(am_treatment)

    moist_desc = (
        "Lightweight gel-cream with humectants"
        if "oily" in skin_lower
        else "Ceramide-rich barrier moisturizer"
    )
    am_steps.append(
        RoutineStepDetail(
            step_number=3,
            step_name=f"Daily Moisturizer ({moist_desc})",
            category="Moisturizer",
            identified_observation=f"Barrier hydration support aligned with {skin_type or 'Balanced'} skin and {top_concern_obs}",
            what_it_does="Seals hydration inside the stratum corneum and protects barrier flexibility.",
            why_recommended=f"Matched to your {skin_type or 'Balanced'} profile so skin stays comfortable without heaviness.",
            product_characteristics=f"Non-comedogenic {moist_desc.lower()} with ceramides and glycerin",
            how_to_use="Smooth an almond-sized layer evenly over face, jawline, and neck.",
            frequency_of_use="Every morning before sunscreen",
            precautions="Use lighter amounts along the nose if prone to midday T-zone shine.",
        )
    )
    am_steps.append(
        RoutineStepDetail(
            step_number=4,
            step_name="Broad-Spectrum Sunscreen (SPF 30-50+)",
            category="Broad-Spectrum Sunscreen",
            identified_observation="Essential UV defense for tone uniformity, redness control, and overall skin preservation",
            what_it_does="Shields against UVA/UVB exposure that darkens spots, deepens redness, and dulls texture.",
            why_recommended="Essential daily step to preserve existing tone clarity and safely support any active care.",
            product_characteristics="Broad-spectrum SPF 30-50+ PA+++/++++, lightweight finish without white-cast fragrance",
            how_to_use="Apply generously across face, jawline, hairline border, and neck 15 minutes before daylight exposure.",
            frequency_of_use="Every morning; reapply every 2-3 hours during direct outdoor sun",
            precautions="Choose gentle mineral/hybrid filters if eye area or cheeks are reactive.",
        )
    )

    # EVENING ROUTINE (Cleanse -> Moisturizer + optional targeted care only when relevant)
    pm_steps: list[RoutineStepDetail] = [
        RoutineStepDetail(
            step_number=1,
            step_name="Evening Cleanse",
            category="Gentle Cleansing",
            identified_observation="Daytime sunscreen, environmental dust, and T-zone sebum accumulation",
            what_it_does="Lifts away sunscreen, dust, and accumulated sebum gently before overnight recovery.",
            why_recommended="Clean skin absorbs moisturizer evenly without waking up to clogged T-zone pores.",
            product_characteristics="Mild non-stripping amino-acid or cream cleanser (optional fragrance-free micellar first for heavy SPF)",
            how_to_use="Cleanse gently for 30-45 seconds and rinse thoroughly with lukewarm water.",
            frequency_of_use="Once every evening",
            precautions="Never double-cleanse with harsh stripping soaps; skin should feel comfortable, not tight.",
        )
    ]

    # Select AT MOST ONE gentle PM active (never stack BHA + Retinoid together!)
    if not sensitivity_high and not avoid_salicylic and ("blemish" in concern_text or "pore" in concern_text):
        pm_treatment = RoutineStepDetail(
            step_number=2,
            step_name="Single Targeted Evening Care (Salicylic Acid 0.5-2% — 2 Nights/Week Only)",
            category="Treatment",
            identified_observation=f"Targeted pore/blemish activity ({top_concern_obs})",
            what_it_does="Gently clears pore congestion along oil-prone zones like the forehead, nose, and chin.",
            why_recommended="Prioritizes blemish/pore clarity without pairing conflicting acids or retinoids on the same night.",
            product_characteristics="Low-dose leave-on 0.5-2% BHA fluid or wash-off treatment without drying alcohol",
            how_to_use="Apply a thin layer on dry skin only on targeted congestion nights; follow with moisturizer.",
            frequency_of_use="2 non-consecutive evenings per week",
            precautions="Never use alongside Retinoids or AHAs on the same evening; stop immediately if peeling develops.",
        )
    elif not avoid_azelaic and ("redness" in concern_text or "pigment" in concern_text or "spot" in concern_text):
        pm_treatment = RoutineStepDetail(
            step_number=2,
            step_name="Evening Calming & Tone Serum (Azelaic Acid 5-10% — Alternate Nights)",
            category="Treatment",
            identified_observation=f"Localized tone/redness observation ({top_concern_obs})",
            what_it_does="Supports calm redness reduction and gradual tonal smoothing overnight.",
            why_recommended="Gentle option respecting sensitive and tone-uneven goals without aggressive peeling.",
            product_characteristics="5-10% Azelaic Acid emulsion or suspension with soothing panthenol/bisabolol",
            how_to_use="Apply a pea-sized layer over moisturizer 2-3 nights per week after patch-testing.",
            frequency_of_use="2-3 alternate evenings per week",
            precautions="Avoid applying right on wet skin or close to delicate lash lines.",
        )
    elif not sensitivity_high and not avoid_retinoid and "texture" in concern_text:
        pm_treatment = RoutineStepDetail(
            step_number=2,
            step_name="Mild Renewal Serum (Low-Strength Retinol 0.1-0.2% — 1-2 Nights/Week)",
            category="Treatment",
            identified_observation=f"Surface texture irregularity ({top_concern_obs})",
            what_it_does="Supports gradual nocturnal texture refinement over 6-12 weeks.",
            why_recommended="Single beginner retinoid cadence buffered by moisturizer to protect the skin barrier.",
            product_characteristics="Encapsulated low-dose 0.1-0.2% Retinol serum paired with ceramides",
            how_to_use="Wait 15 minutes after cleansing, apply moisturizer first, then a pea-sized amount avoiding eye corners.",
            frequency_of_use="1-2 evenings per week initially",
            precautions="Do not mix with AHA/BHA exfoliants. Avoid during pregnancy. Always wear SPF 30+ the next morning.",
        )
    else:
        pm_treatment = RoutineStepDetail(
            step_number=2,
            step_name="Barrier Soothing Serum (Panthenol + Ceramide Hydration)",
            category="Treatment",
            identified_observation=f"Calm overnight recovery without unnecessary active irritation ({top_concern_obs})",
            what_it_does="Calms overnight skin stress and cushions reactive or dehydrated cheeks.",
            why_recommended="Zero-conflict soothing layer ideal for sensitive barriers or current recovery.",
            product_characteristics="Panthenol (B5) + Centella/Ceramide soothing serum, fragrance-free",
            how_to_use="Press evenly into cheeks, forehead, and jawline before moisturizer.",
            frequency_of_use="Nightly or as needed for comfort",
            precautions="Safe for nightly use; introduce any stronger future actives only one at a time.",
        )
    pm_steps.append(pm_treatment)

    pm_steps.append(
        RoutineStepDetail(
            step_number=3,
            step_name="Nourishing Night Moisturizer (Ceramides + Glycerin)",
            category="Moisturizer",
            identified_observation="Overnight barrier lipid & moisture retention support",
            what_it_does="Replenishes barrier lipids overnight when transepidermal water loss naturally peaks.",
            why_recommended="Reinforces skin resilience and supports calmer morning texture.",
            product_characteristics="Barrier cream or lotion with Ceramides, Glycerin, and Squalane",
            how_to_use="Warm a small amount between fingertips and press gently over entire face and jawline.",
            frequency_of_use="Every evening",
            precautions="Avoid fragranced essential oils if your profile notes product reactions.",
        )
    )
    pm_steps.append(
        RoutineStepDetail(
            step_number=4,
            step_name="Optional Additional Care: Under-Eye Cushion & Recovery Nights",
            category="Optional Additional Care",
            identified_observation="Delicate orbital skin preservation & scheduled active-free barrier recovery",
            what_it_does="Protects thinner under-eye tissue and gives the barrier rest nights without actives.",
            why_recommended="Alternating active nights with pure moisturizer-only rest nights prevents irritation.",
            product_characteristics="Rich peptide/ceramide barrier balm for recovery nights only",
            how_to_use="On recovery nights, stop after Step 3 moisturizer and pat an extra drop gently along the orbital bone.",
            frequency_of_use="3-4 non-treatment recovery nights per week",
            precautions="Keep strong treatments away from eyelid skin and corners of the mouth/nose.",
        )
    )

    type_specific: list[str] = []
    if "oily" in skin_lower:
        type_specific.append("Oily skin focus: favor lightweight, non-comedogenic gel-cream hydration.")
    elif "dry" in skin_lower:
        type_specific.append("Dry skin focus: layer ceramide and glycerin-rich barrier hydration morning and night.")
    elif sensitivity_high:
        type_specific.append("Sensitive skin focus: keep formulas fragrance-free and patch-test any new product for 48 hours.")
    elif "combination" in skin_lower:
        type_specific.append("Combination focus: keep lighter layers on the nose/forehead T-zone and richer barrier care on cheeks.")
    else:
        type_specific.append("Balanced focus: consistent gentle cleansing, hydration, and daily SPF form your strongest foundation.")

    concern_specific = [
        f"{c.concern_name} ({c.location}): {c.recommended_care}"
        for c in concerns[:3]
    ]
    if not concern_specific:
        concern_specific.append("Maintain gentle cleansing, hydration, and daily broad-spectrum UV protection.")

    routine = RoutinePlan(
        morning_routine=[f"{s.step_name}: {s.how_to_use}" for s in am_steps],
        evening_routine=[f"{s.step_name}: {s.how_to_use}" for s in pm_steps],
        weekly_routine=[
            "Keep 3-4 pure barrier-recovery nights per week with zero exfoliants or retinoids.",
            "Capture check-in photos every 2-4 weeks in consistent front-lit daylight for fair comparison.",
        ],
        type_specific=type_specific,
        concern_specific=concern_specific,
        morning_steps=am_steps,
        evening_steps=pm_steps,
        disclaimer=COSMETIC_DISCLAIMER,
    )

    plan_30 = [
        ThirtyDayPhase(
            week_range="Days 1-7 · Foundation",
            title="Barrier Reset & Baseline Routine",
            focus="Stabilize hydration with cleanser, moisturizer, and morning SPF 30+ only.",
            actions=[
                "Follow AM Gentle Cleansing, Moisturizer, and Broad-Spectrum Sunscreen daily.",
                "Patch-test any single treatment serum behind the jawline before full-face use.",
            ],
            watch_for="Ensure skin feels calm with zero tightness or stinging after cleansing.",
        ),
        ThirtyDayPhase(
            week_range="Days 8-14 · Gentle Introduction",
            title="Introduce One Targeted Step",
            focus="Add your chosen AM soothing/antioxidant serum or 1-2x weekly PM treatment cleanly.",
            actions=[
                "Keep active cadence conservative (never combine exfoliants and retinoids).",
                "Prioritize pure moisturizer recovery nights on non-treatment evenings.",
            ],
            watch_for="Watch cheek and mouth corners for subtle dryness; pause treatment if redness spikes.",
        ),
        ThirtyDayPhase(
            week_range="Days 15-21 · Consistency Check",
            title="Steady Rhythm & Barrier Support",
            focus="Maintain repeatable morning/evening habits rather than adding extra products.",
            actions=[
                "Keep broad-spectrum sunscreen coverage consistent along exposed forehead, cheeks, and nose.",
                "Avoid picking any focal blemishes to minimize post-blemish tonal lingering.",
            ],
            watch_for="Note daytime oil comfort vs cheek hydration stability.",
        ),
        ThirtyDayPhase(
            week_range="Days 22-30 · Progress Review",
            title="Daylight Rescan & Comparison",
            focus="Capture a follow-up scan in matching front daylight to evaluate visual trends.",
            actions=[
                "Cleanse gently, remove glasses/filters, and photograph in the same daylight spot as Day 1.",
                "Compare Skin Index and visible region clarity before adjusting any routine step.",
            ],
            watch_for="Seek dermatologist guidance for persistent discomfort or unresponsive lesions.",
        ),
    ]

    return routine, plan_30


def build_recommendations(req: RecommendationRequest) -> RoutinePlan:
    """
    Phase 9 Python rule-driven recommendation engine.
    Matches ingredients & GlowAi4U product catalogue items strictly from validated inputs
    while serving structured Skin & Hair routines.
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
    routine, _ = build_skin_routines_and_30_day_plan(
        skin_type=skin_type,
        concerns=[],
        profile=SkinProfileContext(skin_type=skin_type, primary_goal=req.primary_goal),
    )
    matched_ingredients, matched_products = _match_ingredients_and_products(
        domain="skin",
        profile_text=skin_lower,
        concerns_lower=concerns_lower,
    )
    routine.matched_ingredients = matched_ingredients
    routine.matched_products = matched_products
    if "redness" in concerns_lower or "erythema" in concerns_lower:
        routine.concern_specific = [
            "Elevated visible redness signal: prioritize calm, soothing care (panthenol, centella, niacinamide) and daily SPF."
        ]
    elif "rough" in concerns_lower or "texture" in concerns_lower:
        routine.concern_specific = [
            "Elevated surface texture variance: avoid harsh physical scrubs; maintain steady hydration."
        ]
    return routine
