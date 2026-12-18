from __future__ import annotations

import io
import textwrap
from typing import Any

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.backends.backend_pdf import PdfPages


def generate_skin_analysis_pdf(detail: dict[str, Any], user_name: str) -> bytes:
    """
    Objective 11: Generates a clean, multi-section cosmetic skin analysis PDF report
    using Matplotlib's vector PDF backend (zero native system dependencies).
    Covers all 10 required sections, scan date, and non-medical disclaimer.
    """
    buf = io.BytesIO()
    phase1 = detail.get("phase1_report") or {}
    skin_index = detail.get("skin_index") or phase1.get("skin_index") or {}
    dimensions = detail.get("dimension_scores") or phase1.get("dimension_scores") or []
    regions = detail.get("region_assessments") or phase1.get("region_assessments") or []
    concerns = detail.get("structured_concerns") or phase1.get("structured_concerns") or []
    ingredients = detail.get("ingredient_guidance") or phase1.get("ingredient_guidance") or []
    rec = detail.get("recommendations") or {}
    plan_30 = detail.get("plan_30_days") or phase1.get("plan_30_days") or []
    created_at = str(detail.get("created_at") or "")[:19].replace("T", " ")
    tier = str(detail.get("tier") or "basic").upper()
    summary = str(detail.get("summary") or "")
    disclaimer = str(
        rec.get("disclaimer")
        or "Cosmetic visual assessment for personal-care guidance only. Not a medical diagnosis. "
        "Consult a qualified dermatologist for persistent, painful, or worsening skin concerns."
    )

    lines: list[tuple[str, str]] = []

    def add_heading(title: str) -> None:
        lines.append(("H", title))

    def add_body(text: str, wrap_width: int = 88) -> None:
        for para in str(text).splitlines() or [""]:
            wrapped = textwrap.wrap(para, width=wrap_width) or [""]
            for wline in wrapped:
                lines.append(("B", wline))

    def add_bullet(label: str, text: str) -> None:
        wrapped = textwrap.wrap(f"{label}: {text}", width=84) or [f"{label}: {text}"]
        lines.append(("BULLET", f"• {wrapped[0]}"))
        for extra in wrapped[1:]:
            lines.append(("B", f"  {extra}"))

    # 1. Analysis Summary & Scan Date
    add_heading("1. ANALYSIS SUMMARY")
    add_body(f"Profile: {user_name}   |   Tier: {tier}   |   Scan Date (UTC): {created_at or 'N/A'}")
    add_body(summary)

    # 2. Skin Index
    add_heading("2. SKIN INDEX (0-100)")
    if skin_index.get("available") and skin_index.get("score") is not None:
        conf_pct = int(round(float(skin_index.get("confidence", 0)) * 100))
        add_body(
            f"Overall Skin Index: {skin_index.get('score')} / 100   "
            f"(Version: {skin_index.get('scoring_version', 'skin-index-v1.0.0')}, "
            f"AI Confidence: {conf_pct}%, "
            f"Verified Dimensions: {skin_index.get('available_dimensions')}/{skin_index.get('total_dimensions')})"
        )
    else:
        add_body("Skin Index: Unavailable (insufficient reliable visual measurements in capture).")
    if skin_index.get("notice"):
        add_body(f"Notice: {skin_index.get('notice')}")

    # 3. Individual Dimension Scores
    add_heading("3. VISUAL DIMENSION SCORES")
    if dimensions:
        for dim in dimensions:
            if dim.get("available") and dim.get("score") is not None:
                add_bullet(
                    dim.get("label", "Dimension"),
                    f"{dim.get('score')}/100 ({dim.get('status_label', '')}) — Confidence {int(round(float(dim.get('confidence', 0))*100))}%",
                )
            else:
                add_bullet(
                    dim.get("label", "Dimension"),
                    f"Unavailable — {dim.get('unavailable_reason') or 'Inconclusive capture condition'}",
                )
    else:
        add_body("No dimension telemetry recorded for this analysis.")

    # 4. Facial Region Observations
    add_heading("4. FACIAL REGION OBSERVATIONS")
    if regions:
        for reg in regions:
            if reg.get("visible"):
                obs = "; ".join(reg.get("observations") or []) or "Calm visible surface."
                add_bullet(
                    f"{reg.get('label', 'Region')} ({reg.get('score')}/100, {reg.get('concern_prominence', '')} prominence)",
                    f"{obs} Care: {reg.get('suggested_care', '')}",
                )
            else:
                add_bullet(
                    reg.get("label", "Region"),
                    f"Not reported — {reg.get('unavailable_reason') or 'Insufficiently visible'}",
                )
    else:
        add_body("Facial region breakdown not recorded.")

    # 5. Main Concerns
    add_heading("5. VISIBLE CONCERNS & PRIORITIES")
    if concerns:
        for idx, c in enumerate(concerns, start=1):
            add_bullet(
                f"{idx}. {c.get('concern_name')} ({c.get('severity')} · {c.get('location')})",
                f"{c.get('why_identified')} Care: {c.get('recommended_care')} Monitor: {c.get('what_to_monitor')}",
            )
    else:
        for c in detail.get("detected_concerns") or ["No elevated visual concerns detected."]:
            add_bullet("Observed", str(c))

    # 6. Personalized Recommendations
    add_heading("6. PERSONALIZED CARE RECOMMENDATIONS")
    for item in rec.get("type_specific") or []:
        add_bullet("Profile Focus", item)
    for item in rec.get("concern_specific") or []:
        add_bullet("Concern Guidance", item)

    # 7. Morning Routine
    add_heading("7. MORNING SKINCARE ROUTINE")
    am_steps = rec.get("morning_steps") or []
    if am_steps:
        for s in am_steps:
            add_bullet(
                f"Step {s.get('step_number')}: {s.get('step_name')}",
                f"{s.get('what_it_does')} How to use: {s.get('how_to_use')} Precautions: {s.get('precautions')}",
            )
    else:
        for i, step in enumerate(rec.get("morning_routine") or [], start=1):
            add_bullet(f"Step {i}", step)

    # 8. Evening Routine
    add_heading("8. EVENING SKINCARE ROUTINE")
    pm_steps = rec.get("evening_steps") or []
    if pm_steps:
        for s in pm_steps:
            add_bullet(
                f"Step {s.get('step_number')}: {s.get('step_name')}",
                f"{s.get('what_it_does')} How to use: {s.get('how_to_use')} Precautions: {s.get('precautions')}",
            )
    else:
        for i, step in enumerate(rec.get("evening_routine") or [], start=1):
            add_bullet(f"Step {i}", step)

    # 9. Ingredient Guidance
    add_heading("9. INGREDIENT INTELLIGENCE")
    if ingredients:
        for ing in ingredients:
            add_bullet(
                ing.get("name", "Ingredient"),
                f"{ing.get('purpose')} Relevance: {ing.get('personalized_relevance')} Introduce: {ing.get('how_to_introduce')}",
            )
    else:
        add_body("Use gentle, fragrance-free barrier hydration and broad-spectrum SPF 30+ daily.")

    # 10. What to Monitor Next + 30-Day Plan + Disclaimer
    add_heading("10. WHAT TO MONITOR NEXT & DISCLAIMER")
    if plan_30:
        for phase in plan_30:
            add_bullet(
                f"{phase.get('week_range')} — {phase.get('title')}",
                f"{phase.get('focus')} Watch for: {phase.get('watch_for')}",
            )
    for c in concerns[:3]:
        add_bullet(f"Monitor ({c.get('concern_name')})", c.get("what_to_monitor", ""))
    add_body(f"MEDICAL DISCLAIMER: {disclaimer}")

    # Render lines cleanly across A4/Letter portrait pages with header/footer
    page_num = 1
    per_page_y_start = 0.87
    y = per_page_y_start
    line_step_body = 0.0195
    line_step_heading = 0.030

    def _new_page() -> tuple[Any, Any]:
        fig = plt.figure(figsize=(8.27, 11.69), dpi=150)
        fig.patch.set_facecolor("#FAF8F4")
        ax = fig.add_axes([0, 0, 1, 1])
        ax.axis("off")
        # Editorial Header Bar
        ax.text(
            0.07,
            0.945,
            "SKINBEAUTY · AI SKIN INTELLIGENCE REPORT",
            fontsize=11,
            fontweight="bold",
            color="#292721",
            family="serif",
        )
        ax.text(
            0.93,
            0.945,
            f"Page {page_num}",
            fontsize=8.5,
            color="#7A6448",
            ha="right",
        )
        ax.plot([0.07, 0.93], [0.925, 0.925], color="#C5A477", linewidth=0.9)
        ax.plot([0.07, 0.93], [0.055, 0.055], color="#C5A477", linewidth=0.6)
        ax.text(
            0.07,
            0.035,
            "SKINBEAUTY Cosmetic Assessment · Non-Diagnostic · Generated on " + (created_at or "N/A"),
            fontsize=7.5,
            color="#7A6448",
        )
        return fig, ax

    with PdfPages(buf) as pdf:
        fig, ax = _new_page()
        for kind, content in lines:
            needed = line_step_heading if kind == "H" else line_step_body
            if y - needed < 0.08:
                pdf.savefig(fig, facecolor=fig.get_facecolor())
                plt.close(fig)
                page_num += 1
                fig, ax = _new_page()
                y = per_page_y_start

            if kind == "H":
                y -= 0.008
                ax.text(
                    0.07,
                    y,
                    content,
                    fontsize=10.5,
                    fontweight="bold",
                    color="#7A6448",
                    family="serif",
                )
                y -= 0.022
            elif kind == "BULLET":
                ax.text(
                    0.08,
                    y,
                    content,
                    fontsize=8.6,
                    color="#292721",
                )
                y -= line_step_body
            else:
                ax.text(
                    0.08,
                    y,
                    content,
                    fontsize=8.6,
                    color="#3D3A34",
                )
                y -= line_step_body

        pdf.savefig(fig, facecolor=fig.get_facecolor())
        plt.close(fig)

    buf.seek(0)
    return buf.read()
