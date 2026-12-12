/**
 * Planes de OSWI: UN solo archivo editable.
 *
 * Los precios, créditos y límites de OSWI Cloud son DE DEMOSTRACIÓN: aún no se
 * cobra nada ni existe el servicio alojado. Cámbialos aquí cuando se decidan.
 * `price: null` se muestra como "Precio por definir".
 */

export type Price = { amount: string; currency: string; period: string } | null;

export type Availability = "disponible" | "en-camino" | "proximamente";

export interface Plan {
  id: "local" | "cloud-maker" | "cloud-pro" | "cloud-team";
  name: string;
  /** Color de la tarjeta, según los pares --color-*(-d) de index.css */
  tone: "chief" | "mechanical" | "firmware" | "quality";
  tagline: string;
  availability: Availability;
  price: Price;
  /** Texto sobre qué pagas aparte del plan. */
  youPay: string;
  /** null si el plan no incluye créditos */
  credits: string | null;
  points: string[];
  highlight?: string;
}

export const DEMO_NOTE = "Precios de demostración: todavía no se cobra nada y OSWI Cloud aún no está abierto.";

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
    price: { amount: "0", currency: "USD", period: "siempre" },
    youPay: "Tu propia suscripción de IA (Claude o ChatGPT).",
    credits: null,
    points: ["App de escritorio OSWI para Mac", "Los agentes corren con tus CLIs instalados", "Tu proyecto se queda en tu computadora"],
  },
  {
    id: "cloud-maker",
    name: "Cloud Maker",
    tone: "mechanical",
    tagline: "OSWI elige y ejecuta los modelos por ti.",
    availability: "proximamente",
    price: { amount: "19", currency: "USD", period: "al mes" },
    youPay: "Solo la cuota mensual: sin llaves ni suscripciones aparte.",
    credits: "500 créditos al mes",
    points: ["Cada rol usa el modelo que mejor le funciona", "Hasta 3 agentes trabajando a la vez", "Renders fotorealistas hechos en la nube", "Publica y haz fork en la Comunidad"],
  },
  {
    id: "cloud-pro",
    name: "Cloud Pro",
    tone: "firmware",
    tagline: "Tu propio servidor donde viven tus agentes.",
    availability: "proximamente",
    price: { amount: "49", currency: "USD", period: "al mes" },
    youPay: "Cuota mensual; el servidor va incluido.",
    credits: "2,500 créditos al mes",
    highlight: "Servidor propio",
    points: [
      "Un VPS dedicado para ti (2 vCPU, 4 GB, 80 GB)",
      "Tus agentes siguen trabajando con la Mac apagada",
      "Hasta 6 agentes a la vez, CAD pesado y renders en tu servidor",
      "Historial de qué modelo rinde mejor en tus proyectos",
    ],
  },
  {
    id: "cloud-team",
    name: "Cloud Team",
    tone: "quality",
    tagline: "Un estudio completo para varias personas.",
    availability: "proximamente",
    price: { amount: "99", currency: "USD", period: "al mes, hasta 5 personas" },
    youPay: "Cuota mensual del equipo; el servidor va incluido.",
    credits: "8,000 créditos al mes",
    points: ["Servidor compartido de 4 vCPU y 8 GB", "Espacio de trabajo y forks privados del equipo", "Hasta 10 agentes a la vez", "Soporte prioritario"],
  },
];

export type Cell = boolean | "proximamente" | string;

export interface Row {
  label: string;
  /** valor por plan, en el mismo orden que PLANS */
  values: [Cell, Cell, Cell, Cell];
}

/** Lo que existe hoy va como true; lo que depende de OSWI Cloud va como "proximamente". */
export const ROWS: Row[] = [
  { label: "Categorías de producto: muebles, piezas impresas, mecanismos, textil, robots", values: [true, true, true, true] },
  { label: "Exportación CAD: STL, STEP, 3MF y contornos DXF", values: [true, true, true, true] },
  { label: "Agentes que ven el diseño desde seis lados", values: [true, true, true, true] },
  { label: "Usa tu Claude Code o Codex instalado", values: [true, false, false, false] },
  { label: "Modelos elegidos y ejecutados por OSWI", values: [false, "proximamente", "proximamente", "proximamente"] },
  { label: "Créditos incluidos cada mes", values: [false, "500", "2,500", "8,000"] },
  { label: "Agentes trabajando a la vez", values: ["3", "3", "6", "10"] },
  { label: "Tu propio VPS para tus agentes", values: [false, false, "proximamente", "proximamente"] },
  { label: "Los agentes siguen con tu Mac apagada", values: [false, false, "proximamente", "proximamente"] },
  { label: "Renders fotorealistas en la nube", values: [false, "proximamente", "proximamente", "proximamente"] },
  { label: "Espacio de trabajo y forks privados de equipo", values: [false, false, false, "proximamente"] },
  { label: "Comunidad: publicar, explorar y hacer fork", values: ["proximamente", "proximamente", "proximamente", "proximamente"] },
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
