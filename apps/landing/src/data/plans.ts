/**
 * Planes de OSWI: UN solo archivo editable.
 *
 * Precios, créditos y límites viven aquí. `null` significa "por definir" y la
 * página muestra "Precio por definir". Para fijar un precio:
 *   price: { amount: "9", currency: "USD", period: "al mes" }
 * Para fijar créditos o límites: credits: "500 créditos al mes", limits: ["..."].
 */

export type Price = { amount: string; currency: string; period: string } | null;

export type Availability = "disponible" | "en-camino" | "proximamente";

export interface Plan {
  id: "local" | "nube-llave" | "cloud";
  name: string;
  /** Color de la tarjeta, según los pares --color-*(-d) de index.css */
  tone: "chief" | "mechanical" | "firmware";
  tagline: string;
  availability: Availability;
  /** null = por definir */
  price: Price;
  /** Texto sobre qué pagas aparte del plan. */
  youPay: string;
  /** null = por definir (solo aplica si el plan incluye créditos) */
  credits: string | null;
  /** null = por definir */
  limits: string[] | null;
  points: string[];
}

export const AVAILABILITY_LABEL: Record<Availability, string> = {
  disponible: "Disponible",
  "en-camino": "En camino",
  proximamente: "Próximamente",
};

export const PLANS: Plan[] = [
  {
    id: "local",
    name: "Local",
    tone: "chief",
    tagline: "Usa el Claude Code o Codex que ya tienes en tu Mac.",
    availability: "disponible",
    price: null,
    youPay: "Tu propia suscripción de IA (Claude o ChatGPT).",
    credits: null,
    limits: null,
    points: ["App de escritorio OSWI para Mac", "Los agentes corren con tus CLIs instalados", "Tu proyecto se queda en tu computadora"],
  },
  {
    id: "nube-llave",
    name: "Nube con tu llave",
    tone: "mechanical",
    tagline: "Inferencia en la nube con tu propia llave de API.",
    availability: "en-camino",
    price: null,
    youPay: "Al proveedor (Anthropic, OpenAI u OpenRouter) por los tokens que uses.",
    credits: null,
    limits: null,
    points: ["Anthropic, OpenAI y OpenRouter", "La llave se guarda en el Llavero de macOS", "Cambias entre Local y Nube en Ajustes"],
  },
  {
    id: "cloud",
    name: "OSWI Cloud",
    tone: "firmware",
    tagline: "OSWI elige y ejecuta los modelos por ti.",
    availability: "proximamente",
    price: null,
    youPay: "Una cuota mensual con créditos incluidos.",
    credits: null,
    limits: null,
    points: ["Sin llaves ni suscripciones aparte", "Créditos incluidos cada mes", "Requiere un servicio alojado que aún no existe"],
  },
];

export type Cell = boolean | "proximamente";

export interface Row {
  label: string;
  note?: string;
  /** valor por plan, en el mismo orden que PLANS */
  values: [Cell, Cell, Cell];
}

/** Solo lo que existe hoy en el código; lo demás va como "proximamente". */
export const ROWS: Row[] = [
  { label: "Categorías de producto: muebles, piezas impresas, mecanismos, textil, robots", values: [true, true, true] },
  { label: "Exportación CAD: STL, STEP, 3MF y contornos DXF", values: [true, true, true] },
  { label: "Agentes que ven el diseño desde seis lados", values: [true, true, true] },
  { label: "Local primero: tu proyecto vive en tu Mac", values: [true, true, true] },
  { label: "Comunidad: publicar, explorar y bifurcar", values: [true, true, true] },
  { label: "Usa tu Claude Code o Codex instalado", values: [true, false, false] },
  { label: "Llave propia de Anthropic, OpenAI u OpenRouter", values: [false, true, false] },
  { label: "Modelos elegidos y ejecutados por OSWI", values: [false, false, "proximamente"] },
  { label: "Créditos incluidos cada mes", values: [false, false, "proximamente"] },
];

export const COMMUNITY = {
  title: "Comunidad",
  intro: "Un proyecto terminado no tiene que quedarse en tu Mac.",
  steps: [
    { title: "Publica", text: "Comparte tu producto con su diseño y sus piezas." },
    { title: "Explora", text: "Mira lo que armaron otras personas." },
    { title: "Bifurca", text: "Haz tu propia copia de un proyecto." },
    { title: "Modifica con tus agentes", text: "Cambia medidas o materiales y deja que tu equipo rehaga el resto." },
  ],
};
