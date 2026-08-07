// Static Helm template for templates/ingress.yaml. Guarded by
// `.Values.services.<name>.ingress.enabled` (false by default), but must
// still render validly when a user flips it on.

export const INGRESS_TEMPLATE = `{{- range $name, $svc := .Values.services }}
{{- if $svc.ingress.enabled }}
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: {{ include "chart.fullname" $ }}-{{ $name }}
  labels:
    {{- include "chart.labels" $ | nindent 4 }}
    app.kubernetes.io/component: {{ $name }}
spec:
  rules:
    - host: {{ $svc.ingress.host | quote }}
      http:
        paths:
          - path: {{ $svc.ingress.path | default "/" }}
            pathType: Prefix
            backend:
              service:
                name: {{ include "chart.fullname" $ }}-{{ $name }}
                port:
                  number: {{ $svc.ingress.port | default 80 }}
{{- end }}
{{- end }}
`;
