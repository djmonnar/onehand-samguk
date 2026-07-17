"use client";

import { useEffect, useId } from "react";
import { PixelButton } from "./pixel-button";
import { PixelFrame } from "./pixel-frame";

interface NoticeModalProps {
  open: boolean;
  title: string;
  description: string;
  onClose: () => void;
}

export function NoticeModal({
  open,
  title,
  description,
  onClose,
}: NoticeModalProps) {
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose, open]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <PixelFrame
        className="notice-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
      >
        <span className="notice-seal" aria-hidden="true">
          漢
        </span>
        <h2 id={titleId}>{title}</h2>
        <p id={descriptionId}>{description}</p>
        <PixelButton variant="primary" fullWidth autoFocus onClick={onClose}>
          확인
        </PixelButton>
      </PixelFrame>
    </div>
  );
}
