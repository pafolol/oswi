import { useRef } from "react";
import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from "motion/react";
import { BlurFade } from "@/components/ui/blur-fade";

const STEPS = [
  {
    title: "Describe tu idea",
    text: "“Un rover que esquive obstáculos, cueste menos de $100 y se arme con piezas fáciles de conseguir.” Elige Claude Code o Codex, y si quieres revisar el plan o dejarlo en piloto automático.",
  },
  {
    title: "La pandilla lo diseña",
    text: "Chief reparte el trabajo y cada mascota hace su parte en vivo. Si las reglas encuentran un error, se corrige solo.",
  },
  {
    title: "Míralo y ármalo",
    text: "Compártelo con un QR para verlo en tu mesa con el iPhone, compra las piezas y sigue la guía paso a paso.",
  },
];

// Track between two number circles; the purple fill is drawn by scroll progress (desktop only).
function Segment({ progress, from, to }: { progress: MotionValue<number>; from: number; to: number }) {
  const reduce = useReducedMotion();
  const scaleX = useTransform(progress, [from, to], [0, 1], { clamp: true });
  return (
    <span aria-hidden="true" className="ml-2 -mr-3.5 hidden h-1.5 flex-1 overflow-hidden rounded-full bg-lav2 min-[900px]:block">
      <motion.span
        className="block size-full origin-left rounded-full bg-pur"
        style={{ scaleX: reduce ? 1 : scaleX }}
      />
    </span>
  );
}

export function How() {
  const ref = useRef<HTMLOListElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 80%", "end 50%"] });

  return (
    <section id="como-funciona" className="bg-white py-[clamp(56px,8vw,112px)]">
      <div className="mx-auto max-w-(--page) px-[max(5vw,16px)]">
        <BlurFade inView offset={10} direction="up">
          <p className="font-display font-extrabold text-[15px] text-pur mb-2.5">Cómo funciona</p>
          <h2 className="text-[clamp(32px,4vw,48px)]">Tres pasos. Tú solo escribes el primero.</h2>
        </BlurFade>

        <ol ref={ref} className="mt-10 grid grid-cols-1 gap-[22px] min-[900px]:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <BlurFade inView direction="up" offset={20} delay={i * 0.14} className="flex h-full flex-col">
                <div className="flex items-center">
                  <span
                    aria-hidden="true"
                    className="grid size-10 shrink-0 place-items-center rounded-full bg-pur font-display text-[19px] font-black text-white"
                  >
                    {i + 1}
                  </span>
                  {i < STEPS.length - 1 && <Segment progress={scrollYProgress} from={i * 0.5} to={i * 0.5 + 0.5} />}
                </div>
                <div className="mt-4 flex-1 rounded-3xl bg-lav p-6">
                  <h3 className="text-[22px]">
                    <span className="sr-only">Paso {i + 1}: </span>
                    {s.title}
                  </h3>
                  <p className="mt-1.5 text-[15.5px] text-soft">{s.text}</p>
                </div>
              </BlurFade>
            </li>
          ))}
        </ol>

        <motion.div
          className="mt-7 overflow-hidden rounded-[20px] border border-line bg-[#f2f3f7] shadow-[0_24px_60px_-24px_#2a1f6a40]"
          initial={reduce ? false : { opacity: 0, scale: 0.92 }}
          whileInView={reduce ? undefined : { opacity: 1, scale: 1 }}
          viewport={{ once: true, margin: "-100px" }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        >
          <img
            src="img/inicio.jpg"
            width={1600}
            height={1000}
            loading="lazy"
            decoding="async"
            alt="Pantalla de inicio de la app de Mac: las mascotas arriba, la pregunta “What do you want to make?”, el cuadro para describir el producto y ejemplos."
            className="block h-auto w-full"
          />
        </motion.div>
      </div>
    </section>
  );
}
