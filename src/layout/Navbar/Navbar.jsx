import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import Logo from '../../components/Logo/Logo.jsx'
import { useAuth } from '../../auth.jsx'

function getStorageKey(user) {
	if (!user) return null
	return `virtual-cards-notifications:${user.id || user.email || user.fullName || 'account'}`
}

function readNotifications(key) {
	if (!key || typeof window === 'undefined') return []
	try {
		const value = JSON.parse(window.localStorage.getItem(key) || '[]')
		return Array.isArray(value) ? value : []
	} catch {
		return []
	}
}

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

export default function Navbar() {
	const [open, setOpen] = useState(false)
	const [notificationsOpen, setNotificationsOpen] = useState(false)
	const { user, logout } = useAuth()
	const navigate = useNavigate()
	const { pathname } = useLocation()
	const notificationRef = useRef(null)
	const storageKey = getStorageKey(user)
	const [notifications, setNotifications] = useState(() =>
		readNotifications(storageKey),
	)
	const unreadCount = notifications.filter(item => !item.read).length

	useEffect(() => {
		setOpen(false)
		setNotificationsOpen(false)
	}, [pathname])

	useEffect(() => {
		setNotifications(readNotifications(storageKey))
	}, [storageKey])

	useEffect(() => {
		if (!user) return undefined
		const receiveNotification = event => {
			const { message, type = 'success' } = event.detail || {}
			if (!message) return
			const item = {
				id:
					typeof crypto !== 'undefined' && crypto.randomUUID
						? crypto.randomUUID()
						: `${Date.now()}-${Math.random()}`,
				message,
				type,
				createdAt: new Date().toISOString(),
				read: false,
			}
			setNotifications(current => {
				const next = [item, ...current].slice(0, 50)
				try {
					window.localStorage.setItem(storageKey, JSON.stringify(next))
				} catch {}
				return next
			})
		}
		window.addEventListener('virtual-card:notification', receiveNotification)
		return () =>
			window.removeEventListener(
				'virtual-card:notification',
				receiveNotification,
			)
	}, [user, storageKey])

	useEffect(() => {
		if (!notificationsOpen) return undefined
		const handleOutside = event => {
			if (
				notificationRef.current &&
				!notificationRef.current.contains(event.target)
			) {
				setNotificationsOpen(false)
			}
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

	const saveNotifications = next => {
		setNotifications(next)
		try {
			if (storageKey)
				window.localStorage.setItem(storageKey, JSON.stringify(next))
		} catch {}
	}
	const markAllRead = () =>
		saveNotifications(notifications.map(item => ({ ...item, read: true })))
	const clearNotifications = () => saveNotifications([])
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
								onClick={() => setNotificationsOpen(value => !value)}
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
									{notifications.length ? (
										<>
											<div className='notification-list'>
												{notifications.map(item => (
													<article
														className={`notification-item ${item.read ? '' : 'unread'} ${item.type === 'error' ? 'is-error' : ''}`}
														key={item.id}
													>
														<span className='notification-status'>
															{item.type === 'error' ? '!' : '✓'}
														</span>
														<div>
															<p>{item.message}</p>
															<time dateTime={item.createdAt}>
																{new Intl.DateTimeFormat('ru-RU', {
																	day: 'numeric',
																	month: 'short',
																	hour: '2-digit',
																	minute: '2-digit',
																}).format(new Date(item.createdAt))}
															</time>
														</div>
													</article>
												))}
											</div>
											<div className='notification-panel-actions'>
												<button
													type='button'
													onClick={markAllRead}
													disabled={!unreadCount}
												>
													Отметить прочитанными
												</button>
												<button type='button' onClick={clearNotifications}>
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
