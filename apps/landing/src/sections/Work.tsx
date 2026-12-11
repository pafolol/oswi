import { useRef } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { BlurFade } from "@/components/ui/blur-fade";
import { Pet, type PetName } from "@/components/Pet";

type WorkRow = {
  pet: PetName;
  who: string;
  title: string;
  text: string;
  bullets?: string[];
  img: string;
  alt: string;
};

const ROWS: WorkRow[] = [
  {
    pet: "chief",
    who: "Chief reparte el trabajo",
    title: "Un plan que puedes seguir",
    text: "Tu idea se vuelve tareas con dependencias. En la pestaña Equipo ves quién está trabajando, quién duerme y qué falta.",
    img: "equipo",
    alt: "Pestaña Equipo: las seis mascotas arriba y el flujo de tareas del rover, del plan a la revisión final, todas completadas.",
  },
  {
    pet: "electronics",
    who: "Electrónica conecta",
    title: "Un circuito que se revisa solo",
    text: "Cada pieza con sus pines reales y cada cable con su color. Al terminar corren las reglas eléctricas.",
    bullets: ["Arduino, ESP32, sensores, motores y más", "Si hay un error, se crea una tarea para corregirlo"],
    img: "circuito",
    alt: "Vista de circuito del rover: Arduino Nano, driver de motores, dos motores, tres sensores ultrasónicos, baterías e interruptores, con el aviso “No wiring problems found”.",
  },
  {
    pet: "firmware",
    who: "Firmware programa",
    title: "Código ordenado, listo para compilar",
    text: "Configuración aparte, un archivo por módulo y comentarios que te dicen qué pin es qué. Lo compilas con un botón para encontrar errores antes de cargarlo a la placa.",
    img: "codigo",
    alt: "Vista de código del rover con los archivos config.h, sonar.h, sonar.cpp, rover.ino y README, y el botón Compile.",
  },
  {
    pet: "mechanical",
    who: "Mecánica acomoda las piezas",
    title: "Ármalo paso a paso",
    text: "Primero juntas las piezas con una lista para palomear. Después, cada paso te dice qué cable va en qué pin, con el modelo 3D al lado.",
    img: "guia",
    alt: "Guía de armado del rover, paso 1 de 58: lista de piezas para palomear junto al modelo 3D.",
  },
  {
    pet: "economist",
    who: "El asesor hace cuentas",
    title: "Sabes cuánto cuesta antes de comprar",
    text: "Cada pieza con su rango de precio y enlaces a varias tiendas. Pregúntale al asesor cuánto sale todo o cómo hacerlo más barato.",
    bullets: ["El rover de ejemplo sale entre $43 y $78", "Los precios son aproximados; revisa la tienda"],
    img: "tienda",
    alt: "Tienda del rover con un total de 43 a 78 dólares, tarjetas de cada pieza con precios por tienda y el asesor de compras a la derecha.",
  },
];

// The pet waves hello once, when its row scrolls into view.
function Who({ pet, label }: { pet: PetName; label: string }) {
  const reduce = useReducedMotion();
  return (
    <div className="mb-3.5 flex items-center gap-3">
      <motion.div
        className="w-[54px]"
        style={{ transformOrigin: "50% 90%" }}
        whileInView={reduce ? undefined : { rotate: [0, -14, 11, -7, 3, 0] }}
        viewport={{ once: true, margin: "-120px" }}
        transition={{ duration: 0.8, delay: 0.35, ease: "easeInOut" }}
      >
        <Pet name={pet} />
      </motion.div>
      <span className="font-display text-[15px] font-extrabold text-soft">{label}</span>
    </div>
  );
}

// Like the static page: rows 1, 3, 5 put the screenshot on the left, rows 2 and 4 on the right.
// The screenshot always takes the wider (7fr) column; below 760px it goes first.
function Row({ row, shotLeft }: { row: WorkRow; shotLeft: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [24, -24]);

  return (
    <div
      data-snap
      ref={ref}
      className={`mt-[clamp(48px,6vw,80px)] grid grid-cols-1 items-center gap-10 min-[760px]:gap-[clamp(28px,5vw,72px)] ${
        shotLeft
          ? "min-[760px]:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]"
          : "min-[760px]:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
      }`}
    >
      <motion.div
        className={`order-first ${shotLeft ? "" : "min-[760px]:order-last"}`}
        initial={reduce ? false : { opacity: 0, scale: 0.96 }}
        whileInView={reduce ? undefined : { opacity: 1, scale: 1 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
      >
        <motion.div
          style={reduce ? undefined : { y }}
          className="overflow-hidden rounded-[20px] border border-line bg-[#f2f3f7] shadow-[0_24px_60px_-24px_#2a1f6a40]"
        >
          <img
            src={`img/${row.img}.jpg`}
            width={1600}
            height={1000}
            loading="lazy"
            decoding="async"
            alt={row.alt}
            className="block h-auto w-full"
          />
        </motion.div>
      </motion.div>

      <BlurFade inView direction={shotLeft ? "left" : "right"} offset={28} duration={0.6}>
        <Who pet={row.pet} label={row.who} />
        <h3 className="text-[clamp(26px,2.8vw,34px)]">{row.title}</h3>
        <p className="mt-3 text-soft">{row.text}</p>
        {row.bullets && (
          <ul className="mt-3.5 grid gap-2">
            {row.bullets.map((b) => (
              <li key={b} className="flex items-baseline gap-2.5 text-base">
                <span aria-hidden="true" className="size-[9px] shrink-0 -translate-y-0.5 rounded-full bg-pur" />
                {b}
              </li>
            ))}
          </ul>
        )}
      </BlurFade>
    </div>
  );
}

export function Work() {
  return (
    <section id="trabajo" className="overflow-x-clip pt-0 pb-[clamp(56px,8vw,112px)]">
      <div className="mx-auto max-w-(--page) px-[max(5vw,16px)]">
        <BlurFade inView offset={10} direction="up">
          <p className="font-display font-extrabold text-[15px] text-pur mb-2.5">Míralos trabajar</p>
          <h2 className="text-[clamp(32px,4vw,48px)]">Del “quiero un rover” a algo que puedes armar.</h2>
        </BlurFade>
        {ROWS.map((row, i) => (
          <Row key={row.img} row={row} shotLeft={i % 2 === 0} />
        ))}
      </div>
    </section>
  );
}
