import { NavLink, useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { supabase } from '../../lib/supabase';
import { useEffect, useState } from 'react';
import { usePwaInstall } from '../../hooks/usePwaInstall';

interface SidebarProps {
    isOpen: boolean;
    onClose: () => void;
}

// Historial de versiones para el modal de Novedades del sidebar. Cada entrada
// nueva se agrega arriba de todo -- las anteriores quedan como historial, no
// se reemplazan.
const HISTORIAL_VERSIONES = [
    {
        version: '1.2.4',
        fecha: '29/12/2026',
        cambios: [
            {
                titulo: 'Nueva card "Contactos de Referencia" en el Detalle de Legajo',
                detalle: 'Card expandible en la cabecera del caso que junta en un solo lugar los teléfonos y direcciones ya cargados: domicilio general, grupo familiar/conviviente, referentes de red de apoyo y los entrevistados de Ampliación de Información. Los teléfonos son clickeables para llamar directamente.',
            },
        ],
    },
    {
        version: '1.2.3',
        fecha: '29/12/2026',
        cambios: [
            {
                titulo: 'Fecha incorrecta al guardar una Acción de Ampliación',
                detalle: 'Al guardar una acción con una fecha determinada, se mostraba un día antes del elegido (ej. 29/12 pasaba a verse como 28/12). Corregido en todas las pantallas y PDFs donde aparece esa fecha.',
            },
            {
                titulo: 'Vínculo incorrecto para entrevistas a Instituciones',
                detalle: 'Al registrar una acción con una institución como entrevistada, igual se mostraba un vínculo familiar ("Padre/Madre") que no correspondía. Ahora no se muestra ningún vínculo para ese tipo de entrevistado.',
            },
            {
                titulo: 'Se eliminó el campo "Hora" de las Acciones de Ampliación',
                detalle: 'Ya no se pide ni se muestra la hora al registrar una acción de ampliación, solo la fecha.',
            },
        ],
    },
    {
        version: '1.2.2',
        fecha: '23/12/2026',
        cambios: [
            {
                titulo: 'Filtros por Zona y SPD en Expedientes',
                detalle: 'La Bandeja de Expedientes ahora permite filtrar por Zona y por SPD. Cada usuario solo ve en esos filtros las zonas/SPD que ya puede ver en sus expedientes (un Profesional o un usuario Consulta solo ve el suyo, un Coordinador solo los de su zona, y el Administrador ve todos).',
            },
        ],
    },
    {
        version: '1.2.1',
        fecha: '17/12/2026',
        cambios: [
            {
                titulo: 'Reenvío de invitación corregido',
                detalle: 'El botón "Re-enviar Acceso por Email" en Usuarios fallaba al reenviar el acceso a cuentas ya existentes, porque de paso les borraba la zona y el servicio de protección asignados. Ya no les toca esos datos.',
            },
            {
                titulo: 'Edición de usuarios más segura',
                detalle: 'Un Coordinador que edita el perfil de un Administrador (sin cambiarle el rol) ya no corre riesgo de dejarlo sin ningún rol asignado por error.',
            },
        ],
    },
    {
        version: '1.2.0',
        fecha: '16/12/2026',
        cambios: [
            {
                titulo: 'Rol "Consulta" de solo lectura',
                detalle: 'Nuevo rol para accesos externos temporales: puede ver expedientes de su SPD pero no puede crear, editar ni eliminar nada, y el acceso vence automáticamente en la fecha configurada.',
            },
            {
                titulo: 'Avisos del sistema con ventanas propias',
                detalle: 'Los mensajes de confirmación y error ahora se muestran en ventanas propias de la aplicación, en vez de los cuadros genéricos del navegador.',
            },
            {
                titulo: 'Tutorial de carga de un caso',
                detalle: 'Nueva guía paso a paso con capturas de pantalla en "Alcance y Seguridad", que muestra las 5 etapas del proceso con un caso de ejemplo.',
            },
        ],
    },
];

const Sidebar = ({ isOpen, onClose }: SidebarProps) => {
    const navigate = useNavigate();
    const [userProfile, setUserProfile] = useState<any>(null);
    const [showChangelog, setShowChangelog] = useState(false);
    const { canInstall, promptInstall } = usePwaInstall();

    useEffect(() => {
        const fetchUser = async () => {
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                const { data: profile } = await supabase
                    .from('usuarios')
                    .select('*, usuarios_roles(roles(nombre)), servicios_proteccion(nombre), zonas(nombre)')
                    .eq('id', user.id)
                    .maybeSingle();
                setUserProfile(profile || { nombre_completo: user.email, email: user.email });
            }
        };
        void fetchUser();
    }, []);

    const handleLogout = async () => {
        onClose();
        await supabase.auth.signOut();
        navigate('/login');
    };

    const userRole = userProfile?.usuarios_roles?.[0]?.roles?.nombre;
    const canManageUsers = userRole === 'Administrador' || userRole === 'Coordinador';

    const menuItems = [
        { title: 'Panel de Control', icon: 'dashboard', path: '/' },
        { title: 'Expedientes', icon: 'folder_shared', path: '/expedientes' },
        { title: 'Alcance y Seguridad', icon: 'shield', path: '/alcance' },
        ...(canManageUsers ? [
            { title: 'Usuarios', icon: 'group', path: '/usuarios' },
            { title: 'Catálogo de Derechos', icon: 'gavel', path: '/derechos' },
            { title: 'Medidas Excepcionales', icon: 'account_balance', path: '/senaf' }
        ] : []),
    ];

    return (
        <aside className={`${isOpen ? 'translate-x-0' : '-translate-x-full'} fixed inset-y-0 left-0 z-50 md:sticky md:top-0 md:z-auto md:translate-x-0 w-64 h-screen border-r border-[#e5e7eb] dark:border-[#333] flex flex-col bg-white dark:bg-[#1a1a1a] shrink-0 transition-transform duration-200 ease-in-out`}>
            <div className="p-6 border-b border-[#f0f2f5] dark:border-[#333] flex items-center justify-between md:justify-center">
                <img
                    src="/logo_cordoba.png"
                    alt="Córdoba Capital"
                    className="h-auto w-auto max-w-full max-h-16 object-contain"
                />
                <button
                    onClick={onClose}
                    className="md:hidden p-2 -mr-2 text-[#60708a] hover:bg-gray-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
                    aria-label="Cerrar menú"
                >
                    <span className="material-symbols-outlined">close</span>
                </button>
            </div>

            <nav className="flex-1 p-4 flex flex-col gap-1 overflow-y-auto">
                {menuItems.map((item) => (
                    <NavLink
                        key={item.path}
                        to={item.path}
                        onClick={onClose}
                        className={({ isActive }) => `
              flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors
              ${isActive
                                ? 'bg-primary/10 text-primary font-semibold'
                                : 'text-[#60708a] hover:bg-gray-100 dark:hover:bg-zinc-800'}
            `}
                    >
                        <span className="material-symbols-outlined">{item.icon}</span>
                        <span className="text-sm">{item.title}</span>
                    </NavLink>
                ))}

                <div className="mt-6 pt-6 border-t border-[#f0f2f5] dark:border-[#333] flex flex-col gap-1">
                    {canManageUsers && (
                        <NavLink
                            to="/configuracion"
                            onClick={onClose}
                            className={({ isActive }) => `
              flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors
              ${isActive
                                ? 'bg-primary/10 text-primary font-semibold'
                                : 'text-[#60708a] hover:bg-gray-100 dark:hover:bg-zinc-800'}
            `}
                        >
                            <span className="material-symbols-outlined text-[20px]">settings</span>
                            <span className="text-sm">Configuración SPD</span>
                        </NavLink>
                    )}
                    {canInstall && (
                        <button
                            onClick={promptInstall}
                            className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-primary bg-primary/5 hover:bg-primary/10 transition-colors w-full text-left"
                        >
                            <span className="material-symbols-outlined text-[20px]">install_mobile</span>
                            <span className="text-sm font-semibold">Instalar Aplicación</span>
                        </button>
                    )}
                    <button
                        onClick={handleLogout}
                        className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-900/10 transition-colors mt-1 w-full text-left"
                    >
                        <span className="material-symbols-outlined text-[20px]">logout</span>
                        <span className="text-sm font-semibold">Cerrar Sesión</span>
                    </button>
                </div>
            </nav>

            <div className="p-4 border-t border-[#f0f2f5] dark:border-[#333] flex flex-col gap-2">
                <div className="flex items-center gap-3 px-2">
                    <div className="size-9 rounded-full bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-primary font-bold text-xs">
                        {userProfile?.nombre_completo?.substring(0, 2).toUpperCase() || 'U'}
                    </div>
                    <div className="flex flex-col min-w-0 flex-1">
                        <p className="text-sm font-bold truncate dark:text-white leading-tight">
                            {userProfile?.nombre_completo || 'Usuario'}
                        </p>
                        <div className="flex flex-wrap gap-x-2 gap-y-0.5 mt-0.5">
                            <span className="text-[10px] font-bold text-primary uppercase tracking-tight">
                                {userProfile?.usuarios_roles?.[0]?.roles?.nombre || 'Miembro'}
                            </span>
                            {userProfile?.servicios_proteccion?.nombre && (
                                <span className="text-[10px] text-[#60708a] border-l border-slate-300 pl-2">
                                    {userProfile.servicios_proteccion.nombre}
                                </span>
                            )}
                        </div>
                    </div>
                </div>
                <button
                    onClick={() => setShowChangelog(true)}
                    className="mt-2 px-2 flex flex-col gap-0.5 text-left hover:opacity-80 transition-opacity"
                >
                    <p className="text-[11px] font-bold text-secondary uppercase tracking-tighter">Versión {HISTORIAL_VERSIONES[0].version} · Novedades</p>
                    <p className="text-xs text-slate-500">Actualizado: 29/12/2026</p>
                </button>
            </div>

            {showChangelog && createPortal(
                <div
                    className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4"
                    onClick={() => setShowChangelog(false)}
                >
                    <div
                        className="bg-white dark:bg-[#1a1a1a] rounded-xl shadow-xl max-w-md w-full max-h-[80vh] overflow-y-auto"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="p-5 border-b border-[#f0f2f5] dark:border-[#333] flex items-center justify-between sticky top-0 bg-white dark:bg-[#1a1a1a]">
                            <div>
                                <h2 className="text-base font-bold text-[#112121] dark:text-white">Historial de Novedades</h2>
                                <p className="text-xs text-slate-500 mt-0.5">Versión actual: {HISTORIAL_VERSIONES[0].version}</p>
                            </div>
                            <button
                                onClick={() => setShowChangelog(false)}
                                className="p-1.5 text-[#60708a] hover:bg-gray-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
                                aria-label="Cerrar"
                            >
                                <span className="material-symbols-outlined">close</span>
                            </button>
                        </div>
                        <div className="p-5 flex flex-col gap-6">
                            {HISTORIAL_VERSIONES.map((release, idx) => (
                                <div key={release.version} className="flex flex-col gap-4">
                                    <div className="flex items-center gap-2">
                                        <span className={`text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${idx === 0 ? 'bg-secondary/10 text-secondary' : 'bg-slate-100 dark:bg-zinc-800 text-[#60708a]'}`}>
                                            Versión {release.version}
                                        </span>
                                        <span className="text-xs text-slate-400">{release.fecha}</span>
                                    </div>
                                    <div className="flex flex-col gap-3 pl-1">
                                        {release.cambios.map((cambio) => (
                                            <div key={cambio.titulo} className="flex gap-3">
                                                <span className="material-symbols-outlined text-secondary text-xl mt-0.5">check_circle</span>
                                                <div>
                                                    <p className="text-sm font-semibold text-[#112121] dark:text-white">{cambio.titulo}</p>
                                                    <p className="text-xs text-[#60708a] mt-0.5">{cambio.detalle}</p>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                    {idx < HISTORIAL_VERSIONES.length - 1 && (
                                        <hr className="border-[#f0f2f5] dark:border-[#333]" />
                                    )}
                                </div>
                            ))}
                        </div>
                        <div className="p-4 border-t border-[#f0f2f5] dark:border-[#333] sticky bottom-0 bg-white dark:bg-[#1a1a1a]">
                            <button
                                onClick={() => setShowChangelog(false)}
                                className="w-full bg-primary text-white font-semibold text-sm py-2.5 rounded-lg hover:opacity-90 transition-opacity"
                            >
                                Entendido
                            </button>
                        </div>
                    </div>
                </div>,
                document.body
            )}
        </aside>
    );
};

export default Sidebar;
