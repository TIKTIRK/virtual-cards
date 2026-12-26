import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import Logo from '../../components/Logo/Logo.jsx'
import { useAuth } from '../../auth.jsx'
import {
	USE_MOCK,
	addMockNotification,
	getNotifications,
	markNotificationRead,
	markAllNotificationsRead,
	clearNotifications as clearNotificationsRequest,
} from '../../api/index.js'

function NotificationIcon() {
	return (
		<svg
			viewBox='0 0 24 24'
			fill='none'
			stroke='currentColor'
			strokeWidth='1.8'
			strokeLinecap='round'
			strokeLinejoin='round'
			aria-hidden='true'
		>
			<path d='M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9' />
			<path d='M10 21h4' />
		</svg>
	)
}

function formatNotificationDate(value) {
	const date = new Date(value)
	if (Number.isNaN(date.getTime())) return ''
	return new Intl.DateTimeFormat('ru-RU', {
		day: 'numeric',
		month: 'short',
		hour: '2-digit',
		minute: '2-digit',
	}).format(date)
}

function getNotificationDetails(item) {
	const body = item.body || ''
	const labeledAmountMatch = body.match(
		/Сумма:\s*([+-]?\d[\d\s\u00a0\u202f]*,\d{2}\s+[A-Z]{3})/i,
	)
	const amountMatch =
		labeledAmountMatch ||
		body.match(/[+-]?\d[\d\s\u00a0\u202f]*,\d{2}\s+[A-Z]{3}/i)
	const cardMatch = body.match(/(?:на карту|Карта)\s*•{2,4}\s*(\d{4})/i)
	const balanceMatch = body.match(/Баланс:\s*([^.]*)/i)
	const merchantMatch = body.match(/Получатель:\s*([^.]+)\./)
	const reasonMatch = body.match(/Причина:\s*([^.]*)/i)
	const isTopup = item.type === 'TOPUP' || item.type === 'TOPUP_DECLINED'
	const isPayment = item.type === 'PAYMENT' || item.type === 'PAYMENT_DECLINED'
	let amount = labeledAmountMatch?.[1] || amountMatch?.[0] || ''
	if (amount && !amount.startsWith('+') && !amount.startsWith('-')) {
		amount = `${isTopup ? '+' : isPayment ? '−' : ''}${amount}`
	}
	const cleanBody = body
		.replace(/Баланс после операции[^\n.]*(?:\n|$)/i, '')
		.replace(/Баланс:\s*[^.\n]*(?:\n|$)?/i, '')
		.replace(/Сумма:\s*[+-]?\d[\d\s\u00a0\u202f]*,\d{2}\s+[A-Z]{3}/i, '')
		.replace(/[+-]?\d[\d\s\u00a0\u202f]*,\d{2}\s+[A-Z]{3}/i, '')
		.replace(/(?:на карту|Карта)\s*•{2,4}\s*\d{4}/i, '')
		.replace(/Баланс:\s*[^.]*/i, '')
		.replace(/Сумма:\s*/i, '')
		.replace(/Баланс после операции[^\n.]*/i, '')
		.replace(/Причина:\s*[^.]*/i, '')
		.replace(/^\s*:\s*/, '')
		.replace(/^[\s.,]+|[\s.,]+$/g, '')
	return {
		amount,
		cardLast4: cardMatch?.[1] || '',
		balance: balanceMatch?.[1]?.trim() || '',
		merchant: isPayment ? merchantMatch?.[1]?.trim() || '' : '',
		reason: reasonMatch?.[1]?.trim() || '',
		description: cleanBody,
		showStructured: Boolean(amountMatch || cardMatch || merchantMatch),
	}
}

