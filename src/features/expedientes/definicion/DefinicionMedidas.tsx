
import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../../../lib/supabase';
import { format } from 'date-fns';
import { es } from 'date-fns/locale/es';
import { MEASURE_TYPES } from './constants';
import Breadcrumbs from '../../../components/ui/Breadcrumbs';
import { useAlert } from '../../../components/ui/AlertModal';

const DefinicionMedidas = () => {
    const { alert, confirm } = useAlert();
    const { expedienteId, ingresoId } = useParams<{ expedienteId: string; ingresoId: string }>();
    const navigate = useNavigate();
    const [ingreso, setIngreso] = useState<any>(null);
    const [vulneraciones, setVulneraciones] = useState<any[]>([]);
    const [medidas, setMedidas] = useState<any[]>([]);
    const [showModal, setShowModal] = useState(false);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const savingRef = useRef(false);

    // Form state
    const [newMedida, setNewMedida] = useState<{
        medida_propuesta: string;
        descripcion: string;
        responsables: string;
        fecha_plazo: string;
        selectedRights: number[];
    }>({
        medida_propuesta: '',
        descripcion: '',
        responsables: '',
        fecha_plazo: '',
        selectedRights: []
    });

    useEffect(() => {
        const fetchData = async () => {
            if (!ingresoId) return;
            setLoading(true);
            try {
                // Fetch Ingreso
                const { data: ingData } = await supabase
                    .from('vw_ingresos_detalle')
                    .select('*')
                    .eq('id', ingresoId)
                    .single();
                setIngreso(ingData);

                // Fetch Vulneraciones
                const { data: vulData } = await supabase
                    .from('derechos_vulnerados')
                    .select('*, catalogo_derechos(id, categoria, subcategoria)')
                    .eq('ingreso_id', ingresoId);
                setVulneraciones(vulData || []);

                // Fetch Medidas with actions count
                const { data: medData } = await supabase
                    .from('medidas')
                    .select(`
                        *,
                        medidas_derechos(derecho_id),
                        medidas_acciones(id, estado)
                    `)
                    .eq('ingreso_id', ingresoId)
                    .order('created_at', { ascending: false });
                setMedidas(medData || []);

                // Fetch Sintesis Status to validate if enabled
                const { data: sintesis } = await supabase
                    .from('form3_informe_sintesis')
                    .select('estado')
                    .eq('ingreso_id', ingresoId)
                    .maybeSingle();

                if (sintesis?.estado !== 'finalizado') {
                    // In a real app we might redirect or show a locked state.
                    // For now we will check in render.
                }

            } catch (error) {
                console.error(error);
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, [ingresoId]);

    const handleSaveMedida = async () => {
        if (!ingresoId || !newMedida.medida_propuesta || savingRef.current) return;
        savingRef.current = true;
        setSaving(true);
        try {
            // Save Medida
            const { data: insertedMedida, error } = await supabase.from('medidas').insert({
                ingreso_id: ingresoId,
                medida_propuesta: newMedida.medida_propuesta,
                descripcion: newMedida.descripcion,
                responsables: newMedida.responsables,
                fecha_plazo: newMedida.fecha_plazo || null,
                estado: 'activa',
                restituido: false
            }).select().single();

            if (error) throw error;

            // Link Rights
            if (newMedida.selectedRights.length > 0) {
                const rightsPayload = newMedida.selectedRights.map(rid => ({
                    medida_id: insertedMedida.id,
                    derecho_id: rid
                }));
                await supabase.from('medidas_derechos').insert(rightsPayload);
            }

            // Refresh
            const { data: medData } = await supabase
                .from('medidas')
                .select(`
                    *,
                    medidas_derechos(derecho_id),
                    medidas_acciones(id, estado)
                `)
                .eq('ingreso_id', ingresoId)
                .order('created_at', { ascending: false });
            setMedidas(medData || []);

            // Track user in parent ingreso
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                await supabase.from('ingresos').update({
                    ultimo_usuario_id: user.id,
                    updated_at: new Date().toISOString()
                }).eq('id', ingresoId);

                await supabase.from('auditoria').insert({
                    tabla: 'ingresos',
                    registro_id: ingresoId as unknown as number,
                    accion: 'NUEVA_MEDIDA',
                    usuario_id: user.id
                });
            }

            setShowModal(false);
            setNewMedida({
                medida_propuesta: '',
                descripcion: '',
                responsables: '',
                fecha_plazo: '',
                selectedRights: []
            });
        } catch (error) {
            console.error('Error saving measure:', error);
            await alert('Error al guardar la medida');
        } finally {
            setSaving(false);
            savingRef.current = false;
        }
    };

    const updateMeasureStatus = async (measureId: number, newStatus: string) => {
        try {
            const { error } = await supabase
                .from('medidas')
                .update({ estado: newStatus })
                .eq('id', measureId);

            if (error) throw error;

            setMedidas(prev => prev.map(m => m.id === measureId ? { ...m, estado: newStatus } : m));

            // Track in audit
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                const actionPrefix = 'STATUS_';
                const actionName = newStatus.toUpperCase().replace(' ', '_');
                await supabase.from('auditoria').insert({
                    tabla: 'medidas',
                    registro_id: measureId,
                    accion: (actionPrefix + actionName).slice(0, 20),
                    usuario_id: user.id
                });
            }
        } catch (error) {
            console.error('Error updating status:', error);
            await alert('Error al actualizar el estado');
        }
    };

    const handleDeleteMedida = async (measureId: number) => {
        if (!(await confirm('¿Está seguro de que desea eliminar esta medida? Esta acción eliminará también todas las acciones vinculadas y no se puede deshacer.', { danger: true, confirmText: 'Eliminar' }))) return;

        try {
            // Delete related data first (just in case cascade is not set in DB)
            await supabase.from('medidas_derechos').delete().eq('medida_id', measureId);
            await supabase.from('medidas_acciones').delete().eq('medida_id', measureId);
            
            const { error } = await supabase
                .from('medidas')
                .delete()
                .eq('id', measureId);

            if (error) throw error;

            setMedidas(prev => prev.filter(m => m.id !== measureId));

            // Track in audit
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                await supabase.from('auditoria').insert({
                    tabla: 'medidas',
                    registro_id: measureId,
                    accion: 'ELIMINAR_MEDIDA',
                    usuario_id: user.id
                });
            }
        } catch (error) {
            console.error('Error deleting measure:', error);
            await alert('Error al eliminar la medida. Verifique los permisos o si existen dependencias activas.');
        }
    };

    if (loading) return <div className="p-10 flex justify-center text-slate-500">Cargando definición de medidas...</div>;

    return (
        <div className="flex flex-col min-h-screen bg-[#f9fafa] dark:bg-[#1a1e23] text-[#121617] dark:text-gray-100 font-sans">

            {/* Modal */}
            {showModal && (
                <div className="fixed inset-0 z-[100] bg-black/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-in fade-in">
                    <div className="bg-white dark:bg-zinc-900 w-full max-w-3xl rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
                        <div className="px-4 sm:px-8 py-4 sm:py-6 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
                            <div>
                                <h2 className="text-xl sm:text-2xl font-black tracking-tight dark:text-white">Nueva Medida de Protección</h2>
                                <p className="text-xs text-gray-500 uppercase font-bold tracking-widest mt-1">Configuración detallada</p>
                            </div>
                            <button onClick={() => setShowModal(false)} className="size-10 rounded-full hover:bg-gray-100 dark:hover:bg-zinc-800 flex items-center justify-center transition-all">
                                <span className="material-symbols-outlined">close</span>
                            </button>
                        </div>

                        <div className="p-4 sm:p-8 overflow-y-auto space-y-6 sm:space-y-8 flex-1 custom-scrollbar">
                            <div>
                                <label className="block text-sm font-bold mb-2 text-gray-700 dark:text-gray-300">Tipo de Medida</label>
                                <select
                                    className="w-full bg-gray-50 dark:bg-zinc-800 border-none rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 dark:text-white"
                                    value={newMedida.medida_propuesta}
                                    onChange={(e) => setNewMedida({ ...newMedida, medida_propuesta: e.target.value })}
                                >
                                    <option value="">Seleccionar tipo...</option>
                                    {MEASURE_TYPES.map((t, i) => (
                                        <option key={i} value={t}>{t}</option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="block text-sm font-bold mb-2 text-gray-700 dark:text-gray-300">Descripción Detallada</label>
                                <textarea
                                    className="w-full bg-gray-50 dark:bg-zinc-800 border-none rounded-xl p-4 text-sm focus:ring-2 focus:ring-primary/20 dark:text-white"
                                    placeholder="Justificación y detalles de la medida..."
                                    rows={4}
                                    value={newMedida.descripcion}
                                    onChange={(e) => setNewMedida({ ...newMedida, descripcion: e.target.value })}
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-bold mb-4 text-gray-700 dark:text-gray-300">Derechos Vinculados</label>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-40 overflow-y-auto custom-scrollbar">
                                    {vulneraciones.map((vul) => (
                                        <label key={vul.id} className="flex items-center gap-3 p-3 rounded-xl border border-gray-200 dark:border-zinc-700 cursor-pointer hover:bg-primary/5 dark:hover:bg-zinc-800 transition-colors">
                                            <input
                                                type="checkbox"
                                                className="rounded text-primary focus:ring-primary"
                                                checked={newMedida.selectedRights.includes(vul.catalogo_derechos?.id)}
                                                onChange={(e) => {
                                                    const id = vul.catalogo_derechos?.id;
                                                    if (e.target.checked) setNewMedida(prev => ({ ...prev, selectedRights: [...prev.selectedRights, id] }));
                                                    else setNewMedida(prev => ({ ...prev, selectedRights: prev.selectedRights.filter(x => x !== id) }));
                                                }}
                                            />
                                            <span className="text-xs font-semibold dark:text-gray-300">
                                                {vul.catalogo_derechos?.categoria} - {vul.catalogo_derechos?.subcategoria}
                                            </span>
                                        </label>
                                    ))}
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                                <div>
                                    <label className="block text-sm font-bold mb-2 text-gray-700 dark:text-gray-300">Responsable Principal</label>
                                    <input
                                        type="text"
                                        className="w-full bg-gray-50 dark:bg-zinc-800 border-none rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 dark:text-white"
                                        placeholder="Ej: Equipo Técnico, Escuela, etc."
                                        value={newMedida.responsables}
                                        onChange={(e) => setNewMedida({ ...newMedida, responsables: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-bold mb-2 text-gray-700 dark:text-gray-300">Plazo de Revisión</label>
                                    <input
                                        type="date"
                                        className="w-full bg-gray-50 dark:bg-zinc-800 border-none rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary/20 dark:text-white"
                                        value={newMedida.fecha_plazo}
                                        onChange={(e) => setNewMedida({ ...newMedida, fecha_plazo: e.target.value })}
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="px-4 sm:px-8 py-4 sm:py-6 bg-gray-50 dark:bg-zinc-800/50 flex flex-col-reverse sm:flex-row justify-end gap-3 sm:gap-4 border-t border-gray-100 dark:border-gray-800">
                            <button onClick={() => setShowModal(false)} className="w-full sm:w-auto px-6 py-2.5 rounded-xl font-bold text-sm text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 text-center">Cancelar</button>
                            <button 
                                onClick={handleSaveMedida} 
                                disabled={saving}
                                className="w-full sm:w-auto px-8 py-2.5 rounded-xl bg-primary text-white font-bold text-sm shadow-lg shadow-primary/20 hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                            >
                                {saving ? (
                                    <>
                                        <div className="size-4 border-2 border-white/20 border-t-white rounded-full animate-spin"></div>
                                        Guardando...
                                    </>
                                ) : 'Guardar Medida'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <main className="flex-1 flex flex-col p-4 sm:p-6 lg:p-10 pb-32 max-w-[1400px] mx-auto w-full">
                <Breadcrumbs
                    items={[
                        { label: 'Expedientes', path: '/expedientes' },
                        { label: 'Historial de Ingresos', path: `/expedientes/${ingreso?.expediente_id}/ingresos` },
                        { label: 'Detalle de Legajo', path: `/expedientes/${ingreso?.expediente_id}/ingresos/${ingresoId}` },
                        { label: 'Definición de Medidas', active: true }
                    ]}
                />

                {/* Page Heading */}
                <div className="mb-6 sm:mb-8">
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                        <div>
                            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-[#121617] dark:text-white">Definición de Medidas</h1>
                            <p className="text-gray-500 dark:text-gray-400 mt-2 text-sm sm:text-base max-w-2xl">Configure las acciones legales y sociales requeridas para la restitución de derechos del niño, niña o adolescente.</p>
                        </div>
                        <div className="flex gap-3 w-full sm:w-auto">
                            <button
                                onClick={() => navigate(`/expedientes/${expedienteId}/acta/${ingresoId}`)}
                                className="w-full sm:w-auto justify-center flex items-center gap-2 px-6 py-3 bg-white dark:bg-zinc-800 border-2 border-secondary text-secondary rounded-xl font-bold text-sm hover:bg-secondary/5 transition-all shrink-0"
                            >
                                <span className="material-symbols-outlined">description</span>
                                Acta de Compromiso
                            </button>
                            <button
                                onClick={() => setShowModal(true)}
                                className="w-full sm:w-auto justify-center flex items-center gap-2 px-6 py-3 bg-primary text-white rounded-xl font-bold text-sm shadow-lg shadow-primary/20 hover:bg-primary/90 transition-all shrink-0"
                            >
                                <span className="material-symbols-outlined">add_circle</span>
                                Nueva Medida
                            </button>
                        </div>
                    </div>
                </div>

                {/* Rights Summary */}
                <section className="mb-8 sm:mb-10 bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 p-4 sm:p-6 shadow-sm">
                    <div className="flex items-center gap-2 mb-4">
                        <span className="material-symbols-outlined text-primary text-xl">warning</span>
                        <h2 className="text-xs sm:text-sm font-bold uppercase tracking-widest text-gray-400">Derechos Vulnerados Identificados</h2>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {vulneraciones.map((v, i) => (
                            <div key={i} className="flex items-center gap-2 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 px-3 py-1.5 rounded-full text-xs font-bold border border-red-100 dark:border-red-900/30">
                                <span className="material-symbols-outlined text-base">shield</span>
                                {v.catalogo_derechos?.categoria} ({v.catalogo_derechos?.subcategoria})
                            </div>
                        ))}
                        {vulneraciones.length === 0 && <span className="text-sm text-gray-400 italic">No se han marcado derechos vulnerados en etapas previas.</span>}
                    </div>
                </section>

                {/* Measures Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
                    {medidas.map((m) => (
                        <div
                            key={m.id}
                            className="measure-card bg-white dark:bg-zinc-900 rounded-2xl border border-gray-200 dark:border-zinc-800 shadow-sm p-4 sm:p-6 flex flex-col hover:shadow-md transition-all duration-200 group relative"
                        >
                            <div className="flex justify-between items-start gap-2 mb-4">
                                <div className="flex flex-wrap gap-1.5 sm:gap-2">
                                    {['pendiente', 'en proceso', 'completa'].map((status) => (
                                        <button
                                            key={status}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                updateMeasureStatus(m.id, status);
                                            }}
                                            className={`px-2.5 sm:px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${m.estado === status
                                                ? status === 'completa' ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20' :
                                                    status === 'en proceso' ? 'bg-primary text-white shadow-lg shadow-primary/20' :
                                                        'bg-slate-500 text-white shadow-lg shadow-slate-500/20'
                                                : 'bg-slate-100 dark:bg-zinc-800 text-slate-400 hover:bg-slate-200'
                                                }`}
                                        >
                                            {status}
                                        </button>
                                    ))}
                                </div>
                                <div className="flex gap-1 shrink-0">
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            handleDeleteMedida(m.id);
                                        }}
                                        className="material-symbols-outlined text-gray-400 hover:text-red-500 transition-colors p-1"
                                        title="Eliminar Medida"
                                    >
                                        delete
                                    </button>
                                    <button
                                        onClick={() => navigate(`/expedientes/${expedienteId}/definicion/${ingresoId}/medida/${m.id}`)}
                                        className="material-symbols-outlined text-gray-400 hover:text-primary transition-colors p-1"
                                        title="Ver detalles"
                                    >
                                        arrow_forward
                                    </button>
                                </div>
                            </div>
                            <div onClick={() => navigate(`/expedientes/${expedienteId}/definicion/${ingresoId}/medida/${m.id}`)} className="cursor-pointer flex-1">
                                <h3 className="text-md font-bold mb-2 dark:text-white line-clamp-2">{m.medida_propuesta}</h3>
                                <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed mb-4 line-clamp-3">
                                    {m.descripcion}
                                </p>

                                {/* Action Progress Summary */}
                                {m.medidas_acciones && m.medidas_acciones.length > 0 && (
                                    <div className="mb-6 bg-gray-50/50 dark:bg-zinc-800/30 p-3 sm:p-4 rounded-xl border border-gray-100 dark:border-zinc-800/50">
                                        <div className="flex justify-between items-center mb-2">
                                            <div className="flex items-center gap-2">
                                                <span className="material-symbols-outlined text-primary text-sm">checklist_rtl</span>
                                                <span className="text-[10px] font-black uppercase tracking-widest text-gray-500">Plan de Acción</span>
                                            </div>
                                            <span className="text-[10px] font-black text-primary">
                                                {m.medidas_acciones.filter((a: any) => a.estado === 'completado').length}/{m.medidas_acciones.length}
                                            </span>
                                        </div>
                                        <div className="h-1.5 w-full bg-gray-200 dark:bg-zinc-800 rounded-full overflow-hidden">
                                            <div
                                                className="h-full bg-primary rounded-full transition-all duration-500"
                                                style={{
                                                    width: `${Math.round((m.medidas_acciones.filter((a: any) => a.estado === 'completado').length / m.medidas_acciones.length) * 100)}%`
                                                }}
                                            ></div>
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div className="space-y-3 mb-6 mt-auto">
                                <div className="flex items-center justify-between text-xs">
                                    <span className="text-gray-400 flex items-center gap-1 font-bold uppercase tracking-wider"><span className="material-symbols-outlined text-sm">groups</span> Responsables:</span>
                                    <span className="font-semibold dark:text-gray-300">{m.responsables || 'S/D'}</span>
                                </div>
                                <div className="flex items-center justify-between text-xs">
                                    <span className="text-gray-400 flex items-center gap-1 font-bold uppercase tracking-wider"><span className="material-symbols-outlined text-sm">event</span> Plazo:</span>
                                    <span className="font-bold text-amber-600">
                                        {m.fecha_plazo ? format(new Date(m.fecha_plazo.includes('T') ? m.fecha_plazo : `${m.fecha_plazo}T12:00:00`), "dd MMM yyyy", { locale: es }) : 'Indefinido'}
                                    </span>
                                </div>
                            </div>
                        </div>
                    ))}

                    {/* Empty State / Add Placeholder */}
                    <div onClick={() => setShowModal(true)} className="border-2 border-dashed border-gray-200 dark:border-zinc-800 rounded-2xl flex flex-col items-center justify-center p-6 sm:p-10 group cursor-pointer hover:border-primary/50 hover:bg-primary/5 transition-all min-h-[220px] sm:min-h-[300px]">
                        <div className="size-12 sm:size-14 rounded-full bg-gray-100 dark:bg-zinc-800 flex items-center justify-center text-gray-400 group-hover:bg-primary/20 group-hover:text-primary transition-all mb-3 sm:mb-4">
                            <span className="material-symbols-outlined text-2xl sm:text-3xl">add</span>
                        </div>
                        <p className="font-bold text-sm sm:text-base text-gray-500 group-hover:text-primary">Definir Nueva Medida</p>
                        <p className="text-xs text-gray-400 mt-1 text-center">Haga clic para iniciar el formulario</p>
                    </div>
                </div>
            </main>
        </div>
    );
};

export default DefinicionMedidas;
