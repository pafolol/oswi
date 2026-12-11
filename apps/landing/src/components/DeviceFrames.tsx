import { cn } from "@/lib/utils";

type FrameProps = {
  src: string;
  alt: string;
  className?: string;
  /** Above-the-fold image: fetch early. Default is lazy (below the fold). */
  priority?: boolean;
};

/** Laptop: dark bezel, rounded top, aluminium base. Screenshot is 16:10, cropped to the top. */
export function MacFrame({ src, alt, className, priority }: FrameProps) {
  return (
    <div className={cn("relative", className)}>
      <div className="overflow-hidden rounded-t-[18px] border-[10px] border-b-[12px] border-[#16171a] bg-[#16171a] shadow-[0_30px_60px_-24px_#2a1f6a66] max-[560px]:border-[6px] max-[560px]:border-b-[8px] max-[560px]:rounded-t-[12px]">
        <img
          src={src}
          alt={alt}
          width={1600}
          height={1000}
          draggable={false}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          className="block aspect-[16/10] w-full object-cover object-top"
        />
      </div>
      <div className="-mx-[5%] h-4 rounded-b-[22px] bg-gradient-to-b from-[#e4e6ea] to-[#9b9ea5] shadow-[0_14px_24px_-12px_#2a1f6a55]" />
    </div>
  );
}

/** iPhone: 1206:2622 body, 8px bezel, big radius. Width comes from the parent (or className). */
export function PhoneFrame({ src, alt, className, priority }: FrameProps) {
  return (
    <div
      className={cn(
        "relative aspect-[1206/2622] w-full overflow-hidden rounded-[38px] border-8 border-[#16171a] bg-white shadow-[0_24px_50px_#2a1f6a33] max-[560px]:rounded-[22px] max-[560px]:border-[5px]",
        className,
      )}
    >
      <img
        src={src}
        alt={alt}
        width={506}
        height={1100}
        draggable={false}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        className="block h-full w-full object-cover"
      />
    </div>
  );
}
