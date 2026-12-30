import { useToasts } from "../store/toast";
import { cn } from "../lib/cn";
import { Icon, type IconName } from "./Icon";

const tone = {
  info: { box: "border-ink/15 bg-ink text-paper-light", icon: "info" as IconName },
  success: { box: "border-moss/30 bg-moss text-white", icon: "check" as IconName },
  error: { box: "border-danger/30 bg-danger text-white", icon: "alert" as IconName },
};

export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  const dismiss = useToasts((s) => s.dismiss);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[120] flex flex-col items-center gap-2 px-4" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => {
        const t = tone[toast.kind];
        return (
          <div
            key={toast.id}
            role={toast.kind === "error" ? "alert" : "status"}
            className={cn(
              "animate-toast-in pointer-events-auto flex max-w-[min(92vw,560px)] items-start gap-2.5 rounded-2xl border px-4 py-3 text-[12.5px] font-semibold leading-snug shadow-[0_24px_60px_-20px_rgba(0,0,0,0.55)]",
              t.box,
            )}
          >
            <Icon name={t.icon} size={16} className="mt-0.5 shrink-0" />
            <span className="min-w-0 break-words">{toast.message}</span>
            <button type="button" aria-label="Dismiss notification" onClick={() => dismiss(toast.id)} className="-me-1 ms-1 mt-0.5 shrink-0 rounded-full p-1 opacity-70 transition hover:bg-white/15 hover:opacity-100">
              <Icon name="x" size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
