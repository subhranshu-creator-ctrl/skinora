"use client";

import { useEffect } from "react";
import { MaterialIcon } from "@/components/Icons";
import type { ModalContent } from "@/data/homepage";

interface PlaceholderModalProps {
  content: ModalContent | null;
  onClose: () => void;
}

export function PlaceholderModal({ content, onClose }: PlaceholderModalProps) {
  useEffect(() => {
    if (!content) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [content, onClose]);

  if (!content) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="preview-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-primary/40"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg bg-surface-container-lowest border border-outline-variant p-6 flex flex-col gap-4"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-md uppercase text-on-secondary-container bg-secondary-container px-2.5 py-0.5 rounded-full self-start">
              Foundation Preview
            </span>
            <h3
              id="preview-modal-title"
              className="font-headline text-headline-sm text-on-surface mt-1"
            >
              {content.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex cursor-pointer items-center justify-center w-8 h-8 rounded-full border border-outline-variant text-on-surface hover:bg-surface-container-low transition-colors duration-[180ms] ease-out"
          >
            <MaterialIcon name="close" className="h-[18px] w-[18px]" />
          </button>
        </div>

        <p className="font-body text-body-md text-on-surface-variant text-pretty">
          {content.message}
        </p>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex cursor-pointer items-center justify-center rounded-full bg-primary text-on-primary px-6 py-2.5 font-label text-label-lg transition-colors duration-[180ms] ease-out hover:bg-on-surface-variant"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
