// Static post-install NOTES.txt. Byte-identical across every conversion
// (chart name/services are rendered by Helm from .Release/.Values at
// install time, not interpolated by us at generation time).

export const NOTES_TXT = `{{ .Chart.Name }} has been installed.

This chart was generated from a docker-compose project; each compose service is configured under \`.Values.services.<name>\` and rendered via range-based templates, so every service gets its own Deployment/Service/etc. without needing per-service template files.

Release name: {{ .Release.Name }}
Namespace:    {{ .Release.Namespace }}

To see the resources created by this release:

  kubectl get all -l app.kubernetes.io/instance={{ .Release.Name }} -n {{ .Release.Namespace }}

Services in this chart:
{{- range $name, $svc := .Values.services }}
  - {{ $name }}
{{- end }}

Review values.yaml before deploying to production — in particular:
  - Replace any "CHANGE_ME" image repositories with real, published images.
  - Move any secret values out of values.yaml and into a proper secrets
    manager or Helm secrets workflow; they are included there only as a
    generated starting point.
  - Confirm PersistentVolumeClaim sizes match your actual storage needs.
`;
