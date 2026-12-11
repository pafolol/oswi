import { useRef } from "react";
import { motion, useInView, useReducedMotion } from "motion/react";
import { Button } from "@/components/ui/button";
import { Pet, PETS } from "@/components/Pet";

export function Closing() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const inView = useInView(ref, { once: true, margin: "-20% 0px" });

  return (
    <section data-snap className="overflow-hidden rounded-t-[clamp(28px,5vw,56px)] bg-pur py-[clamp(56px,8vw,112px)] text-center text-white">
        <div ref={ref} className="mx-auto max-w-(--page) px-[max(5vw,16px)]">
          {/* the whole gang jumps in a wave when the band comes into view */}
          <div aria-hidden="true" className="mb-[26px] flex items-end justify-center">
            {PETS.map((name, i) => (
              <motion.div
                key={name}
                className="mx-[-6px] w-[clamp(58px,9vw,104px)]"
                style={{ transformOrigin: "50% 100%" }}
                animate={
                  inView && !reduce
                    ? { y: [0, 0, -34, 0, 0], scaleX: [1, 1.1, 0.94, 1.08, 1], scaleY: [1, 0.86, 1.12, 0.9, 1] }
                    : undefined
                }
                transition={{ duration: 0.8, delay: i * 0.12, times: [0, 0.2, 0.5, 0.8, 1], ease: "easeOut" }}
              >
                <Pet name={name} blinkOffset={i * 0.6} />
              </motion.div>
            ))}
          </div>

          <h2 className="mx-auto max-w-[14em] text-[clamp(34px,4.6vw,56px)]">¿Qué armamos hoy?</h2>
          <p className="mx-auto mt-3.5 max-w-[32em] text-[19px] text-[#e3dcff]">
            OSWI está en desarrollo para Mac y iPhone. Ven a verlo en vivo en nuestro demo.
          </p>

          <div className="relative mt-7 inline-block">
            {!reduce && (
              <motion.span
                aria-hidden="true"
                className="absolute inset-0 rounded-2xl bg-yel"
                animate={{ scale: [1, 1.22], opacity: [0.55, 0] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: "easeOut", repeatDelay: 0.6 }}
              />
            )}
            <Button
              asChild
              variant="chunky-yellow"
              size="chunky"
              className="relative focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-pur"
            >
              <a href="#top">Volver arriba</a>
            </Button>
          </div>
        </div>
    </section>
  );
}

export function Footer() {
  return (
      <footer className="bg-ink py-6 text-sm text-[#a9a6ba]">
        <div className="mx-auto flex max-w-(--page) flex-wrap justify-between gap-x-6 gap-y-3 px-[max(5vw,16px)]">
          <span>OSWI · hecho en un hackathon</span>
          <span>Capturas reales de las apps en desarrollo.</span>
        </div>
      </footer>
  );
}
