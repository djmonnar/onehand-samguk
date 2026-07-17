import type { HTMLAttributes, ReactNode } from "react";

interface PixelFrameProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
}

export function PixelFrame({
  children,
  className = "",
  ...props
}: PixelFrameProps) {
  return (
    <div className={`pixel-frame ${className}`.trim()} {...props}>
      <span className="pixel-corner pixel-corner-nw" aria-hidden="true" />
      <span className="pixel-corner pixel-corner-ne" aria-hidden="true" />
      <span className="pixel-corner pixel-corner-sw" aria-hidden="true" />
      <span className="pixel-corner pixel-corner-se" aria-hidden="true" />
      {children}
    </div>
  );
}
