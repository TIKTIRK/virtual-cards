import { ApiError } from './errors.js'

const BASE = (import.meta.env.VITE_API_URL ?? '/api').replace(/\/$/, '')

const cookie = name =>
	document.cookie
		.split('; ')
		.find(c => c.startsWith(name + '='))
		?.split('=')[1]

let refreshPromise = null
const NO_REFRESH = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout']

// true — сессия обновлена; false — refresh отклонён; null — сетевая/серверная ошибка.
function refreshSession() {
	if (!refreshPromise) {
		const headers = { Accept: 'application/json' }
		const csrf = cookie('csrf_token')
		if (csrf) headers['X-CSRF-Token'] = decodeURIComponent(csrf)

		refreshPromise = fetch(BASE + '/auth/refresh', {
			method: 'POST',
			credentials: 'include',
			headers,
		})
			.then(res => (res.ok ? true : res.status === 401 ? false : null))
			.catch(() => null)
			.finally(() => {
				refreshPromise = null
			})
	}
	return refreshPromise
}

export async function request(
	path,
	{ method = 'GET', body, headers: extra, _retried = false } = {},
) {
	const headers = { Accept: 'application/json', ...extra }
	if (body !== undefined) headers['Content-Type'] = 'application/json'
	if (method !== 'GET') {
		const csrf = cookie('csrf_token')
		if (csrf) headers['X-CSRF-Token'] = decodeURIComponent(csrf)
	}

	let res
	try {
		res = await fetch(BASE + path, {
			method,
			headers,
			credentials: 'include',
			body: body === undefined ? undefined : JSON.stringify(body),
		})
	} catch {
		throw new ApiError({
			status: 0,
			code: 'NETWORK',
			message: 'Нет связи с сервером. Попробуйте позже.',
		})
	}

	if (
		res.status === 401 &&
		!_retried &&
		!NO_REFRESH.includes(path)
	) {
		const refreshed = await refreshSession()
		if (refreshed) {
			return request(path, { method, body, headers: extra, _retried: true })
		}
		if (refreshed === false && path !== '/auth/me') {
			window.dispatchEvent(new Event('auth:expired'))
		}
	}

	const data = res.status === 204 ? null : await res.json().catch(() => null)
	if (!res.ok) throw ApiError.from(res.status, data)
	return data
}
