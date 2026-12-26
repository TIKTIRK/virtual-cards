// ЗАГЛУШКА БЭКЕНДА
import { ApiError } from './errors.js'
import { normalizePhone, splitLogin } from '../lib/contact.js'

const DB = 'gz_mock_db'
const SESSION = 'gz_mock_session'

const load = () => {
	const db = JSON.parse(localStorage.getItem(DB) || 'null') || {
		users: [],
		cards: [],
	}
	if (!Array.isArray(db.cards)) db.cards = []
	return db
}
const save = db => localStorage.setItem(DB, JSON.stringify(db))
const wait = v => new Promise(r => setTimeout(() => r(v), 200))
const err = (status, code, message, fields) =>
	new ApiError({ status, code, message, fields })

async function sha256(text) {
	const buf = await crypto.subtle.digest(
		'SHA-256',
		new TextEncoder().encode(text),
	)
	return [...new Uint8Array(buf)]
		.map(b => b.toString(16).padStart(2, '0'))
		.join('')
}

const publicUser = u => ({
	id: u.id,
	fullName: u.fullName,
	email: u.email,
	phone: u.phone,
})

export async function register({ fullName, phone, email, password, consent }) {
	if (!consent)
		throw err(422, 'VALIDATION', 'Проверьте введённые данные', {
			consent: 'Нужно согласие на обработку данных',
		})
	const normalizedEmail = email.trim().toLowerCase()
	const normalizedPhone = normalizePhone(phone)
	const db = load()
	if (db.users.some(u => u.email === normalizedEmail))
		throw err(409, 'EMAIL_TAKEN', 'Этот email уже зарегистрирован')
	if (db.users.some(u => u.phone === normalizedPhone))
		throw err(409, 'PHONE_TAKEN', 'Этот телефон уже зарегистрирован')
	const user = {
		id: crypto.randomUUID(),
		fullName: fullName.trim(),
		email: normalizedEmail,
		phone: normalizedPhone,
		passwordHash: await sha256(password), // на бэкенде — Argon2id
		consentAt: new Date().toISOString(),
	}
	db.users.push(user)
	save(db)
	localStorage.setItem(SESSION, user.id)
	return wait(publicUser(user))
}

export async function login({ login, password }) {
	const c = splitLogin(login)
	const hash = await sha256(password)
	const user = load().users.find(
		u =>
			(c.email ? u.email === c.email : u.phone === c.phone) &&
			u.passwordHash === hash,
	)
	if (!user)
		throw err(401, 'INVALID_CREDENTIALS', 'Неверная почта, телефон или пароль')
	localStorage.setItem(SESSION, user.id)
	return wait(publicUser(user))
}

export async function logout() {
	localStorage.removeItem(SESSION)
}

export async function me() {
	const u = load().users.find(x => x.id === localStorage.getItem(SESSION))
	return u ? publicUser(u) : null
}

