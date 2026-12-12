import { useState } from "react";
import { motion, useMotionValueEvent, useReducedMotion, useScroll } from "motion/react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "#equipo", label: "La pandilla" },
  { href: "#trabajo", label: "Qué hace" },
  { href: "#iphone", label: "iPhone" },
  { href: "#precios", label: "Precios" },
  { href: "#preguntas", label: "Preguntas" },
];

export function Nav() {
  const reduce = useReducedMotion();
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  useMotionValueEvent(scrollY, "change", (v) => setScrolled(v > 12));

  return (
    <motion.nav
      aria-label="Principal"
      initial={reduce ? false : { y: -24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.5, ease: "easeOut" }}
      className={cn(
        "sticky top-0 z-50 border-b backdrop-blur-xl transition-[background-color,border-color,box-shadow] duration-300",
        scrolled
          ? "border-line bg-white/85 shadow-[0_8px_24px_-12px_#2a1f6a33]"
          : "border-transparent bg-white/60",
      )}
    >
      <div className="mx-auto flex min-h-16 max-w-(--page) items-center gap-6 px-[max(5vw,16px)]">
        <a
          href="#top"
          className="mr-auto flex items-center gap-2.5 rounded-lg font-display text-[22px] font-black outline-none focus-visible:ring-[3px] focus-visible:ring-pur focus-visible:ring-offset-2"
        >
          <img src="img/icon.svg" alt="" width={32} height={32} className="size-8" />
          <span translate="no">OSWI</span>
        </a>

        <div className="hidden items-center gap-1 min-[760px]:flex" onPointerLeave={() => setHovered(null)}>
          {LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              onPointerEnter={() => setHovered(l.href)}
              onFocus={() => setHovered(l.href)}
              onBlur={() => setHovered(null)}
              className="relative rounded-full px-3.5 py-2 text-[15px] font-medium text-soft outline-none transition-colors hover:text-ink focus-visible:text-ink focus-visible:ring-[3px] focus-visible:ring-pur"
            >
              {hovered === l.href && (
                <motion.span
                  layoutId="nav-pill"
                  aria-hidden="true"
                  className="absolute inset-0 -z-10 rounded-full bg-lav"
                  transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 36 }}
                />
              )}
              {l.label}
            </a>
          ))}
        </div>

        <Button
          asChild
          variant="chunky"
          size="chunky"
          className="h-11 px-[18px] text-[15px] min-[760px]:h-[42px] focus-visible:ring-pur focus-visible:ring-offset-2"
        >
          <a href="#como-funciona">Cómo funciona</a>
        </Button>
      </div>
    </motion.nav>
  );
}
