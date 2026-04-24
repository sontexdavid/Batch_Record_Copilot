"""Generate sample CSV data for Batch Record Copilot."""
import math
import random
from datetime import datetime, timedelta
from pathlib import Path

random.seed(42)

DATA_DIR = Path(__file__).parent / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

BATCHES = [
    # (batch_id, product_id, recipe_version, shift, is_anomalous, anomaly_type, quality_pass, yield_kg)
    ("B-2024-001", "PROD-A", "v2.1", "morning", 0, None, 1, 98.4),
    ("B-2024-002", "PROD-A", "v2.1", "night",   0, None, 1, 101.2),
    ("B-2024-003", "PROD-B", "v1.4", "morning", 1, "temperature_excursion", 0, 72.1),
    ("B-2024-004", "PROD-A", "v2.1", "evening", 0, None, 1, 99.7),
    ("B-2024-005", "PROD-B", "v1.4", "morning", 0, None, 1, 103.5),
    ("B-2024-006", "PROD-A", "v2.2", "night",   1, "pH_drift",              0, 81.3),
    ("B-2024-007", "PROD-B", "v1.4", "evening", 0, None, 1, 97.8),
    ("B-2024-008", "PROD-A", "v2.2", "morning", 0, None, 1, 100.1),
    ("B-2024-009", "PROD-B", "v1.5", "night",   1, "agitator_fault",        0, 65.9),
    ("B-2024-010", "PROD-A", "v2.2", "morning", 0, None, 1, 102.3),
    ("B-2024-011", "PROD-B", "v1.5", "evening", 0, None, 1, 98.0),
    ("B-2024-012", "PROD-A", "v2.2", "morning", 0, None, 1, 99.5),
]

PHASES = ["inoculation", "growth", "production", "harvest"]
PHASE_DURATION_H = {"inoculation": 4, "growth": 12, "production": 20, "harvest": 4}

# Normal operating ranges
NORMAL = {
    "inoculation": {"temp_C": (36.8, 0.3), "pressure_bar": (1.05, 0.02), "pH": (7.1, 0.05),
                    "agitator_rpm": (120, 5), "feed_A_Lph": (0.5, 0.05), "feed_B_Lph": (0.2, 0.02)},
    "growth":      {"temp_C": (37.0, 0.2), "pressure_bar": (1.08, 0.02), "pH": (7.0, 0.05),
                    "agitator_rpm": (200, 8), "feed_A_Lph": (2.0, 0.1),  "feed_B_Lph": (0.8, 0.05)},
    "production":  {"temp_C": (36.5, 0.2), "pressure_bar": (1.10, 0.02), "pH": (6.95, 0.05),
                    "agitator_rpm": (250, 10), "feed_A_Lph": (3.5, 0.15), "feed_B_Lph": (1.2, 0.08)},
    "harvest":     {"temp_C": (20.0, 0.5), "pressure_bar": (1.02, 0.02), "pH": (7.0, 0.05),
                    "agitator_rpm": (80, 5),  "feed_A_Lph": (0.0, 0.01), "feed_B_Lph": (0.0, 0.01)},
}

EVENTS_TEMPLATES = {
    "normal": [
        ("operator", "process_check", "Routine inspection completed. All parameters nominal."),
        ("operator", "sampling",      "Sample taken for QC analysis."),
        ("engineer", "process_check", "Process parameters reviewed. Continuing as planned."),
        ("operator", "feeding",       "Scheduled feeding event executed."),
    ],
    "temperature_excursion": [
        ("operator", "alarm",         "ALARM: Temperature exceeded upper control limit (39.2°C)."),
        ("engineer", "deviation",     "Temperature excursion observed. Investigating cooling system."),
        ("engineer", "corrective",    "Cooling valve manually adjusted. Temperature trending down."),
        ("operator", "process_check", "Temperature stabilizing at 38.1°C. Batch continued under review."),
    ],
    "pH_drift": [
        ("operator", "alarm",         "ALARM: pH dropped to 6.4, below lower action limit."),
        ("engineer", "deviation",     "pH drift detected during production phase. CO2 scrubber checked."),
        ("operator", "corrective",    "Base addition initiated to correct pH."),
        ("engineer", "process_check", "pH recovering. Batch quality impact under assessment."),
    ],
    "agitator_fault": [
        ("operator", "alarm",         "ALARM: Agitator speed dropped to 40 RPM unexpectedly."),
        ("engineer", "equipment",     "Agitator motor fault detected. Maintenance called."),
        ("engineer", "equipment",     "Motor controller reset performed. Agitator restored to 220 RPM."),
        ("operator", "deviation",     "Mixing interruption documented. Batch under quality review."),
    ],
}

