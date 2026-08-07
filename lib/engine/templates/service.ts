// Static Helm template for templates/service.yaml. One ClusterIP Service
// per entry in `.Values.services`, with one port per containerPorts entry.

export const SERVICE_TEMPLATE = `{{- range $name, $svc := .Values.services }}
---
apiVersion: v1
kind: Service
metadata:
  name: {{ include "chart.fullname" $ }}-{{ $name }}
  labels:
    {{- include "chart.labels" $ | nindent 4 }}
    app.kubernetes.io/component: {{ $name }}
spec:
  type: ClusterIP
  selector:
    {{- include "chart.selectorLabels" $ | nindent 4 }}
    app.kubernetes.io/component: {{ $name }}
  {{- if $svc.containerPorts }}
  ports:
    {{- range $svc.containerPorts }}
    - name: {{ .name }}
      port: {{ .containerPort }}
      targetPort: {{ .containerPort }}
      protocol: {{ .protocol | default "TCP" }}
    {{- end }}
  {{- end }}
{{- end }}
`;
