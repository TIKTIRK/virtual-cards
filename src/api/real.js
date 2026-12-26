// Реальный бэкенд
import { request } from './client.js'
import { ApiError } from './errors.js'
import { normalizePhone, splitLogin } from '../lib/contact.js'

const toUser = d => ({
	id: d.id,
	fullName: d.full_name,
	email: d.email ?? null,
	phone: d.phone ?? null,
})
const toCard = card => ({
	id: card.id,
	holder: card.holder_name ?? '',
	currency: card.currency,
	status: card.status,
	last4: card.last4,
	balance: card.balance ?? 0,
	createdAt: card.created_at,
})

export async function register({ fullName, phone, email, password, consent }) {
	const data = await request('/auth/register', {
		method: 'POST',
		body: {
			full_name: fullName.trim(),
			phone: normalizePhone(phone),
			email: email.trim().toLowerCase(),
			password,
			consent,
		},
	})
	return toUser(data.user)
}
export async function login({ login, password }) {
	const data = await request('/auth/login', {
		method: 'POST',
		body: { ...splitLogin(login), password },
	})
	return toUser(data.user)
}
export async function logout() {
	await request('/auth/logout', { method: 'POST' })
}
export async function me() {
	try {
		return toUser((await request('/auth/me')).user)
	} catch (e) {
		if (e instanceof ApiError && e.status === 401) return null
		throw e
	}
}

// Cards API. Полные реквизиты возвращаются только отдельным запросом reveal.
export async function getCards() {
	const data = await request('/cards')
	return data.cards.map(toCard)
}
export async function issueCard({ holderName, currency }) {
	const data = await request('/cards', {
		method: 'POST',
		body: {
			holder_name: holderName.trim(),
			currency,
		},
	})
	return toCard(data.card)
}
export async function revealCard(cardId, password) {
	const data = await request(`/cards/${encodeURIComponent(cardId)}/reveal`, {
		method: 'POST',
		body: { password },
	})
	return {
		id: data.card.id,
		number: data.card.number,
		holder: data.card.holder_name,
		expiry: data.card.expiry,
		cvv: data.card.cvv,
	}
}
async function changeCardStatus(cardId, action) {
	const data = await request(`/cards/${encodeURIComponent(cardId)}/${action}`, {
		method: 'POST',
	})
	return toCard(data.card)
}
export const blockCard = cardId => changeCardStatus(cardId, 'block')
export const unblockCard = cardId => changeCardStatus(cardId, 'unblock')

export async function topUpCard(cardId, amount, idempotencyKey) {
	const data = await request(`/cards/${encodeURIComponent(cardId)}/top-up`, {
		method: 'POST',
		headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
		body: { amount: Number(amount) },
	})
	return toCard(data.card)
}
export async function payByCard(cardId, amount, recipient, idempotencyKey) {
	const data = await request(`/cards/${encodeURIComponent(cardId)}/pay`, {
		method: 'POST',
		headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
		body: { amount: Number(amount), recipient: recipient.trim() },
	})
	return toCard(data.card)
}

export async function getCardHistory(
	cardId,
	{ limit = 10, offset = 0, type, status } = {},
) {
	const params = new URLSearchParams({
		limit: String(limit),
		offset: String(offset),
	})
	if (type) params.set('type', type)
	if (status) params.set('status', status)

	const data = await request(
		`/cards/${encodeURIComponent(cardId)}/history?${params.toString()}`,
	)
	return {
		transactions: (data.transactions || []).map(item => ({
			id: item.id,
			type: item.type,
			status: item.status,
			amount: item.amount,
			currency: item.currency,
			merchant: item.merchant_name ?? null,
			balanceAfter: item.balance_after,
			createdAt: item.created_at,
			declineCode: item.decline_code,
			declineMessage: item.decline_message,
		})),
		total: Number(data.total ?? 0),
		limit: Number(data.limit ?? limit),
		offset: Number(data.offset ?? offset),
	}
}

// Notifications API
const toNotification = item => ({
	id: item.id,
	type: item.type,
	level: item.level,
	title: item.title,
	body: item.body ?? '',
	cardId: item.card_id ?? null,
	transactionId: item.transaction_id ?? null,
	isRead: Boolean(item.is_read),
	createdAt: item.created_at,
})

export async function getNotifications({
	limit = 50,
	offset = 0,
	unreadOnly = false,
} = {}) {
	const params = new URLSearchParams({
		limit: String(limit),
		offset: String(offset),
	})
	if (unreadOnly) params.set('unread_only', 'true')
	const data = await request(`/notifications?${params.toString()}`)
	return {
		notifications: (data.notifications || []).map(toNotification),
		total: Number(data.total ?? 0),
		unreadCount: Number(data.unread_count ?? 0),
	}
}

export async function getUnreadNotificationCount() {
	const data = await request('/notifications/unread-count')
	return Number(data.count ?? 0)
}

export async function markNotificationRead(notificationId) {
	const data = await request(
		`/notifications/${encodeURIComponent(notificationId)}/read`,
		{
			method: 'POST',
		},
	)
	return toNotification(data.notification)
}

export async function markAllNotificationsRead() {
	return request('/notifications/read-all', { method: 'POST' })
}

export async function clearNotifications() {
	return request('/notifications', { method: 'DELETE' })
}
