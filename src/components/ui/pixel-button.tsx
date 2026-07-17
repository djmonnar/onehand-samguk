import type { ButtonHTMLAttributes, ReactNode } from "react";

type PixelButtonVariant = "primary" | "secondary" | "ghost";

interface PixelButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: PixelButtonVariant;
  fullWidth?: boolean;
}

export function PixelButton({
  children,
  className = "",
  variant = "secondary",
  fullWidth = false,
  type = "button",
  ...props
}: PixelButtonProps) {
  const widthClass = fullWidth ? " pixel-button-full" : "";

  return (
    <button
      type={type}
      className={`pixel-button pixel-button-${variant}${widthClass} ${className}`.trim()}
      {...props}
    >
      {children}
    </button>
  );
}
