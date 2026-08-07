// Static Helm template for templates/pvc.yaml. One PersistentVolumeClaim
// per entry in the top-level `.Values.persistence` map, which is populated
// from ChartIR.sharedVolumes (named docker-compose volumes).

export const PVC_TEMPLATE = `{{- range $volName, $vol := .Values.persistence }}
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: {{ include "chart.fullname" $ }}-{{ $volName }}
  labels:
    {{- include "chart.labels" $ | nindent 4 }}
spec:
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: {{ $vol.size | default "1Gi" }}
{{- end }}
`;
