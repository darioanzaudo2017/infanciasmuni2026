import React, { useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import type { UserProfile } from './UserManagementPage';
import { useAlert } from '../../../components/ui/AlertModal';

interface Role {
    id: number;
    nombre: string;
}

interface Zona {
    id: number;
    nombre: string;
}

interface SPD {
    id: number;
    nombre: string;
    zona_id: number;
}

interface UserFormDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    onUserCreated?: () => void;
    user?: UserProfile | null;
}

const UserFormDrawer: React.FC<UserFormDrawerProps> = ({ isOpen, onClose, onUserCreated, user }) => {
    const { alert } = useAlert();
    const [roles, setRoles] = useState<Role[]>([]);
    // Solo un Administrador puede asignar el rol Administrador (ver migración
    // 20261116000004_fix_escalada_privilegios_usuarios.sql). Un Coordinador que intente
    // elegirlo ahora recibe un error de la base — se oculta la opción para que no llegue
    // a intentarlo.
    const [viewerIsAdmin, setViewerIsAdmin] = useState(false);
    // Rol que tenía el usuario al abrir el formulario (modo edición). Se usa para
    // no tocar usuarios_roles si el rol no cambió -- ver nota en handleSubmit.
    const [originalRolId, setOriginalRolId] = useState('');
    const [zonas, setZonas] = useState<Zona[]>([]);
    const [spds, setSpds] = useState<SPD[]>([]);
    const [loading, setLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [showInvitationModal, setShowInvitationModal] = useState(false);
    const [invitationLink, setInvitationLink] = useState('');
    const [copied, setCopied] = useState(false);
    const [sendingResend, setSendingResend] = useState(false);

    // Credenciales del usuario Consulta recién creado (email + password en claro,
    // para copiar/compartir -- no hay flujo de invitación por mail para este rol).
    const [showCredentialsModal, setShowCredentialsModal] = useState(false);
    const [createdPassword, setCreatedPassword] = useState('');
    const [copiedField, setCopiedField] = useState<'email' | 'password' | null>(null);
    const [extendingAccess, setExtendingAccess] = useState(false);

    // Form State
    const [formData, setFormData] = useState({
        nombre_completo: '',
        email: '',
        rol_id: '',
        zona_id: '',
        servicio_proteccion_id: '',
        activo: true,
        dias_vigencia: '7'
    });

    const generarPassword = () => {
        // 16 caracteres con mayúscula/minúscula/número/símbolo garantizados
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%';
        let pass = '';
        for (let i = 0; i < 16; i++) {
            pass += chars[Math.floor(Math.random() * chars.length)];
        }
        return pass;
    };

    const fetchData = async () => {
        setLoading(true);
        try {
            const [rRes, zRes, sRes] = await Promise.all([
                supabase.from('roles').select('*'),
                supabase.from('zonas').select('*'),
                supabase.from('servicios_proteccion').select('*')
            ]);

            if (rRes.data) setRoles(rRes.data as Role[]);
            if (zRes.data) setZonas(zRes.data as Zona[]);
            if (sRes.data) setSpds(sRes.data as SPD[]);
        } catch (error) {
            console.error('Error fetching data:', error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        const fetchViewerRole = async () => {
            try {
                const { data: { user: authUser } } = await supabase.auth.getUser();
                if (!authUser) return;
                const { data } = await supabase
                    .from('usuarios')
                    .select('usuarios_roles(roles(nombre))')
                    .eq('id', authUser.id)
                    .single();
                const nombres = (data as any)?.usuarios_roles?.map((ur: any) => ur.roles?.nombre) || [];
                setViewerIsAdmin(nombres.includes('Administrador'));
            } catch (error) {
                console.error('Error fetching viewer role:', error);
            }
        };
        void fetchViewerRole();
    }, []);

    useEffect(() => {
        if (isOpen) {
            void fetchData();
            if (user) {
                const roleId = user.usuarios_roles?.[0]?.rol_id;
                setOriginalRolId(roleId?.toString() || '');
                setFormData({
                    nombre_completo: user.nombre_completo || '',
                    email: user.email || '',
                    rol_id: roleId?.toString() || '',
                    zona_id: user.zona_id?.toString() || '',
                    servicio_proteccion_id: user.servicio_proteccion_id?.toString() || '',
                    activo: user.activo !== undefined ? user.activo : true,
                    dias_vigencia: '7'
                });
            } else {
                setFormData({
                    nombre_completo: '',
                    email: '',
                    rol_id: '',
                    zona_id: '',
                    servicio_proteccion_id: '',
                    activo: true,
                    dias_vigencia: '7'
                });
            }
            setCreatedPassword('');
        }
    }, [isOpen, user]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSubmitting(true);

        try {
            if (user) {
                // MODO EDICIÓN (acceso_expira_at no se toca acá -- se extiende aparte
                // con el botón "Extender vigencia" para no resetear el plazo por error
                // al guardar un cambio de nombre/zona/etc.)
                const { error: updateError } = await supabase
                    .from('usuarios')
                    .update({
                        nombre_completo: formData.nombre_completo,
                        zona_id: formData.zona_id ? parseInt(formData.zona_id) : null,
                        servicio_proteccion_id: formData.servicio_proteccion_id ? parseInt(formData.servicio_proteccion_id) : null,
                        activo: formData.activo
                    })
                    .eq('id', user.id);

                if (updateError) throw updateError;

                // Actualizar Rol -- solo si realmente cambió. Si se deja igual, no se
                // toca usuarios_roles: evita que un Coordinador que edita el perfil de
                // un Administrador (sin tocar su rol) borre esa fila y después no pueda
                // reinsertarla (la política RLS le bloquea asignar el rol Administrador),
                // dejando al Administrador editado sin ningún rol.
                if (formData.rol_id !== originalRolId) {
                    await supabase
                        .from('usuarios_roles')
                        .delete()
                        .eq('usuario_id', user.id);

                    const { error: roleInsertError } = await supabase
                        .from('usuarios_roles')
                        .insert({
                            usuario_id: user.id,
                            rol_id: parseInt(formData.rol_id)
                        });

                    if (roleInsertError) throw roleInsertError;
                }

                await alert('Usuario actualizado exitosamente');
            } else {
                const isConsulta = roleName === 'Consulta';
                // Para Consulta no hay invitación por mail: se crea con contraseña
                // directa y se calcula acceso_expira_at a partir de los días elegidos.
                const passwordAEnviar = isConsulta ? (createdPassword || generarPassword()) : undefined;
                const expiraAEnviar = isConsulta
                    ? new Date(Date.now() + parseInt(formData.dias_vigencia || '7') * 24 * 60 * 60 * 1000).toISOString()
                    : undefined;

                const { data, error } = await supabase.functions.invoke('create-user', {
                    body: {
                        email: formData.email,
                        nombre_completo: formData.nombre_completo,
                        rol_id: parseInt(formData.rol_id),
                        zona_id: formData.zona_id ? parseInt(formData.zona_id) : null,
                        servicio_proteccion_id: formData.servicio_proteccion_id ? parseInt(formData.servicio_proteccion_id) : null,
                        activo: formData.activo,
                        redirectTo: `${window.location.origin}/set-password`,
                        password: passwordAEnviar,
                        acceso_expira_at: expiraAEnviar
                    }
                });

                if (error) throw error;

                // Si hubo un error parcial (ej: el usuario se creó pero el link falló)
                if (data?.error) {
                    console.warn("Error parcial:", data.error);
                    await alert(`Usuario creado, pero hubo un problema: ${data.error}`);
                    if (onUserCreated) onUserCreated();
                    onClose();
                    return;
                }

                // Consulta: mostrar email + contraseña en claro para copiar/compartir
                if (data?.temp_password) {
                    setCreatedPassword(data.temp_password);
                    setShowCredentialsModal(true);
                    if (onUserCreated) onUserCreated();
                    return;
                }

                // Si todo salió bien y tenemos el link
                if (data?.invite_link) {
                    setInvitationLink(data.invite_link);
                    setShowInvitationModal(true);
                    if (onUserCreated) onUserCreated();
                    return; // No cerramos el drawer todavía para que el modal se vea encima o solo
                }

                await alert('Usuario creado exitosamente.');
            }

            if (onUserCreated) onUserCreated();
            onClose();
        } catch (err: unknown) {
            console.error('Error:', err);
            const message = err instanceof Error ? err.message : JSON.stringify(err);
            await alert('Error al procesar la solicitud: ' + message);
        } finally {
            setSubmitting(false);
        }
    };

    const handleExtenderVigencia = async () => {
        if (!user) return;
        setExtendingAccess(true);
        try {
            const nuevaExpiracion = new Date(Date.now() + parseInt(formData.dias_vigencia || '7') * 24 * 60 * 60 * 1000).toISOString();
            const { error: extendError } = await supabase
                .from('usuarios')
                .update({ acceso_expira_at: nuevaExpiracion })
                .eq('id', user.id);

            if (extendError) throw extendError;
            user.acceso_expira_at = nuevaExpiracion;
            await alert(`Acceso extendido hasta ${new Date(nuevaExpiracion).toLocaleDateString('es-AR')}`);
            if (onUserCreated) onUserCreated();
        } catch (err: unknown) {
            console.error('Error:', err);
            const message = err instanceof Error ? err.message : JSON.stringify(err);
            await alert('Error al extender la vigencia: ' + message);
        } finally {
            setExtendingAccess(false);
        }
    };

    if (!isOpen) return null;

    const selectedRole = roles.find(r => r.id.toString() === formData.rol_id);
    const roleName = selectedRole?.nombre;

    return (
        <>
            <div
                className="fixed inset-0 bg-black/40 backdrop-blur-sm z-40 transition-opacity"
                onClick={onClose}
            ></div>

            <div className="fixed top-0 right-0 h-full w-full max-w-[520px] bg-white dark:bg-[#112121] z-50 shadow-2xl flex flex-col border-l border-[#dce5e5] dark:border-[#2d4141] transition-transform animate-slide-in-right">
                <div className="flex flex-col gap-1 p-6 border-b border-[#dce5e5] dark:border-[#2d4141]">
                    <div className="flex justify-between items-start">
                        <div>
                            <h2 className="text-[#111818] dark:text-white tracking-tight text-2xl font-bold leading-tight">
                                {user ? 'Editar Usuario' : 'Nuevo Usuario'}
                            </h2>
                            <p className="text-[#638888] dark:text-[#a3bdbd] text-sm font-normal leading-normal">
                                {user ? `Editando cuenta de ${user.email}` : 'Complete los datos para dar de alta un usuario en el sistema.'}
                            </p>
                        </div>
                        <button
                            onClick={onClose}
                            className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors"
                        >
                            <span className="material-symbols-outlined text-[#638888]">close</span>
                        </button>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto custom-scrollbar">
                    <form className="flex flex-col gap-8 py-6" id="userForm" onSubmit={handleSubmit}>
                        <section>
                            <div className="flex items-center gap-2 px-6 mb-2">
                                <span className="material-symbols-outlined text-primary text-sm">person</span>
                                <h3 className="text-[#111818] dark:text-white text-lg font-bold leading-tight tracking-[-0.015em]">Datos Personales</h3>
                            </div>
                            <div className="px-6 flex flex-col gap-4">
                                <label className="flex flex-col">
                                    <p className="text-[#111818] dark:text-white text-sm font-medium leading-normal pb-1.5">Nombre Completo</p>
                                    <input
                                        className="w-full rounded-lg text-[#111818] dark:text-white border border-[#dce5e5] dark:border-[#2a3a3a] bg-white dark:bg-[#1a2d2d] h-12 placeholder:text-[#638888]/60 p-[12px] text-base font-normal focus:ring-2 focus:ring-primary focus:border-transparent outline-none transition-all"
                                        placeholder="Ej: Juan Pérez"
                                        type="text"
                                        value={formData.nombre_completo}
                                        onChange={e => setFormData({ ...formData, nombre_completo: e.target.value })}
                                        required
                                    />
                                </label>
                                <label className="flex flex-col">
                                    <p className="text-[#111818] dark:text-white text-sm font-medium leading-normal pb-1.5">Correo Electrónico Institucional</p>
                                    <input
                                        className={`w-full rounded-lg text-[#111818] dark:text-white border border-[#dce5e5] dark:border-[#2a3a3a] bg-white dark:bg-[#1a2d2d] h-12 p-[12px] text-base font-normal focus:ring-2 focus:ring-primary focus:border-transparent outline-none transition-all ${user ? 'opacity-60 grayscale cursor-not-allowed' : ''}`}
                                        placeholder="usuario@organismo.gob.ar"
                                        type="email"
                                        value={formData.email}
                                        onChange={e => setFormData({ ...formData, email: e.target.value })}
                                        required
                                        readOnly={!!user}
                                    />
                                </label>
                            </div>
                        </section>

                        <hr className="mx-6 border-[#dce5e5] dark:border-[#2d4141]" />

                        <section>
                            <div className="flex items-center gap-2 px-6 mb-2">
                                <span className="material-symbols-outlined text-primary text-sm">shield_person</span>
                                <h3 className="text-[#111818] dark:text-white text-lg font-bold leading-tight tracking-[-0.015em]">Rol y Permisos</h3>
                            </div>
                            <div className="px-6 flex flex-col gap-3">
                                <p className="text-[#111818] dark:text-white text-sm font-medium leading-normal">Perfil de Usuario</p>
                                <div className="grid grid-cols-1 gap-2">
                                    {roles
                                        .filter(role => viewerIsAdmin || role.nombre !== 'Administrador')
                                        .map((role) => (
                                        <label key={role.id} className="relative flex items-center p-3 cursor-pointer rounded-lg border border-[#dce5e5] dark:border-[#2a3a3a] bg-white dark:bg-[#1a2d2d] hover:bg-slate-50 dark:hover:bg-[#1d3535] transition-colors">
                                            <input
                                                className="w-4 h-4 text-primary border-gray-300 focus:ring-primary"
                                                name="role"
                                                type="radio"
                                                value={role.id}
                                                checked={formData.rol_id === role.id.toString()}
                                                onChange={e => setFormData({ ...formData, rol_id: e.target.value })}
                                                required
                                            />
                                            <div className="ml-3">
                                                <p className="text-sm font-bold text-[#111818] dark:text-white leading-none">{role.nombre}</p>
                                                <p className="text-xs text-[#638888] mt-1">Acceso nivel {role.nombre}</p>
                                            </div>
                                        </label>
                                    ))}
                                </div>
                            </div>
                        </section>

                        <hr className="mx-6 border-[#dce5e5] dark:border-[#2d4141]" />

                        {formData.rol_id && roleName !== 'Administrador' && (
                            <section>
                                <div className="flex items-center gap-2 px-6 mb-2">
                                    <span className="material-symbols-outlined text-primary text-sm">account_balance</span>
                                    <h3 className="text-[#111818] dark:text-white text-lg font-bold leading-tight tracking-[-0.015em]">Asignación Institucional</h3>
                                </div>
                                <div className="px-6 flex flex-col gap-4">
                                    <label className="flex flex-col">
                                        <p className="text-[#111818] dark:text-white text-sm font-medium leading-normal pb-1.5">Zona / Jurisdicción</p>
                                        <div className="relative">
                                            <select
                                                className="appearance-none w-full rounded-lg text-[#111818] dark:text-white border border-[#dce5e5] dark:border-[#2a3a3a] bg-white dark:bg-[#1a2d2d] h-12 p-[12px] text-base font-normal focus:outline-0 focus:ring-2 focus:ring-primary transition-all"
                                                value={formData.zona_id}
                                                onChange={e => setFormData({ ...formData, zona_id: e.target.value })}
                                                required={roleName === 'Coordinador' || roleName === 'Profesional' || roleName === 'Consulta'}
                                            >
                                                <option value="">Seleccione zona</option>
                                                {zonas.map(z => <option key={z.id} value={z.id}>{z.nombre}</option>)}
                                            </select>
                                            <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-[#638888] pointer-events-none">unfold_more</span>
                                        </div>
                                    </label>

                                    {(roleName === 'Profesional' || roleName === 'Consulta') && (
                                        <label className="flex flex-col">
                                            <p className="text-[#111818] dark:text-white text-sm font-medium leading-normal pb-1.5">Organismo (SPD)</p>
                                            <div className="relative">
                                                <select
                                                    className="appearance-none w-full rounded-lg text-[#111818] dark:text-white border border-[#dce5e5] dark:border-[#2a3a3a] bg-white dark:bg-[#1a2d2d] h-12 p-[12px] text-base font-normal focus:outline-0 focus:ring-2 focus:ring-primary transition-all"
                                                    value={formData.servicio_proteccion_id}
                                                    onChange={e => setFormData({ ...formData, servicio_proteccion_id: e.target.value })}
                                                    required
                                                >
                                                    <option value="">Seleccione el organismo</option>
                                                    {spds
                                                        .filter(s => !formData.zona_id || s.zona_id.toString() === formData.zona_id)
                                                        .map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)
                                                    }
                                                </select>
                                                <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-[#638888] pointer-events-none">unfold_more</span>
                                            </div>
                                        </label>
                                    )}

                                    {roleName === 'Consulta' && (
                                        <p className="text-xs text-secondary bg-secondary/10 border border-secondary/20 rounded-lg px-3 py-2">
                                            Este rol solo puede leer datos del SPD elegido, nunca escribir, y pierde el acceso automáticamente al vencer la vigencia.
                                        </p>
                                    )}
                                </div>
                            </section>
                        )}

                        {roleName === 'Consulta' && (
                            <>
                                <hr className="mx-6 border-[#dce5e5] dark:border-[#2d4141]" />
                                <section>
                                    <div className="flex items-center gap-2 px-6 mb-2">
                                        <span className="material-symbols-outlined text-secondary text-sm">schedule</span>
                                        <h3 className="text-[#111818] dark:text-white text-lg font-bold leading-tight tracking-[-0.015em]">Vigencia y Credenciales</h3>
                                    </div>
                                    <div className="px-6 flex flex-col gap-4">
                                        {!user && (
                                            <label className="flex flex-col">
                                                <p className="text-[#111818] dark:text-white text-sm font-medium leading-normal pb-1.5">Días de vigencia del acceso</p>
                                                <input
                                                    className="w-full rounded-lg text-[#111818] dark:text-white border border-[#dce5e5] dark:border-[#2a3a3a] bg-white dark:bg-[#1a2d2d] h-12 p-[12px] text-base font-normal focus:ring-2 focus:ring-secondary focus:border-transparent outline-none transition-all"
                                                    type="number"
                                                    min={1}
                                                    max={90}
                                                    value={formData.dias_vigencia}
                                                    onChange={e => setFormData({ ...formData, dias_vigencia: e.target.value })}
                                                    required
                                                />
                                            </label>
                                        )}

                                        {!user && (
                                            <label className="flex flex-col">
                                                <p className="text-[#111818] dark:text-white text-sm font-medium leading-normal pb-1.5">Contraseña temporal</p>
                                                <div className="flex gap-2">
                                                    <input
                                                        className="flex-1 rounded-lg text-[#111818] dark:text-white border border-[#dce5e5] dark:border-[#2a3a3a] bg-white dark:bg-[#1a2d2d] h-12 p-[12px] text-sm font-mono focus:ring-2 focus:ring-secondary focus:border-transparent outline-none transition-all"
                                                        type="text"
                                                        placeholder="Se genera automáticamente si la dejás vacía"
                                                        value={createdPassword}
                                                        onChange={e => setCreatedPassword(e.target.value)}
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => setCreatedPassword(generarPassword())}
                                                        className="px-4 rounded-lg border border-[#dce5e5] dark:border-[#2a3a3a] text-secondary hover:bg-secondary/10 transition-colors text-sm font-semibold"
                                                    >
                                                        Generar
                                                    </button>
                                                </div>
                                            </label>
                                        )}

                                        {user && (
                                            <div className="flex flex-col gap-2">
                                                <p className="text-[#111818] dark:text-white text-sm font-medium leading-normal">
                                                    {user.acceso_expira_at ? (
                                                        new Date(user.acceso_expira_at).getTime() > Date.now()
                                                            ? `Acceso vigente hasta ${new Date(user.acceso_expira_at).toLocaleDateString('es-AR')}`
                                                            : `Acceso vencido desde ${new Date(user.acceso_expira_at).toLocaleDateString('es-AR')}`
                                                    ) : 'Sin vigencia configurada'}
                                                </p>
                                                <div className="flex gap-2 items-end">
                                                    <label className="flex flex-col flex-1">
                                                        <p className="text-xs text-[#638888] pb-1">Extender por (días)</p>
                                                        <input
                                                            className="w-full rounded-lg text-[#111818] dark:text-white border border-[#dce5e5] dark:border-[#2a3a3a] bg-white dark:bg-[#1a2d2d] h-10 px-3 text-sm focus:ring-2 focus:ring-secondary focus:border-transparent outline-none transition-all"
                                                            type="number"
                                                            min={1}
                                                            max={90}
                                                            value={formData.dias_vigencia}
                                                            onChange={e => setFormData({ ...formData, dias_vigencia: e.target.value })}
                                                        />
                                                    </label>
                                                    <button
                                                        type="button"
                                                        disabled={extendingAccess}
                                                        onClick={() => void handleExtenderVigencia()}
                                                        className="h-10 px-4 rounded-lg bg-secondary text-white text-sm font-semibold hover:brightness-105 transition-all disabled:opacity-50"
                                                    >
                                                        {extendingAccess ? 'Extendiendo...' : 'Extender vigencia'}
                                                    </button>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </section>
                            </>
                        )}

                        <hr className="mx-6 border-[#dce5e5] dark:border-[#2d4141]" />

                        <section className="pb-10">
                            <div className="px-6 flex items-center justify-between">
                                <div className="flex flex-col">
                                    <h3 className="text-[#111818] dark:text-white text-base font-bold leading-tight">Estado de la Cuenta</h3>
                                    <p className="text-[#638888] text-xs font-normal">Habilite o deshabilite el acceso inmediato.</p>
                                </div>
                                <label className="inline-flex items-center cursor-pointer">
                                    <input
                                        type="checkbox"
                                        className="sr-only peer"
                                        checked={formData.activo}
                                        onChange={e => setFormData({ ...formData, activo: e.target.checked })}
                                    />
                                    <div className="relative w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-primary"></div>
                                    <span className="ms-3 text-sm font-medium text-[#111818] dark:text-white">Activo</span>
                                </label>
                            </div>
                        </section>
                    </form>
                </div>

                <div className="p-6 border-t border-[#dce5e5] dark:border-[#2d4141] flex gap-3 bg-white dark:bg-[#112121]">
                    <button
                        onClick={onClose}
                        type="button"
                        disabled={submitting}
                        className="flex-1 px-4 py-3 rounded-lg border border-[#dce5e5] dark:border-[#2d4141] text-[#111818] dark:text-white font-bold text-sm hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
                    >
                        Cancelar
                    </button>
                    <button
                        form="userForm"
                        disabled={submitting || loading}
                        className="flex-[2] px-4 py-3 rounded-lg bg-primary text-white font-bold text-sm shadow-lg shadow-primary/20 hover:brightness-105 active:scale-[0.98] transition-all disabled:opacity-50"
                    >
                        {submitting ? (
                            <div className="flex items-center justify-center gap-2">
                                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-slate-900"></div>
                                <span>Procesando...</span>
                            </div>
                        ) : (user ? 'Guardar Cambios' : 'Crear Usuario')}
                    </button>
                </div>
            </div>

            {/* Modal de Invitación Premium */}
            {showInvitationModal && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
                    <div 
                        className="absolute inset-0 bg-slate-900/60 backdrop-blur-md animate-fade-in"
                        onClick={() => {
                            setShowInvitationModal(false);
                            onClose();
                        }}
                    ></div>
                    
                    <div className="relative glass p-8 rounded-2xl shadow-2xl max-w-md w-full animate-zoom-in flex flex-col items-center text-center">
                        <div className="w-16 h-16 bg-primary/20 rounded-full flex items-center justify-center mb-6">
                            <span className="material-symbols-outlined text-primary text-4xl">mark_email_read</span>
                        </div>
                        
                        <h2 className="text-[#111818] dark:text-white text-2xl font-bold mb-2">¡Usuario Creado!</h2>
                        <p className="text-[#638888] dark:text-[#a3bdbd] text-sm mb-8">
                            Se ha generado el acceso para <span className="font-bold text-primary">{formData.email}</span>. 
                            Copia el enlace o envíalo directamente por correo.
                        </p>
                        
                        <div className="w-full mb-6">
                            <p className="text-left text-xs font-bold text-[#638888] mb-2 uppercase tracking-wider">Enlace de Activación</p>
                            <div className="flex gap-2">
                                <input 
                                    readOnly 
                                    value={invitationLink}
                                    className="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-slate-600 dark:text-slate-300 outline-none focus:ring-1 focus:ring-primary"
                                />
                                <button 
                                    onClick={() => {
                                        navigator.clipboard.writeText(invitationLink);
                                        setCopied(true);
                                        setTimeout(() => setCopied(false), 2000);
                                    }}
                                    className={`p-2 rounded-lg transition-all duration-300 flex items-center justify-center ${copied ? 'bg-green-100 dark:bg-green-900/30' : 'bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600'}`}
                                    title={copied ? "¡Copiado!" : "Copiar enlace"}
                                >
                                    <span className={`material-symbols-outlined text-sm transition-all ${copied ? 'text-green-600 dark:text-green-400 scale-110' : 'text-slate-600 dark:text-slate-300'}`}>
                                        {copied ? 'check' : 'content_copy'}
                                    </span>
                                </button>
                            </div>
                        </div>
                        
                        <div className="flex flex-col gap-3 w-full">
                            <button
                                onClick={() => {
                                    const subject = encodeURIComponent("Invitación al Sistema Protección Derechos NnyA Municipal");
                                    const body = encodeURIComponent(
                                        `Hola ${formData.nombre_completo},\n\n` +
                                        `Se ha creado tu cuenta en el sistema. Para activar tu acceso y configurar tu contraseña, por favor haz clic en el siguiente enlace:\n\n` +
                                        `${invitationLink}\n\n` +
                                        `Si tienes algún problema para ingresar, contacta al administrador.\n\n` +
                                        `Saludos.`
                                    );
                                    
                                    const mailtoUrl = `mailto:${formData.email}?subject=${subject}&body=${body}`;
                                    window.location.href = mailtoUrl;
                                }}
                                className="w-full py-3 text-primary text-sm font-semibold hover:underline flex items-center justify-center gap-1"
                            >
                                <span className="material-symbols-outlined text-sm">alternate_email</span>
                                Abrir en cliente de correo local
                            </button>

                            <button
                                onClick={async () => {
                                    setSendingResend(true);
                                    try {
                                        const { error: sendError } = await supabase.functions.invoke('send-email', {
                                            body: {
                                                to: formData.email,
                                                subject: "Invitación al Sistema Protección Derechos NnyA Municipal",
                                                html: `
                                                    <div style="font-family: sans-serif; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #eee; border-radius: 10px; overflow: hidden;">
                                                        <div style="background-color: #1a2e2e; padding: 20px; text-align: center;">
                                                            <h1 style="color: white; margin: 0; font-size: 20px;">Sistema Protección Derechos NnyA Municipal</h1>
                                                        </div>
                                                        <div style="padding: 30px;">
                                                            <h2 style="color: #1a2e2e; margin-top: 0;">¡Hola ${formData.nombre_completo}!</h2>
                                                            <p>Se ha creado tu cuenta institucional en nuestra plataforma.</p>
                                                            <p>Para activar tu acceso y configurar tu contraseña, por favor haz clic en el siguiente botón:</p>
                                                            <div style="text-align: center; margin: 30px 0;">
                                                                <a href="${invitationLink}" 
                                                                   style="display: inline-block; padding: 14px 28px; background-color: #00897b; color: white; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 16px; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
                                                                   Activar mi cuenta y acceder
                                                                </a>
                                                            </div>
                                                            <p style="font-size: 14px; color: #666; border-top: 1px solid #eee; pt-20">
                                                                Si el botón no funciona, copia y pega este enlace en tu navegador:<br>
                                                                <span style="color: #00897b; overflow-wrap: break-word;">${invitationLink}</span>
                                                            </p>
                                                        </div>
                                                        <div style="background-color: #f9f9f9; padding: 20px; text-align: center; font-size: 12px; color: #888;">
                                                            &copy; 2026 Sistema de Infancias. Este es un mensaje automático.
                                                        </div>
                                                    </div>
                                                `
                                            }
                                        });

                                        if (sendError) throw sendError;
                                        await alert('¡Invitación enviada con éxito!');
                                        setShowInvitationModal(false);
                                        onClose();
                                    } catch (err) {
                                        console.error('Error al enviar con Resend:', err);
                                        await alert('Error al enviar el correo automático. Intenta con el cliente local.');
                                    } finally {
                                        setSendingResend(false);
                                    }
                                }}
                                disabled={sendingResend}
                                className="w-full py-4 bg-primary text-white font-bold rounded-xl shadow-lg shadow-primary/30 hover:brightness-110 active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-70"
                            >
                                {sendingResend ? (
                                    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                                ) : (
                                    <span className="material-symbols-outlined">send_and_archive</span>
                                )}
                                {sendingResend ? 'Enviando...' : 'Enviar Invitación Institucional'}
                            </button>
                            
                            <button
                                onClick={() => {
                                    setShowInvitationModal(false);
                                    onClose();
                                }}
                                className="w-full py-3 text-slate-500 dark:text-slate-400 font-medium text-sm hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                            >
                                Finalizar
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal de Credenciales (usuario Consulta de acceso temporal) */}
            {showCredentialsModal && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
                    <div
                        className="absolute inset-0 bg-slate-900/60 backdrop-blur-md animate-fade-in"
                        onClick={() => {
                            setShowCredentialsModal(false);
                            onClose();
                        }}
                    ></div>

                    <div className="relative glass p-8 rounded-2xl shadow-2xl max-w-md w-full animate-zoom-in flex flex-col items-center text-center">
                        <div className="w-16 h-16 bg-secondary/20 rounded-full flex items-center justify-center mb-6">
                            <span className="material-symbols-outlined text-secondary text-4xl">visibility</span>
                        </div>

                        <h2 className="text-[#111818] dark:text-white text-2xl font-bold mb-2">Usuario de Solo Lectura Creado</h2>
                        <p className="text-[#638888] dark:text-[#a3bdbd] text-sm mb-6">
                            Compartí estas credenciales con quien vaya a usar el acceso. Vencen a los {formData.dias_vigencia} día{formData.dias_vigencia === '1' ? '' : 's'} — después, el sistema no le va a mostrar ningún dato.
                        </p>

                        <div className="w-full flex flex-col gap-4 mb-6">
                            <div>
                                <p className="text-left text-xs font-bold text-[#638888] mb-2 uppercase tracking-wider">Email</p>
                                <div className="flex gap-2">
                                    <input readOnly value={formData.email} className="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm font-mono text-slate-600 dark:text-slate-300 outline-none" />
                                    <button
                                        onClick={() => { navigator.clipboard.writeText(formData.email); setCopiedField('email'); setTimeout(() => setCopiedField(null), 2000); }}
                                        className="p-2 rounded-lg bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 transition-all flex items-center justify-center"
                                    >
                                        <span className="material-symbols-outlined text-sm text-slate-600 dark:text-slate-300">{copiedField === 'email' ? 'check' : 'content_copy'}</span>
                                    </button>
                                </div>
                            </div>
                            <div>
                                <p className="text-left text-xs font-bold text-[#638888] mb-2 uppercase tracking-wider">Contraseña</p>
                                <div className="flex gap-2">
                                    <input readOnly value={createdPassword} className="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm font-mono text-slate-600 dark:text-slate-300 outline-none" />
                                    <button
                                        onClick={() => { navigator.clipboard.writeText(createdPassword); setCopiedField('password'); setTimeout(() => setCopiedField(null), 2000); }}
                                        className="p-2 rounded-lg bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 transition-all flex items-center justify-center"
                                    >
                                        <span className="material-symbols-outlined text-sm text-slate-600 dark:text-slate-300">{copiedField === 'password' ? 'check' : 'content_copy'}</span>
                                    </button>
                                </div>
                            </div>
                        </div>

                        <p className="text-xs text-red-500 mb-4">Esta contraseña no se puede volver a ver después de cerrar esta ventana. Copiala ahora.</p>

                        <button
                            onClick={() => {
                                setShowCredentialsModal(false);
                                onClose();
                            }}
                            className="w-full py-3 bg-secondary text-white font-bold rounded-xl shadow-lg shadow-secondary/30 hover:brightness-110 active:scale-[0.98] transition-all"
                        >
                            Listo
                        </button>
                    </div>
                </div>
            )}
        </>
    );
};

export default UserFormDrawer;
