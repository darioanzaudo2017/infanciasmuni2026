import React, { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabase';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import Breadcrumbs from '../../../components/ui/Breadcrumbs';
import { useAlert } from '../../../components/ui/AlertModal';

interface AccionesProps {
    ingreso: any;
    planificacion: any;
    onUpdated: () => void;
}

const AccionesAmpliacion: React.FC<AccionesProps> = ({ ingreso, planificacion, onUpdated }) => {
    const { alert } = useAlert();
    const [intervenciones, setIntervenciones] = useState<any[]>([]);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [usuarios, setUsuarios] = useState<any[]>([]);
    const [personasDisponibles, setPersonasDisponibles] = useState<any[]>([]);
    const [isPlanModalOpen, setIsPlanModalOpen] = useState(false);
    const [selectedIntervencion, setSelectedIntervencion] = useState<any | null>(null);
    const [editingIntervencion, setEditingIntervencion] = useState<any | null>(null);
    const [busquedaProfesional, setBusquedaProfesional] = useState('');
    const [busquedaEquipo, setBusquedaEquipo] = useState('');
    const [isEditingPlan, setIsEditingPlan] = useState(false);
    const [isSavingPlan, setIsSavingPlan] = useState(false);
    const [isHistorialOpen, setIsHistorialOpen] = useState(false);
    const [historialEventos, setHistorialEventos] = useState<any[]>([]);
    const [loadingHistorial, setLoadingHistorial] = useState(false);
    const [versionSeleccionada, setVersionSeleccionada] = useState<any | null>(null);
    const [editPlanData, setEditPlanData] = useState({
        objetivos: '',
        estrategias: '',
        fecha_inicio: '',
        fecha_fin_estimada: '',
        equipo_ids: [] as string[]
    });

    type Participante = {
        nombre: string;
        vinculo: string;
        tipo_entrevistado: string;
        dni: string;
        edad: string;
        convive: boolean;
    };

    // Form state for new intervention
    const [newIntervencion, setNewIntervencion] = useState({
        tipo_entrevistado: 'Adulto',
        fecha: format(new Date(), 'yyyy-MM-dd'),
        hora: format(new Date(), 'HH:mm'),
        entrevistado_nombre: '',
        vinculo: 'Padre/Madre',
        convive: false,
        telefono: '',
        dni: '',
        edad: '',
        ocupacion: '',
        direccion: '',
        nombre_institucion: '',
        registro: '',
        fortalezas: '',
        observaciones_sugerencias: '',
        asistencia: 'Asistió',
        profesionales_ids: [] as string[],
        documentos: [] as { file: File; nombre: string; subcategoria: string }[],
        es_grupal: false,
        participantes: [] as Participante[]
    });

    const participanteVacio = (): Participante => ({
        nombre: '',
        vinculo: 'Padre/Madre',
        tipo_entrevistado: 'Adulto',
        dni: '',
        edad: '',
        convive: false
    });

    const addParticipante = () => {
        setNewIntervencion(prev => ({ ...prev, participantes: [...prev.participantes, participanteVacio()] }));
    };

    const updateParticipante = (idx: number, field: keyof Participante, value: string | boolean) => {
        setNewIntervencion(prev => {
            const updated = [...prev.participantes];
            updated[idx] = { ...updated[idx], [field]: value };
            return { ...prev, participantes: updated };
        });
    };

    const removeParticipante = (idx: number) => {
        setNewIntervencion(prev => ({ ...prev, participantes: prev.participantes.filter((_, i) => i !== idx) }));
    };

    const calculateAge = (birthDate: string) => {
        if (!birthDate) return '';
        const today = new Date();
        const birth = new Date(birthDate);
        let age = today.getFullYear() - birth.getFullYear();
        const m = today.getMonth() - birth.getMonth();
        if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
            age--;
        }
        return age.toString();
    };

    const loadNNyAData = () => {
        const nino = ingreso.expedientes?.ninos;
        if (nino) {
            setNewIntervencion({
                ...newIntervencion,
                entrevistado_nombre: `${nino.nombre} ${nino.apellido}`.trim(),
                dni: nino.dni?.toString() || '',
                edad: calculateAge(nino.fecha_nacimiento),
                direccion: `${nino.domicilio || ''} ${nino.barrio || ''} ${nino.localidad || ''}`.trim(),
                vinculo: 'NNyA'
            });
        }
    };

    const handleEditClick = (item: any) => {
        setEditingIntervencion(item);
        setNewIntervencion({
            tipo_entrevistado: item.tipo_entrevistado,
            fecha: item.fecha,
            hora: item.hora,
            entrevistado_nombre: item.entrevistado_nombre,
            vinculo: item.vinculo,
            convive: item.convive,
            telefono: item.telefono || '',
            dni: item.dni || '',
            edad: item.edad?.toString() || '',
            ocupacion: item.ocupacion || '',
            direccion: item.direccion || '',
            nombre_institucion: item.nombre_institucion || '',
            registro: item.registro,
            fortalezas: item.fortalezas || '',
            observaciones_sugerencias: item.observaciones_sugerencias || '',
            asistencia: item.asistencia,
            profesionales_ids: (item.form2_intervencion_profesionales || []).map((p: any) => p.usuario_id),
            documentos: [],
            es_grupal: false,
            participantes: (item.participantes || []) as Participante[]
        });
        setIsModalOpen(true);
    };

    const fetchIntervenciones = async () => {
        const { data } = await supabase
            .from('form2_intervenciones')
            .select('*, form2_intervencion_profesionales(usuario_id)')
            .eq('ingreso_id', ingreso.id)
            .order('fecha', { ascending: false })
            .order('hora', { ascending: false });

        if (data) setIntervenciones(data);
    };

    const fetchUsuarios = async () => {
        const spdId = ingreso?.expedientes?.servicio_proteccion_id;
        let query = supabase.from('usuarios').select('id, nombre_completo').eq('activo', true);
        if (spdId) query = query.eq('servicio_proteccion_id', spdId);
        const { data } = await query;
        if (data) setUsuarios(data);
    };

    const fetchPersonas = async () => {
        const [family, support] = await Promise.all([
            supabase.from('grupo_conviviente').select('*').eq('ingreso_id', ingreso.id),
            supabase.from('referentes_comunitarios').select('*').eq('ingreso_id', ingreso.id)
        ]);

        const combined = [
            ...(family.data || []).map(p => ({ ...p, source: 'Familiar' })),
            ...(support.data || []).map(p => ({ ...p, source: 'Referente' }))
        ];
        setPersonasDisponibles(combined);
    };

    useEffect(() => {
        void fetchIntervenciones();
        void fetchUsuarios();
        void fetchPersonas();
    }, [ingreso.id]);

    const handleOpenEditPlan = () => {
        setEditPlanData({
            objetivos: planificacion.objetivos || '',
            estrategias: planificacion.estrategias || '',
            fecha_inicio: planificacion.fecha_inicio || '',
            fecha_fin_estimada: planificacion.fecha_fin_estimada || '',
            equipo_ids: (planificacion.form2_equipo || []).map((m: any) => m.usuario_id)
        });
        setIsEditingPlan(true);
    };

    const handleOpenHistorial = async () => {
        setVersionSeleccionada(null);
        setIsHistorialOpen(true);
        setLoadingHistorial(true);
        try {
            const { data } = await supabase
                .from('auditoria')
                .select('id, accion, usuario_id, datos_nuevos, created_at')
                .eq('tabla', 'form2_planificacion')
                .eq('registro_id', planificacion.id)
                .order('created_at', { ascending: false });
            setHistorialEventos(data || []);
        } catch (error) {
            console.error('Error al cargar historial del plan:', error);
        } finally {
            setLoadingHistorial(false);
        }
    };

    const handleToggleEquipoEdit = (userId: string) => {
        setEditPlanData(prev => ({
            ...prev,
            equipo_ids: prev.equipo_ids.includes(userId)
                ? prev.equipo_ids.filter(id => id !== userId)
                : [...prev.equipo_ids, userId]
        }));
    };

    const handleSavePlan = async () => {
        if (!editPlanData.objetivos || !editPlanData.estrategias) {
            await alert('Por favor complete objetivos y estrategias.');
            return;
        }

        setIsSavingPlan(true);
        try {
            const { error: planErr } = await supabase.from('form2_planificacion').update({
                objetivos: editPlanData.objetivos,
                estrategias: editPlanData.estrategias,
                fecha_inicio: editPlanData.fecha_inicio,
                fecha_fin_estimada: editPlanData.fecha_fin_estimada
            }).eq('id', planificacion.id);

            if (planErr) throw planErr;

            const idsActuales = (planificacion.form2_equipo || []).map((m: any) => m.usuario_id);
            const idsAgregar = editPlanData.equipo_ids.filter(id => !idsActuales.includes(id));
            const idsQuitar = idsActuales.filter((id: string) => !editPlanData.equipo_ids.includes(id));

            if (idsAgregar.length > 0) {
                const { error: addErr } = await supabase.from('form2_equipo').insert(
                    idsAgregar.map(uid => ({ planificacion_id: planificacion.id, usuario_id: uid }))
                );
                if (addErr) throw addErr;
            }

            if (idsQuitar.length > 0) {
                const { error: delErr } = await supabase.from('form2_equipo')
                    .delete()
                    .eq('planificacion_id', planificacion.id)
                    .in('usuario_id', idsQuitar);
                if (delErr) throw delErr;
            }

            setIsEditingPlan(false);
            onUpdated();
        } catch (error: any) {
            console.error('Error updating plan:', error);
            await alert('Error al guardar: ' + error.message);
        } finally {
            setIsSavingPlan(false);
        }
    };

    const handleSaveIntervencion = async () => {
        if (!newIntervencion.entrevistado_nombre || !newIntervencion.registro) {
            await alert('Por favor complete el nombre y el registro.');
            return;
        }

        setIsSaving(true);
        try {
            // 1. Prepare intervention data
            const interventionData = {
                ingreso_id: ingreso.id,
                tipo_entrevistado: newIntervencion.tipo_entrevistado,
                fecha: newIntervencion.fecha,
                hora: newIntervencion.hora,
                entrevistado_nombre: newIntervencion.entrevistado_nombre,
                vinculo: newIntervencion.vinculo,
                convive: newIntervencion.convive,
                telefono: newIntervencion.telefono,
                dni: newIntervencion.dni,
                edad: newIntervencion.edad ? parseInt(newIntervencion.edad) : null,
                ocupacion: newIntervencion.ocupacion,
                direccion: newIntervencion.direccion,
                nombre_institucion: newIntervencion.nombre_institucion,
                registro: newIntervencion.registro,
                fortalezas: newIntervencion.fortalezas,
                observaciones_sugerencias: newIntervencion.observaciones_sugerencias,
                asistencia: newIntervencion.asistencia,
                es_grupal: newIntervencion.es_grupal,
                participantes: newIntervencion.participantes.length > 0 ? newIntervencion.participantes : []
            };

            // 2. Save main intervention
            let intervencion;
            if (editingIntervencion) {
                const { data, error: updErr } = await supabase
                    .from('form2_intervenciones')
                    .update(interventionData)
                    .eq('id', editingIntervencion.id)
                    .select()
                    .single();
                if (updErr) throw updErr;
                intervencion = data;

                // Refresh Professionals for main
                await supabase.from('form2_intervencion_profesionales').delete().eq('intervencion_id', editingIntervencion.id);
            } else {
                const { data, error: intErr } = await supabase.from('form2_intervenciones').insert(interventionData).select().single();
                if (intErr) throw intErr;
                intervencion = data;
            }

            // 3. Save Professionals for main
            if (newIntervencion.profesionales_ids.length > 0) {
                const profPayload = newIntervencion.profesionales_ids.map(uid => ({
                    intervencion_id: intervencion.id,
                    usuario_id: uid
                }));
                await supabase.from('form2_intervencion_profesionales').insert(profPayload);
            }

            // 4. Handle Group Replication (Solo en nuevas intervenciones)
            const replicatedIds: Record<string, string> = {};
            // Filtrar familiares de personasDisponibles que tengan vinculación
            const familiarSource = personasDisponibles.filter(p => p.source === 'Familiar' && p.linked_ingreso_id);

            if (!editingIntervencion && newIntervencion.es_grupal && familiarSource.length > 0) {
                for (const member of familiarSource) {
                    try {
                        const { data: replicatedInt, error: repErr } = await supabase.from('form2_intervenciones').insert({
                            ...interventionData,
                            ingreso_id: member.linked_ingreso_id,
                            registro: `[REPLICADO GRUPAL] ${newIntervencion.registro}`
                        }).select().single();

                        if (!repErr) {
                            replicatedIds[member.linked_ingreso_id] = replicatedInt.id;
                            if (newIntervencion.profesionales_ids.length > 0) {
                                const profRepPayload = newIntervencion.profesionales_ids.map(uid => ({
                                    intervencion_id: replicatedInt.id,
                                    usuario_id: uid
                                }));
                                await supabase.from('form2_intervencion_profesionales').insert(profRepPayload);
                            }
                        }
                    } catch (repError) {
                        console.warn(`Error replicando en ingreso ${member.linked_ingreso_id}:`, repError);
                    }
                }
            }

            // 5. Save documents (only for main for now to avoid storage duplication, or could link to same URL)
            // ... document saving logic ...
            if (newIntervencion.documentos.length > 0) {
                for (const doc of newIntervencion.documentos) {
                    try {
                        const fileExt = doc.file.name.split('.').pop();
                        const fileName = `${Math.random().toString(36).substring(2)}_${Date.now()}.${fileExt}`;
                        const filePath = `${ingreso.expediente_id}/${fileName}`;

                        const { error: uploadError } = await supabase.storage.from('expedientes').upload(filePath, doc.file);
                        if (uploadError) throw uploadError;

                        const { data: { publicUrl } } = supabase.storage.from('expedientes').getPublicUrl(filePath);

                        await supabase.from('documentos').insert({
                            ingreso_id: ingreso.id,
                            intervencion_id: intervencion.id,
                            origen: 'Ampliación',
                            tipo: fileExt?.toUpperCase() === 'PDF' ? 'PDF' : 'Imagen',
                            subcategoria: doc.subcategoria,
                            nombre: doc.nombre,
                            url: publicUrl
                        });

                        // Replicate document records
                        if (newIntervencion.es_grupal) {
                            for (const [linkedIngId, repIntId] of Object.entries(replicatedIds)) {
                                try {
                                    await supabase.from('documentos').insert({
                                        ingreso_id: linkedIngId,
                                        intervencion_id: repIntId,
                                        origen: 'Ampliación',
                                        tipo: fileExt?.toUpperCase() === 'PDF' ? 'PDF' : 'Imagen',
                                        subcategoria: doc.subcategoria,
                                        nombre: doc.nombre,
                                        url: publicUrl
                                    });
                                } catch (repDocErr) {
                                    console.warn(`Error replicando documento en ingreso ${linkedIngId}:`, repDocErr);
                                }
                            }
                        }
                    } catch (err) {
                        console.error('Error subiendo archivo:', doc.nombre, err);
                    }
                }
            }

            // 6. Audit
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                await supabase.from('ingresos').update({ ultimo_usuario_id: user.id, updated_at: new Date().toISOString() }).eq('id', ingreso.id);
                await supabase.from('auditoria').insert({
                    tabla: 'ingresos',
                    registro_id: ingreso.id,
                    accion: editingIntervencion ? 'EDICION_INTERVENCION' : 'NUEVA_INTERVENCION_GRUPAL',
                    usuario_id: user.id
                });
            }

            setIsModalOpen(false);
            setEditingIntervencion(null);
            setBusquedaProfesional('');
            setNewIntervencion({
                tipo_entrevistado: 'Adulto',
                fecha: format(new Date(), 'yyyy-MM-dd'),
                hora: format(new Date(), 'HH:mm'),
                entrevistado_nombre: '',
                vinculo: 'Padre/Madre',
                convive: false,
                telefono: '',
                dni: '',
                edad: '',
                ocupacion: '',
                direccion: '',
                nombre_institucion: '',
                registro: '',
                fortalezas: '',
                observaciones_sugerencias: '',
                asistencia: 'Asistió',
                profesionales_ids: [],
                documentos: [],
                es_grupal: false,
                participantes: []
            });
            void fetchIntervenciones();
        } catch (error: any) {
            await alert('Error al guardar: ' + error.message);
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="flex flex-col min-h-screen bg-slate-50 dark:bg-[#101722] font-display">
            {/* Main Content */}
            <div className="flex-1 flex flex-col max-w-7xl mx-auto w-full pb-12">
                {/* Breadcrumbs & Header */}
                <div className="px-4 sm:px-6 pt-6 sm:pt-10 space-y-4">
                    <Breadcrumbs
                        items={[
                            { label: 'Expedientes', path: '/expedientes' },
                            { label: 'Historial de Ingresos', path: `/expedientes/${ingreso.expediente_id}/ingresos` },
                            { label: 'Detalle de Legajo', path: `/expedientes/${ingreso.expediente_id}/ingresos/${ingreso.id}` },
                            { label: 'Ampliación de Información', active: true }
                        ]}
                    />

                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 sm:gap-6 bg-white dark:bg-slate-900 p-4 sm:p-6 md:p-8 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden relative group">
                        <div className="absolute top-0 left-0 w-2 h-full bg-primary/20 group-hover:bg-primary transition-all"></div>
                        <div className="flex flex-col gap-2 relative z-10">
                            <h1 className="text-[#111418] dark:text-white text-2xl sm:text-3xl font-black leading-tight tracking-tight">Ampliación de Información</h1>
                            <p className="text-[#60728a] dark:text-slate-400 text-xs sm:text-sm max-w-2xl font-medium italic">"{planificacion.objetivos.substring(0, 100)}..."</p>
                        </div>
                        <div className="flex gap-3 relative z-10 w-full sm:w-auto">
                            <button onClick={() => {
                                setEditingIntervencion(null);
                                setNewIntervencion({
                                    tipo_entrevistado: 'Adulto',
                                    fecha: format(new Date(), 'yyyy-MM-dd'),
                                    hora: format(new Date(), 'HH:mm'),
                                    entrevistado_nombre: '',
                                    vinculo: 'Padre/Madre',
                                    convive: false,
                                    telefono: '',
                                    dni: '',
                                    edad: '',
                                    ocupacion: '',
                                    direccion: '',
                                    nombre_institucion: '',
                                    registro: '',
                                    fortalezas: '',
                                    observaciones_sugerencias: '',
                                    asistencia: 'Asistió',
                                    profesionales_ids: [],
                                    documentos: [],
                                    es_grupal: false,
                                    participantes: []
                                });
                                setBusquedaProfesional('');
                                setIsModalOpen(true);
                            }} className="w-full sm:w-auto justify-center px-6 h-12 sm:h-14 bg-primary text-white rounded-2xl text-[10px] font-black uppercase tracking-[0.2em] shadow-xl shadow-primary/20 hover:scale-105 active:scale-95 transition-all flex items-center gap-2">
                                <span className="material-symbols-outlined text-xl">add_box</span>
                                <span>Nueva Acción</span>
                            </button>
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 px-4 sm:px-6 mt-6 sm:mt-8">
                    {/* Left Column: Summary & Quick Actions */}
                    <div className="lg:col-span-4 space-y-6">
                        {/* Profile Card */}
                        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm text-center flex flex-col items-center gap-4">
                            <div className="size-24 rounded-3xl bg-primary/10 flex items-center justify-center text-primary">
                                <span className="material-symbols-outlined text-5xl">person</span>
                            </div>
                            <div>
                                <h3 className="text-xl font-black tracking-tight">{ingreso.expedientes?.ninos?.nombre} {ingreso.expedientes?.ninos?.apellido}</h3>
                                <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">{ingreso.expedientes?.ninos?.dni || 'S/D DNI'}</p>
                            </div>
                            <div className="grid grid-cols-2 gap-3 w-full pt-4 border-t border-slate-50 dark:border-slate-800">
                                <div className="p-3 bg-slate-50/50 dark:bg-slate-800/50 rounded-2xl text-left">
                                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Etapa</p>
                                    <p className="text-xs font-bold capitalize">{ingreso.etapa}</p>
                                </div>
                                <div className="p-3 bg-slate-50/50 dark:bg-slate-800/50 rounded-2xl text-left">
                                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">DNI Niño/a</p>
                                    <p className="text-xs font-bold">{ingreso.expedientes?.ninos?.dni || '-'}</p>
                                </div>
                            </div>
                        </div>

                        {/* Planning Info */}
                        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-6">
                            <div className="flex items-center justify-between">
                                <h4 className="text-xs font-black uppercase tracking-widest text-slate-400">Plan de Ampliación</h4>
                                <button
                                    onClick={() => { handleOpenEditPlan(); setIsPlanModalOpen(true); }}
                                    title="Editar plan de ampliación"
                                    className="size-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-primary hover:bg-primary/10 transition-colors"
                                >
                                    <span className="material-symbols-outlined text-lg">edit</span>
                                </button>
                            </div>
                            <div className="space-y-4">
                                <div className="flex gap-4">
                                    <span className="material-symbols-outlined text-primary bg-primary/10 p-2 rounded-xl h-fit">target</span>
                                    <div>
                                        <p className="text-[10px] font-black uppercase tracking-widest text-[#60708a] mb-1">Estrategia</p>
                                        <p className="text-sm font-bold text-slate-700 dark:text-slate-300 leading-snug">{planificacion.estrategias}</p>
                                    </div>
                                </div>
                                <div className="flex gap-4">
                                    <span className="material-symbols-outlined text-primary bg-primary/10 p-2 rounded-xl h-fit">calendar_month</span>
                                    <div>
                                        <p className="text-[10px] font-black uppercase tracking-widest text-[#60708a] mb-1">Cierre Estimado</p>
                                        <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                                            {planificacion.fecha_fin_estimada ? format(new Date(planificacion.fecha_fin_estimada), "dd 'de' MMMM", { locale: es }) : 'Pendiente'}
                                        </p>
                                    </div>
                                </div>
                                <button
                                    onClick={() => { setIsEditingPlan(false); setIsPlanModalOpen(true); }}
                                    className="w-full mt-2 py-3 bg-slate-50 dark:bg-slate-800 text-primary border border-primary/20 hover:border-primary rounded-2xl text-[10px] font-black uppercase tracking-[0.2em] transition-all flex items-center justify-center gap-2"
                                >
                                    <span className="material-symbols-outlined text-lg">visibility</span>
                                    Ver Plan Completo
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Right Column: Timeline */}
                    <div className="lg:col-span-8 space-y-6">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-xl font-black tracking-tight text-[#111418] dark:text-white uppercase tracking-[0.05em] flex items-center gap-3">
                                <span className="material-symbols-outlined text-primary">history</span>
                                Acciones Registradas ({intervenciones.length})
                            </h2>
                        </div>

                        {intervenciones.length === 0 ? (
                            <div className="bg-white dark:bg-slate-900 rounded-[32px] p-20 border-2 border-dashed border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center text-center">
                                <div className="w-20 h-20 bg-slate-50 dark:bg-slate-800 rounded-full flex items-center justify-center text-slate-200 mb-6">
                                    <span className="material-symbols-outlined text-5xl">history</span>
                                </div>
                                <h3 className="text-lg font-black uppercase tracking-widest text-slate-400 mb-2">Sin actividad registrada</h3>
                                <p className="text-slate-400 max-w-xs text-sm">Comience registrando una entrevista o solicitud oficial utilizando el botón de arriba.</p>
                            </div>
                        ) : (
                            <div className="relative space-y-4 sm:space-y-6 before:absolute before:left-6 sm:before:left-8 before:top-2 before:bottom-2 before:w-1 before:bg-slate-100 dark:before:bg-slate-800">
                                {intervenciones.map((item, idx) => (
                                    <div key={idx} className="relative flex gap-3 sm:gap-12 group">
                                        {/* Status Icon */}
                                        <div className={`z-10 size-12 sm:size-16 shrink-0 rounded-2xl sm:rounded-3xl flex items-center justify-center shadow-xl transition-all group-hover:scale-110 ${item.asistencia === 'Asistió' ? 'bg-emerald-500 text-white shadow-emerald-500/20' :
                                            item.asistencia === 'No asistió' ? 'bg-rose-500 text-white shadow-rose-500/20' :
                                                'bg-amber-500 text-white shadow-amber-500/20'
                                            }`}>
                                            <span className="material-symbols-outlined text-base sm:text-2xl">
                                                {item.asistencia === 'Asistió' ? 'done_all' :
                                                    item.asistencia === 'No asistió' ? 'close' : 'schedule'}
                                            </span>
                                        </div>

                                        {/* Card Content */}
                                        <div className="flex-1 min-w-0 bg-white dark:bg-slate-900 p-4 sm:p-8 rounded-2xl sm:rounded-[32px] border border-slate-100 dark:border-slate-800 shadow-sm hover:shadow-md transition-all relative overflow-hidden">
                                            <div className="absolute top-0 right-0 p-2 sm:p-4">
                                                <span className="text-[9px] sm:text-[10px] font-black text-slate-300 uppercase tracking-widest">#{intervenciones.length - idx}</span>
                                            </div>
                                            <div className="flex flex-wrap justify-between items-start gap-2 mb-3 sm:mb-4 pr-6">
                                                <div>
                                                    <h3 className="text-sm sm:text-xl font-black text-[#111418] dark:text-white leading-tight uppercase tracking-tight break-words">{item.entrevistado_nombre}</h3>
                                                    <p className="text-[9px] sm:text-[10px] font-black text-primary uppercase mt-1 tracking-widest">
                                                        {format(new Date(item.fecha), "dd MMM yyyy", { locale: es })} • {item.hora}
                                                    </p>
                                                </div>
                                                <span className={`px-2.5 sm:px-4 py-1 sm:py-1.5 rounded-xl text-[9px] sm:text-[10px] font-black uppercase tracking-widest border ${item.asistencia === 'Asistió' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                                                    item.asistencia === 'No asistió' ? 'bg-rose-50 text-rose-700 border-rose-200' :
                                                        'bg-amber-50 text-amber-700 border-amber-200'
                                                    }`}>
                                                    {item.asistencia}
                                                </span>
                                            </div>
                                            <div className="flex justify-between items-start gap-3 sm:gap-6">
                                                <p className="text-slate-600 dark:text-slate-400 text-xs sm:text-sm leading-relaxed mb-4 sm:mb-6 italic flex-1">
                                                    "{item.registro.length > 200 ? `${item.registro.substring(0, 200)}...` : item.registro}"
                                                </p>
                                                {item.registro.length > 200 && (
                                                    <button
                                                        onClick={() => setSelectedIntervencion(item)}
                                                        className="shrink-0 px-2.5 sm:px-4 py-1.5 sm:py-2 bg-slate-50 dark:bg-slate-800 text-primary rounded-xl text-[9px] sm:text-[10px] font-black uppercase tracking-widest hover:bg-primary hover:text-white transition-all"
                                                    >
                                                        Leer más
                                                    </button>
                                                )}
                                                {item.registro.length <= 200 && (
                                                    <button
                                                        onClick={() => setSelectedIntervencion(item)}
                                                        className="shrink-0 p-1.5 sm:p-2 text-slate-300 hover:text-primary transition-all"
                                                        title="Ver detalle"
                                                    >
                                                        <span className="material-symbols-outlined text-lg sm:text-xl">visibility</span>
                                                    </button>
                                                )}
                                                <button
                                                    onClick={() => handleEditClick(item)}
                                                    className="shrink-0 p-1.5 sm:p-2 text-slate-300 hover:text-amber-500 transition-all"
                                                    title="Editar registro"
                                                >
                                                    <span className="material-symbols-outlined text-lg sm:text-xl">edit</span>
                                                </button>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2 sm:gap-3 pt-4 sm:pt-6 border-t border-slate-50 dark:border-slate-800">
                                                <div className="flex -space-x-3">
                                                    {(item.form2_intervencion_profesionales || []).map((_: any, i: number) => (
                                                        <div key={i} title="Profesional" className="size-6 sm:size-8 rounded-full bg-slate-100 dark:bg-slate-800 border-2 border-white dark:border-slate-900 flex items-center justify-center text-[9px] sm:text-[10px] font-black text-slate-500 uppercase">
                                                            P
                                                        </div>
                                                    ))}
                                                </div>
                                                <span className="text-[9px] sm:text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none">
                                                    {item.vinculo} • {item.tipo_entrevistado}
                                                </span>
                                                {(item.participantes || []).length > 0 && (
                                                    <span className="px-2 sm:px-3 py-0.5 sm:py-1 bg-primary/10 text-primary rounded-full text-[8px] sm:text-[9px] font-black uppercase tracking-widest flex items-center gap-1">
                                                        <span className="material-symbols-outlined text-xs">group</span>
                                                        +{item.participantes.length} participante{item.participantes.length > 1 ? 's' : ''}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Modal de Registro de Intervención */}
            {isModalOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setIsModalOpen(false)}></div>

                    <div className="bg-[#f5f7f8] dark:bg-[#101722] w-full max-w-4xl max-h-[90vh] rounded-[32px] shadow-2xl flex flex-col overflow-hidden relative z-10 border border-slate-200 dark:border-slate-800">
                        {/* Header */}
                        <div className="flex items-center justify-between px-4 sm:px-8 py-4 sm:py-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                            <div>
                                <h2 className="text-[#111418] dark:text-white text-xl sm:text-2xl font-black leading-tight uppercase tracking-tight">
                                    {editingIntervencion ? 'Editar Acción' : 'Nueva Acción de Ampliación'}
                                </h2>
                                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-1">Etapa 2 - Ampliación y Verificación de Información</p>
                            </div>
                            <button onClick={() => {
                                setIsModalOpen(false);
                                setEditingIntervencion(null);
                            }} className="size-10 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors">
                                <span className="material-symbols-outlined text-slate-500">close</span>
                            </button>
                        </div>

                        {/* Content */}
                        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 md:p-8 space-y-6 sm:space-y-8">
                            <section className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-8">
                                <div className="space-y-4">
                                    <label className="text-[10px] font-black text-[#60708a] uppercase tracking-widest">Tipo de Entrevistado</label>
                                    <div className="flex h-14 items-center justify-center rounded-2xl bg-slate-200/50 dark:bg-slate-800/50 p-1.5">
                                        {['Adulto', 'NNyA', 'Institución'].map(type => (
                                            <button
                                                key={type}
                                                onClick={() => setNewIntervencion({ ...newIntervencion, tipo_entrevistado: type })}
                                                className={`flex-1 h-full rounded-xl text-xs font-black uppercase tracking-widest transition-all ${newIntervencion.tipo_entrevistado === type ? 'bg-white dark:bg-slate-700 text-primary shadow-sm' : 'text-slate-500'}`}
                                            >
                                                {type}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-4">
                                        <label className="text-[10px] font-black text-[#60708a] uppercase tracking-widest">Fecha</label>
                                        <input
                                            className="w-full h-14 rounded-2xl border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white px-4 text-sm font-bold focus:ring-2 focus:ring-primary outline-none"
                                            type="date"
                                            value={newIntervencion.fecha}
                                            onChange={e => setNewIntervencion({ ...newIntervencion, fecha: e.target.value })}
                                        />
                                    </div>
                                    <div className="space-y-4">
                                        <label className="text-[10px] font-black text-[#60708a] uppercase tracking-widest">Hora</label>
                                        <input
                                            className="w-full h-14 rounded-2xl border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white px-4 text-sm font-bold focus:ring-2 focus:ring-primary outline-none"
                                            type="time"
                                            value={newIntervencion.hora}
                                            onChange={e => setNewIntervencion({ ...newIntervencion, hora: e.target.value })}
                                        />
                                    </div>
                                </div>
                            </section>

                            {/* Interviewee & Professionals */}
                            <section className="bg-white dark:bg-slate-900 p-8 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-6">
                                <h3 className="text-[#111418] dark:text-white text-sm font-black uppercase tracking-widest flex items-center gap-3">
                                    <span className="material-symbols-outlined text-primary">person</span>
                                    Sujeto de la Intervención
                                </h3>

                                {/* Quick Select Personas */}
                                {personasDisponibles.length > 0 && (
                                    <div className="space-y-3">
                                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Sugerencias (Grupo Familiar / Red de Apoyo)</p>
                                        <div className="flex flex-wrap gap-2">
                                            {personasDisponibles.map((p, i) => (
                                                <button
                                                    key={i}
                                                    onClick={() => setNewIntervencion({
                                                        ...newIntervencion,
                                                        entrevistado_nombre: `${p.nombre} ${p.apellido || ''}`.trim(),
                                                        vinculo: p.vinculo || 'Padre/Madre',
                                                        convive: p.convive || false,
                                                        dni: p.dni?.toString() || '',
                                                        telefono: p.telefono || '',
                                                        direccion: p.direccion || '',
                                                        edad: p.edad?.toString() || calculateAge(p.fecha_nacimiento),
                                                        ocupacion: ''
                                                    })}
                                                    className="px-4 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 rounded-xl text-[10px] font-black uppercase tracking-widest hover:border-primary hover:text-primary transition-all flex items-center gap-2"
                                                >
                                                    <span className="material-symbols-outlined text-sm">{p.source === 'Familiar' ? 'home' : 'group'}</span>
                                                    {p.nombre} ({p.vinculo})
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    {newIntervencion.tipo_entrevistado === 'Institución' && (
                                        <div className="space-y-2 md:col-span-2 animate-in fade-in slide-in-from-top-2 duration-300">
                                            <label className="text-[10px] font-black text-[#60708a] uppercase tracking-widest">Nombre de la Institución</label>
                                            <input
                                                className="w-full h-14 rounded-2xl border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-4 text-sm font-bold focus:ring-2 focus:ring-primary outline-none"
                                                placeholder="Ej: Escuela N° 123"
                                                value={newIntervencion.nombre_institucion}
                                                onChange={e => setNewIntervencion({ ...newIntervencion, nombre_institucion: e.target.value })}
                                            />
                                        </div>
                                    )}
                                    <div className="space-y-2">
                                        <div className="flex justify-between items-center">
                                            <label className="text-[10px] font-black text-[#60708a] uppercase tracking-widest">Nombre del Entrevistado / Referente</label>
                                            {newIntervencion.tipo_entrevistado === 'NNyA' && (
                                                <button
                                                    onClick={loadNNyAData}
                                                    className="text-[9px] font-black text-primary uppercase border border-primary/20 px-2 py-1 rounded-lg hover:bg-primary/5 transition-all flex items-center gap-1"
                                                >
                                                    <span className="material-symbols-outlined text-xs">auto_fix_high</span>
                                                    Cargar datos del legajo
                                                </button>
                                            )}
                                        </div>
                                        <input
                                            className="w-full h-14 rounded-2xl border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-4 text-sm font-bold focus:ring-2 focus:ring-primary outline-none"
                                            placeholder="Ej: Carmen (Madre)"
                                            value={newIntervencion.entrevistado_nombre}
                                            onChange={e => setNewIntervencion({ ...newIntervencion, entrevistado_nombre: e.target.value })}
                                        />
                                    </div>
                                    {newIntervencion.tipo_entrevistado !== 'Institución' && (
                                        <div className="space-y-2">
                                            <label className="text-[10px] font-black text-[#60708a] uppercase tracking-widest">Vínculo</label>
                                            <select
                                                className="w-full h-14 rounded-2xl border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-4 text-sm font-bold focus:ring-2 focus:ring-primary outline-none appearance-none"
                                                value={newIntervencion.vinculo}
                                                onChange={e => setNewIntervencion({ ...newIntervencion, vinculo: e.target.value })}
                                            >
                                                {newIntervencion.tipo_entrevistado === 'NNyA' ? (
                                                    <>
                                                        <option>NNyA</option>
                                                        <option>Hermano/a</option>
                                                        <option>Tío/a materno</option>
                                                        <option>Tío/a paterno</option>
                                                        <option>Primo/a materno</option>
                                                        <option>Primo/a paterno</option>
                                                        <option>Vecino/a</option>
                                                        <option>Otro</option>
                                                    </>
                                                ) : (
                                                    <>
                                                        <option>Madre</option>
                                                        <option>Padre</option>
                                                        <option>Madre afín</option>
                                                        <option>Padre afín</option>
                                                        <option>Hermano/a</option>
                                                        <option>Abuelo/a materno</option>
                                                        <option>Abuelo/a paterno</option>
                                                        <option>Tío/a materno</option>
                                                        <option>Tío/a paterno</option>
                                                        <option>Primo/a materno</option>
                                                        <option>Primo/a paterno</option>
                                                        <option>Referente afectivo</option>
                                                        <option>Vecino/a</option>
                                                        <option>Otro</option>
                                                    </>
                                                )}
                                            </select>
                                        </div>
                                    )}

                                    {/* Additional Personal Data Fields */}
                                    {newIntervencion.tipo_entrevistado !== 'Institución' && (
                                        <div className="space-y-2">
                                            <label className="text-[10px] font-black text-[#60708a] uppercase tracking-widest">DNI</label>
                                            <input
                                                className="w-full h-14 rounded-2xl border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-4 text-sm font-bold focus:ring-2 focus:ring-primary outline-none"
                                                placeholder="Sin puntos"
                                                value={newIntervencion.dni}
                                                onChange={e => setNewIntervencion({ ...newIntervencion, dni: e.target.value })}
                                            />
                                        </div>
                                    )}
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-black text-[#60708a] uppercase tracking-widest">Teléfono</label>
                                        <input
                                            className="w-full h-14 rounded-2xl border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-4 text-sm font-bold focus:ring-2 focus:ring-primary outline-none"
                                            placeholder="Ej: 2991234567"
                                            value={newIntervencion.telefono}
                                            onChange={e => setNewIntervencion({ ...newIntervencion, telefono: e.target.value })}
                                        />
                                    </div>
                                    {newIntervencion.tipo_entrevistado !== 'Institución' && (
                                        <div className="space-y-2">
                                            <label className="text-[10px] font-black text-[#60708a] uppercase tracking-widest">Edad</label>
                                            <input
                                                className="w-full h-14 rounded-2xl border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-4 text-sm font-bold focus:ring-2 focus:ring-primary outline-none"
                                                type="number"
                                                placeholder="Años"
                                                value={newIntervencion.edad}
                                                onChange={e => setNewIntervencion({ ...newIntervencion, edad: e.target.value })}
                                            />
                                        </div>
                                    )}
                                    {newIntervencion.tipo_entrevistado !== 'Institución' && (
                                        <div className="space-y-2">
                                            <label className="text-[10px] font-black text-[#60708a] uppercase tracking-widest">Ocupación</label>
                                            <input
                                                className="w-full h-14 rounded-2xl border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-4 text-sm font-bold focus:ring-2 focus:ring-primary outline-none"
                                                placeholder="Profesión u oficio"
                                                value={newIntervencion.ocupacion}
                                                onChange={e => setNewIntervencion({ ...newIntervencion, ocupacion: e.target.value })}
                                            />
                                        </div>
                                    )}
                                    <div className="space-y-2 md:col-span-2">
                                        <label className="text-[10px] font-black text-[#60708a] uppercase tracking-widest">Dirección</label>
                                        <input
                                            className="w-full h-14 rounded-2xl border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-4 text-sm font-bold focus:ring-2 focus:ring-primary outline-none"
                                            placeholder="Calle, número, barrio"
                                            value={newIntervencion.direccion}
                                            onChange={e => setNewIntervencion({ ...newIntervencion, direccion: e.target.value })}
                                        />
                                    </div>
                                </div>
                                <div className="flex items-center gap-4 pt-2">
                                    <div
                                        onClick={() => setNewIntervencion({ ...newIntervencion, convive: !newIntervencion.convive })}
                                        className={`size-6 rounded-lg border-2 flex items-center justify-center transition-all cursor-pointer ${newIntervencion.convive ? 'bg-primary border-primary text-white' : 'border-slate-200'}`}
                                    >
                                        {newIntervencion.convive && <span className="material-symbols-outlined text-[14px]">check</span>}
                                    </div>
                                    <span className="text-sm font-bold text-slate-700 dark:text-slate-300">¿Convive con el niño, niña o adolescente?</span>
                                </div>
                            </section>

                            {/* Participantes adicionales */}
                            <section className="bg-white dark:bg-slate-900 p-8 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-6">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-[#111418] dark:text-white text-sm font-black uppercase tracking-widest flex items-center gap-3">
                                        <span className="material-symbols-outlined text-primary">group</span>
                                        Otros Participantes
                                        {newIntervencion.participantes.length > 0 && (
                                            <span className="px-2 py-0.5 bg-primary/10 text-primary rounded-full text-[10px] font-black">{newIntervencion.participantes.length}</span>
                                        )}
                                    </h3>
                                    <button
                                        onClick={addParticipante}
                                        className="px-4 py-2 bg-primary/10 text-primary rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-primary hover:text-white transition-all flex items-center gap-2"
                                    >
                                        <span className="material-symbols-outlined text-sm">person_add</span>
                                        Agregar
                                    </button>
                                </div>

                                {personasDisponibles.length > 0 && (
                                    <div className="space-y-2">
                                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Sugerencias del grupo familiar / red de apoyo</p>
                                        <div className="flex flex-wrap gap-2">
                                            {personasDisponibles.map((p, i) => {
                                                const yaAgregado = newIntervencion.participantes.some(
                                                    part => part.nombre === `${p.nombre} ${p.apellido || ''}`.trim()
                                                );
                                                return (
                                                    <button
                                                        key={i}
                                                        disabled={yaAgregado}
                                                        onClick={() => {
                                                            if (yaAgregado) return;
                                                            setNewIntervencion(prev => ({
                                                                ...prev,
                                                                participantes: [...prev.participantes, {
                                                                    nombre: `${p.nombre} ${p.apellido || ''}`.trim(),
                                                                    vinculo: p.vinculo || 'Padre/Madre',
                                                                    tipo_entrevistado: 'Adulto',
                                                                    dni: p.dni?.toString() || '',
                                                                    edad: p.edad?.toString() || calculateAge(p.fecha_nacimiento),
                                                                    convive: p.convive || false
                                                                }]
                                                            }));
                                                        }}
                                                        className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all flex items-center gap-2 ${yaAgregado ? 'bg-slate-100 text-slate-300 border-slate-100 cursor-default' : 'bg-slate-50 dark:bg-slate-800 border-slate-100 dark:border-slate-700 hover:border-primary hover:text-primary'}`}
                                                    >
                                                        <span className="material-symbols-outlined text-sm">{yaAgregado ? 'check' : (p.source === 'Familiar' ? 'home' : 'group')}</span>
                                                        {p.nombre} ({p.vinculo})
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                {newIntervencion.participantes.length === 0 ? (
                                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest text-center py-4">Sin participantes adicionales</p>
                                ) : (
                                    <div className="space-y-4">
                                        {newIntervencion.participantes.map((p, idx) => (
                                            <div key={idx} className="p-5 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-100 dark:border-slate-700 space-y-4 animate-in fade-in slide-in-from-top-2 duration-200">
                                                <div className="flex items-center justify-between">
                                                    <span className="text-[10px] font-black text-primary uppercase tracking-widest">Participante {idx + 1}</span>
                                                    <button onClick={() => removeParticipante(idx)} className="p-1 text-rose-400 hover:text-rose-600 transition-colors">
                                                        <span className="material-symbols-outlined text-lg">close</span>
                                                    </button>
                                                </div>
                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                    <div className="space-y-1">
                                                        <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Nombre</label>
                                                        <input
                                                            className="w-full h-11 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm font-bold focus:ring-2 focus:ring-primary outline-none"
                                                            placeholder="Nombre completo"
                                                            value={p.nombre}
                                                            onChange={e => updateParticipante(idx, 'nombre', e.target.value)}
                                                        />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Tipo</label>
                                                        <div className="flex h-11 items-center justify-center rounded-xl bg-slate-200/50 dark:bg-slate-700/50 p-1">
                                                            {['Adulto', 'NNyA', 'Institución'].map(type => (
                                                                <button
                                                                    key={type}
                                                                    onClick={() => updateParticipante(idx, 'tipo_entrevistado', type)}
                                                                    className={`flex-1 h-full rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${p.tipo_entrevistado === type ? 'bg-white dark:bg-slate-700 text-primary shadow-sm' : 'text-slate-500'}`}
                                                                >
                                                                    {type}
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>
                                                    <div className="space-y-1">
                                                        <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Vínculo</label>
                                                        <select
                                                            className="w-full h-11 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm font-bold focus:ring-2 focus:ring-primary outline-none appearance-none"
                                                            value={p.vinculo}
                                                            onChange={e => updateParticipante(idx, 'vinculo', e.target.value)}
                                                        >
                                                            <option>Madre</option>
                                                            <option>Padre</option>
                                                            <option>Madre afín</option>
                                                            <option>Padre afín</option>
                                                            <option>Hermano/a</option>
                                                            <option>Abuelo/a materno</option>
                                                            <option>Abuelo/a paterno</option>
                                                            <option>Tío/a materno</option>
                                                            <option>Tío/a paterno</option>
                                                            <option>Primo/a materno</option>
                                                            <option>Primo/a paterno</option>
                                                            <option>NNyA</option>
                                                            <option>Referente afectivo</option>
                                                            <option>Vecino/a</option>
                                                            <option>Otro</option>
                                                        </select>
                                                    </div>
                                                    <div className="space-y-1">
                                                        <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest">DNI</label>
                                                        <input
                                                            className="w-full h-11 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm font-bold focus:ring-2 focus:ring-primary outline-none"
                                                            placeholder="Sin puntos"
                                                            value={p.dni}
                                                            onChange={e => updateParticipante(idx, 'dni', e.target.value)}
                                                        />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Edad</label>
                                                        <input
                                                            className="w-full h-11 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm font-bold focus:ring-2 focus:ring-primary outline-none"
                                                            type="number"
                                                            placeholder="Años"
                                                            value={p.edad}
                                                            onChange={e => updateParticipante(idx, 'edad', e.target.value)}
                                                        />
                                                    </div>
                                                    <div className="flex items-center gap-3 pt-5">
                                                        <div
                                                            onClick={() => updateParticipante(idx, 'convive', !p.convive)}
                                                            className={`size-5 rounded-md border-2 flex items-center justify-center transition-all cursor-pointer ${p.convive ? 'bg-primary border-primary text-white' : 'border-slate-300'}`}
                                                        >
                                                            {p.convive && <span className="material-symbols-outlined text-[12px]">check</span>}
                                                        </div>
                                                        <span className="text-xs font-bold text-slate-600 dark:text-slate-300">¿Convive con el NNyA?</span>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </section>

                            {/* Summary / Record */}
                            <section className="space-y-6">
                                <div className="space-y-4">
                                    <label className="text-[10px] font-black text-[#60708a] uppercase tracking-widest">
                                        {newIntervencion.tipo_entrevistado === 'Institución' ? 'Relato' : 'Relato y Hallazgos de la Intervención'}
                                    </label>
                                    <textarea
                                        className="w-full p-8 rounded-[32px] border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm font-bold italic focus:ring-2 focus:ring-primary outline-none shadow-sm min-h-[160px]"
                                        placeholder="Describa aquí lo conversado, clima de la entrevista, preocupaciones detectadas y compromisos asumidos..."
                                        value={newIntervencion.registro}
                                        onChange={e => setNewIntervencion({ ...newIntervencion, registro: e.target.value })}
                                    />
                                </div>

                                <div className="space-y-4">
                                    <label className="text-[10px] font-black text-[#60708a] uppercase tracking-widest">
                                        {newIntervencion.tipo_entrevistado === 'Institución' ? 'Observaciones' : 'Fortalezas'}
                                    </label>
                                    <textarea
                                        className="w-full p-6 rounded-2xl border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm font-bold focus:ring-2 focus:ring-primary outline-none shadow-sm min-h-[100px]"
                                        placeholder={newIntervencion.tipo_entrevistado === 'Institución' ? 'Observaciones sobre la situación...' : 'Registre aquí las fortalezas detectadas durante la intervención...'}
                                        value={newIntervencion.fortalezas}
                                        onChange={e => setNewIntervencion({ ...newIntervencion, fortalezas: e.target.value })}
                                    />
                                </div>

                                <div className="space-y-4">
                                    <label className="text-[10px] font-black text-[#60708a] uppercase tracking-widest">
                                        {newIntervencion.tipo_entrevistado === 'Institución' ? 'Acuerdos' : 'Observaciones y Sugerencias'}
                                    </label>
                                    <textarea
                                        className="w-full p-6 rounded-2xl border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm font-bold focus:ring-2 focus:ring-primary outline-none shadow-sm min-h-[100px]"
                                        placeholder={newIntervencion.tipo_entrevistado === 'Institución' ? 'Acuerdos alcanzados con la institución...' : 'Propuestas, derivaciones o sugerencias de acción...'}
                                        value={newIntervencion.observaciones_sugerencias}
                                        onChange={e => setNewIntervencion({ ...newIntervencion, observaciones_sugerencias: e.target.value })}
                                    />
                                </div>

                                {personasDisponibles.some(p => p.source === 'Familiar' && p.linked_ingreso_id) && (
                                    <div className="p-6 bg-primary/5 rounded-3xl border border-primary/10 flex items-center justify-between">
                                        <div className="flex items-center gap-4">
                                            <div
                                                onClick={() => setNewIntervencion({ ...newIntervencion, es_grupal: !newIntervencion.es_grupal })}
                                                className={`size-7 rounded-lg flex items-center justify-center transition-all cursor-pointer ${newIntervencion.es_grupal ? 'bg-primary text-white shadow-lg shadow-primary/20' : 'bg-slate-100 dark:bg-slate-800 border-2 border-slate-200'}`}
                                            >
                                                {newIntervencion.es_grupal && <span className="material-symbols-outlined text-lg font-black">check</span>}
                                            </div>
                                            <div>
                                                <p className="text-sm font-black text-slate-800 dark:text-white leading-tight">Intervención Grupal</p>
                                                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-0.5">Replicar este registro en todos los familiares vinculados</p>
                                            </div>
                                        </div>
                                        {newIntervencion.es_grupal && (
                                            <div className="px-3 py-1 bg-primary text-white text-[9px] font-black uppercase tracking-widest rounded-full animate-in zoom-in-50 duration-300">
                                                Activado
                                            </div>
                                        )}
                                    </div>
                                )}
                            </section>

                            {/* Professionals Selection (Tag style) */}
                            <section className="space-y-4">
                                <label className="text-[10px] font-black text-[#60708a] uppercase tracking-widest">Profesionales Intervinientes</label>
                                <input
                                    type="text"
                                    placeholder="Buscar profesional..."
                                    value={busquedaProfesional}
                                    onChange={e => setBusquedaProfesional(e.target.value)}
                                    className="w-full px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-700 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-primary"
                                />
                                <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto pr-1">
                                    {usuarios
                                        .filter(u =>
                                            newIntervencion.profesionales_ids.includes(u.id) ||
                                            u.nombre_completo.toLowerCase().includes(busquedaProfesional.toLowerCase())
                                        )
                                        .sort((a, b) => {
                                            const aS = newIntervencion.profesionales_ids.includes(a.id);
                                            const bS = newIntervencion.profesionales_ids.includes(b.id);
                                            return aS === bS ? 0 : aS ? -1 : 1;
                                        })
                                        .map(u => {
                                        const isSel = newIntervencion.profesionales_ids.includes(u.id);
                                        return (
                                            <button
                                                key={u.id}
                                                onClick={() => {
                                                    const ids = isSel
                                                        ? newIntervencion.profesionales_ids.filter(id => id !== u.id)
                                                        : [...newIntervencion.profesionales_ids, u.id];
                                                    setNewIntervencion({ ...newIntervencion, profesionales_ids: ids });
                                                }}
                                                className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all ${isSel ? 'bg-primary text-white border-primary' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'}`}
                                            >
                                                {u.nombre_completo}
                                            </button>
                                        );
                                    })}
                                </div>
                            </section>

                            {/* Documentation Section */}
                            <section className="space-y-6 pt-6 border-t border-slate-100 dark:border-slate-800">
                                <div className="flex items-center justify-between">
                                    <label className="text-[10px] font-black text-[#60708a] uppercase tracking-widest flex items-center gap-2">
                                        <span className="material-symbols-outlined text-sm">attach_file</span>
                                        Documentación Respaldatoria
                                    </label>
                                    <label className="cursor-pointer px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-primary/10 hover:text-primary rounded-xl text-[10px] font-black uppercase tracking-widest transition-all">
                                        + Seleccionar Archivos
                                        <input
                                            type="file"
                                            multiple
                                            className="hidden"
                                            onChange={(e) => {
                                                const files = Array.from(e.target.files || []);
                                                const newDocs = files.map(f => ({
                                                    file: f,
                                                    nombre: f.name,
                                                    subcategoria: 'Informe Técnico'
                                                }));
                                                setNewIntervencion({ ...newIntervencion, documentos: [...newIntervencion.documentos, ...newDocs] });
                                            }}
                                        />
                                    </label>
                                </div>

                                {newIntervencion.documentos.length > 0 ? (
                                    <div className="space-y-3">
                                        {newIntervencion.documentos.map((doc, idx) => (
                                            <div key={idx} className="flex flex-col md:flex-row gap-4 p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm animate-in slide-in-from-left-4 duration-300">
                                                <div className="flex-1 space-y-2">
                                                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Nombre del Archivo</p>
                                                    <input
                                                        className="w-full h-10 px-3 bg-slate-50 dark:bg-slate-800 rounded-lg text-xs font-bold outline-none focus:ring-1 focus:ring-primary"
                                                        value={doc.nombre}
                                                        onChange={(e) => {
                                                            const docs = [...newIntervencion.documentos];
                                                            docs[idx].nombre = e.target.value;
                                                            setNewIntervencion({ ...newIntervencion, documentos: docs });
                                                        }}
                                                    />
                                                </div>
                                                <div className="w-full md:w-64 space-y-2">
                                                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Clasificación</p>
                                                    <select
                                                        className="w-full h-10 px-3 bg-slate-50 dark:bg-slate-800 rounded-lg text-xs font-bold outline-none focus:ring-1 focus:ring-primary appearance-none cursor-pointer"
                                                        value={doc.subcategoria}
                                                        onChange={(e) => {
                                                            const docs = [...newIntervencion.documentos];
                                                            docs[idx].subcategoria = e.target.value;
                                                            setNewIntervencion({ ...newIntervencion, documentos: docs });
                                                        }}
                                                    >
                                                        <option>Acta de Entrevista</option>
                                                        <option>Informe Técnico</option>
                                                        <option>Copia de DNI</option>
                                                        <option>Certificado Médico</option>
                                                        <option>Oficio Judicial</option>
                                                        <option>Ficha de Solicitud de Intervención</option>
                                                        <option>Otro</option>
                                                    </select>
                                                </div>
                                                <button
                                                    onClick={() => {
                                                        const docs = newIntervencion.documentos.filter((_, i) => i !== idx);
                                                        setNewIntervencion({ ...newIntervencion, documentos: docs });
                                                    }}
                                                    className="mt-6 md:mt-5 p-2 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors"
                                                >
                                                    <span className="material-symbols-outlined">delete</span>
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="p-8 border-2 border-dashed border-slate-100 dark:border-slate-800 rounded-3xl flex flex-col items-center justify-center text-center opacity-60">
                                        <span className="material-symbols-outlined text-4xl text-slate-300 mb-2">upload_file</span>
                                        <p className="text-[10px] font-black uppercase tracking-[0.1em] text-slate-400">Sin archivos adjuntos</p>
                                    </div>
                                )}
                            </section>

                            <section className="space-y-4 pb-8">
                                <label className="text-[10px] font-black text-[#60708a] uppercase tracking-widest">Resultado de la acción</label>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                    {['Asistió', 'No asistió', 'Reprogramada'].map(status => (
                                        <button
                                            key={status}
                                            onClick={() => setNewIntervencion({ ...newIntervencion, asistencia: status })}
                                            className={`p-4 rounded-2xl border-2 flex items-center justify-between transition-all ${newIntervencion.asistencia === status ? 'border-primary bg-primary/5 text-primary' : 'border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900'}`}
                                        >
                                            <span className="text-xs font-black uppercase tracking-widest">{status}</span>
                                            <span className={`material-symbols-outlined text-lg ${newIntervencion.asistencia === status ? 'text-primary' : 'text-slate-200'}`}>
                                                {status === 'Asistió' ? 'check_circle' : status === 'No asistió' ? 'cancel' : 'update'}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            </section>
                        </div>

                        {/* Footer */}
                        <div className="px-4 sm:px-8 py-4 sm:py-6 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 flex flex-col-reverse sm:flex-row items-center justify-end gap-3 sm:gap-4">
                            <button onClick={() => {
                                setIsModalOpen(false);
                                setEditingIntervencion(null);
                            }} className="w-full sm:w-auto px-6 h-12 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-slate-50">
                                Cancelar
                            </button>
                            <button
                                onClick={handleSaveIntervencion}
                                disabled={isSaving}
                                className="w-full sm:w-auto bg-primary hover:bg-primary/90 text-white px-8 sm:px-10 h-12 sm:h-14 rounded-2xl text-[10px] font-black uppercase tracking-[0.2em] shadow-xl shadow-primary/20 transition-all font-bold disabled:opacity-50"
                            >
                                {isSaving ? 'Guardando...' : editingIntervencion ? 'Actualizar Acción' : 'Guardar Acción'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal de Detalle del Plan */}
            {isPlanModalOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setIsPlanModalOpen(false)}></div>
                    <div className="bg-white dark:bg-slate-900 w-full max-w-4xl max-h-[90vh] rounded-[32px] shadow-2xl flex flex-col overflow-hidden relative z-10 border border-slate-200 dark:border-slate-800 animate-in zoom-in-95 duration-200">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between px-4 sm:px-8 py-4 sm:py-6 border-b border-slate-200 dark:border-slate-800 gap-3">
                            <div>
                                <h2 className="text-[#111418] dark:text-white text-xl sm:text-2xl font-black leading-tight uppercase tracking-tight">Detalles de Planificación</h2>
                                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-1">Estrategias y Objetivos de la Intervención</p>
                            </div>
                            <div className="flex items-center gap-2 self-end sm:self-auto">
                                {!isEditingPlan && (
                                    <button
                                        onClick={() => isHistorialOpen ? setIsHistorialOpen(false) : handleOpenHistorial()}
                                        className={`h-10 px-4 flex items-center gap-2 rounded-xl transition-colors text-xs font-black uppercase tracking-widest ${isHistorialOpen ? 'bg-primary/10 text-primary' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500'}`}
                                    >
                                        <span className="material-symbols-outlined text-lg">history</span>
                                        Ver Historial
                                    </button>
                                )}
                                {!isEditingPlan && !versionSeleccionada && (
                                    <button onClick={handleOpenEditPlan} className="h-10 px-4 flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors text-xs font-black uppercase tracking-widest text-primary">
                                        <span className="material-symbols-outlined text-lg">edit</span>
                                        Editar
                                    </button>
                                )}
                                <button onClick={() => { setIsPlanModalOpen(false); setIsEditingPlan(false); setIsHistorialOpen(false); setVersionSeleccionada(null); }} className="size-10 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors">
                                    <span className="material-symbols-outlined text-slate-500">close</span>
                                </button>
                            </div>
                        </div>
                        <div className="flex-1 flex overflow-hidden">
                        {isHistorialOpen && (
                            <div className="w-64 border-r border-slate-200 dark:border-slate-800 overflow-y-auto custom-scrollbar p-4 space-y-2 bg-slate-50/50 dark:bg-slate-800/20">
                                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest px-2 mb-2">Ediciones registradas</p>
                                <button
                                    onClick={() => setVersionSeleccionada(null)}
                                    className={`w-full text-left p-3 rounded-xl border-2 transition-all ${!versionSeleccionada ? 'border-primary bg-primary/5' : 'border-transparent hover:border-slate-200 dark:hover:border-slate-700'}`}
                                >
                                    <p className="text-xs font-black text-primary">Versión Actual</p>
                                </button>
                                {loadingHistorial ? (
                                    <p className="text-xs text-slate-400 px-2 py-4">Cargando...</p>
                                ) : historialEventos.length === 0 ? (
                                    <p className="text-[10px] text-slate-400 px-2 py-4">Todavía no hay ediciones registradas sobre este plan.</p>
                                ) : (
                                    historialEventos.map(evento => {
                                        const editor = usuarios.find(u => u.id === evento.usuario_id)?.nombre_completo || 'Usuario desconocido';
                                        const isSel = versionSeleccionada?.id === evento.id;
                                        return (
                                            <button
                                                key={evento.id}
                                                onClick={() => setVersionSeleccionada(evento)}
                                                className={`w-full text-left p-3 rounded-xl border-2 transition-all ${isSel ? 'border-primary bg-primary/5' : 'border-transparent hover:border-slate-200 dark:hover:border-slate-700'}`}
                                            >
                                                <p className="text-xs font-bold">{format(new Date(evento.created_at), "dd/MM/yyyy HH:mm")}</p>
                                                <p className="text-[10px] text-slate-400 truncate">{editor}</p>
                                            </button>
                                        );
                                    })
                                )}
                            </div>
                        )}
                        <div className="flex-1 overflow-y-auto p-8 space-y-10 custom-scrollbar">
                            {versionSeleccionada && (
                                <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-2xl p-4 flex items-center gap-3">
                                    <span className="material-symbols-outlined text-amber-600">visibility</span>
                                    <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
                                        Viendo cómo estaba el plan el {format(new Date(versionSeleccionada.created_at), "dd/MM/yyyy 'a las' HH:mm")} — no es la versión actual.
                                    </p>
                                </div>
                            )}
                            <section>
                                <h4 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] mb-4">01. Objetivos Generales</h4>
                                {isEditingPlan ? (
                                    <textarea
                                        className="w-full h-32 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 text-sm focus:ring-2 focus:ring-primary outline-none transition-all"
                                        value={editPlanData.objetivos}
                                        onChange={e => setEditPlanData({ ...editPlanData, objetivos: e.target.value })}
                                    />
                                ) : (
                                    <div className="bg-slate-50/50 dark:bg-slate-800/50 rounded-2xl p-6 border border-slate-100 dark:border-slate-800">
                                        <p className="text-slate-700 dark:text-slate-300 text-lg font-medium leading-relaxed italic">
                                            "{versionSeleccionada?.datos_nuevos?.objetivos ?? planificacion.objetivos}"
                                        </p>
                                    </div>
                                )}
                            </section>

                            <section>
                                <h4 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] mb-4">02. Estrategias y Metodología</h4>
                                {isEditingPlan ? (
                                    <textarea
                                        className="w-full h-32 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 text-sm focus:ring-2 focus:ring-primary outline-none transition-all"
                                        value={editPlanData.estrategias}
                                        onChange={e => setEditPlanData({ ...editPlanData, estrategias: e.target.value })}
                                    />
                                ) : (
                                    <div className="bg-slate-50/50 dark:bg-slate-800/50 rounded-2xl p-6 border border-slate-100 dark:border-slate-800 whitespace-pre-wrap text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                                        {versionSeleccionada?.datos_nuevos?.estrategias ?? planificacion.estrategias}
                                    </div>
                                )}
                            </section>

                            <section className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div>
                                    <h4 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] mb-4">03. Plazos de la Etapa</h4>
                                    {isEditingPlan ? (
                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <label className="block text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Inicio</label>
                                                <input
                                                    type="date"
                                                    className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border-none text-xs font-bold focus:ring-2 focus:ring-primary"
                                                    value={editPlanData.fecha_inicio}
                                                    onChange={e => setEditPlanData({ ...editPlanData, fecha_inicio: e.target.value })}
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Fin Estimado</label>
                                                <input
                                                    type="date"
                                                    className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border-none text-xs font-bold focus:ring-2 focus:ring-primary"
                                                    value={editPlanData.fecha_fin_estimada}
                                                    onChange={e => setEditPlanData({ ...editPlanData, fecha_fin_estimada: e.target.value })}
                                                />
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="flex items-center gap-4 bg-white dark:bg-slate-800/30 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm">
                                            <div className="size-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                                                <span className="material-symbols-outlined text-xl">date_range</span>
                                            </div>
                                            <div>
                                                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-0.5">Inicio y Fin Estimado</p>
                                                <p className="text-xs font-bold">
                                                    {format(new Date(versionSeleccionada?.datos_nuevos?.fecha_inicio ?? planificacion.fecha_inicio), "dd/MM/yyyy")} — {format(new Date(versionSeleccionada?.datos_nuevos?.fecha_fin_estimada ?? planificacion.fecha_fin_estimada), "dd/MM/yyyy")}
                                                </p>
                                            </div>
                                        </div>
                                    )}
                                </div>
                                <div>
                                    <h4 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] mb-4">04. Equipo Técnico</h4>
                                    {isEditingPlan ? (
                                        <div className="space-y-3">
                                            <input
                                                type="text"
                                                placeholder="Buscar profesional..."
                                                value={busquedaEquipo}
                                                onChange={e => setBusquedaEquipo(e.target.value)}
                                                className="w-full px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-primary"
                                            />
                                            <div className="max-h-40 overflow-y-auto custom-scrollbar space-y-2 pr-2">
                                            {usuarios
                                                .filter(u =>
                                                    editPlanData.equipo_ids.includes(u.id) ||
                                                    u.nombre_completo.toLowerCase().includes(busquedaEquipo.toLowerCase())
                                                )
                                                .sort((a, b) => {
                                                    const aS = editPlanData.equipo_ids.includes(a.id);
                                                    const bS = editPlanData.equipo_ids.includes(b.id);
                                                    return aS === bS ? 0 : aS ? -1 : 1;
                                                })
                                                .map(u => {
                                                const isSelected = editPlanData.equipo_ids.includes(u.id);
                                                return (
                                                    <div
                                                        key={u.id}
                                                        onClick={() => handleToggleEquipoEdit(u.id)}
                                                        className={`flex items-center justify-between p-2.5 rounded-xl border-2 transition-all cursor-pointer text-xs ${isSelected ? 'border-primary bg-primary/5' : 'border-slate-100 dark:border-slate-800 hover:border-slate-200'}`}
                                                    >
                                                        <span className="font-bold">{u.nombre_completo}</span>
                                                        <span className={`material-symbols-outlined text-lg ${isSelected ? 'text-primary' : 'text-slate-300'}`}>
                                                            {isSelected ? 'check_circle' : 'add_circle'}
                                                        </span>
                                                    </div>
                                                );
                                            })}
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="flex -space-x-3 items-center">
                                            {(planificacion.form2_equipo || []).map((member: any, i: number) => {
                                                const userName = usuarios.find(u => u.id === member.usuario_id)?.nombre_completo || 'P';
                                                return (
                                                    <div key={i} title={userName} className="size-12 rounded-full bg-slate-100 dark:bg-slate-800 border-4 border-white dark:border-slate-900 flex items-center justify-center text-xs font-black text-slate-500 hover:z-20 hover:scale-110 transition-all cursor-help uppercase shadow-sm">
                                                        {userName.substring(0, 2)}
                                                    </div>
                                                );
                                            })}
                                            <span className="ml-6 text-[10px] font-black text-slate-400 uppercase tracking-widest">Profesionales</span>
                                        </div>
                                    )}
                                </div>
                            </section>
                        </div>
                        </div>
                        <div className="p-8 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-3">
                            {isEditingPlan ? (
                                <>
                                    <button onClick={() => setIsEditingPlan(false)} className="px-8 py-3 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all hover:bg-slate-200">
                                        Cancelar
                                    </button>
                                    <button onClick={handleSavePlan} disabled={isSavingPlan} className="px-8 py-3 bg-primary text-white rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all hover:bg-primary/90 disabled:opacity-50">
                                        {isSavingPlan ? 'Guardando...' : 'Guardar Cambios'}
                                    </button>
                                </>
                            ) : (
                                <button onClick={() => setIsPlanModalOpen(false)} className="px-8 py-3 bg-slate-900 dark:bg-slate-700 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all hover:bg-black">
                                    Cerrar Detalles
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Modal de Detalle de Intervención */}
            {selectedIntervencion && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setSelectedIntervencion(null)}></div>
                    <div className="bg-[#fcfdfe] dark:bg-[#0f172a] w-full max-w-4xl max-h-[90vh] rounded-[40px] shadow-2xl flex flex-col overflow-hidden relative z-10 border border-white/20 animate-in slide-in-from-bottom-4 duration-300">
                        {/* Status bar at top */}
                        <div className={`h-2 w-full ${selectedIntervencion.asistencia === 'Asistió' ? 'bg-emerald-500' : 'bg-rose-500'}`}></div>

                        <div className="flex-1 overflow-y-auto custom-scrollbar p-10 md:p-14">
                            <div className="flex flex-col md:flex-row justify-between items-start gap-8 mb-12">
                                <div className="space-y-3">
                                    <div className="flex items-center gap-3">
                                        <h2 className="text-3xl font-black text-slate-900 dark:text-white uppercase tracking-tight">{selectedIntervencion.entrevistado_nombre}</h2>
                                        <span className={`px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest border ${selectedIntervencion.asistencia === 'Asistió' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'}`}>
                                            {selectedIntervencion.asistencia}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-4">
                                        <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                                            <span className="material-symbols-outlined text-sm text-primary">calendar_today</span>
                                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-slate-400">
                                                {format(new Date(selectedIntervencion.fecha), "dd MMMM yyyy", { locale: es })}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                                            <span className="material-symbols-outlined text-sm text-primary">schedule</span>
                                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-slate-400">
                                                {selectedIntervencion.hora} hs
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex flex-col items-end gap-2">
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Sujeto de Intervención</span>
                                    <p className="text-sm font-bold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 px-4 py-2 rounded-xl border border-slate-100 dark:border-slate-700">
                                        {selectedIntervencion.vinculo} • {selectedIntervencion.tipo_entrevistado}
                                    </p>
                                </div>
                            </div>

                            <div className="space-y-8">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                    <div className="space-y-4">
                                        <h4 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] flex items-center gap-2">
                                            <span className="material-symbols-outlined text-lg">description</span>
                                            Relato y Hallazgos Registrados
                                        </h4>
                                        <div className="prose dark:prose-invert max-w-none text-slate-700 dark:text-slate-300 text-sm leading-relaxed whitespace-pre-wrap font-medium font-serif italic bg-slate-50/50 dark:bg-slate-800/30 p-6 rounded-3xl border border-slate-100 dark:border-slate-800">
                                            "{selectedIntervencion.registro}"
                                        </div>
                                    </div>

                                    <div className="space-y-6">
                                        <div className="space-y-4">
                                            <h4 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] flex items-center gap-2">
                                                <span className="material-symbols-outlined text-lg">contact_page</span>
                                                Datos del Entrevistado
                                            </h4>
                                            <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-100 dark:border-slate-800 shadow-sm grid grid-cols-2 gap-4">
                                                {selectedIntervencion.nombre_institucion && (
                                                    <div className="col-span-2">
                                                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Institución</p>
                                                        <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{selectedIntervencion.nombre_institucion}</p>
                                                    </div>
                                                )}
                                                <div>
                                                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">DNI</p>
                                                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{selectedIntervencion.dni || '-'}</p>
                                                </div>
                                                <div>
                                                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Teléfono</p>
                                                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{selectedIntervencion.telefono || '-'}</p>
                                                </div>
                                                <div>
                                                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Edad</p>
                                                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{selectedIntervencion.edad || '-'}</p>
                                                </div>
                                                <div>
                                                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Ocupación</p>
                                                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{selectedIntervencion.ocupacion || '-'}</p>
                                                </div>
                                                <div className="col-span-2">
                                                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Dirección</p>
                                                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{selectedIntervencion.direccion || '-'}</p>
                                                </div>
                                            </div>
                                        </div>

                                        {selectedIntervencion.fortalezas && (
                                            <div className="space-y-4">
                                                <h4 className="text-[10px] font-black text-emerald-500 uppercase tracking-[0.2em] flex items-center gap-2">
                                                    <span className="material-symbols-outlined text-lg">star</span>
                                                    Fortalezas
                                                </h4>
                                                <div className="bg-emerald-50/30 dark:bg-emerald-900/10 p-4 rounded-2xl border border-emerald-100 dark:border-emerald-900/30">
                                                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300 italic">"{selectedIntervencion.fortalezas}"</p>
                                                </div>
                                            </div>
                                        )}

                                        {selectedIntervencion.observaciones_sugerencias && (
                                            <div className="space-y-4">
                                                <h4 className="text-[10px] font-black text-amber-500 uppercase tracking-[0.2em] flex items-center gap-2">
                                                    <span className="material-symbols-outlined text-lg">lightbulb</span>
                                                    Observaciones y Sugerencias
                                                </h4>
                                                <div className="bg-amber-50/30 dark:bg-amber-900/10 p-4 rounded-2xl border border-amber-100 dark:border-amber-900/30">
                                                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300 italic">"{selectedIntervencion.observaciones_sugerencias}"</p>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>

                        {(selectedIntervencion.participantes || []).length > 0 && (
                            <div className="px-10 md:px-14 py-6 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900/50">
                                <h4 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] flex items-center gap-2 mb-4">
                                    <span className="material-symbols-outlined text-lg">group</span>
                                    Otros Participantes ({selectedIntervencion.participantes.length})
                                </h4>
                                <div className="flex flex-wrap gap-3">
                                    {(selectedIntervencion.participantes as Participante[]).map((p, i) => (
                                        <div key={i} className="flex items-center gap-3 px-4 py-2 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-100 dark:border-slate-700">
                                            <span className="material-symbols-outlined text-sm text-slate-400">person</span>
                                            <div>
                                                <p className="text-xs font-black text-slate-700 dark:text-white">{p.nombre}</p>
                                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">{p.vinculo} · {p.tipo_entrevistado}{p.edad ? ` · ${p.edad} años` : ''}</p>
                                            </div>
                                            {p.convive && (
                                                <span className="text-[8px] font-black bg-primary/10 text-primary px-2 py-0.5 rounded-full uppercase tracking-widest">Convive</span>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="p-8 md:px-14 md:py-8 bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-col md:flex-row justify-between items-center gap-6">
                            <div className="flex items-center gap-4">
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Profesionales en la Intervención:</span>
                                <div className="flex -space-x-2">
                                    {(selectedIntervencion.form2_intervencion_profesionales || []).map((_: any, i: number) => (
                                        <div key={i} className="size-8 rounded-full bg-white dark:bg-slate-800 border-2 border-primary/20 flex items-center justify-center text-[10px] font-black text-primary">
                                            P
                                        </div>
                                    ))}
                                </div>
                            </div>
                            <button
                                onClick={() => setSelectedIntervencion(null)}
                                className="w-full md:w-auto px-10 h-14 bg-slate-900 dark:bg-white dark:text-slate-900 text-white rounded-2xl text-[10px] font-black uppercase tracking-[0.2em] shadow-xl hover:scale-105 transition-all"
                            >
                                Cerrar Lectura
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AccionesAmpliacion;
