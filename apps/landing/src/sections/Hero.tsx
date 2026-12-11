import type { PointerEvent } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { MacFrame, PhoneFrame } from "@/components/DeviceFrames";
import { Pet, PETS } from "@/components/Pet";
import { BlurFade } from "@/components/ui/blur-fade";
import { Button } from "@/components/ui/button";

const POP = { type: "spring", stiffness: 420, damping: 14, mass: 0.7 } as const;
const FOCUS = "focus-visible:ring-pur focus-visible:ring-offset-2";
const MAX_TILT = 6; // degrees

function Blob({ className, drift, duration }: { className: string; drift: [number, number]; duration: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      aria-hidden="true"
      className={`pointer-events-none absolute -z-10 rounded-full blur-3xl ${className}`}
      animate={reduce ? undefined : { x: [0, drift[0], 0], y: [0, drift[1], 0] }}
      transition={{ duration, repeat: Infinity, ease: "easeInOut" }}
    />
  );
}

export function Hero() {
  const reduce = useReducedMotion();

  // Pointer tilt for the device group (mouse only, springs back on leave).
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const spring = { stiffness: 110, damping: 16, mass: 0.5 };
  const rotateY = useSpring(useTransform(px, [-0.5, 0.5], [-MAX_TILT, MAX_TILT]), spring);
  const rotateX = useSpring(useTransform(py, [-0.5, 0.5], [MAX_TILT, -MAX_TILT]), spring);

  const onMove = (e: PointerEvent<HTMLElement>) => {
    if (reduce || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    px.set((e.clientX - r.left) / r.width - 0.5);
    py.set((e.clientY - r.top) / r.height - 0.5);
  };
  const onLeave = () => {
    px.set(0);
    py.set(0);
  };

  return (
    <header
      id="top"
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      className="relative isolate overflow-hidden bg-gradient-to-b from-white to-lav pt-[clamp(56px,8vw,112px)] min-[1000px]:flex min-[1000px]:min-h-[calc(100svh-64px)] min-[1000px]:items-center min-[1000px]:py-[clamp(32px,5vh,64px)]"
    >
      <Blob className="top-8 right-[-4%] size-[min(440px,30vw)] bg-pur/20" drift={[-24, 18]} duration={14} />
      <Blob className="bottom-[12%] left-[-8%] size-[300px] bg-yel/35" drift={[20, -16]} duration={17} />
      <Blob className="top-[32%] right-[22%] size-[240px] bg-cor/20" drift={[-14, -20]} duration={12} />

      <div className="mx-auto grid w-full max-w-(--page) px-[max(5vw,16px)] min-[1600px]:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)] text-center min-[1000px]:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] min-[1000px]:items-center min-[1000px]:gap-12 min-[1000px]:text-left">
        <div>
          {/* pets: pop in one by one, then hop in a loop */}
          <div aria-hidden="true" className="mb-5 flex items-end justify-center min-[1000px]:ml-1.5 min-[1000px]:justify-start">
            {PETS.map((name, i) => (
              <motion.div
                key={name}
                className="-mx-1.5 w-[clamp(58px,9vw,104px)] min-[1000px]:w-[clamp(58px,5.6vw,84px)] min-[1600px]:w-[92px]"
                style={{ originY: 1 }}
                initial={reduce ? false : { opacity: 0, scale: 0.2, y: 28 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ ...POP, delay: 0.1 + i * 0.09 }}
              >
                <motion.div
                  animate={reduce ? undefined : { y: [0, 0, -12, 0] }}
                  transition={{
                    duration: 2.4,
                    times: [0, 0.7, 0.82, 1],
                    ease: ["linear", "easeOut", "easeIn"],
                    repeat: Infinity,
                    delay: 1.3 + i * 0.18,
                  }}
                >
                  <Pet name={name} blinkOffset={i * 0.7} />
                </motion.div>
              </motion.div>
            ))}
          </div>

          {/* speech bubble: pops after the pets, with a little wobble */}
          <motion.div
            className="relative mb-[18px] inline-block rounded-[20px] bg-pur px-5 py-3 font-display text-[clamp(18px,2vw,22px)] font-black text-white shadow-[0_8px_20px_#6d4df233] before:absolute before:-top-1.5 before:left-1/2 before:-ml-2 before:size-4 before:rotate-45 before:rounded-[3px] before:bg-pur min-[1000px]:before:left-9 min-[1000px]:before:ml-0"
            style={{ originX: 0.15, originY: 1, rotate: -2 }}
            initial={reduce ? false : { opacity: 0, scale: 0, rotate: -14 }}
            animate={
              reduce
                ? undefined
                : { opacity: 1, scale: [0, 1.12, 0.97, 1], rotate: [-14, 3, -4, -2] }
            }
            transition={{ duration: 0.65, delay: 0.75, times: [0, 0.5, 0.8, 1], ease: "easeOut" }}
          >
            ¡Hola! ¿Qué armamos hoy?
          </motion.div>

          <BlurFade delay={0.35} direction="up" offset={14} blur="8px" duration={0.6}>
            <h1 className="mx-auto max-w-[12em] text-[clamp(40px,6vw,72px)] min-[1000px]:mx-0 min-[1000px]:text-[clamp(44px,4.6vw,66px)] min-[1600px]:text-[clamp(66px,4vw,84px)]">
              Conoce a tu equipo de ingeniería.
            </h1>
          </BlurFade>
          <BlurFade delay={0.45} direction="up" offset={14} blur="8px" duration={0.6}>
            <p className="mx-auto mt-3.5 max-w-[36em] text-[19px] text-pretty text-soft min-[1000px]:mx-0">
              Describe lo que quieres construir. Nueve mascotas de IA lo diseñan en tu Mac: el 3D, el circuito, el código y la guía de armado. Luego lo ves en tu mesa con el iPhone.
            </p>
          </BlurFade>
          <BlurFade delay={0.55} direction="up" offset={14} blur="8px" duration={0.6}>
            <div className="mt-7 flex flex-wrap justify-center gap-3 min-[1000px]:justify-start">
              <Button asChild variant="chunky" size="chunky" className={FOCUS}>
                <a href="#como-funciona">Ver cómo funciona</a>
              </Button>
              <Button asChild variant="chunky-soft" size="chunky" className={FOCUS}>
                <a href="#iphone">La app de iPhone</a>
              </Button>
            </div>
            <p className="mt-3.5 text-sm text-soft">Hecho en un hackathon · macOS + iOS</p>
          </BlurFade>
        </div>

        {/* devices: Mac rises in, iPhone slides in, group tilts toward the mouse */}
        <div className="relative mx-auto mt-[84px] w-full max-w-[1040px] min-[561px]:mt-[clamp(40px,6vw,72px)] min-[1000px]:-mr-[4vw] min-[1000px]:mt-0 min-[1000px]:max-w-none">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-1/2 -z-10 size-[min(760px,120%)] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,#6d4df238,transparent)]"
          />
          <motion.div
            className="relative pr-[18%] min-[561px]:pr-[12%]"
            style={{ rotateX, rotateY, transformPerspective: 1400, transformStyle: "preserve-3d" }}
          >
            <motion.div
              initial={reduce ? false : { opacity: 0, y: 56, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: "spring", stiffness: 90, damping: 18, delay: 0.45 }}
            >
              <MacFrame
                priority
                src="img/producto.jpg"
                alt="La app de Mac mostrando el rover autónomo en 3D con el aviso “No wiring problems found” y las tarjetas de cada mascota a la derecha."
              />
            </motion.div>

            <motion.div
              className="absolute right-0 bottom-[18px] w-[30%] min-[561px]:w-[24%]"
              style={{ z: 40 }}
              initial={reduce ? false : { opacity: 0, x: 72 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ type: "spring", stiffness: 80, damping: 16, delay: 0.75 }}
            >
              <motion.div
                animate={reduce ? undefined : { y: [0, -8, 0] }}
                transition={{ duration: 5, repeat: Infinity, ease: "easeInOut", delay: 1.6 }}
              >
                <PhoneFrame
                  priority
                  src="img/ios.jpg"
                  alt="La app de iPhone: Chief dice “¡Hola! ¿Qué armamos hoy?” y abajo hay botones para escanear un proyecto, ver 74 piezas en 3D y la lupa mágica."
                />
              </motion.div>
            </motion.div>
          </motion.div>
        </div>
      </div>
    </header>
  );
}
