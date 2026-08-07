// Static Helm template for a per-service ConfigMap of non-secret env vars.
//
// NOT wired into `generateChart`'s default output: the spec for
// templates/deployment.yaml calls for `env` entries to be inlined directly
// from `.Values.services.<name>.env` (see deployment.ts), not indirected
// through a ConfigMap + configMapKeyRef. This template is kept available
// (module layout parity, potential future "extract to ConfigMap" option)
// but is intentionally unused today to avoid contradicting that design.

export const CONFIGMAP_TEMPLATE = `{{- range $name, $svc := .Values.services }}
{{- if $svc.env }}
---
apiVersion: v1
kind: ConfigMap
metadata:
  name: {{ include "chart.fullname" $ }}-{{ $name }}
  labels:
    {{- include "chart.labels" $ | nindent 4 }}
    app.kubernetes.io/component: {{ $name }}
data:
  {{- range $svc.env }}
  {{ .name }}: {{ .value | quote }}
  {{- end }}
{{- end }}
{{- end }}
`;
