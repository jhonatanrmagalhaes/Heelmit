"use client";

import { MonacoYaml } from "@/components/ui/MonacoYaml";
import { useConverterStore } from "@/lib/store/converter-store";

const PLACEHOLDER = `services:
  web:
    build: ./web
    ports:
      - "3000:3000"
    depends_on:
      - api

  api:
    build: ./api
    environment:
      DATABASE_URL: postgres://postgres:postgres@postgres:5432/app
`;

export function ComposeEditor() {
  const composeYaml = useConverterStore((s) => s.composeYaml);
  const setComposeYaml = useConverterStore((s) => s.setComposeYaml);

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-lg border border-border bg-bg-card transition-[border-color,box-shadow] duration-150 ease-out focus-within:border-accent focus-within:ring-2 focus-within:ring-accent focus-within:shadow-[0_0_16px_rgba(29,155,240,0.35)]">
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-border px-3">
        <span className="font-mono text-xs text-text-tertiary">docker-compose.yml</span>
        <span className="text-xs text-text-tertiary">Optional if you&rsquo;re only using Dockerfiles</span>
      </div>
      <div className="min-h-0 flex-1">
        <MonacoYaml
          path="compose-input/docker-compose.yml"
          label="docker-compose.yml"
          value={composeYaml}
          onChange={setComposeYaml}
          placeholder={PLACEHOLDER}
        />
      </div>
    </div>
  );
}
