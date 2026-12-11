// Vercel function: POST { image: <base64 JPEG> } -> { components: Tip[] }
// Needs ANTHROPIC_API_KEY in the Vercel project's environment variables.
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();

const schema = {
  type: "object",
  properties: {
    components: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          what: { type: "string" },
          tip: { type: "string" },
          x: { type: "number" },
          y: { type: "number" },
        },
        required: ["name", "what", "tip", "x", "y"],
        additionalProperties: false,
      },
    },
  },
  required: ["components"],
  additionalProperties: false,
};

const prompt = `Identifica los componentes electrónicos visibles en la foto (placas, chips, sensores, módulos, conectores, LEDs, resistencias, capacitores, cables importantes).
Para cada uno, máximo 8, los más relevantes:
- name: nombre corto (ej. "ESP32", "Resistencia 220 Ω", "Sensor HC-SR04")
- what: qué es y para qué sirve, una frase en español para alguien que está aprendiendo
- tip: un consejo práctico o advertencia, una frase
- x, y: centro del componente en la imagen, de 0 a 1 desde la esquina superior izquierda
Si no estás seguro de un valor (ej. el valor de una resistencia), dilo en "what" en vez de inventarlo. Si no hay componentes, devuelve una lista vacía.`;

export async function POST(request: Request): Promise<Response> {
  // ponytail: shared key shipped in the app is a speed bump, not auth. Add a Vercel rate limit / App Attest before going public.
  const key = process.env.LENS_KEY;
  if (key && request.headers.get("x-oswi-key") !== key) {
    return new Response("Forbidden", { status: 403 });
  }

  let image: unknown;
  try {
    ({ image } = await request.json());
  } catch {
    return new Response("Body must be JSON", { status: 400 });
  }
  // ~5 MB of base64 is far above a 1280 px JPEG; reject anything bigger.
  if (typeof image !== "string" || image.length === 0 || image.length > 5_000_000) {
    return new Response("Expected { image: <base64 JPEG> }", { status: 400 });
  }

  try {
    const response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema } },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
            { type: "text", text: prompt },
          ],
        },
      ],
    });
    if (response.stop_reason === "refusal") return Response.json({ components: [] });
    if (response.stop_reason !== "end_turn") return new Response(`Stopped: ${response.stop_reason}`, { status: 502 });
    const text = response.content.find((block) => block.type === "text");
    if (!text || text.type !== "text") return new Response("No answer", { status: 502 });
    return new Response(text.text, { headers: { "Content-Type": "application/json" } });
  } catch (error) {
    if (error instanceof Anthropic.APIError) {
      return new Response(`Claude API error ${error.status}`, { status: 502 });
    }
    throw error;
  }
}
