export interface BatchSummary {
  batch_id: string;
  product_id: string;
  recipe_version: string;
  operator_shift: string;
  start_time: string;
  duration_h: number;
  is_anomalous: number;
  anomaly_type: string | null;
  quality_pass: number;
  yield_kg: number;
}

export interface PhaseWindow {
  phase: string;
  start: string;
  end: string;
  t_pct_start: number;
  t_pct_end: number;
}

export interface TimeseriesPoint {
  timestamp: string;
  t_pct: number;
  phase: string;
  temp_C: number;
  pressure_bar: number;
  pH: number;
  agitator_rpm: number;
  feed_A_Lph: number;
  feed_B_Lph: number;
}

export interface BatchDetail {
  meta: Record<string, unknown> & {
    batch_id: string;
    product_id: string;
    recipe_version: string;
    operator_shift: string;
    start_time: string;
    duration_h: number;
    is_anomalous: number;
    anomaly_type: string | null;
    root_cause_label?: string | null;
    quality_pass: number;
    yield_kg: number;
  };
  note: string;
  raw_events: Array<{
    event_time: string;
    actor_role: string;
    event_category: string;
    event_text: string;
  }>;
  phase_windows: PhaseWindow[];
  timeseries: TimeseriesPoint[];
}

export interface ExtractedEvent {
  text_source: string;
  category: string;
  severity: "low" | "medium" | "high";
  affected_unit: string;
  summary_de: string;
  phase?: string | null;
  t_pct_estimate?: number | null;
  event_time?: string | null;
  phase_source?: "timestamp" | "heuristic" | null;
}

export interface GroundTruthScore {
  n_extracted: number;
  n_ground_truth: number;
  match_rate: number;
  ground_truth_events: Array<{
    event_time: string;
    actor_role: string;
    event_text: string;
  }>;
}

export interface Deviation {
  phase: string;
  sensor: string;
  batch_mean: number;
  golden_mean: number;
  golden_std: number;
  z_score: number;
  direction: "high" | "low";
}

export interface RCA {
  hypothesis: string;
  confidence: "low" | "medium" | "high";
  supporting_evidence: string[];
  open_questions: string[];
}

export interface AnalysisPayload {
  batch_id: string;
  extracted_events: ExtractedEvent[];
  deviations: Deviation[];
  rca: RCA;
  ground_truth_score?: GroundTruthScore;
  provider: string;
  model: string;
  created_at: string;
  cached: boolean;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  isStreaming?: boolean;
}

export interface Settings {
  provider: "ollama" | "openrouter";
  ollama_model: string;
  openrouter_model: string;
  has_openrouter_key: boolean;
  updated_at: string;
}
