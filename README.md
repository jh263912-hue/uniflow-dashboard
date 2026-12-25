# UniFlow Dashboard — Planificador Académico, Estudio y Finanzas

Dashboard universitario **local-first**, completamente editable desde la interfaz gráfica y sin necesidad de cuentas, bases de datos externas ni servidores. Diseñado con estética **Dark & Gold Luxury**, pensado para estudiantes universitarios, creadores de plantillas y uso personal o comercial.

---

## ✨ Características Principales

- **100% Personalizable desde la UI (`⚙️ Personalizar & Respaldo`)**:
  - Edita tu nombre de bienvenida, marca del dashboard, universidad, carrera y ciclo académico.
  - Configura símbolo de moneda (`$`, `S/`, `€`, etc.), escala de calificación (`10`, `20`, `100`, etc.), nota mínima aprobatoria y meta de Promedio Ponderado General (PPG).
- **Notas, Cursos y Motor Seguro de Fórmulas (`📊 Mis Promedios`)**:
  - Crea, edita y elimina cursos (código, nombre, créditos, docente, aula, color e ícono) y sus componentes de evaluación (`PC1`, `PAR`, `FIN`, etc.).
  - Soporta **Modo Pesos (%)** o **Fórmula Personalizada** con validación en tiempo real y funciones seguras (`AVG()`, `SUM()`, `MIN()`, `MAX()`, `DROP_LOWEST()`, `ROUND()`), sin ejecución dinámica de código.
  - Distingue entre evaluación sin nota (`--` / `null`, excluida si el curso no tiene notas) y calificación real de `0`.
- **Calendario y Horario Dinámico (`📅 Calendario y Horario`)**:
  - Tabla semanal generada automáticamente desde los bloques de cada curso (Lunes a Domingo), ordenada cronológicamente por hora de inicio.
  - Calendario mensual interactivo en hora local (sin desfases UTC) con gestión de eventos y visualización de tareas e hitos.
- **Gestor de Tareas (`📝 Gestor de Tareas`)**:
  - Tareas vinculadas a tus cursos reales, filtros por estado/curso, prioridades y salto directo al temporizador de estudio.
- **Task Mode & Enfoque (`⏱️ Task Mode`)**:
  - Modos **Pomodoro**, **Deep Work** y **Cronómetro Libre** con tiempos editables, **Modo Zen** en pantalla completa, audio ambiental sintetizado con Web Audio API (sin descargas externas), **Jardín de Concentración**, cálculo de racha diaria, gráficos interactivos y exportación CSV.
- **Finanzas Personales (`💰 Mis Finanzas`)**:
  - Registro/edición de ingresos y gastos, categorías personalizables (crear, renombrar y eliminar con reasignación segura), filtros, gráficos diarios/semanales con Chart.js y exportación a `finanzas_dashboard.csv`.
- **Herramientas de Estudio (`🛠️ Herramientas de Estudio`)**:
  - Accesos directos editables con validación estricta de enlaces seguros (`http:` / `https:`) y generador instantáneo de plantillas **Método Cornell (.md)**.
- **Respaldo Local y Privacidad**:
  - Persistencia automática en `localStorage` (`unidash_v1_state`).
  - Exportación e importación de copias de seguridad en formato `.json`, además de botones para restaurar datos demo o **Empezar en Blanco**.

---

## 🚀 Instalación y Ejecución Local

Requisitos previos: **Node.js 18+** y **npm**.

```bash
# 1. Instalar dependencias
npm install

# 2. Iniciar servidor de desarrollo
npm run dev

# 3. Generar build de producción (carpeta dist/)
npm run build

# 4. Previsualizar build de producción localmente
npm run preview
```

---

## 🛠️ Guía Rápida de Personalización para Compradores / Usuarios

1. Al abrir la aplicación por primera vez verás un banner superior de bienvenida con datos de demostración neutrales.
2. Haz clic en **⚙️ Personalizar Ahora** (o en **⚙️ Personalizar & Respaldo** en la barra lateral) para configurar:
   - Tu nombre, universidad, carrera y ciclo.
   - Tu moneda local y escala de calificaciones (por ejemplo `0–20` con aprobación `11`, `0–10` con aprobación `6`, o `0–100` con aprobación `70`).
3. Si prefieres comenzar sin datos de ejemplo, pulsa **🧹 Empezar en Blanco**.
4. En **📊 Mis Promedios**, añade tus cursos con **+ Nuevo Curso** y configura sus evaluaciones en **⚙️ Evaluaciones y Fórmula**:
   - **Modo Pesos**: asigna el porcentaje de cada evaluación.
   - **Modo Fórmula Personalizada**: escribe expresiones matemáticas seguras usando los códigos de tus evaluaciones, por ejemplo:
     - `(AVG(PC1, PC2) * 0.30) + (PAR * 0.35) + (FIN * 0.35)`
     - `(DROP_LOWEST(PC1, PC2, PC3) * 0.40) + (PAR * 0.30) + (FIN * 0.30)`
5. Usa **📤 Exportar Respaldo (.json)** periódicamente para guardar una copia portable de toda tu información académica y financiera.

---

## 🔒 Seguridad, Privacidad y Offline-First

- **100% Local**: No envía datos a servidores externos, no utiliza telemetría ni requiere registro.
- **Sin CDNs externos**: `chart.js` y `gsap` están empaquetados localmente en el bundle de Vite.
- **Evaluador de fórmulas seguro**: Implementado mediante tokenizador y parser recursivo descendente propio (`src/engine/formulaParser.js`), sin ejecución dinámica de código arbitrario.
- **Protección XSS**: Construcción segura del DOM (`el()` / `textContent` / `escapeHtml()`) y validación estricta de URLs (`http:` / `https:`) con `rel="noopener noreferrer"`.
- **Variables de entorno**: Consulta `.env.example` para referencias opcionales de Vite (`VITE_*`); no almacenes secretos en variables públicas de cliente.

---

## 🧪 Pruebas y Auditoría de Seguridad

```bash
# Ejecutar pruebas unitarias y de integración (Vitest)
npm test

# Ejecutar auditoría estática de seguridad y privacidad
npm run audit:security
```

---

## 📄 Licencia

Distribuido bajo licencia **MIT**. Consulta el archivo [LICENSE](./LICENSE) para más información.
