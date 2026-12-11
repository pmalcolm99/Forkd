"use client";
import { Button, type ButtonProps } from "@heroui/react";
import { ExternalLink } from "lucide-react";

type ExternalLinkButtonProps = Omit<ButtonProps, "href" | "as"> & { href: string };

/**
 * A button that opens an external site in a new tab. Pass only URLs that went
 * through `safeExternalUrl` — this component does not re-check the scheme.
 * `noopener noreferrer` keeps the opened page from reaching back into Forkd
 * and from seeing which Forkd page linked to it.
 */
export function ExternalLinkButton({ href, children, ...props }: ExternalLinkButtonProps) {
  return (
    <Button
      as="a"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      variant="flat"
      startContent={<ExternalLink className="h-4 w-4" />}
      {...props}
    >
      {children}
    </Button>
  );
}
