"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Modal } from "@/components/ui/modal";

/**
 * Hosts an intercepted edit route in the shared modal.
 *
 * The route keeps working as a full page on a hard load or refresh; when it is
 * opened from a link inside the app, Next renders it here instead, so every
 * page-based editor shows as a centered dialog without a second copy of the
 * form. Saving redirects (which closes the dialog) and Cancel returns to the
 * record through the usual back link, so both actions land on the same screen.
 */
export function RouteModal({
  title,
  description,
  closeLabel,
  size = "lg",
  children,
}: {
  title: string;
  description?: string;
  closeLabel: string;
  size?: "md" | "lg" | "xl";
  children: ReactNode;
}) {
  const router = useRouter();

  return (
    <Modal
      open
      onClose={() => router.back()}
      title={title}
      description={description}
      closeLabel={closeLabel}
      size={size}
    >
      {children}
    </Modal>
  );
}
