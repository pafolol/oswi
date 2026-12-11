import { useRef } from "react";
import { PhoneFrame } from "@/components/DeviceFrames";
import { motion, useReducedMotion, useScroll, useTransform, type Variants } from "motion/react";
import { BlurFade } from "@/components/ui/blur-fade";
import { Pet, type PetName } from "@/components/Pet";

const FEATURES: { pet: PetName; title: string; text: string; card: string; white?: boolean }[] = [
  {
    pet: "mechanical",
    title: "Escanear proyecto",
    text: "Apunta al QR de un diseño y aparece en tu mesa, armado y a escala.",
    card: "bg-yel shadow-[0_6px_0_var(--color-yel2)] hover:shadow-[0_10px_0_var(--color-yel2)] active:shadow-[0_3px_0_var(--color-yel2)]",
  },
  {
    pet: "firmware",
    title: "74 piezas en 3D",
    text: "Pon cualquier pieza del catálogo frente a ti, gírala y mira sus medidas reales.",
    card: "bg-lav2 shadow-[0_6px_0_#cfc6f7] hover:shadow-[0_10px_0_#cfc6f7] active:shadow-[0_3px_0_#cfc6f7]",
  },
  {
    pet: "electronics",
    title: "Lupa mágica",
    text: "Tómale foto a una placa y te dice qué es cada componente, con un consejo para usarlo.",
    card: "bg-cor shadow-[0_6px_0_var(--color-cor2)] hover:shadow-[0_10px_0_var(--color-cor2)] active:shadow-[0_3px_0_var(--color-cor2)]",
    white: true,
  },
];

const lift: Variants = {
  rest: { y: 0 },
  hover: { y: -4, transition: { type: "spring", stiffness: 420, damping: 22 } },
};
const hop: Variants = {
  rest: { y: 0, scaleX: 1, scaleY: 1 },
  hover: {
    y: [0, 0, -14, 0, 0],
    scaleX: [1, 1.1, 0.92, 1.06, 1],
    scaleY: [1, 0.88, 1.12, 0.92, 1],
    transition: { duration: 0.7, times: [0, 0.18, 0.5, 0.78, 1], ease: "easeOut" },
  },
};

function Phone() {
  return (
    <PhoneFrame
      src="img/ios.jpg"
      alt="Pantalla de inicio de la app de iPhone con Chief saludando y botones de colores con las mascotas."
    />
  );
}

// Tilts and rises into place as the section scrolls in, then hovers gently.
function FloatingPhone() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "center 65%"] });
  const rotate = useTransform(scrollYProgress, [0, 1], [8, 0]);
  const y = useTransform(scrollYProgress, [0, 1], [80, 0]);
  const opacity = useTransform(scrollYProgress, [0, 0.4], [0, 1]);

  if (reduce) {
    return (
      <div className="mx-auto w-full max-w-[250px] min-[560px]:max-w-[340px]">
        <Phone />
      </div>
    );
  }
  return (
    <div ref={ref} className="relative mx-auto w-full max-w-[250px] min-[560px]:max-w-[340px]">
      <motion.div style={{ rotate, y, opacity }}>
        <motion.div
          animate={{ y: [0, -12, 0], rotate: [0, -1.2, 0] }}
          transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut" }}
        >
          <Phone />
        </motion.div>
      </motion.div>
      {/* ground shadow that breathes with the float */}
      <motion.div
        aria-hidden="true"
        className="absolute inset-x-[16%] -bottom-5 h-4 rounded-full bg-[#2a1f6a]/25 blur-lg"
        animate={{ scaleX: [1, 0.86, 1], opacity: [0.9, 0.6, 0.9] }}
        transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut" }}
      />
    </div>
  );
}

export function Ios() {
  const reduce = useReducedMotion();
  return (
    <section id="iphone" className="overflow-x-clip bg-lav py-[clamp(56px,8vw,112px)]">
      <div className="mx-auto grid max-w-(--page) grid-cols-1 items-center gap-[clamp(32px,6vw,88px)] px-[max(5vw,16px)] min-[900px]:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <FloatingPhone />

        <div>
          <BlurFade inView offset={10} direction="up">
            <p className="font-display font-extrabold text-[15px] text-pur mb-2.5">La app de iPhone</p>
            <h2 className="text-[clamp(32px,4vw,48px)]">Y luego, míralo en tu mesa.</h2>
            <p className="text-[19px] text-soft max-w-[36em] mt-3.5">
              La pandilla también vive en tu iPhone. Abre cualquier diseño en realidad aumentada, a tamaño real.
            </p>
          </BlurFade>

          <ul className="mt-[30px] grid gap-4">
            {FEATURES.map((f, i) => (
              <li key={f.title}>
                <BlurFade inView direction="left" offset={44} duration={0.55} delay={0.1 + i * 0.12}>
                  <motion.div
                    initial="rest"
                    whileHover={reduce ? undefined : "hover"}
                    whileTap={reduce ? undefined : { y: 3 }}
                    variants={reduce ? undefined : lift}
                    className={`grid grid-cols-[minmax(0,1fr)_60px] items-center gap-3.5 rounded-3xl py-[18px] pr-[18px] pl-5 transition-shadow duration-200 min-[560px]:grid-cols-[minmax(0,1fr)_84px] min-[560px]:pl-6 ${f.card} ${
                      f.white ? "text-white" : "text-ink"
                    }`}
                  >
                    <div>
                      <h3 className="text-2xl">{f.title}</h3>
                      <p className="mt-1 text-[15.5px] leading-[1.45] opacity-85">{f.text}</p>
                    </div>
                    <motion.div variants={reduce ? undefined : hop} style={{ transformOrigin: "50% 100%" }}>
                      <Pet name={f.pet} blinkOffset={i * 0.9} className="w-full" />
                    </motion.div>
                  </motion.div>
                </BlurFade>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
