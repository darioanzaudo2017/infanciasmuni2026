# Sistema de Protección de Derechos de NNyA

Sistema de gestión de casos para los Servicios de Protección de Derechos (SPD) de la Municipalidad de Córdoba Capital. Permite registrar, dar seguimiento y cerrar expedientes de niños, niñas y adolescentes a lo largo de todo el proceso de intervención, con control de acceso por rol, zona y organismo.

## Stack técnico

| Tecnología | Uso |
|---|---|
| [React 19](https://react.dev) + [TypeScript](https://www.typescriptlang.org/) | UI |
| [Vite 7](https://vite.dev) | Build / dev server |
| [Tailwind CSS 4](https://tailwindcss.com) | Estilos |
| [Supabase](https://supabase.com) (Postgres + Auth + Storage + Edge Functions) | Backend |
| [React Router 7](https://reactrouter.com) | Ruteo |
| [React Hook Form](https://react-hook-form.com) + [Zod](https://zod.dev) | Formularios y validación |
| [TanStack Query](https://tanstack.com/query) / [TanStack Table](https://tanstack.com/table) | Data fetching y tablas |
| [Recharts](https://recharts.org) | Gráficos del Panel de Control |
| [@react-pdf/renderer](https://react-pdf.org) / [docx](https://www.npmjs.com/package/docx) / [jspdf](https://github.com/parallax/jsPDF) | Generación de documentos PDF/Word |
| [vite-plugin-pwa](https://vite-pwa-org.netlify.app) | App instalable (PWA) |
| [Vitest](https://vitest.dev) | Tests unitarios |

## Puesta en marcha

```bash
npm install
# crear un archivo .env.local en la raíz (ver "Variables de entorno" abajo)
npm run dev                  # http://localhost:5173
```

### Variables de entorno

Crear un archivo `.env.local` en la raíz del proyecto con:

```env
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

Solo estas dos variables van al cliente. Ninguna variable con prefijo `VITE_` debe contener un secreto (todo lo que empieza con `VITE_` termina en el bundle público).

### Otros comandos

```bash
npm run build       # build de producción
npm run test         # suite de tests (Vitest)
npx tsc --noEmit     # chequeo de tipos
```

## Estructura del proyecto

```
src/
├── App.tsx                  # Definición de rutas
├── lib/supabase.ts          # Cliente Supabase (singleton)
├── services/                 # Toda llamada a Supabase que no sea trivial vive acá
├── hooks/                     # Hooks compartidos (notificaciones, instalación PWA, etc.)
├── components/
│   ├── auth/                  # Guard de rutas protegidas
│   ├── shared/                 # Layout, Sidebar, Navbar
│   └── ui/                      # Componentes de UI reutilizables
└── features/
    ├── auth/                    # Login, recuperación de contraseña
    ├── admin/                    # Usuarios, catálogo de derechos, SPD y zonas
    ├── help/                      # Documentación y tutorial in-app
    └── expedientes/                 # Flujo completo de un caso (ver abajo)
```

## El flujo de un expediente

Cada caso atraviesa 5 etapas, de principio a fin:

1. **Recepción de la Demanda** — wizard de carga inicial: datos del niño/a, grupo familiar, derechos vulnerados, documentación.
2. **Ampliación y Verificación** — intervenciones y planificación del equipo técnico.
3. **Informe de Síntesis** — análisis y fundamentos de la intervención.
4. **Definición de Medidas** — plan de acción y acta de compromiso con la familia.
5. **Cese / Cierre** — cierre del caso, con la opción de derivar a una medida excepcional (SENAF) en paralelo.

Un expediente puede tener más de un **ingreso** a lo largo del tiempo (reingresos sobre el mismo niño/a), y cada ingreso recorre estas mismas 5 etapas de forma independiente.

## Roles y permisos

| Rol | Alcance |
|---|---|
| **Administrador** | Acceso total: usuarios, catálogo de derechos, medidas excepcionales, anulación de expedientes, sin límite de zona ni organismo. |
| **Coordinador** | Mismos permisos funcionales que Administrador, pero acotado a su zona (salvo excepciones puntuales documentadas en el código). |
| **Profesional** | Solo los expedientes de su propio Servicio de Protección de Derechos (SPD); sin gestión de usuarios ni anulación. |
| **Consulta** | Acceso de solo lectura, acotado a un SPD y con vencimiento automático — pensado para accesos externos temporales (auditorías, supervisión, etc.). |

El control de acceso se aplica en dos capas: a nivel de aplicación (qué se muestra en la UI según el rol) y, de forma independiente y obligatoria, a nivel de base de datos mediante **Row Level Security (RLS)** de Postgres — ninguna pantalla depende únicamente de ocultar un botón para proteger un dato.

## Base de datos

El esquema vive enteramente en Supabase (Postgres). Tablas principales: `expedientes`, `ingresos`, `ninos`, `grupo_familiar`, `usuarios` / `usuarios_roles` / `roles`, `servicios_proteccion`, `zonas`, `derechos`, `medidas`, `solicitudes_senaf`, `auditoria` (log de cambios). Las migraciones versionadas están en `supabase/migrations/`.

## Edge Functions

| Función | Descripción |
|---|---|
| `create-user` | Alta de usuarios (requiere rol Administrador o Coordinador para invocarla) |
| `send-email` | Envío de notificaciones por correo |

## Tests

```bash
npm run test
```

Suite de tests unitarios sobre la lógica de servicios (`src/services/*.test.ts`) y sobre el formulario de recepción.
