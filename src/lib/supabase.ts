import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
    console.warn('Faltan variables de entorno de Supabase. Asegúrate de configurar .env')
}

export const MENSAJE_CONSULTA_SOLO_LECTURA = 'Tu usuario tiene acceso de Consulta (solo lectura): no podés guardar, editar ni eliminar nada en el sistema.'

// Fetch nativo del navegador, capturado antes de inyectar el interceptor de
// abajo -- evita que el chequeo de rol (que también usa fetch) se bloquee a
// sí mismo o entre en loop.
const nativeFetch = window.fetch.bind(window)

function getHeaderValue(headers: HeadersInit | undefined, name: string): string | null {
    if (!headers) return null
    if (headers instanceof Headers) return headers.get(name)
    if (Array.isArray(headers)) {
        const found = headers.find(([k]) => k.toLowerCase() === name.toLowerCase())
        return found ? found[1] : null
    }
    const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase())
    return key ? (headers as Record<string, string>)[key] : null
}

function getUserIdFromAuthHeader(authHeader: string | null): string | null {
    if (!authHeader) return null
    const token = authHeader.replace(/^Bearer\s+/i, '')
    const parts = token.split('.')
    if (parts.length !== 3) return null
    try {
        const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')))
        return payload.sub || null
    } catch {
        return null
    }
}

// Cache en memoria de "¿este usuario es Consulta?" para no pegarle a la red
// en cada escritura. Se limpia en cada cambio de sesión (login/logout).
const roleCache = new Map<string, boolean>()
const rolePromises = new Map<string, Promise<boolean>>()

function clearRoleCache() {
    roleCache.clear()
    rolePromises.clear()
}

async function esUsuarioConsulta(userId: string, authHeader: string): Promise<boolean> {
    if (roleCache.has(userId)) return roleCache.get(userId)!
    let promise = rolePromises.get(userId)
    if (!promise) {
        promise = (async () => {
            try {
                const resp = await nativeFetch(
                    `${supabaseUrl}/rest/v1/usuarios_roles?select=roles(nombre)&usuario_id=eq.${userId}`,
                    { headers: { apikey: supabaseAnonKey, authorization: authHeader } }
                )
                if (!resp.ok) return false
                const data = await resp.json()
                const esConsulta = Array.isArray(data) && data.some((r: any) => r?.roles?.nombre === 'Consulta')
                roleCache.set(userId, esConsulta)
                return esConsulta
            } catch {
                return false
            }
        })()
        rolePromises.set(userId, promise)
    }
    return promise
}

// RPCs de solo lectura: supabase.rpc() siempre viaja como POST sin importar
// si la función subyacente solo lee, así que necesitan una lista blanca para
// no quedar bloqueadas por error junto con las escrituras reales.
const RPC_SOLO_LECTURA = new Set(['estado_legajo_nino'])

function respuestaBloqueada(): Response {
    return new Response(
        JSON.stringify({
            message: MENSAJE_CONSULTA_SOLO_LECTURA,
            code: 'CONSULTA_READONLY',
            error: 'Forbidden',
            statusCode: '403',
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
    )
}

const customFetch: typeof fetch = async (input, init) => {
    const method = (init?.method || 'GET').toUpperCase()
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : (input as Request).url

    const esEscritura = method === 'POST' || method === 'PATCH' || method === 'PUT' || method === 'DELETE'
    const esDatoOArchivo = url.includes('/rest/v1/') || url.includes('/storage/v1/object')

    if (esEscritura && esDatoOArchivo) {
        const rpcMatch = url.match(/\/rest\/v1\/rpc\/([^/?]+)/)
        const esRpcSoloLectura = !!rpcMatch && RPC_SOLO_LECTURA.has(rpcMatch[1])

        if (!esRpcSoloLectura) {
            const authHeader = getHeaderValue(init?.headers, 'authorization')
            const userId = getUserIdFromAuthHeader(authHeader)
            if (userId && authHeader && (await esUsuarioConsulta(userId, authHeader))) {
                return respuestaBloqueada()
            }
        }
    }

    return nativeFetch(input, init)
}

export const supabase = createClient(
    supabaseUrl || '',
    supabaseAnonKey || '',
    {
        auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
            storage: window.localStorage
        },
        global: {
            fetch: customFetch
        }
    }
)

supabase.auth.onAuthStateChange(() => {
    clearRoleCache()
})