export default function Navbar() {
	const [open, setOpen] = useState(false)
	const [notificationsOpen, setNotificationsOpen] = useState(false)
	const [notifications, setNotifications] = useState([])
	const [unreadCount, setUnreadCount] = useState(0)
	const [notificationsLoading, setNotificationsLoading] = useState(false)
	const [notificationsError, setNotificationsError] = useState('')
	const [notificationAction, setNotificationAction] = useState(false)
	const { user, logout } = useAuth()
	const navigate = useNavigate()
	const { pathname } = useLocation()
	const notificationRef = useRef(null)

	const refreshNotifications = useCallback(
		async (showLoading = false) => {
			if (!user) {
				setNotifications([])
				setUnreadCount(0)
				return
			}
			if (showLoading) setNotificationsLoading(true)
			try {
				const data = await getNotifications({ limit: 50, offset: 0 })
				setNotifications(data.notifications)
				setUnreadCount(data.unreadCount)
				setNotificationsError('')
			} catch (error) {
				setNotificationsError(
					error.message || 'Не удалось загрузить уведомления',
				)
			} finally {
				if (showLoading) setNotificationsLoading(false)
			}
		},
		[user],
	)

	useEffect(() => {
		setOpen(false)
		setNotificationsOpen(false)
	}, [pathname])

	useEffect(() => {
		if (!user) {
			setNotifications([])
			setUnreadCount(0)
			return undefined
		}
		refreshNotifications()
		const interval = window.setInterval(() => refreshNotifications(), 30000)
		return () => window.clearInterval(interval)
	}, [user, refreshNotifications])

	useEffect(() => {
		if (!user || !USE_MOCK) return undefined
		const receiveNotification = async event => {
			const { message, type = 'success', details = null } = event.detail || {}
			if (!message) return
			try {
				await addMockNotification({ message, type, details })
				await refreshNotifications()
			} catch (error) {
				setNotificationsError(
					error.message || 'Не удалось сохранить уведомление',
				)
			}
		}
		window.addEventListener('virtual-card:notification', receiveNotification)
		return () =>
			window.removeEventListener(
				'virtual-card:notification',
				receiveNotification,
			)
	}, [user, refreshNotifications])

	useEffect(() => {
		if (!notificationsOpen) return undefined
		const handleOutside = event => {
			if (
				notificationRef.current &&
				!notificationRef.current.contains(event.target)
			)
				setNotificationsOpen(false)
		}
		const handleEscape = event => {
			if (event.key === 'Escape') setNotificationsOpen(false)
		}
		document.addEventListener('mousedown', handleOutside)
		document.addEventListener('keydown', handleEscape)
		return () => {
			document.removeEventListener('mousedown', handleOutside)
			document.removeEventListener('keydown', handleEscape)
		}
	}, [notificationsOpen])

	const toggleNotifications = async () => {
		const nextOpen = !notificationsOpen
		setNotificationsOpen(nextOpen)
		if (nextOpen) await refreshNotifications(true)
	}

	const markOneRead = async item => {
		if (item.isRead || notificationAction) return
		setNotificationAction(true)
		try {
			const updated = await markNotificationRead(item.id)
			setNotifications(current =>
				current.map(value => (value.id === updated.id ? updated : value)),
			)
			setUnreadCount(count => Math.max(0, count - 1))
			setNotificationsError('')
		} catch (error) {
			setNotificationsError(error.message || 'Не удалось отметить уведомление')
		} finally {
			setNotificationAction(false)
		}
	}

	const markAllRead = async () => {
		if (!unreadCount || notificationAction) return
		setNotificationAction(true)
		try {
			await markAllNotificationsRead()
			setNotifications(current =>
				current.map(item => ({ ...item, isRead: true })),
			)
			setUnreadCount(0)
			setNotificationsError('')
		} catch (error) {
			setNotificationsError(error.message || 'Не удалось отметить уведомления')
		} finally {
			setNotificationAction(false)
		}
	}

	const clearNotifications = async () => {
		if (notificationAction) return
		setNotificationAction(true)
		try {
			await clearNotificationsRequest()
			setNotifications([])
			setUnreadCount(0)
			setNotificationsError('')
		} catch (error) {
			setNotificationsError(error.message || 'Не удалось очистить уведомления')
		} finally {
			setNotificationAction(false)
		}
	}

	const close = () => setOpen(false)
	const out = async () => {
		close()
		setNotificationsOpen(false)
		await logout()
		navigate('/')
	}
	const actions = (cls = '') =>
		user ? (
			<>
				<Link className={`btn g ${cls}`} to='/cabinet'>
					Личный кабинет
				</Link>
				<button className={`btn ${cls}`} type='button' onClick={out}>
					Выйти
				</button>
			</>
		) : (
			<>
				<Link className={`btn g ${cls}`} to='/login'>
					Войти
				</Link>
				<Link className={`btn ${cls}`} to='/register'>
					Оформить карту
				</Link>
			</>
		)

	return (
		<header className={'nav' + (open ? ' open' : '')}>
			<div className='nav-in'>
				<Link
					className='brand'
					to='/'
					onClick={close}
					aria-label='Виртуальные карты — на главную'
				>
					<Logo />
					Виртуальные карты
				</Link>
				<nav
					className='links'
					id='links'
					aria-label='Основная навигация'
					onClick={close}
				>
					<Link to='/#how'>Как это работает</Link>
					<Link to='/#services'>Сервисы</Link>
					<Link to='/#faq'>Частые вопросы</Link>
					<div className='mob'>{actions()}</div>
				</nav>
				<div className='right'>
					{user && (
						<div className='notification-wrap' ref={notificationRef}>
							<button
								className='notification-trigger'
								type='button'
								aria-label={`Уведомления${unreadCount ? `, непрочитанных: ${unreadCount}` : ''}`}
								aria-expanded={notificationsOpen}
								aria-haspopup='dialog'
								onClick={toggleNotifications}
							>
								<NotificationIcon />
								{unreadCount > 0 && (
									<span className='notification-count'>
										{unreadCount > 99 ? '99+' : unreadCount}
									</span>
								)}
							</button>
							{notificationsOpen && (
								<section
									className='notification-panel'
									aria-label='Уведомления'
								>
									<div className='notification-panel-head'>
										<div>
											<strong>Уведомления</strong>
										</div>
										<button
											type='button'
											className='notification-close'
											onClick={() => setNotificationsOpen(false)}
											aria-label='Закрыть'
										>
											×
										</button>
									</div>
									{notificationsError && (
										<div className='notification-error' role='alert'>
											{notificationsError}
											<button
												type='button'
												onClick={() => refreshNotifications(true)}
											>
												Повторить
											</button>
										</div>
									)}
									{notificationsLoading ? (
										<div className='notification-state'>
											Загружаем уведомления…
										</div>
									) : notifications.length ? (
										<>
											<div className='notification-list'>
												{notifications.map(item => (
													<article
														className={`notification-item ${item.isRead ? '' : 'unread'} ${item.level === 'error' ? 'is-error' : ''}`}
														key={item.id}
														onClick={() => markOneRead(item)}
														onKeyDown={event => {
															if (event.key === 'Enter' || event.key === ' ') {
																event.preventDefault()
																markOneRead(item)
															}
														}}
														role='button'
														tabIndex={item.isRead ? -1 : 0}
														aria-label={
															item.isRead
																? item.title
																: `${item.title}. Отметить прочитанным`
														}
													>
														<span className='notification-status'>
															{item.level === 'error'
																? '!'
																: item.level === 'info'
																	? 'i'
																	: '✓'}
														</span>
														<div>
															<b className='notification-title'>{item.title}</b>
															{(() => {
																const details = getNotificationDetails(item)
																if (!details.showStructured)
																	return item.body && <p>{item.body}</p>
																return (
																	<div className='notification-details'>
																		{details.amount && (
																			<strong
																				className={`notification-amount ${details.amount.startsWith('+') ? 'is-positive' : details.amount.startsWith('−') || details.amount.startsWith('-') ? 'is-negative' : ''}`}
																			>
																				{details.amount}
																			</strong>
																		)}
																		{details.merchant && (
																			<div className='notification-detail-row'>
																				<span>Получатель</span>
																				<b>{details.merchant}</b>
																			</div>
																		)}
																		{details.cardLast4 && (
																			<div className='notification-detail-row'>
																				<span>Карта</span>
																				<b>•••• {details.cardLast4}</b>
																			</div>
																		)}
																	</div>
																)
															})()}

															<time dateTime={item.createdAt}>
																{formatNotificationDate(item.createdAt)}
															</time>
														</div>
														<span
															className={`notification-unread-dot ${item.isRead ? 'is-hidden' : ''}`}
															aria-label={
																item.isRead ? undefined : 'Не прочитано'
															}
															aria-hidden={item.isRead ? 'true' : undefined}
														/>
													</article>
												))}
											</div>
											<div className='notification-panel-actions'>
												<button
													type='button'
													onClick={markAllRead}
													disabled={!unreadCount || notificationAction}
												>
													Отметить прочитанными
												</button>
												<button
													type='button'
													onClick={clearNotifications}
													disabled={notificationAction}
												>
													Очистить
												</button>
											</div>
										</>
									) : (
										<div className='notification-empty'>
											<NotificationIcon />
											<b>Пока нет уведомлений</b>
											<span>
												Здесь появятся сообщения об операциях с картами
											</span>
										</div>
									)}
								</section>
							)}
						</div>
					)}
					{actions('sm')}
				</div>
				<button
					className='mb'
					type='button'
					aria-expanded={open}
					aria-controls='links'
					aria-label={open ? 'Закрыть меню' : 'Открыть меню'}
					onClick={() => setOpen(!open)}
				>
					<svg
						width='20'
						height='20'
						viewBox='0 0 24 24'
						fill='none'
						stroke='currentColor'
						strokeWidth='2'
						strokeLinecap='round'
						aria-hidden='true'
					>
						<path
							d={open ? 'M6 6l12 12M18 6L6 18' : 'M4 7h16M4 12h16M4 17h16'}
						/>
					</svg>
				</button>
			</div>
		</header>
	)
}
