"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@heroui/react";
import { ChevronDown, Download, Share, SquarePlus, X } from "lucide-react";
import { iosInstallFlow, isIosUserAgent } from "@/lib/iosInstall";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "forkd_install_dismissed";

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // iOS Safari exposes this non-standard flag when launched from the home screen.
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Safari's address-bar menu icon on iOS 26: three left-aligned lines, the bottom
 * one shorter. Not in lucide, so drawn here to match what the user sees.
 */
function SafariMenuIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      className={className}
      aria-hidden="true"
    >
      <line x1="4" y1="6" x2="20" y2="6" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="18" x2="13" y2="18" />
    </svg>
  );
}

/** A small rounded "key cap" so each step shows the exact control to tap. */
function KeyCap({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-default-200 bg-default-100 px-1 text-foreground">
      {children}
    </span>
  );
}

const IOS_STEPS: Array<{ icon: ReactNode; text: ReactNode }> = [
  {
    icon: <SafariMenuIcon className="h-3.5 w-3.5" />,
    text: <>Tap the menu button in the address bar</>,
  },
  {
    icon: <Share className="h-3.5 w-3.5" />,
    text: (
      <>
        Tap <b className="font-medium">Share</b>
      </>
    ),
  },
  {
    icon: <ChevronDown className="h-3.5 w-3.5" />,
    text: (
      <>
        Tap <b className="font-medium">View More</b>
      </>
    ),
  },
  {
    icon: <SquarePlus className="h-3.5 w-3.5" />,
    text: (
      <>
        Tap <b className="font-medium">Add to Home Screen</b>
      </>
    ),
  },
];

export function InstallPrompt() {
  const [mode, setMode] = useState<"android" | "ios" | "ios-legacy" | null>(null);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (isStandalone()) return; // already installed
    if (localStorage.getItem(DISMISS_KEY) === "1") return; // user dismissed before

    // Android/Chrome: the browser tells us it can install.
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setMode("android");
    };
    window.addEventListener("beforeinstallprompt", onPrompt);

    // iOS Safari never fires beforeinstallprompt — show manual instructions instead.
    const ua = window.navigator.userAgent;
    if (isIosUserAgent(ua, window.navigator.maxTouchPoints)) {
      setMode(iosInstallFlow(ua) === "legacy" ? "ios-legacy" : "ios");
    }

    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  function dismiss() {
    localStorage.setItem(DISMISS_KEY, "1");
    setMode(null);
  }

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice.catch(() => undefined);
    setDeferred(null);
    setMode(null);
  }

  if (!mode) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[1100] flex justify-center px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
      <div className="pointer-events-auto w-full max-w-md rounded-xl border border-default-200 bg-content1 p-3 shadow-lg">
        <div className="flex items-center gap-3">
          <img src="/icon-192.png" alt="" className="h-10 w-10 rounded-lg" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold">Install Forkd</p>
            <p className="text-default-500">
              {mode === "android"
                ? "Add it to your home screen for a full-screen app."
                : "Add it to your home screen in a few taps:"}
            </p>
          </div>
          {mode === "android" && (
            <Button
              size="sm"
              color="primary"
              startContent={<Download className="h-4 w-4" />}
              onPress={install}
            >
              Install
            </Button>
          )}
          <Button isIconOnly size="sm" variant="light" aria-label="Dismiss" onPress={dismiss}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        {mode === "ios" && (
          <ol className="mt-3 space-y-2 border-t border-default-100 pt-3 text-sm">
            {IOS_STEPS.map((step, i) => (
              <li key={i} className="flex items-center gap-2.5">
                <span className="w-4 shrink-0 text-right text-xs font-semibold text-default-400">
                  {i + 1}
                </span>
                <KeyCap>{step.icon}</KeyCap>
                <span className="text-default-600">{step.text}</span>
              </li>
            ))}
          </ol>
        )}

        {mode === "ios-legacy" && (
          <p className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-default-100 pt-3 text-sm text-default-600">
            Tap
            <KeyCap>
              <Share className="h-3.5 w-3.5" />
            </KeyCap>
            then <b className="font-medium">Add to Home Screen</b>.
          </p>
        )}
      </div>
    </div>
  );
}
