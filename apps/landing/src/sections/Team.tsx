import { motion, useReducedMotion, type Variants } from "motion/react";
import { BlurFade } from "@/components/ui/blur-fade";
import { Pet, type PetName } from "@/components/Pet";

// Full literal class strings so Tailwind can see them: card colour, chunky bottom edge that grows on hover and sinks on press.
const CARD: Record<PetName, string> = {
  chief:
    "bg-chief shadow-[0_6px_0_var(--color-chief-d)] hover:shadow-[0_10px_0_var(--color-chief-d)] active:shadow-[0_3px_0_var(--color-chief-d)]",
  electronics:
    "bg-electronics shadow-[0_6px_0_var(--color-electronics-d)] hover:shadow-[0_10px_0_var(--color-electronics-d)] active:shadow-[0_3px_0_var(--color-electronics-d)]",
  mechanical:
    "bg-mechanical shadow-[0_6px_0_var(--color-mechanical-d)] hover:shadow-[0_10px_0_var(--color-mechanical-d)] active:shadow-[0_3px_0_var(--color-mechanical-d)]",
  firmware:
    "bg-firmware shadow-[0_6px_0_var(--color-firmware-d)] hover:shadow-[0_10px_0_var(--color-firmware-d)] active:shadow-[0_3px_0_var(--color-firmware-d)]",
  quality:
    "bg-quality shadow-[0_6px_0_var(--color-quality-d)] hover:shadow-[0_10px_0_var(--color-quality-d)] active:shadow-[0_3px_0_var(--color-quality-d)]",
  economist:
    "bg-economist shadow-[0_6px_0_var(--color-economist-d)] hover:shadow-[0_10px_0_var(--color-economist-d)] active:shadow-[0_3px_0_var(--color-economist-d)]",
};

const MATES: { pet: PetName; name: string; role: string; text: string }[] = [
  { pet: "chief", name: "Chief", role: "El capitán", text: "Lee tu idea, la convierte en tareas y las reparte. Si quieres, espera a que apruebes el plan." },
  { pet: "electronics", name: "Electrónica", role: "La de los cables", text: "Elige las piezas, conecta cada pin y pasa las reglas eléctricas antes de dar el visto bueno." },
  { pet: "mechanical", name: "Mecánica", role: "La del casco", text: "Diseña el chasis, los soportes y las ruedas, y acomoda todo en el ensamblaje 3D." },
  { pet: "firmware", name: "Firmware", role: "El de los audífonos", text: "Escribe el programa para Arduino o ESP32, separado en archivos y con comentarios por pin." },
  { pet: "quality", name: "Quality", role: "El que todo revisa", text: "Revisa el diseño, el código y el presupuesto. Si algo falla, abre una tarea para corregirlo." },
  { pet: "economist", name: "Asesor", role: "El de las monedas", text: "Busca cuánto cuesta cada pieza y dónde comprarla, y te responde cuánto vas a gastar." },
];

// Parent card labels: rest / hover. The pet child reacts to the same labels.
const lift: Variants = {
  rest: { y: 0 },
  hover: { y: -4, transition: { type: "spring", stiffness: 420, damping: 22 } },
};
// Squash (anticipation) -> stretch (take-off) -> land -> settle.
const hop: Variants = {
  rest: { y: 0, scaleX: 1, scaleY: 1 },
  hover: {
    y: [0, 0, -16, 0, 0],
    scaleX: [1, 1.1, 0.92, 1.06, 1],
    scaleY: [1, 0.88, 1.12, 0.92, 1],
    transition: { duration: 0.7, times: [0, 0.18, 0.5, 0.78, 1], ease: "easeOut" },
  },
};

export function Team() {
  const reduce = useReducedMotion();
  return (
    <section id="equipo" className="py-[clamp(56px,8vw,112px)]">
      <div className="mx-auto max-w-(--page) px-[max(5vw,16px)]">
        <BlurFade inView offset={10} direction="up">
          <p className="font-display font-extrabold text-[15px] text-pur mb-2.5">La pandilla</p>
          <h2 className="text-[clamp(32px,4vw,48px)]">Cada uno sabe hacer una cosa muy bien.</h2>
          <p className="text-[19px] text-soft max-w-[36em] mt-3.5">
            Trabajan en paralelo sobre el mismo diseño y solo lo cambian con herramientas que se revisan. Tú ves en vivo qué hizo cada uno.
          </p>
        </BlurFade>

        <ul className="mt-10 grid grid-cols-1 gap-[18px] min-[560px]:grid-cols-2 min-[900px]:grid-cols-3">
          {MATES.map((m, i) => (
            <li key={m.pet} className="h-full">
              <BlurFade inView direction="up" offset={18} delay={(i % 3) * 0.08 + Math.floor(i / 3) * 0.1} className="h-full">
                <motion.article
                  initial="rest"
                  whileHover={reduce ? undefined : "hover"}
                  whileTap={reduce ? undefined : { y: 3 }}
                  variants={reduce ? undefined : lift}
                  className={`grid h-full grid-cols-[96px_minmax(0,1fr)] items-center gap-x-[18px] gap-y-1 rounded-[26px] px-[22px] pt-[22px] pb-6 text-ink transition-shadow duration-200 ${CARD[m.pet]}`}
                >
                  <motion.div
                    variants={reduce ? undefined : hop}
                    style={{ transformOrigin: "50% 100%" }}
                    className="row-span-2 w-24"
                  >
                    <Pet name={m.pet} blinkOffset={i * 0.7} className="w-full" />
                  </motion.div>
                  <h3 className="self-end text-2xl">{m.name}</h3>
                  <p className="self-start font-display text-sm font-extrabold opacity-75">{m.role}</p>
                  <p className="col-span-full mt-3 text-[15.5px] leading-normal">{m.text}</p>
                </motion.article>
              </BlurFade>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
