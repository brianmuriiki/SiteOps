"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import type { AlertOutcome } from "@/lib/types";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

type ToastKind = "success" | "error" | "info";

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastContextValue {
  toast: (message: string, kind?: ToastKind) => void;
  /** Says whether the alerts of a health check were emailed; or why not */
  toastAlerts: (alerts: AlertOutcome | undefined) => void;
}

const ToastContext = createContext<ToastContextValue>({
  toast: () => {},
  toastAlerts: () => {},
});

let nextToastId = 1;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const remove = useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, kind: ToastKind = "info") => {
      const id = nextToastId++;
      setItems((prev) => [...prev.slice(-3), { id, kind, message }]);
      setTimeout(() => remove(id), 3400);
    },
    [remove]
  );

  const toastAlerts = useCallback(
    (alerts: AlertOutcome | undefined) => {
      if (alerts?.error) toast(`Alert: ${alerts.error}`, "error");
      else if (alerts?.sent) toast(`Alert emailed to ${alerts.to}`, "info");
      else if (alerts?.note) toast(alerts.note, "info");
    },
    [toast]
  );

  return (
    <ToastContext.Provider value={{ toast, toastAlerts }}>
      {children}
      <div className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {items.map((item) => (
          <div
            key={item.id}
            className="pointer-events-auto flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs shadow-lg"
            style={{
              backgroundColor: "var(--bg-elevated)",
              border: `1px solid ${
                item.kind === "success"
                  ? "var(--up)"
                  : item.kind === "error"
                  ? "var(--down)"
                  : "var(--border-strong)"
              }`,
              color: "var(--text-primary)",
            }}
          >
            {item.kind === "success" && (
              <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: "var(--up)" }} />
            )}
            {item.kind === "error" && (
              <AlertCircle className="h-4 w-4 shrink-0" style={{ color: "var(--down)" }} />
            )}
            {item.kind === "info" && (
              <Info className="h-4 w-4 shrink-0" style={{ color: "var(--accent)" }} />
            )}
            <span className="flex-1 leading-snug">{item.message}</span>
            <button
              type="button"
              onClick={() => remove(item.id)}
              className="opacity-60 hover:opacity-100 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
