import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export type PetName = "chief" | "electronics" | "mechanical" | "firmware" | "quality" | "economist" | "woodworking" | "metalworking" | "textile" | "plastic";

// The pet art has no face; the apps draw the eyes on top. eyeY = vertical eye position per pet.
const EYE_Y: Record<PetName, string> = {
  chief: "64%",
  mechanical: "62%",
  firmware: "56%",
  electronics: "60%",
  quality: "58%",
  economist: "56%",
  woodworking: "57%",
  metalworking: "62%",
  textile: "67%",
  plastic: "68%",
};

export const PETS: PetName[] = ["chief", "electronics", "mechanical", "firmware", "quality", "economist", "woodworking", "metalworking", "textile", "plastic"];

type PetProps = {
  name: PetName;
  className?: string;
  /** Blink every few seconds. Offset (s) desyncs pets that sit side by side. */
  blink?: boolean;
  blinkOffset?: number;
};

export function Pet({ name, className, blink = true, blinkOffset = 0 }: PetProps) {
  const reduce = useReducedMotion();
  const eye = "absolute w-[7%] h-[11%] rounded-full bg-ink";
  const anim =
    blink && !reduce
      ? {
          animate: { scaleY: [1, 1, 0.1, 1] },
          transition: { duration: 4, times: [0, 0.92, 0.95, 1], repeat: Infinity, delay: blinkOffset },
        }
      : {};
  return (
    <span className={cn("relative block", className)} aria-hidden="true">
      <img src={`img/pets/${name}.webp`} alt="" className="block w-full" draggable={false} />
      <motion.span className={cn(eye, "left-[37%]")} style={{ top: EYE_Y[name] }} {...anim} />
      <motion.span className={cn(eye, "right-[37%]")} style={{ top: EYE_Y[name] }} {...anim} />
    </span>
  );
}
