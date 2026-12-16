import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'

type Variant = 'info' | 'success' | 'error' | 'readonly'

interface AlertOptions {
    title?: string
    variant?: Variant
}

interface ConfirmOptions {
    title?: string
    confirmText?: string
    cancelText?: string
    danger?: boolean
}

interface DialogState {
    kind: 'alert' | 'confirm'
    message: string
    title: string
    variant: Variant
    confirmText?: string
    cancelText?: string
    danger?: boolean
}

interface AlertContextValue {
    alert: (message: string, options?: AlertOptions) => Promise<void>
    confirm: (message: string, options?: ConfirmOptions) => Promise<boolean>
}

const AlertContext = createContext<AlertContextValue | null>(null)

export function useAlert(): AlertContextValue {
    const ctx = useContext(AlertContext)
    if (!ctx) throw new Error('useAlert debe usarse dentro de <AlertProvider>')
    return ctx
}

function inferVariant(message: string): Variant {
    const lower = message.toLowerCase()
    if (lower.includes('solo lectura') || lower.includes('consulta_readonly') || lower.includes('rol de consulta') || lower.includes('acceso de consulta')) {
        return 'readonly'
    }
    if (lower.startsWith('error') || lower.includes('error al') || lower.includes('no se pudo')) {
        return 'error'
    }
    if (lower.includes('éxito') || lower.includes('exitosamente') || lower.includes('correctamente')) {
        return 'success'
    }
    return 'info'
}

function inferTitle(variant: Variant): string {
    switch (variant) {
        case 'error': return 'Ocurrió un error'
        case 'success': return 'Listo'
        case 'readonly': return 'Acceso de solo lectura'
        default: return 'Aviso'
    }
}

const VARIANT_STYLES: Record<Variant, { icon: string; iconBg: string; iconColor: string }> = {
    info: { icon: 'info', iconBg: 'bg-primary/10', iconColor: 'text-primary' },
    success: { icon: 'check_circle', iconBg: 'bg-emerald-100', iconColor: 'text-emerald-600' },
    error: { icon: 'error', iconBg: 'bg-red-100', iconColor: 'text-red-600' },
    readonly: { icon: 'visibility', iconBg: 'bg-secondary/10', iconColor: 'text-secondary' },
}

export function AlertProvider({ children }: { children: ReactNode }) {
    const [dialog, setDialog] = useState<DialogState | null>(null)
    const resolveRef = useRef<(value: boolean) => void>(() => {})

    const alert = useCallback((message: string, options?: AlertOptions) => {
        return new Promise<void>((resolve) => {
            const variant = options?.variant ?? inferVariant(message)
            setDialog({
                kind: 'alert',
                message,
                title: options?.title ?? inferTitle(variant),
                variant,
            })
            resolveRef.current = () => resolve()
        })
    }, [])

    const confirm = useCallback((message: string, options?: ConfirmOptions) => {
        return new Promise<boolean>((resolve) => {
            setDialog({
                kind: 'confirm',
                message,
                title: options?.title ?? '¿Confirmás esta acción?',
                variant: 'info',
                confirmText: options?.confirmText ?? 'Confirmar',
                cancelText: options?.cancelText ?? 'Cancelar',
                danger: options?.danger ?? false,
            })
            resolveRef.current = resolve
        })
    }, [])

    const close = (value: boolean) => {
        resolveRef.current(value)
        setDialog(null)
    }

    return (
        <AlertContext.Provider value={{ alert, confirm }}>
            {children}
            {dialog && (
                <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
                    <div
                        className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm animate-fade-in"
                        onClick={() => dialog.kind === 'alert' && close(false)}
                    />
                    <div className="relative glass bg-white/95 p-6 rounded-2xl shadow-2xl max-w-sm w-full animate-zoom-in flex flex-col items-center text-center gap-4">
                        <div className={`w-14 h-14 rounded-full flex items-center justify-center ${VARIANT_STYLES[dialog.variant].iconBg}`}>
                            <span className={`material-symbols-outlined text-[28px] ${VARIANT_STYLES[dialog.variant].iconColor}`}>
                                {VARIANT_STYLES[dialog.variant].icon}
                            </span>
                        </div>
                        <div>
                            <h3 className="text-lg font-bold text-slate-800">{dialog.title}</h3>
                            <p className="mt-1.5 text-sm text-slate-600 whitespace-pre-line">{dialog.message}</p>
                        </div>
                        {dialog.kind === 'alert' ? (
                            <button
                                onClick={() => close(false)}
                                className="w-full mt-1 bg-primary text-white font-semibold py-2.5 rounded-lg hover:opacity-90 transition-standard"
                            >
                                Aceptar
                            </button>
                        ) : (
                            <div className="flex gap-3 w-full mt-1">
                                <button
                                    onClick={() => close(false)}
                                    className="flex-1 bg-slate-100 text-slate-700 font-semibold py-2.5 rounded-lg hover:bg-slate-200 transition-standard"
                                >
                                    {dialog.cancelText}
                                </button>
                                <button
                                    onClick={() => close(true)}
                                    className={`flex-1 text-white font-semibold py-2.5 rounded-lg hover:opacity-90 transition-standard ${dialog.danger ? 'bg-red-600' : 'bg-primary'}`}
                                >
                                    {dialog.confirmText}
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </AlertContext.Provider>
    )
}
