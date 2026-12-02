/**
 * Offline, grounded assistant. No API key needed: intent matching over a curated
 * knowledge base + live numbers from the model metrics and Open-Meteo.
 * If /api/chat has an LLM key configured (GROQ_API_KEY on Vercel), that is used first.
 */

export interface KbEntry {
  id: string;
  keys: string[];
  answer: string;
  link?: { href: string; label: string };
}

export const KB: KbEntry[] = [
  {
    id: "what",
    keys: ["what is", "about", "smart river eye", "project", "purpose", "who", "introduce"],
    answer:
      "Smart River Eye is an early flood-detection and risk system for NGOs and government authorities. It maps surface water from Sentinel-1 radar (which sees through cloud, day or night) using a LightUNet deep-learning model, scores flood risk 0–100, monitors live river discharge and rainfall, and prepares bilingual English/Urdu WhatsApp alerts.",
  },
  {
    id: "sar",
    keys: ["sar", "radar", "sentinel", "vv", "vh", "cloud", "night", "satellite"],
    answer:
      "Sentinel-1 is a C-band synthetic aperture radar. Calm water reflects the radar pulse away from the satellite, so it looks dark, and this works through cloud and at night, which optical satellites can't do during monsoon storms. VV and VH are two polarisations. Using both helps separate water from shadows and smooth tarmac.",
  },
  {
    id: "model",
    keys: ["model", "cnn", "unet", "u-net", "architecture", "deep learning", "neural", "ai", "lightunet"],
    answer:
      "The detector is LightUNet v2: a 4-level U-Net (16-32-64-128 channels, about 0.48 M parameters) with skip connections. It is trained with a hybrid weighted cross-entropy + Dice loss to handle class imbalance (water is only about 2–6% of pixels). It is exported to ONNX and runs in your browser.",
    link: { href: "/evidence", label: "See evidence" },
  },
  {
    id: "rnn",
    keys: ["rnn", "lstm", "gru", "time series", "temporal", "sequence", "why not rnn", "why cnn", "convlstm", "transformer"],
    answer:
      "Each satellite pass is a single image taken 6–12 days apart, so finding water in it is a spatial problem, and that is what CNNs (U-Net) are built for. Time is handled separately by a small recurrent forecaster over the water-extent and rainfall series, which makes this a hybrid CNN + RNN design. A ConvLSTM was considered and rejected: with only about 5 regions and a few dozen passes it would overfit badly. Live, minute-by-minute change comes from river-discharge and rainfall feeds, not from the satellite.",
  },
  {
    id: "overfit",
    keys: ["overfit", "underfit", "generaliz", "generalis", "validation", "split", "leak", "test set", "zero-shot", "zero shot"],
    answer:
      "Overfitting is controlled by a strict geographic split. The model trains on Northal + Nebraska (USA), the decision threshold and early stopping are chosen on Florence (USA), and the model is tested once on Bangladesh, a region it has never seen. Augmentation (flips, rotations, speckle noise), dropout and weight decay add regularisation. Train, validation and test scores are reported side by side. Validation loss is tracked every epoch and training stops early when it stops improving. Zero-shot on Bangladesh the model is honestly reported next to a tuned radar-threshold baseline. The gap shows domain shift between US training regions and South Asia, which more regional training data would fix.",
    link: { href: "/analyze", label: "Run the live benchmark" },
  },
  {
    id: "risk",
    keys: ["risk score", "formula", "how is risk", "calculate", "score", "weights", "levels", "threshold"],
    answer:
      "Risk = 100 × (0.60·extent anomaly + 0.25·rising trend + 0.15·rainfall), with each term clamped to 0–1. Levels: watch ≥ 30, warning ≥ 55, danger ≥ 75. The same formula runs in Python (backend) and TypeScript (browser) and is checked against golden test cases to 1e-9. On the live monitor, discharge anomaly versus the 5-year return flow replaces the extent term.",
  },
  {
    id: "upload",
    keys: ["upload", "my image", "own image", "analyze", "analyse", "photo", "picture", "how to use"],
    answer:
      "Open Analyze and drop in an image. Sentinel-1 composites (R=VV, G=VH), single-band VV images and separate VV + VH pairs go through the AI model. Phone photos and optical images get a colour-based water index that is clearly labelled as a heuristic. You'll get water extent %, risk, confidence and an overlay. 20 held-out test images are provided for download.",
    link: { href: "/analyze", label: "Open Analyze" },
  },
  {
    id: "simulate",
    keys: ["simulate", "simulation", "what if", "storm", "manual", "control water", "scenario"],
    answer:
      "The Simulator lets you set rain intensity, drainage and the water level by hand. The risk engine re-scores every simulated hour, draws the trajectory with a 12-hour projection, animates the river cross-section and fires EN/Urdu alert previews when the level escalates. Everything there is labelled SIMULATED.",
    link: { href: "/simulate", label: "Open Simulator" },
  },
  {
    id: "monitor",
    keys: ["live", "monitor", "discharge", "glofas", "river level", "water level", "now", "current", "today", "indus", "sukkur", "kotri", "chenab", "jhelum", "kabul"],
    answer:
      "The Monitor page pulls real GloFAS v4 river discharge (with a 30-day ensemble forecast) and hourly rainfall from Open-Meteo for Pakistani rivers (Indus at Sukkur, Kotri and Attock; Kabul; Jhelum; Chenab) and other sites. It compares them with the seasonal normal and the 2- and 5-year return flows. You can also replay the 2010, 2014 and 2022 Pakistan floods.",
    link: { href: "/monitor", label: "Open Monitor" },
  },
  {
    id: "alerts",
    keys: ["alert", "whatsapp", "sms", "notify", "message", "urdu", "subscribe"],
    answer:
      "Alerts are prepared in English and Urdu and sent through a fallback chain: Meta WhatsApp Cloud API → CallMeBot → on-screen preview. Pakistani numbers are normalised to E.164 (+92…), there is a cooldown to stop spam, and every delivery is logged honestly (queued, accepted or failed, never a fake 'delivered'). In this demo, alerts are in preview mode.",
    link: { href: "/alerts", label: "Open Alerts" },
  },
  {
    id: "data",
    keys: ["dataset", "data", "etci", "training data", "labels", "ground truth", "how many"],
    answer:
      "Training uses the ETCI 2021 flood-detection dataset: Sentinel-1 VV/VH chips (256×256 px) with expert flood labels and JRC permanent-water masks across Nebraska, Northern Alabama, North Carolina (Hurricane Florence) and Bangladesh, about 35 acquisitions and roughly 36,000 labelled chips in total.",
  },
  {
    id: "limits",
    keys: ["limitation", "weakness", "accuracy", "error", "fail", "wrong", "trust", "reliable"],
    answer:
      "Honest limitations: (1) the training data has no Pakistani SAR scenes, so the Bangladesh zero-shot test is the closest proxy; (2) labels are expert interpretations, not field surveys; (3) the model maps all surface water, rivers included, and baselines are subtracted for flood risk; (4) Sentinel-1 revisits every 6–12 days, so live risk between passes comes from discharge and rain; (5) SAR measures extent, not water height.",
  },
  {
    id: "safety",
    keys: ["safe", "safety", "what should i do", "evacuat", "help", "emergency", "flood coming", "danger"],
    answer:
      "If flooding is expected: move people, documents and livestock to higher ground early; never walk or drive through moving water (15 cm can knock you over, 60 cm can float a car); switch off electricity at the mains; store clean drinking water; and follow NDMA/PDMA and Rescue 1122 instructions. In Pakistan, dial 1122 for rescue. This tool supports official warnings; it does not replace them.",
  },
  {
    id: "stack",
    keys: ["stack", "technology", "tech", "built with", "next", "fastapi", "deploy", "vercel", "onnx", "database"],
    answer:
      "Frontend: Next.js 14 + TypeScript + Tailwind + Recharts + Leaflet, deployed on Vercel. AI: PyTorch → ONNX → ONNX Runtime Web (WebAssembly, on-device). Backend: FastAPI + SQLAlchemy (SQLite/Postgres) with the alert dispatch chain. Live data: Open-Meteo (GloFAS + weather).",
  },
  {
    id: "ngo",
    keys: ["ngo", "government", "ndma", "pdma", "authority", "who uses", "benefit", "impact"],
    answer:
      "For NGOs and authorities, Smart River Eye combines all-weather satellite flood maps, live discharge-based risk and multilingual alerts in one free, browser-based tool. It needs no GPU servers and no paid APIs, and works on a phone. That bridges the gap between satellite data and community-level warnings.",
  },
];

