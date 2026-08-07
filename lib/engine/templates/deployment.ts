// Static Helm template for templates/deployment.yaml. Byte-identical across
// every conversion: iterates `.Values.services` (a map keyed by sanitized
// service name) and emits one Deployment per entry. No user data is
// interpolated at generation time — everything below is Go-template syntax
// resolved at `helm template`/`helm install` time from values.yaml.

export const DEPLOYMENT_TEMPLATE = `{{- range $name, $svc := .Values.services }}
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ include "chart.fullname" $ }}-{{ $name }}
  labels:
    {{- include "chart.labels" $ | nindent 4 }}
    app.kubernetes.io/component: {{ $name }}
spec:
  replicas: {{ $svc.replicas | default 1 }}
  selector:
    matchLabels:
      {{- include "chart.selectorLabels" $ | nindent 6 }}
      app.kubernetes.io/component: {{ $name }}
  template:
    metadata:
      labels:
        {{- include "chart.selectorLabels" $ | nindent 8 }}
        app.kubernetes.io/component: {{ $name }}
    spec:
      containers:
        - name: {{ $name }}
          image: "{{ $svc.image.repository }}:{{ $svc.image.tag }}"
          imagePullPolicy: {{ $svc.image.pullPolicy | default "IfNotPresent" }}
          {{- if $svc.command }}
          command:
            {{- toYaml $svc.command | nindent 12 }}
          {{- end }}
          {{- if $svc.args }}
          args:
            {{- toYaml $svc.args | nindent 12 }}
          {{- end }}
          {{- if $svc.containerPorts }}
          ports:
            {{- range $svc.containerPorts }}
            - name: {{ .name }}
              containerPort: {{ .containerPort }}
              protocol: {{ .protocol | default "TCP" }}
            {{- end }}
          {{- end }}
          {{- if or $svc.env $svc.envSecret }}
          env:
            {{- range $svc.env }}
            - name: {{ .name }}
              value: {{ .value | quote }}
            {{- end }}
            {{- range $svc.envSecret }}
            - name: {{ .name }}
              valueFrom:
                secretKeyRef:
                  name: {{ include "chart.fullname" $ }}-{{ $name }}
                  key: {{ .name }}
            {{- end }}
          {{- end }}
          {{- if $svc.healthCheck }}
          livenessProbe:
            exec:
              command:
                {{- toYaml $svc.healthCheck.command | nindent 16 }}
            {{- if $svc.healthCheck.periodSeconds }}
            periodSeconds: {{ $svc.healthCheck.periodSeconds }}
            {{- end }}
            {{- if $svc.healthCheck.timeoutSeconds }}
            timeoutSeconds: {{ $svc.healthCheck.timeoutSeconds }}
            {{- end }}
            {{- if $svc.healthCheck.failureThreshold }}
            failureThreshold: {{ $svc.healthCheck.failureThreshold }}
            {{- end }}
          readinessProbe:
            exec:
              command:
                {{- toYaml $svc.healthCheck.command | nindent 16 }}
            {{- if $svc.healthCheck.periodSeconds }}
            periodSeconds: {{ $svc.healthCheck.periodSeconds }}
            {{- end }}
            {{- if $svc.healthCheck.timeoutSeconds }}
            timeoutSeconds: {{ $svc.healthCheck.timeoutSeconds }}
            {{- end }}
            {{- if $svc.healthCheck.failureThreshold }}
            failureThreshold: {{ $svc.healthCheck.failureThreshold }}
            {{- end }}
          {{- end }}
          {{- if $svc.resources }}
          resources:
            {{- toYaml $svc.resources | nindent 12 }}
          {{- end }}
          {{- if $svc.volumes }}
          volumeMounts:
            {{- range $svc.volumes }}
            - name: {{ .name }}
              mountPath: {{ .mountPath }}
            {{- end }}
          {{- end }}
      {{- if $svc.volumes }}
      volumes:
        {{- range $svc.volumes }}
        - name: {{ .name }}
          {{- if eq .kind "pvc" }}
          persistentVolumeClaim:
            claimName: {{ include "chart.fullname" $ }}-{{ .name }}
          {{- else }}
          emptyDir: {}
          {{- end }}
        {{- end }}
      {{- end }}
{{- end }}
`;
