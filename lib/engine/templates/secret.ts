// Static Helm template for templates/secret.yaml. Emits a Secret only for
// services whose envSecret list is non-empty.

export const SECRET_TEMPLATE = `{{- range $name, $svc := .Values.services }}
{{- if $svc.envSecret }}
---
apiVersion: v1
kind: Secret
metadata:
  name: {{ include "chart.fullname" $ }}-{{ $name }}
  labels:
    {{- include "chart.labels" $ | nindent 4 }}
    app.kubernetes.io/component: {{ $name }}
type: Opaque
data:
  {{- range $svc.envSecret }}
  {{ .name }}: {{ .value | b64enc | quote }}
  {{- end }}
{{- end }}
{{- end }}
`;