const URDU_RE = /[؀-ۿ]/;

export const URDU_SAFETY =
  "سیلاب کی صورت میں: بروقت اونچی جگہ منتقل ہوں، بہتے پانی میں ہرگز نہ چلیں اور نہ گاڑی چلائیں، بجلی کا مین سوئچ بند کریں، صاف پانی محفوظ کریں اور این ڈی ایم اے / پی ڈی ایم اے کی ہدایات پر عمل کریں۔ ہنگامی امداد کے لیے 1122 پر کال کریں۔";

export function isUrdu(text: string) {
  return URDU_RE.test(text);
}

/** True when Urdu letters dominate, for RTL rendering. */
export function mostlyUrdu(text: string) {
  const ur = (text.match(/[؀-ۿ]/g) ?? []).length;
  const lat = (text.match(/[A-Za-z]/g) ?? []).length;
  return ur > lat;
}

export function matchKb(q: string): KbEntry | null {
  const t = q.toLowerCase();
  let best: KbEntry | null = null;
  let bestScore = 0;
  for (const e of KB) {
    let s = 0;
    for (const k of e.keys) if (t.includes(k)) s += k.length > 4 ? 2 : 1;
    if (s > bestScore) {
      best = e;
      bestScore = s;
    }
  }
  return bestScore > 0 ? best : null;
}

export const SUGGESTIONS = [
  "Why CNN and not RNN?",
  "How do you prevent overfitting?",
  "How is the risk score calculated?",
  "What is the Indus risk right now?",
  "What should I do in a flood?",
  "سیلاب میں کیا کریں؟",
];

export const SYSTEM_PROMPT = `You are the Smart River Eye assistant, embedded in a flood early-warning web app for NGOs and Pakistani authorities.
Answer concisely (max 120 words), factually, and only about floods, the app, its AI model, data, and safety.
Facts: ${KB.map((k) => k.answer).join(" ")}
If the user writes in Urdu, answer in Urdu. Never invent live numbers; say the user can check the Monitor page. For emergencies point to Rescue 1122 and NDMA/PDMA.`;
