import { create } from "zustand";

/** World transforms (column-major 4x4, mm) the 3D view puts on top of each part's drawn placement. They come from the kinematics solver. */
interface Poses {
  matrices: Record<string, number[]>;
  /** Parts whose meshes collide at the pose being shown; the 3D view outlines them. */
  flagged: string[];
  set: (matrices: Record<string, number[]>) => void;
  flag: (ids: string[]) => void;
  clear: () => void;
}

export const usePoses = create<Poses>((set) => ({
  matrices: {},
  flagged: [],
  set: (matrices) => set({ matrices }),
  flag: (flagged) => set((s) => (s.flagged.length === flagged.length && s.flagged.every((f, i) => f === flagged[i]) ? s : { flagged })),
  clear: () => set({ matrices: {}, flagged: [] }),
}));
