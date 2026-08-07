"use client";

import { motion } from "motion/react";
import { Check, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

const STEPS = [
  "Parsing compose file",
  "Mapping services to workloads",
  "Resolving Dockerfiles",
  "Generating chart templates",
  "Running lint checks",
];

const STEP_INTERVAL_MS = 550;

export function ProcessingState() {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (activeIndex >= STEPS.length - 1) return;
    const timer = setTimeout(() => setActiveIndex((i) => i + 1), STEP_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [activeIndex]);

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6">
      <div className="flex w-full max-w-sm flex-col gap-3">
        {STEPS.map((step, i) => {
          const isDone = i < activeIndex;
          const isActive = i === activeIndex;
          const isPending = i > activeIndex;
          return (
            <motion.div
              key={step}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: isPending ? 0.35 : 1, y: 0 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1], delay: i * 0.05 }}
              className="flex items-center gap-3"
            >
              <span className="flex size-5 shrink-0 items-center justify-center">
                {isDone ? (
                  <Check className="size-4 text-success" />
                ) : isActive ? (
                  <Loader2 className="size-4 animate-spin text-accent" />
                ) : (
                  <span className="size-1.5 rounded-full bg-text-tertiary" />
                )}
              </span>
              <span
                className={
                  isDone
                    ? "text-sm text-text-secondary"
                    : isActive
                      ? "text-sm text-text-primary"
                      : "text-sm text-text-tertiary"
                }
              >
                {step}
              </span>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
