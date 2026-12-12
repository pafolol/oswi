import { create } from "zustand";

/** World transforms (column-major 4x4, mm) the 3D view puts on top of each part's drawn placement. They come from the kinematics solver. */
interface Poses {
  matrices: Record<string, number[]>;
  set: (matrices: Record<string, number[]>) => void;
  clear: () => void;
}

export const usePoses = create<Poses>((set) => ({
  matrices: {},
  set: (matrices) => set({ matrices }),
  clear: () => set({ matrices: {} }),
}));