// Локальная имитация карточного API. Секреты хранятся только в mock-хранилище,
// а интерфейс получает их исключительно через revealCard после проверки пароля.
const publicCard = card => ({
	id: card.id,
	holder: card.holder,
	currency: card.currency,
	status: card.status,
	last4: card.number.slice(-4),
	balance: card.balance || 0,
	createdAt: card.createdAt,
})
const mockCardNumber = () => {
	const digits = Array.from({ length: 16 }, () =>
		Math.floor(Math.random() * 10),
	).join('')
	return digits.match(/.{1,4}/g).join(' ')
}
export async function getCards() {
	const userId = localStorage.getItem(SESSION)
	return wait(
		load()
			.cards.filter(card => card.userId === userId)
			.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
			.map(publicCard),
	)
}
export async function issueCard({ holderName, currency }) {
	const userId = localStorage.getItem(SESSION)
	if (!userId) throw err(401, 'UNAUTHORIZED', 'Войдите в аккаунт')
	const db = load()
	const card = {
		id: crypto.randomUUID(),
		userId,
		holder: holderName.trim(),
		currency,
		number: mockCardNumber(),
		cvv: String(Math.floor(100 + Math.random() * 900)),
		expiry: `${String(new Date().getMonth() + 1).padStart(2, '0')}/${String(new Date().getFullYear() + 4).slice(-2)}`,
		status: 'active',
		balance: 0,
		createdAt: new Date().toISOString(),
	}
	db.cards.push(card)
	save(db)
	return wait(publicCard(card))
}
export async function revealCard(cardId, password) {
	const userId = localStorage.getItem(SESSION)
	const db = load()
	const user = db.users.find(item => item.id === userId)
	if (!user || user.passwordHash !== (await sha256(password)))
		throw err(403, 'INVALID_PASSWORD', 'Неверный пароль')
	const card = db.cards.find(
		item => item.id === cardId && item.userId === userId,
	)
	if (!card) throw err(404, 'CARD_NOT_FOUND', 'Карта не найдена')
	if (card.status !== 'active')
		throw err(
			409,
			'CARD_NOT_ACTIVE',
			'Данные доступны только для активной карты',
		)
	return wait({
		id: card.id,
		number: card.number,
		holder: card.holder,
		expiry: card.expiry,
		cvv: card.cvv,
	})
}
async function mockChangeStatus(cardId, status) {
	const userId = localStorage.getItem(SESSION)
	const db = load()
	const card = db.cards.find(
		item => item.id === cardId && item.userId === userId,
	)
	if (!card) throw err(404, 'CARD_NOT_FOUND', 'Карта не найдена')
	if (card.status === status)
		throw err(
			409,
			'INVALID_STATUS',
			'Действие недоступно для карты в текущем статусе',
		)
	card.status = status
	save(db)
	return wait(publicCard(card))
}
export const blockCard = cardId => mockChangeStatus(cardId, 'blocked')
export const unblockCard = cardId => mockChangeStatus(cardId, 'active')

async function mockMoneyOperation(cardId, amountValue, type, recipient = '') {
	const userId = localStorage.getItem(SESSION)
	const db = load()
	const card = db.cards.find(
		item => item.id === cardId && item.userId === userId,
	)
	if (!card) throw err(404, 'CARD_NOT_FOUND', 'Карта не найдена')
	if (card.status !== 'active')
		throw err(
			409,
			'CARD_NOT_ACTIVE',
			'Операции доступны только по активной карте',
		)
	const amount = Math.round(Number(amountValue) * 100)
	if (!Number.isSafeInteger(amount) || amount <= 0)
		throw err(422, 'INVALID_AMOUNT', 'Укажите корректную сумму')
	if (type === 'PAYMENT' && (card.balance || 0) < amount)
		throw err(409, 'INSUFFICIENT_FUNDS', 'Недостаточно средств на карте')
	card.balance = (card.balance || 0) + (type === 'TOP_UP' ? amount : -amount)
	db.transactions = db.transactions || []
	db.transactions.push({
		id: crypto.randomUUID(),
		userId,
		cardId,
		type,
		status: 'COMPLETED',
		amount,
		currency: card.currency,
		balanceAfter: card.balance,
		recipient,
		createdAt: new Date().toISOString(),
	})
	save(db)
	return wait(publicCard(card))
}
export const topUpCard = (cardId, amount) =>
	mockMoneyOperation(cardId, amount, 'TOP_UP')
export const payByCard = (cardId, amount, recipient) =>
	mockMoneyOperation(cardId, amount, 'PAYMENT', recipient)

export async function getCardHistory(
	cardId,
	{ limit = 10, offset = 0, type, status } = {},
) {
	const userId = localStorage.getItem(SESSION)
	const db = load()
	const card = db.cards.find(
		item => item.id === cardId && item.userId === userId,
	)
	if (!card) throw err(404, 'CARD_NOT_FOUND', 'Карта не найдена')

	const allTransactions = (db.transactions || [])
		.filter(item => item.cardId === cardId && item.userId === userId)
		.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))

	const normalizedType = value => (value === 'TOP_UP' ? 'TOPUP' : value)
	const filtered = allTransactions.filter(item => {
		if (type && normalizedType(item.type) !== type) return false
		if (status && item.status !== status) return false
		return true
	})

	const total = filtered.length
	const transactions = filtered.slice(offset, offset + limit).map(item => ({
		id: item.id,
		type: normalizedType(item.type),
		status: item.status,
		amount: item.amount,
		currency: item.currency,
		merchant: item.merchant_name ?? item.recipient ?? item.merchant ?? null,
		balanceAfter: item.balance_after ?? item.balanceAfter ?? null,
		createdAt: item.created_at ?? item.createdAt,
		declineCode: item.decline_code ?? item.declineCode ?? null,
		declineMessage: item.decline_message ?? item.declineMessage ?? null,
	}))

	return wait({ transactions, total, limit, offset })
}

