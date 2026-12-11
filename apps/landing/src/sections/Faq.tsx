import { BlurFade } from "@/components/ui/blur-fade";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

const QA = [
  {
    q: "¿Necesito saber electrónica?",
    a: "No. La guía de armado te dice qué cable va en qué pin, y la lupa mágica te explica cada componente. Si ya sabes, puedes revisar el circuito y el código completos en el modo avanzado.",
  },
  {
    q: "¿Los agentes pueden tocar mi computadora?",
    a: "No. Claude Code corre sin herramientas integradas y Codex con un sandbox de solo lectura. Solo cambian tu proyecto a través de las herramientas de OSWI, y cada mascota tiene solo las suyas.",
  },
  {
    q: "¿Ya se puede cargar el programa a la placa?",
    a: "Todavía no. Hoy el código se escribe y se compila; cargarlo a una placa conectada es lo siguiente que vamos a hacer.",
  },
  {
    q: "¿Los precios de la tienda son exactos?",
    a: "Son aproximados y se consultan al momento. No incluyen envío, impuestos, cables ni herramientas, así que revisa la tienda antes de comprar.",
  },
  {
    q: "¿En qué está hecho?",
    a: "La app de Mac usa Tauri, React y Rust, con PostgreSQL para guardar cada revisión. La de iPhone usa SwiftUI y RealityKit.",
  },
];

export function Faq() {
  return (
    <section id="preguntas" className="pt-0 pb-[clamp(56px,8vw,112px)]">
      <div className="mx-auto grid max-w-(--page) grid-cols-1 gap-[clamp(28px,5vw,72px)] px-[max(5vw,16px)] min-[900px]:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]">
        <BlurFade inView offset={10} direction="up">
          <p className="font-display font-extrabold text-[15px] text-pur mb-2.5">Preguntas</p>
          <h2 className="text-[clamp(32px,4vw,48px)]">Lo que nos preguntan.</h2>
        </BlurFade>

        <BlurFade inView offset={16} direction="up" delay={0.1}>
          <Accordion
            type="single"
            collapsible
            defaultValue="q-0"
            className="motion-reduce:**:data-[slot=accordion-content]:animate-none!"
          >
            {QA.map((item, i) => (
              <AccordionItem key={item.q} value={`q-${i}`} className="border-line">
                <AccordionTrigger className="items-center gap-4 rounded-lg py-5 font-display text-[18px] font-extrabold leading-snug hover:no-underline focus-visible:ring-pur/40 [&>svg]:size-6 [&>svg]:translate-y-0 [&>svg]:text-pur">
                  {item.q}
                </AccordionTrigger>
                <AccordionContent className="pb-5 pr-10 text-base leading-relaxed text-soft">{item.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </BlurFade>
      </div>
    </section>
  );
}
