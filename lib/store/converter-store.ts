import { create } from "zustand";
import type { ChartOptionsInput, ConvertResponse, DockerfileInput, PublishResponse } from "@/lib/api-types";

export type Step = "hero" | "input" | "processing" | "result";

export type ResultTab = "source" | "rendered";

export interface SelectedFile {
  /** "source" -> chart file path, e.g. "templates/deployment.yaml" */
  /** "rendered" -> RenderedManifest.id */
  tab: ResultTab;
  key: string;
}

interface ConverterState {
  step: Step;

  // input
  composeYaml: string;
  dockerfiles: DockerfileInput[];
  options: ChartOptionsInput;

  // result of the last successful conversion
  result: ConvertResponse | null;
  error: string | null;

  // user edits to values.yaml, seeded from result.chart.files["values.yaml"]
  // null means "use the generated values.yaml verbatim"
  valuesYamlOverride: string | null;

  // result-view UI state
  selectedFile: SelectedFile | null;
  activeResultTab: ResultTab;

  // GitHub push — in-memory only, never persisted (no localStorage/
  // sessionStorage), gone on refresh. The username is never held
  // client-side; the push always derives it server-side from the token.
  githubToken: string | null;
  publishResult: PublishResponse | null;

  // actions
  goToInput: () => void;
  goToHero: () => void;
  setComposeYaml: (yaml: string) => void;
  addDockerfiles: (files: DockerfileInput[]) => void;
  removeDockerfile: (path: string) => void;
  setOptions: (partial: Partial<ChartOptionsInput>) => void;
  startConversion: () => void;
  conversionSucceeded: (result: ConvertResponse) => void;
  conversionFailed: (message: string) => void;
  backToInputFromResult: () => void;
  setValuesYamlOverride: (yaml: string | null) => void;
  setSelectedFile: (selection: SelectedFile | null) => void;
  setActiveResultTab: (tab: ResultTab) => void;
  clearError: () => void;
  setGithubToken: (token: string | null) => void;
  setPublishResult: (result: PublishResponse | null) => void;
}

const defaultOptions: ChartOptionsInput = {
  chartName: "my-app",
  chartVersion: "0.1.0",
  appVersion: "1.0.0",
  description: "",
};

export const useConverterStore = create<ConverterState>((set) => ({
  step: "hero",

  composeYaml: "",
  dockerfiles: [],
  options: defaultOptions,

  result: null,
  error: null,

  valuesYamlOverride: null,

  selectedFile: null,
  activeResultTab: "source",

  githubToken: null,
  publishResult: null,

  goToInput: () => set({ step: "input" }),
  goToHero: () => set({ step: "hero" }),

  setComposeYaml: (yaml) => set({ composeYaml: yaml }),

  addDockerfiles: (files) =>
    set((state) => {
      const existingPaths = new Set(state.dockerfiles.map((f) => f.path));
      const merged = [...state.dockerfiles];
      for (const file of files) {
        if (existingPaths.has(file.path)) {
          // replace existing file with same path
          const idx = merged.findIndex((f) => f.path === file.path);
          merged[idx] = file;
        } else {
          merged.push(file);
          existingPaths.add(file.path);
        }
      }
      return { dockerfiles: merged };
    }),

  removeDockerfile: (path) =>
    set((state) => ({
      dockerfiles: state.dockerfiles.filter((f) => f.path !== path),
    })),

  setOptions: (partial) =>
    set((state) => ({ options: { ...state.options, ...partial } })),

  startConversion: () => set({ step: "processing", error: null }),

  conversionSucceeded: (result) =>
    set({
      step: "result",
      result,
      error: null,
      valuesYamlOverride: null,
      selectedFile: { tab: "source", key: "Chart.yaml" },
      activeResultTab: "source",
    }),

  conversionFailed: (message) =>
    set({ step: "input", error: message }),

  backToInputFromResult: () => set({ step: "input" }),

  setValuesYamlOverride: (yaml) => set({ valuesYamlOverride: yaml }),

  setSelectedFile: (selection) => set({ selectedFile: selection }),

  setActiveResultTab: (tab) => set({ activeResultTab: tab }),

  clearError: () => set({ error: null }),

  setGithubToken: (token) => set({ githubToken: token, publishResult: null }),
  setPublishResult: (result) => set({ publishResult: result }),
}));
