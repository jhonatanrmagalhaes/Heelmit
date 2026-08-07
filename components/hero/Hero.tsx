"use client";

import { motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useConverterStore } from "@/lib/store/converter-store";

export function Hero() {
  const goToInput = useConverterStore((s) => s.goToInput);

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-2xl"
      >
        <h1 className="text-balance text-5xl font-semibold tracking-tight text-text-primary sm:text-6xl">
          Docker Compose to Helm, instantly.
        </h1>
        <p className="mx-auto mt-5 max-w-md text-balance text-base text-text-secondary">
          Paste your compose file, drop in your Dockerfiles, and get a
          production-grade, installable Helm chart back in seconds.
        </p>
        <div className="mt-9">
          <Button size="lg" onClick={goToInput} className="group">
            Convert your project
            <ArrowRight className="size-4 transition-transform duration-150 ease-out group-hover:translate-x-0.5" />
          </Button>
        </div>
      </motion.div>
    </div>
  );
}
