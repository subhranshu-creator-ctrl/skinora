from __future__ import annotations

import io
import textwrap
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")
import matplotlib.patches as patches
import matplotlib.pyplot as plt
from matplotlib.backends.backend_pdf import PdfPages
from PIL import Image, ImageOps

from app.core.config import PROJECT_ROOT
from app.services.database_service import (
    build_ceo_verification_metadata,
    resolve_ceo_signature_asset_path,
)

# Unified Skinbeauty4u Official Brand Palette
EMERALD = "#0F3D2E"
EMERALD_SOFT = "#EEF4F1"
IVORY = "#FAF8F2"
WHITE = "#FFFFFF"
GOLD = "#C5A477"
GOLD_DARK = "#8A6B3E"
INK = "#16241F"
MUTED = "#46544E"
ALERT = "#8E2A2A"


def _load_rgb_image(raw_or_path: bytes | Path | None) -> Image.Image | None:
    if raw_or_path is None:
        return None
    try:
        img = (
            Image.open(io.BytesIO(raw_or_path))
            if isinstance(raw_or_path, bytes)
            else Image.open(raw_or_path)
        )
        img = ImageOps.exif_transpose(img)
        if img.mode == "RGBA":
            bg = Image.new("RGB", img.size, (250, 248, 242))
            bg.paste(img, mask=img.split()[3])
            return bg
        if img.mode != "RGB":
            return img.convert("RGB")
        return img
    except Exception:
        return None


def _draw_aspect_preserved_image(
    fig: Any,
    ax_bg: Any,
    box: tuple[float, float, float, float],
    img: Image.Image,
    *,
    frame_edge: str = GOLD,
    frame_fill: str = WHITE,
    draw_frame: bool = True,
) -> None:
    """Places image cleanly inside `box` preserving exact natural aspect ratio without distortion."""
    bx, by, bw, bh = box
    if draw_frame:
        ax_bg.add_patch(
            patches.Rectangle(
                (bx, by),
                bw,
                bh,
                facecolor=frame_fill,
                edgecolor=frame_edge,
                linewidth=1.1,
            )
        )
    page_aspect = 8.27 / 11.69
    pad = 0.008 if draw_frame else 0.0
    ix, iy = bx + pad, by + pad
    iw_avail, ih_avail = max(0.01, bw - 2 * pad), max(0.01, bh - 2 * pad)

    img_w, img_h = img.size
    img_aspect = img_w / max(1, img_h)
    box_phys_aspect = (iw_avail * 8.27) / (ih_avail * 11.69)

    if img_aspect >= box_phys_aspect:
        target_w = iw_avail
        target_h = (target_w * page_aspect) / img_aspect
    else:
        target_h = ih_avail
        target_w = (target_h * img_aspect) / page_aspect

    cx = ix + (iw_avail - target_w) / 2.0
    cy = iy + (ih_avail - target_h) / 2.0
    ax_img = fig.add_axes([cx, cy, target_w, target_h])
    ax_img.imshow(img)
    ax_img.set_aspect("equal")
    ax_img.axis("off")


def _interpret_score_value(val: float | int | None, kind: str) -> str:
    if val is None:
        return "Not assessable - insufficient visible cues"
    num = float(val)
    if kind == "confidence":
        pct = int(round(num * 100)) if num <= 1.0 else int(round(num))
        if pct >= 80:
            return "High visual certainty (non-clinical)"
        if pct >= 62:
            return "Moderate certainty from photo cues"
        return "Limited certainty due to photo framing"
    if kind == "quality":
        if num >= 78:
            return "Strong clarity & balanced lighting"
        if num >= 55:
            return "Usable capture; minor light/focus limits"
        return "Low visual clarity; retake advised"
    if kind == "hair":
        if num >= 80:
            return "Favourable frontal finish (non-clinical)"
        if num >= 65:
            return "Balanced visible frontal cues"
        if num >= 50:
            return "Mild/moderate frontal dryness or frizz"
        return "Notable visible frontal grooming cues"
    if num >= 80:
        return "Favourable, calm visible appearance"
    if num >= 65:
        return "Balanced appearance with mild cues"
    if num >= 50:
        return "Moderate visible concerns noted"
    return "Prominent visible cues needing gentle care"


def _normalize_copy(text: str) -> str:
    import re

    out = str(text or "")
    out = re.sub(r"\bslufate[-\s]*free\b", "sulfate-free", out, flags=re.IGNORECASE)
    out = re.sub(r"\bsulpate[-\s]*free\b", "sulfate-free", out, flags=re.IGNORECASE)
    out = re.sub(r"\bsulfate\s+free\b", "sulfate-free", out, flags=re.IGNORECASE)
    out = re.sub(r"\s{2,}", " ", out)
    return out.strip()