// Локальная имитация Notifications API для режима разработки.
const NOTIFICATIONS = 'gz_mock_notifications'

const currentMockUserId = () => localStorage.getItem(SESSION)
const loadMockNotifications = () => {
	try {
		const value = JSON.parse(localStorage.getItem(NOTIFICATIONS) || '{}')
		return value && typeof value === 'object' ? value : {}
	} catch {
		return {}
	}
}
const saveMockNotifications = value =>
	localStorage.setItem(NOTIFICATIONS, JSON.stringify(value))

export async function addMockNotification({
	message,
	type = 'success',
	details = null,
}) {
	const userId = currentMockUserId()
	if (!userId || !message) return null
	const all = loadMockNotifications()
	const items = all[userId] || []
	const formatMoney = minorUnits =>
		new Intl.NumberFormat('ru-RU', {
			minimumFractionDigits: 2,
			maximumFractionDigits: 2,
		}).format((Number(minorUnits) || 0) / 100)
	let notificationType = type === 'error' ? 'ACTION_FAILED' : 'ACTION_COMPLETED'
	let title =
		type === 'error' ? 'Не удалось выполнить действие' : 'Операция выполнена'
	let body = message
	if (
		details &&
		(details.operation === 'top-up' || details.operation === 'payment')
	) {
		const isTopUp = details.operation === 'top-up'
		const currency = details.currency || 'USD'
		const amount = formatMoney(details.amountMinor)
		const balance = formatMoney(details.balanceAfter)
		const sign = isTopUp ? '+' : '−'
		notificationType = isTopUp ? 'TOPUP' : 'PAYMENT'
		title = isTopUp ? 'Пополнение карты' : 'Оплата картой'
		body = `Сумма: ${sign}${amount} ${currency}.`
		if (!isTopUp && details.recipient)
			body += ` Получатель: ${details.recipient}.`
		if (details.cardLast4) body += ` Карта •••• ${details.cardLast4}.`
		body += ` Баланс: ${balance} ${currency}.`
	}
	const item = {
		id: crypto.randomUUID(),
		type: notificationType,
		level: type === 'error' ? 'error' : 'success',
		title,
		body,
		cardId: details?.cardId || null,
		transactionId: details?.transactionId || null,
		isRead: false,
		createdAt: new Date().toISOString(),
	}
	all[userId] = [item, ...items].slice(0, 100)
	saveMockNotifications(all)
	return item
}

export async function getNotifications({
	limit = 50,
	offset = 0,
	unreadOnly = false,
} = {}) {
	const userId = currentMockUserId()
	const all = loadMockNotifications()
	const items = (all[userId] || [])
		.slice()
		.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
	const filtered = unreadOnly ? items.filter(item => !item.isRead) : items
	return wait({
		notifications: filtered.slice(offset, offset + limit),
		total: filtered.length,
		unreadCount: items.filter(item => !item.isRead).length,
	})
}

export async function getUnreadNotificationCount() {
	const result = await getNotifications({ limit: 1 })
	return result.unreadCount
}

export async function markNotificationRead(notificationId) {
	const userId = currentMockUserId()
	const all = loadMockNotifications()
	const items = all[userId] || []
	const item = items.find(notification => notification.id === notificationId)
	if (!item) throw err(404, 'NOTIFICATION_NOT_FOUND', 'Уведомление не найдено')
	item.isRead = true
	saveMockNotifications(all)
	return wait(item)
}

export async function markAllNotificationsRead() {
	const userId = currentMockUserId()
	const all = loadMockNotifications()
	const items = all[userId] || []
	let count = 0
	items.forEach(item => {
		if (!item.isRead) {
			item.isRead = true
			count += 1
		}
	})
	saveMockNotifications(all)
	return wait({ ok: true, count })
}

export async function clearNotifications() {
	const userId = currentMockUserId()
	const all = loadMockNotifications()
	const count = (all[userId] || []).length
	all[userId] = []
	saveMockNotifications(all)
	return wait({ ok: true, count })
}
