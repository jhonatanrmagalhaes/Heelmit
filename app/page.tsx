"use client";

import { AnimatePresence, motion } from "motion/react";
import { AppShell } from "@/components/layout/AppShell";
import { Hero } from "@/components/hero/Hero";
import { InputStep } from "@/components/input/InputStep";
import { ProcessingState } from "@/components/processing/ProcessingState";
import { ResultView } from "@/components/result/ResultView";
import { useConverterStore } from "@/lib/store/converter-store";

const TRANSITION = { duration: 0.2, ease: [0.16, 1, 0.3, 1] as const };

export default function Page() {
  const step = useConverterStore((s) => s.step);

  return (
    <AppShell>
      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={TRANSITION}
          className="flex min-h-0 flex-1 flex-col"
        >
          {step === "hero" && <Hero />}
          {step === "input" && <InputStep />}
          {step === "processing" && <ProcessingState />}
          {step === "result" && <ResultView />}
        </motion.div>
      </AnimatePresence>
    </AppShell>
  );
}