NOTES_TEMPLATES = {
    None: "Batch completed without incident. All in-process controls within specification. Ready for release review.",
    "temperature_excursion": (
        "Temperature excursion occurred during growth phase (peak 39.2°C for ~45 min). "
        "Root cause: chiller unit fouling. Corrective action taken. Yield below target; "
        "batch failed final QC due to cell viability impact."
    ),
    "pH_drift": (
        "pH drift observed in production phase, attributed to CO2 sparging imbalance. "
        "Manual base correction applied. Extended low-pH exposure impacted product glycosylation. "
        "Batch failed QC. CAPA initiated for CO2 control loop recalibration."
    ),
    "agitator_fault": (
        "Agitator fault during production phase caused 22-minute mixing interruption. "
        "Motor controller replaced. Inhomogeneous nutrient distribution suspected; "
        "product titer significantly below target. Batch rejected. Engineering review underway."
    ),
}


def gauss(mean, std):
    return random.gauss(mean, std)


def generate_timeseries(batch_id, start_dt, is_anomalous, anomaly_type):
    rows = []
    total_h = sum(PHASE_DURATION_H.values())
    elapsed_h = 0.0
    interval_min = 30

    for phase in PHASES:
        phase_h = PHASE_DURATION_H[phase]
        n_points = int(phase_h * 60 / interval_min)
        norms = NORMAL[phase]

        for i in range(n_points):
            t = start_dt + timedelta(hours=elapsed_h)
            t_pct = round(elapsed_h / total_h * 100, 2)
            frac = i / max(n_points - 1, 1)  # 0..1 within phase

            vals = {k: gauss(m, s) for k, (m, s) in norms.items()}

            # Inject anomaly patterns
            if is_anomalous and anomaly_type == "temperature_excursion" and phase == "growth" and 0.3 < frac < 0.6:
                vals["temp_C"] += gauss(2.5, 0.3)
            elif is_anomalous and anomaly_type == "pH_drift" and phase == "production" and frac < 0.4:
                vals["pH"] -= gauss(0.5, 0.1)
            elif is_anomalous and anomaly_type == "agitator_fault" and phase == "production" and 0.2 < frac < 0.35:
                vals["agitator_rpm"] = gauss(45, 10)

            rows.append({
                "batch_id": batch_id,
                "timestamp": t.isoformat(),
                "t_pct": t_pct,
                "phase": phase,
                "temp_C": round(vals["temp_C"], 3),
                "pressure_bar": round(vals["pressure_bar"], 4),
                "pH": round(vals["pH"], 3),
                "agitator_rpm": round(vals["agitator_rpm"], 1),
                "feed_A_Lph": round(max(0, vals["feed_A_Lph"]), 3),
                "feed_B_Lph": round(max(0, vals["feed_B_Lph"]), 3),
            })
            elapsed_h += interval_min / 60

    return rows


def main():
    batches_rows = []
    notes_rows = []
    events_rows = []
    ts_rows = []

    base_date = datetime(2024, 1, 15, 6, 0, 0)

    for idx, (bid, prod, recipe, shift, anomalous, atype, qpass, yld) in enumerate(BATCHES):
        start_dt = base_date + timedelta(days=idx * 5 + random.randint(0, 2), hours=random.randint(0, 3))
        duration_h = sum(PHASE_DURATION_H.values()) + random.uniform(-1, 2)

        batches_rows.append({
            "batch_id": bid, "product_id": prod, "recipe_version": recipe,
            "operator_shift": shift, "start_time": start_dt.isoformat(),
            "duration_h": round(duration_h, 1), "is_anomalous": anomalous,
            "anomaly_type": atype if atype else "", "quality_pass": qpass, "yield_kg": yld,
        })

        notes_rows.append({"batch_id": bid, "shift_notes": NOTES_TEMPLATES[atype]})

        event_key = atype if atype else "normal"
        event_templates = EVENTS_TEMPLATES[event_key]
        for j, (role, cat, text) in enumerate(event_templates):
            event_time = start_dt + timedelta(hours=random.uniform(2, duration_h - 1))
            events_rows.append({
                "batch_id": bid, "event_time": event_time.isoformat(),
                "actor_role": role, "event_category": cat, "event_text": text,
            })

        ts_rows.extend(generate_timeseries(bid, start_dt, anomalous, atype))

    import csv

    def write_csv(path, rows):
        with open(path, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=rows[0].keys())
            w.writeheader()
            w.writerows(rows)
        print(f"Wrote {len(rows)} rows -> {path}")

    write_csv(DATA_DIR / "caseB_batches.csv", batches_rows)
    write_csv(DATA_DIR / "caseB_notes.csv", notes_rows)
    write_csv(DATA_DIR / "caseB_events.csv", events_rows)
    write_csv(DATA_DIR / "caseB_timeseries.csv", ts_rows)
    print("Sample data generation complete.")


if __name__ == "__main__":
    main()
