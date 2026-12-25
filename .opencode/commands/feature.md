description: Planifica una tarea del roadmap de frontend-Recorder a partir de su fase y número
agent: plan

Quiero planificar la siguiente tarea de nuestro roadmap: $ARGUMENTS

Mapa de referencia del frontend:
- Fase 1: Arquitectura Base y UI (1.1 Setup Vite + Tailwind CSS 4, 1.2 Layout GD INTELITE y componentes base).
- Fase 2: Autenticación y Sesión (2.1 Panel de Login y consumo de JWT, 2.2 Control de sesión y vistas por rol ADMIN/GENERAL).
- Fase 3: Integración Operativa (3.1 Listado dinámico de canales desde backend, 3.2 Acciones Start/Stop en vivo, 3.3 Alta de canales).
- Fase 4: Monitoreo en Tiempo Real (4.1 Estado en vivo de streams, 4.2 Multi-View sincronizado con backend).

Antes de escribir o modificar código, lee @AGENTS.md y @MEMORY.md y prepárame un plan con:
1. Identificación exacta de la fase y tarea solicitada en $ARGUMENTS.
2. Cómo la vas a implementar respetando React 19, Tailwind CSS y la arquitectura limpia.
3. Qué archivos vas a crear o modificar y qué cambia en cada uno.
4. Casos límite (estados de carga, errores de red, expiración de token).
5. Qué actualizarías en MEMORY.md al finalizar la tarea.

NO modifiques ningún archivo hasta que yo apruebe el plan.