def generate_skin_analysis_pdf(
    detail: dict[str, Any],
    user_name: str,
    *,
    user_image_bytes: bytes | None = None,
) -> bytes:
    """
    Unified Skinbeauty4u Official A4 AI Assessment Report Renderer.
    Consistent Deep Emerald + Warm Ivory + Subtle Gold design across every customer report:
      Page 1  - Official Assessment Cover, Dynamic Tier Title, Real User Photograph, Summary & 4 Separate Metric Cards
      Page 2  - Facial-Region Visual Mapping Diagram & Supported Regional Findings
      Page 3  - Detailed Skin Observations, Concerns & 0-100 Scoring Methodology
      Page 4  - Visible Hair Scope, Image Quality & Analysis Confidence
      Page 5  - Personalised Skincare Consultation & Daily Routines
      Page 6  - Limitations, Cosmetic Disclaimer & Official Digital Verification
    """
    buf = io.BytesIO()
    phase1 = detail.get("phase1_report") or {}
    report_id = str(detail.get("id") or detail.get("analysis_id") or "N/A")
    created_at_raw = str(detail.get("created_at") or "")
    created_at = created_at_raw[:19].replace("T", " ") or "N/A"
    tier = "ADVANCED" if str(detail.get("tier") or "basic").strip().lower() == "advanced" else "BASIC"

    skin_index = detail.get("skin_index") or phase1.get("skin_index") or {}
    quality = detail.get("quality_metrics") or {}
    dimensions = detail.get("dimension_scores") or phase1.get("dimension_scores") or []
    regions = detail.get("region_assessments") or phase1.get("region_assessments") or []
    concerns = detail.get("structured_concerns") or phase1.get("structured_concerns") or []
    detailed_findings = detail.get("detailed_findings") or phase1.get("detailed_findings") or []
    visible_hair = detail.get("visible_hair_assessment") or phase1.get("visible_hair_assessment") or {}
    skin_consult = detail.get("skin_consultation") or phase1.get("skin_consultation") or {}
    ingredients = detail.get("ingredient_guidance") or phase1.get("ingredient_guidance") or []
    rec = detail.get("recommendations") or {}
    plan_30 = detail.get("plan_30_days") or phase1.get("plan_30_days") or []
    ceo_meta = (
        detail.get("ceo_verification")
        or phase1.get("ceo_verification")
        or build_ceo_verification_metadata(report_id, created_at_raw or created_at)
    )

    skin_score_num = (
        skin_index.get("score")
        if skin_index.get("available") and skin_index.get("score") is not None
        else None
    )
    hair_score_num = (
        visible_hair.get("score")
        if visible_hair.get("available") and visible_hair.get("score") is not None
        else None
    )
    iq_val = quality.get("image_quality_score")
    conf_raw = skin_index.get("confidence")
    conf_num = int(round(float(conf_raw) * 100)) if conf_raw is not None else None

    skin_score_text = f"{skin_score_num} / 100" if skin_score_num is not None else "Not assessable"
    hair_score_text = f"{hair_score_num} / 100" if hair_score_num is not None else "Not assessable"
    iq_score_text = f"{iq_val} / 100" if iq_val is not None else "Not assessable"
    conf_pct = f"{conf_num}%" if conf_num is not None else "Not assessable"

    summary = _normalize_copy(str(skin_consult.get("assessment_summary") or detail.get("summary") or ""))
    disclaimer = str(
        rec.get("disclaimer")
        or "Cosmetic visual assessment for personal-care guidance only. Not a medical diagnosis. "
        "Consult a qualified dermatologist for persistent, painful, or worsening skin or hair concerns."
    )

    logo_img = _load_rgb_image(PROJECT_ROOT / "public" / "images" / "skinbeauty-logo.png")
    user_img = _load_rgb_image(user_image_bytes)
    ceo_sig_img = _load_rgb_image(resolve_ceo_signature_asset_path())

    def _paginate_items(block_lines: list[tuple[str, str]]) -> list[list[tuple[str, str]]]:
        pages: list[list[tuple[str, str]]] = []
        curr: list[tuple[str, str]] = []
        y_sim = 0.855
        for kind, content in block_lines:
            needed = 0.032 if kind == "H" else 0.019
            if y_sim - needed < 0.085:
                pages.append(curr)
                curr = []
                y_sim = 0.855
            if kind == "H":
                y_sim -= 0.008
            curr.append((kind, content))
            y_sim -= needed
        if curr:
            pages.append(curr)
        return pages

    def _build_lines(builder_fn: Any) -> list[tuple[str, str]]:
        out: list[tuple[str, str]] = []

        def add_h(title: str) -> None:
            out.append(("H", _normalize_copy(title)))

        def add_b(text: str, width: int = 88) -> None:
            for para in _normalize_copy(str(text)).splitlines() or [""]:
                for wline in textwrap.wrap(para, width=width) or [""]:
                    out.append(("B", wline))

        def add_bullet(label: str, text: str) -> None:
            clean = _normalize_copy(f"{label}: {text}")
            wrapped = textwrap.wrap(clean, width=84) or [clean]
            out.append(("BULLET", f"• {wrapped[0]}"))
            for extra in wrapped[1:]:
                out.append(("B", f"  {extra}"))

        builder_fn(add_h, add_b, add_bullet)
        return out

    # SECTION GROUP 2: Detailed AI Skin Assessment & Scoring Methodology
    def _build_skin_detail(add_h: Any, add_b: Any, add_bullet: Any) -> None:
        add_h("TRANSPARENT 0-100 SCORING METHODOLOGY (HIGHER = MORE FAVOURABLE APPEARANCE)")
        add_b(
            "Every Skinbeauty4u 0-100 score is a non-clinical cosmetic visual estimate derived from visible photograph cues. "
            "Higher scores consistently represent a more favourable, calm, and visually balanced appearance "
            "(80-100 Favourable | 65-79 Mild cues | 50-64 Moderate cues | Below 50 Prominent cues | Not assessable when photo evidence is insufficient)."
        )
        add_bullet(
            f"Skin Appearance Score ({skin_score_text})",
            f"{_interpret_score_value(skin_score_num, 'skin')}. Weighted across visible texture smoothness, tone uniformity, low blemish activity, calm redness balance, surface sheen, and pore visibility.",
        )
        add_bullet(
            f"Visible Hair Appearance Score ({hair_score_text})",
            f"{_interpret_score_value(hair_score_num, 'hair')}. Reflects only visible frontal hair colour/finish, strand texture cues, hairline framing, and apparent frontal coverage.",
        )
        add_bullet(
            f"Image Quality Score ({iq_score_text})",
            f"{_interpret_score_value(iq_val, 'quality')}. Separate technical clarity index evaluating pixel resolution, focus sharpness, lighting evenness, and shadows.",
        )
        add_bullet(
            f"Analysis Confidence ({conf_pct})",
            f"{_interpret_score_value(conf_num, 'confidence')}. Reflects photographic clarity and coverage, never diagnostic probability.",
        )

        add_h("DETECTED SKIN CONCERNS, SEVERITY & CONFIDENCE")
        if concerns:
            for idx, c in enumerate(concerns, start=1):
                c_conf = int(round(float(c.get("confidence", 0)) * 100))
                add_bullet(
                    f"{idx}. {c.get('concern_name')} (Severity: {str(c.get('severity', '')).title()} · {c.get('location')} · Conf {c_conf}%)",
                    f"{c.get('why_identified')} Care: {c.get('recommended_care')} Monitor: {c.get('what_to_monitor')}",
                )
        else:
            for c in detail.get("detected_concerns") or ["No elevated visual concerns observed in this capture."]:
                add_bullet("Observed", str(c))

        add_h("DETAILED VISIBLE SKIN CHARACTERISTICS (OBSERVED VS ESTIMATED VS NOT ASSESSABLE)")
        if detailed_findings:
            for item in detailed_findings:
                st = str(item.get("status") or "estimated").replace("_", " ").upper()
                c_pct = int(round(float(item.get("confidence_score") or 0) * 100))
                add_bullet(
                    f"{item.get('label')} [{st} · Conf {c_pct}%]",
                    f"{item.get('assessment')} Evidence: {item.get('supporting_evidence')}",
                )
        if dimensions:
            add_h("SKIN SCORING DIMENSIONS BREAKDOWN")
            for dim in dimensions:
                if dim.get("available") and dim.get("score") is not None:
                    add_bullet(
                        dim.get("label", "Dimension"),
                        f"{dim.get('score')}/100 ({dim.get('status_label', '')}) — Conf {int(round(float(dim.get('confidence', 0))*100))}%",
                    )
                else:
                    add_bullet(
                        dim.get("label", "Dimension"),
                        f"Not assessable — {dim.get('unavailable_reason') or 'Insufficient visible detail'}",
                    )

    # SECTION GROUP 3: Visible Hair and Image Quality
    def _build_hair_and_quality(add_h: Any, add_b: Any, add_bullet: Any) -> None:
        add_h("VISIBLE HAIR SCORE & SUPPORTING DIMENSIONS (SINGLE FRONT PHOTO ONLY)")
        add_b(
            "Assessed strictly from visible frontal hair, hairline, and facial hair within this single face photograph. "
            "A single front-facing photograph does NOT measure biological scalp health, hair bulb/follicle density, crown thinning, or medical hair conditions."
        )
        add_bullet(
            "Visible Hair Appearance Score",
            f"{hair_score_text} ({_interpret_score_value(hair_score_num, 'hair')})",
        )
        if visible_hair.get("findings"):
            for hf in visible_hair["findings"]:
                st = str(hf.get("status") or "not_assessable").replace("_", " ").upper()
                add_bullet(
                    f"{hf.get('label')} [{st}]",
                    f"{hf.get('assessment')} Evidence: {hf.get('supporting_evidence')}",
                )
        else:
            add_b("Hairline, Facial Hair, Colour & Texture: Not assessable from this photograph.")

        add_h("3B. IMAGE QUALITY & CAPTURE TELEMETRY")
        add_bullet(
            "Quality Assessment",
            f"Image Quality Score: {iq_score_text} (Status: {quality.get('quality_status', 'Acceptable')}) | "
            f"Resolution: {quality.get('width', '?')}x{quality.get('height', '?')} px | "
            f"Sharpness: {quality.get('blur_status', 'N/A')} ({quality.get('blur_score', 'N/A')}) | "
            f"Lighting: {quality.get('lighting_status', 'N/A')} | Shadows: {quality.get('shadow_status', 'N/A')} | "
            f"White Balance: {quality.get('white_balance_status', 'N/A')}",
        )
        for obs in quality.get("quality_observations") or []:
            add_bullet("Capture Note", str(obs))

        add_h("3C. ANALYSIS CONFIDENCE & LIMITATIONS")
        add_bullet("Analysis Confidence", conf_pct)
        add_bullet("Image Quality Confidence", f"{int(round(float(quality.get('quality_confidence', 0)) * 100))}%")
        add_b(
            "Confidence percentages quantify lighting, sharpness, and visible region coverage—never clinical diagnostic certainty. "
            "A single front-facing photograph cannot determine actual skin hydration, confirm biological barrier integrity, or inspect rear scalp density."
        )

    # SECTION GROUP 4: Personalised Consultation
    def _build_consultation(add_h: Any, add_b: Any, add_bullet: Any) -> None:
        add_h("4A. PERSONALISED RECOMMENDATIONS & PRODUCT SUITABILITY")
        for item in rec.get("type_specific") or []:
            add_bullet("Profile Alignment", item)
        for item in rec.get("concern_specific") or []:
            add_bullet("Observation-Linked Recommendation", item)
        if ingredients:
            for ing in ingredients:
                add_bullet(
                    f"Ingredient Suitability — {ing.get('name')}",
                    f"{ing.get('purpose')} Relevance: {ing.get('personalized_relevance')} Introduce: {ing.get('how_to_introduce')}",
                )

        add_h("4B. MORNING SKINCARE ROUTINE")
        for s in rec.get("morning_steps") or []:
            obs_txt = f"Observed Relevance: {s.get('identified_observation')}. " if s.get('identified_observation') else ""
            prod_txt = f"Product Characteristics: {s.get('product_characteristics')}. " if s.get('product_characteristics') else ""
            freq_txt = f"Frequency: {s.get('frequency_of_use')}. " if s.get('frequency_of_use') else ""
            add_bullet(
                f"Step {s.get('step_number')}: {s.get('step_name')}",
                f"{obs_txt}{s.get('what_it_does')} {prod_txt}Usage: {s.get('how_to_use')} {freq_txt}Precautions: {s.get('precautions')}",
            )

        add_h("4C. EVENING SKINCARE ROUTINE")
        for s in rec.get("evening_steps") or []:
            obs_txt = f"Observed Relevance: {s.get('identified_observation')}. " if s.get('identified_observation') else ""
            prod_txt = f"Product Characteristics: {s.get('product_characteristics')}. " if s.get('product_characteristics') else ""
            freq_txt = f"Frequency: {s.get('frequency_of_use')}. " if s.get('frequency_of_use') else ""
            add_bullet(
                f"Step {s.get('step_number')}: {s.get('step_name')}",
                f"{obs_txt}{s.get('what_it_does')} {prod_txt}Usage: {s.get('how_to_use')} {freq_txt}Precautions: {s.get('precautions')}",
            )
        if plan_30:
            add_h("4D. 30-DAY PROGRESSIVE CHECK-IN CADENCE")
            for phase in plan_30:
                add_bullet(
                    f"{phase.get('week_range')} — {phase.get('title')}",
                    f"{phase.get('focus')} Watch for: {phase.get('watch_for')}",
                )

    skin_detail_pages = _paginate_items(_build_lines(_build_skin_detail))
    hair_quality_pages = _paginate_items(_build_lines(_build_hair_and_quality))
    consult_pages = _paginate_items(_build_lines(_build_consultation))

    # Count total pages uniformly:
    # Page 1: Cover + Real Photo + Score Cards
    # Page 2: Visual Facial Region Mapping (plus skin_detail_pages overflow)
    # Next:   Hair & Quality pages
    # Next:   Personalised Consultation pages
    # Final:  Limitations & Official Digital Verification
    total_pages = 1 + 1 + len(skin_detail_pages) + len(hair_quality_pages) + len(consult_pages) + 1

    def _draw_standard_chrome(fig: Any, ax: Any, page_num: int) -> None:
        # Top Deep Emerald Header Band
        ax.add_patch(patches.Rectangle((0, 0.928), 1.0, 0.072, facecolor=EMERALD, edgecolor="none"))
        ax.plot([0.06, 0.94], [0.924, 0.924], color=GOLD, linewidth=1.2)
        if logo_img is not None:
            _draw_aspect_preserved_image(fig, ax, (0.06, 0.935, 0.12, 0.056), logo_img, draw_frame=False)
            ax.text(0.19, 0.954, "Skinbeauty4u", fontsize=14.0, fontweight="bold", color=WHITE, family="serif", style="italic")
        else:
            ax.text(0.06, 0.954, "Skinbeauty4u", fontsize=14.5, fontweight="bold", color=WHITE, family="serif", style="italic")

        ax.text(
            0.94,
            0.962,
            f"{tier} AI ASSESSMENT REPORT",
            fontsize=9.5,
            fontweight="bold",
            color=GOLD,
            ha="right",
        )
        ax.text(
            0.94,
            0.942,
            f"Skinbeauty4u Official Consultancy Document | {tier}",
            fontsize=7.6,
            color="#E2EAE5",
            ha="right",
        )

        # Consistent Deep Emerald Footer
        ax.plot([0.06, 0.94], [0.058, 0.058], color=EMERALD, linewidth=1.1)
        ax.text(
            0.06,
            0.036,
            f"Report ID: {report_id}  |  Confidential — Informational Cosmetic Assessment Only",
            fontsize=7.5,
            color=MUTED,
        )
        ax.text(
            0.94,
            0.036,
            f"Page {page_num} of {total_pages}",
            fontsize=8.0,
            fontweight="bold",
            color=EMERALD,
            ha="right",
        )

    def _render_flow_page(page_num: int, banner_title: str, page_lines: list[tuple[str, str]]) -> None:
        fig = plt.figure(figsize=(8.27, 11.69), dpi=150)
        fig.patch.set_facecolor(IVORY)
        ax = fig.add_axes([0, 0, 1, 1])
        ax.axis("off")
        _draw_standard_chrome(fig, ax, page_num)

        ax.text(0.06, 0.892, banner_title, fontsize=11.5, fontweight="bold", color=EMERALD, family="serif")
        ax.plot([0.06, 0.94], [0.880, 0.880], color=GOLD, linewidth=0.7)

        y = 0.855
        for kind, content in page_lines:
            if kind == "H":
                y -= 0.008
                ax.text(0.06, y, content, fontsize=10.2, fontweight="bold", color=EMERALD, family="serif")
                y -= 0.030
            elif kind == "BULLET":
                ax.text(0.065, y, content, fontsize=8.8, color=INK, fontweight="bold")
                y -= 0.019
            else:
                ax.text(0.065, y, content, fontsize=8.7, color=MUTED)
                y -= 0.019
        pdf.savefig(fig, facecolor=fig.get_facecolor())
        plt.close(fig)

    with PdfPages(buf) as pdf:
        # PAGE 1: OFFICIAL ASSESSMENT COVER
        fig = plt.figure(figsize=(8.27, 11.69), dpi=150)
        fig.patch.set_facecolor(IVORY)
        ax = fig.add_axes([0, 0, 1, 1])
        ax.axis("off")
        _draw_standard_chrome(fig, ax, 1)

        ax.text(
            0.06,
            0.888,
            f"{tier} SKIN & VISIBLE HAIR\nASSESSMENT REPORT",
            fontsize=20.5,
            fontweight="bold",
            color=EMERALD,
            family="serif",
            va="top",
        )
        ax.text(
            0.06,
            0.812,
            "Skinbeauty4u  ·  YOUR SKIN, YOUR HAIR, OUR SCIENCE — Single-Photograph Cosmetic Evaluation",
            fontsize=9.5,
            color=GOLD_DARK,
            family="serif",
            style="italic",
        )

        # Customer & Report Information Box (left)
        ax.add_patch(
            patches.FancyBboxPatch(
                (0.06, 0.505),
                0.49,
                0.275,
                boxstyle="round,pad=0.012",
                facecolor=WHITE,
                edgecolor=EMERALD,
                linewidth=1.1,
            )
        )
        ax.text(0.08, 0.752, "CUSTOMER & REPORT INFORMATION", fontsize=9.0, fontweight="bold", color=EMERALD)
        ax.plot([0.08, 0.53], [0.740, 0.740], color=GOLD, linewidth=0.7)
        ax.text(0.08, 0.712, f"Customer Name:  {user_name}", fontsize=9.8, fontweight="bold", color=INK)
        ax.text(0.08, 0.680, f"Report ID:  {report_id}", fontsize=8.4, color=INK)
        ax.text(0.08, 0.650, f"Generation Date:  {created_at} UTC", fontsize=8.5, color=INK)
        ax.text(0.08, 0.620, f"Assessment Tier:  {tier}", fontsize=8.5, color=INK)
        ax.text(0.08, 0.590, f"Verification Code:  {ceo_meta.get('verification_code')}", fontsize=8.6, fontweight="bold", color=GOLD_DARK)
        ax.text(0.08, 0.558, "Issued By:  Skinbeauty4u AI Assessment System", fontsize=8.3, color=MUTED)
        ax.text(0.08, 0.528, "Source Scope:  Single Uploaded Face Photograph Only", fontsize=8.1, color=MUTED)

        # Dedicated CLIENT IMAGE & VISUAL ASSESSMENT Card (right, aspect-ratio preserved)
        ax.add_patch(
            patches.FancyBboxPatch(
                (0.578, 0.505),
                0.362,
                0.275,
                boxstyle="round,pad=0.012",
                facecolor=WHITE,
                edgecolor=GOLD,
                linewidth=1.1,
            )
        )
        ax.text(0.592, 0.754, "CLIENT IMAGE & VISUAL ASSESSMENT", fontsize=8.4, fontweight="bold", color=EMERALD)
        ax.plot([0.592, 0.926], [0.740, 0.740], color=GOLD, linewidth=0.7)

        photo_box = (0.592, 0.556, 0.334, 0.172)
        if user_img is not None:
            _draw_aspect_preserved_image(fig, ax, photo_box, user_img, frame_edge=GOLD, frame_fill=WHITE, draw_frame=True)
            capture_lbl = (
                f"Capture Mode: {str(detail.get('capture_mode')).replace('_', ' ').title()}"
                if detail.get("domain") == "hair" and detail.get("capture_mode")
                else f"Original Client Photograph · Ref {report_id[:8].upper()}"
            )
            ax.text(
                0.759,
                0.532,
                capture_lbl,
                fontsize=7.1,
                color=EMERALD,
                fontweight="bold",
                ha="center",
            )
            ax.text(
                0.759,
                0.514,
                f"Captured: {created_at} UTC ({user_img.width}x{user_img.height} px)",
                fontsize=6.8,
                color=MUTED,
                ha="center",
            )
        else:
            ax.add_patch(
                patches.FancyBboxPatch(
                    (photo_box[0], photo_box[1]),
                    photo_box[2],
                    photo_box[3],
                    boxstyle="round,pad=0.008",
                    facecolor=EMERALD_SOFT,
                    edgecolor=EMERALD,
                    linestyle="--",
                    linewidth=0.9,
                )
            )
            ax.text(
                0.759,
                0.642,
                "Original assessment photograph unavailable",
                fontsize=8.3,
                color=EMERALD,
                fontweight="bold",
                ha="center",
                va="center",
            )

        # 4 Separate Metric Score Cards Row with concise non-clinical interpretations
        kpis = [
            ("SKIN APPEARANCE SCORE", skin_score_text, _interpret_score_value(skin_score_num, "skin")),
            ("VISIBLE HAIR SCORE", hair_score_text, _interpret_score_value(hair_score_num, "hair")),
            ("IMAGE QUALITY SCORE", iq_score_text, _interpret_score_value(iq_val, "quality")),
            ("ANALYSIS CONFIDENCE", conf_pct, _interpret_score_value(conf_num, "confidence")),
        ]
        for idx, (k_lbl, k_val, k_interp) in enumerate(kpis):
            cx = 0.06 + idx * 0.223
            ax.add_patch(
                patches.FancyBboxPatch(
                    (cx, 0.352),
                    0.205,
                    0.122,
                    boxstyle="round,pad=0.008",
                    facecolor=EMERALD_SOFT if idx == 0 else WHITE,
                    edgecolor=EMERALD if idx == 0 else GOLD,
                    linewidth=1.1,
                )
            )
            ax.text(cx + 0.010, 0.452, k_lbl, fontsize=6.9, fontweight="bold", color=EMERALD)
            ax.text(cx + 0.010, 0.414, str(k_val), fontsize=12.2, fontweight="bold", color=INK, family="serif")
            iy = 0.386
            for iline in textwrap.wrap(k_interp, width=24)[:2]:
                ax.text(cx + 0.010, iy, iline, fontsize=6.7, color=MUTED)
                iy -= 0.016

        # Overall Assessment Summary Card
        ax.add_patch(
            patches.FancyBboxPatch(
                (0.06, 0.095),
                0.88,
                0.232,
                boxstyle="round,pad=0.012",
                facecolor=WHITE,
                edgecolor=GOLD,
                linewidth=0.9,
            )
        )
        ax.text(0.08, 0.298, "1. OVERALL ASSESSMENT SUMMARY & 0-100 SCALE", fontsize=10.0, fontweight="bold", color=EMERALD, family="serif")
        sy = 0.270
        for sline in textwrap.wrap(summary, width=90)[:6]:
            ax.text(0.08, sy, sline, fontsize=9.0, color=INK)
            sy -= 0.021
        ax.text(
            0.08,
            0.132,
            "0-100 Cosmetic Scale: Higher scores consistently represent more favourable visible appearance (non-clinical cosmetic estimates).",
            fontsize=7.7,
            fontweight="bold",
            color=EMERALD,
        )
        ax.text(
            0.08,
            0.110,
            "Note: Reflects only visible cues in one uploaded face photograph; does not measure scalp health or hair follicle density.",
            fontsize=7.5,
            color=MUTED,
        )

        pdf.savefig(fig, facecolor=fig.get_facecolor())
        plt.close(fig)

        # PAGE 2: DETAILED AI SKIN ASSESSMENT - FACIAL REGION VISUAL MAPPING
        fig = plt.figure(figsize=(8.27, 11.69), dpi=150)
        fig.patch.set_facecolor(IVORY)
        ax = fig.add_axes([0, 0, 1, 1])
        ax.axis("off")
        _draw_standard_chrome(fig, ax, 2)

        ax.text(0.06, 0.892, "2. DETAILED AI SKIN ASSESSMENT & FACIAL REGION MAPPING", fontsize=11.5, fontweight="bold", color=EMERALD, family="serif")
        ax.plot([0.06, 0.94], [0.880, 0.880], color=GOLD, linewidth=0.7)

        # Visual Mapping Schematic (Left)
        ax_map = fig.add_axes([0.06, 0.52, 0.35, 0.33])
        ax_map.set_facecolor(EMERALD_SOFT)
        ax_map.set_xlim(0, 260)
        ax_map.set_ylim(270, 0)
        ax_map.set_xticks([])
        ax_map.set_yticks([])
        for sp in ax_map.spines.values():
            sp.set_edgecolor(GOLD)
            sp.set_linewidth(1.1)
        ax_map.add_patch(patches.Ellipse((130, 132), 156, 204, facecolor=WHITE, edgecolor=EMERALD, linewidth=1.3))
        # Subtle anatomical facial landmark guides (eyes, nose bridge, mouth)
        ax_map.plot([82, 106], [104, 101], color=GOLD, linewidth=0.9)
        ax_map.plot([154, 178], [101, 104], color=GOLD, linewidth=0.9)
        ax_map.plot([130, 130], [104, 146], color=GOLD, linewidth=0.9)
        ax_map.plot([112, 148], [176, 176], color=GOLD, linewidth=0.9)
        map_coords = {
            "forehead": (130, 58, "FH"),
            "left_under_eye": (94, 114, "LUE"),
            "right_under_eye": (166, 114, "RUE"),
            "nose": (130, 138, "N"),
            "left_cheek": (86, 158, "LC"),
            "right_cheek": (174, 158, "RC"),
            "chin": (130, 214, "CH"),
            "jawline": (88, 204, "JW"),
        }
        for reg in regions:
            rid = reg.get("region_id", "")
            if rid not in map_coords:
                continue
            px, py, rtag = map_coords[rid]
            vis = bool(reg.get("visible")) and reg.get("score") is not None
            sev = str(reg.get("severity_label") or "Mild") if vis else "Not assessable"
            col = "#9DA8A3" if not vis else ("#8E2A2A" if sev == "Prominent" else "#B97D6E" if sev == "Moderate" else EMERALD)
            ax_map.add_patch(patches.Circle((px, py), 8, facecolor=col, edgecolor=WHITE, linewidth=1.5))
            ax_map.text(px, py - 12, rtag, fontsize=6.5, fontweight="bold", color=INK, ha="center")
        ax.text(0.06, 0.495, "Map Key: Emerald = None/Mild | Terracotta = Moderate | Deep Rose = Prominent | Grey = Not assessable", fontsize=7.2, color=MUTED)

        # Zone Findings Table (Right + Bottom)
        ry = 0.852
        if regions:
            for reg in regions[:8]:
                vis = bool(reg.get("visible")) and reg.get("score") is not None
                sev = str(reg.get("severity_label") or "Mild") if vis else "Not assessable"
                r_conf = int(round(float(reg.get("confidence", 0)) * 100)) if vis else 0
                score_s = f"{reg.get('score')}/100" if vis else "Not assessable"
                r_tag = map_coords.get(reg.get("region_id", ""), (0, 0, ""))[2]
                prefix = f"[{r_tag}] " if r_tag else ""
                ax.text(0.44, ry, f"{prefix}{reg.get('label', 'Zone')}", fontsize=9.0, fontweight="bold", color=INK)
                ax.text(0.65, ry, f"{score_s} | {sev} | Conf {r_conf}%", fontsize=8.1, fontweight="bold", color=EMERALD if vis else ALERT)
                obs_text = _normalize_copy("; ".join(reg.get("observations") or [])) if vis else f"Not assessable ({reg.get('unavailable_reason') or 'obstructed'})"
                for wline in textwrap.wrap(obs_text, width=56)[:2]:
                    ry -= 0.017
                    ax.text(0.44, ry, wline, fontsize=7.9, color=MUTED)
                ry -= 0.025
        else:
            ax.text(0.44, ry, "Facial-region breakdown not assessable in this capture.", fontsize=9.0, color=MUTED)

        # Regional Care summary strip at lower half of Page 2
        ax.add_patch(patches.FancyBboxPatch((0.06, 0.095), 0.88, 0.37, boxstyle="round,pad=0.01", facecolor=WHITE, edgecolor=GOLD, linewidth=0.9))
        ax.text(0.08, 0.442, "REGIONAL CARE & OBSERVATION NOTES", fontsize=9.5, fontweight="bold", color=EMERALD, family="serif")
        cy = 0.414
        for reg in regions[:8]:
            if cy < 0.115:
                break
            vis = bool(reg.get("visible"))
            care_txt = reg.get("suggested_care") if vis else "Re-capture with clear even front light to inspect this zone."
            wrapped = textwrap.wrap(f"{reg.get('label', 'Zone')}: {care_txt}", width=90)
            ax.text(0.08, cy, f"• {wrapped[0]}", fontsize=8.1, color=INK)
            cy -= 0.017
            for extra in wrapped[1:2]:
                if cy < 0.115:
                    break
                ax.text(0.095, cy, extra, fontsize=8.0, color=MUTED)
                cy -= 0.016

        pdf.savefig(fig, facecolor=fig.get_facecolor())
        plt.close(fig)

        page_cursor = 3
        for p_lines in skin_detail_pages:
            _render_flow_page(page_cursor, "3. DETAILED SKIN OBSERVATIONS & SCORING METHODOLOGY", p_lines)
            page_cursor += 1
        for p_lines in hair_quality_pages:
            _render_flow_page(page_cursor, "4. VISIBLE HAIR SCOPE, IMAGE QUALITY & CONFIDENCE", p_lines)
            page_cursor += 1
        for p_lines in consult_pages:
            _render_flow_page(page_cursor, "5. PERSONALISED SKINCARE CONSULTATION & ROUTINES", p_lines)
            page_cursor += 1

        # FINAL PAGE: 1. Product Notes -> 2. AI Report Verification -> 3. Thin Gold Divider -> 4-7. Meet Our CEO
        fig = plt.figure(figsize=(8.27, 11.69), dpi=150)
        fig.patch.set_facecolor(IVORY)
        ax = fig.add_axes([0, 0, 1, 1])
        ax.axis("off")
        _draw_standard_chrome(fig, ax, total_pages)

        ax.text(0.06, 0.902, "6. PRODUCT RECOMMENDATIONS, AI VERIFICATION & LEADERSHIP MESSAGE", fontsize=11.0, fontweight="bold", color=EMERALD, family="serif")
        ax.plot([0.06, 0.94], [0.893, 0.893], color=GOLD, linewidth=0.7)

        # 1. Personalized Product Recommendations & Important Notes
        ax.add_patch(patches.FancyBboxPatch((0.06, 0.742), 0.88, 0.138, boxstyle="round,pad=0.010", facecolor=WHITE, edgecolor=GOLD, linewidth=0.9))
        ax.text(0.078, 0.862, "PERSONALIZED PRODUCT RECOMMENDATIONS & IMPORTANT NOTES", fontsize=8.8, fontweight="bold", color=EMERALD, family="serif")
        prod_summary = (
            str(detail.get("recommended_products_note") or "").strip()
            or "; ".join(str(x) for x in (rec.get("type_specific") or [])[:2])
            or "Select gentle, fragrance-free skincare formulations suited to your observed surface characteristics."
        )
        py = 0.838
        for pline in textwrap.wrap(_normalize_copy(prod_summary), width=92)[:3]:
            ax.text(0.078, py, pline, fontsize=8.0, color=INK)
            py -= 0.016
        lim_text = (
            f"Important Note: A single photograph cannot verify skin hydration, barrier integrity, internal follicles, or medical conditions. {disclaimer}"
        )
        ly = 0.780
        for lline in textwrap.wrap(_normalize_copy(lim_text), width=96)[:2]:
            ax.text(0.078, ly, lline, fontsize=7.5, color=MUTED)
            ly -= 0.015

        # 2. Official AI Report Verification (NO CEO signature / NO CEO authorization)
        ax.add_patch(
            patches.FancyBboxPatch(
                (0.06, 0.502),
                0.88,
                0.222,
                boxstyle="round,pad=0.012",
                facecolor=EMERALD_SOFT,
                edgecolor=EMERALD,
                linewidth=1.2,
            )
        )
        date_compact = created_at[:10].replace("-", "") or "20261224"
        unique_rpt_id = f"SB4U-RPT-{date_compact}-{report_id[:8].upper()}"
        vision_meta = detail.get("vision_status") or phase1.get("vision_status") or {}
        model_used_lbl = (vision_meta.get("model_used") if isinstance(vision_meta, dict) else None) or "Assessment System"
        engine_name = f"Skinbeauty4u AI Vision Engine ({model_used_lbl})"
        v_code = str(ceo_meta.get("verification_code") or "")

        ax.text(0.078, 0.703, "OFFICIAL AI REPORT VERIFICATION", fontsize=10.6, fontweight="bold", color=EMERALD, family="serif")
        ax.text(0.078, 0.686, "System-Generated Cosmetic Analysis Record — Retrieved by Report ID Without Regeneration", fontsize=7.7, color=GOLD_DARK)
        ax.text(0.078, 0.662, f"Unique Report ID:  {unique_rpt_id}", fontsize=8.0, fontweight="bold", color=INK)
        ax.text(0.078, 0.642, f"Analysis ID:  {report_id}", fontsize=7.8, color=INK)
        ax.text(0.078, 0.622, f"Customer Name:  {user_name}", fontsize=8.1, fontweight="bold", color=INK)
        ax.text(0.078, 0.602, "Report Status:  System Generated", fontsize=8.1, fontweight="bold", color=EMERALD)

        ax.text(0.515, 0.662, f"Generated (UTC):  {created_at}", fontsize=7.9, color=INK)
        ax.text(0.515, 0.642, f"Analysis Engine:  {engine_name[:34]}", fontsize=7.8, color=INK)
        ax.text(0.515, 0.622, f"Verification Ref:  {v_code}", fontsize=8.0, fontweight="bold", color=GOLD_DARK)
        ax.text(0.515, 0.602, f"Verify API:  /api/reports/verify/{report_id[:12]}...", fontsize=7.3, color=MUTED)

        ax.plot([0.078, 0.922], [0.585, 0.585], color=GOLD, linewidth=0.7)
        stmt = (
            "This report has been automatically generated by the Skinbeauty4u AI analysis system using the "
            "information and images submitted by the user. It provides general skincare observations and "
            "recommendations and does not constitute a medical diagnosis or professional medical approval."
        )
        sy = 0.564
        for sline in textwrap.wrap(stmt, width=94)[:4]:
            ax.text(0.078, sy, sline, fontsize=7.8, color=MUTED)
            sy -= 0.015

        # 3. Thin Gold Divider
        ax.plot([0.06, 0.94], [0.488, 0.488], color=GOLD, linewidth=1.0)

        # 4-7. Meet Our CEO — Personal Message (Company Vision, Separate from Verification)
        ax.add_patch(
            patches.FancyBboxPatch(
                (0.06, 0.078),
                0.88,
                0.396,
                boxstyle="round,pad=0.012",
                facecolor=WHITE,
                edgecolor=GOLD,
                linewidth=1.0,
            )
        )
        ax.text(0.078, 0.456, "MEET THE LEADERSHIP BEHIND SKINBEAUTY4U", fontsize=7.5, fontweight="bold", color=GOLD_DARK)
        ax.text(0.078, 0.434, "A Message From Our CEO", fontsize=13.2, fontweight="bold", color=EMERALD, family="serif")
        ax.plot([0.078, 0.922], [0.422, 0.422], color=GOLD, linewidth=0.6)

        ceo_paragraphs = [
            "Dear Skinbeauty4u Member,",
            "Thank you for trusting Skinbeauty4u with your skincare journey.",
            "We created Skinbeauty4u with one simple vision: to make personalized skincare guidance more accessible, understandable and convenient for everyone.",
            "We believe that every individual deserves to understand their skin and make more informed decisions about their skincare routine.",
            "Your journey towards healthier skin matters to us, and we are grateful to be a part of it.",
            "Thank you for being a part of our journey.",
        ]
        cy = 0.402
        for para in ceo_paragraphs:
            for mline in textwrap.wrap(para, width=94):
                ax.text(0.078, cy, mline, fontsize=8.1, color=INK)
                cy -= 0.0145
            cy -= 0.006

        # 6. Signature Area (Warm regards -> Subhranshu Sekhar -> Image / Clean Empty Box -> CEO)
        ax.text(0.078, 0.190, "Warm regards,", fontsize=8.2, color=MUTED)
        ax.text(0.078, 0.168, "Subhranshu Sekhar", fontsize=12.0, fontweight="bold", color=EMERALD, family="serif")
        ax.text(0.078, 0.148, "Chief Executive Officer", fontsize=8.4, color=INK)
        ax.text(0.078, 0.130, "Skinbeauty4u", fontsize=9.6, fontweight="bold", color=GOLD_DARK, family="serif", style="italic")

        if ceo_sig_img is not None:
            _draw_aspect_preserved_image(fig, ax, (0.60, 0.128, 0.31, 0.078), ceo_sig_img, frame_edge=GOLD, frame_fill=WHITE, draw_frame=True)
        else:
            ax.add_patch(patches.Rectangle((0.60, 0.128), 0.31, 0.078, facecolor=WHITE, edgecolor=GOLD, linewidth=0.9))
            ax.plot([0.625, 0.885], [0.144, 0.144], color=GOLD, linewidth=0.7)
            ax.text(0.755, 0.132, "CEO Signature", fontsize=7.0, color=MUTED, ha="center")

        # 7. Skinbeauty4u Brand Name & Tagline
        ax.plot([0.078, 0.922], [0.114, 0.114], color=GOLD, linewidth=0.6)
        ax.text(0.078, 0.090, "Skinbeauty4u", fontsize=10.5, fontweight="bold", color=EMERALD, family="serif", style="italic")
        ax.text(0.220, 0.091, "YOUR SKIN, YOUR HAIR, OUR SCIENCE", fontsize=7.8, fontweight="bold", color=GOLD_DARK)

        pdf.savefig(fig, facecolor=fig.get_facecolor())
        plt.close(fig)

    return buf.getvalue()
