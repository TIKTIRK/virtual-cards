import { useEffect, useState } from 'react'
import { useAuth } from '../../auth.jsx'
import Logo from '../../components/Logo/Logo.jsx'
import {
	getCards,
	getCardHistory,
	issueCard as createCard,
	revealCard,
	blockCard,
	unblockCard,
	topUpCard,
	payByCard,
} from '../../api/index.js'

const brandName = () => 'CARD'

function CardVisual({ card, revealed, secrets }) {
	return (
		<div
			className={`pcard cabinet-virtual-card ${card.status === 'blocked' ? 'is-blocked' : ''}`}
			aria-label={
				revealed
					? `Виртуальная карта ${secrets?.number || card.last4}`
					: 'Скрытые данные виртуальной карты'
			}
		>
			<div className='pt'>
				<span className='pbrand'>
					<Logo />
					Виртуальные карты
				</span>
				<small>{brandName()}</small>
			</div>
			<div className='chip' aria-hidden='true' />
			<div className='pn'>
				{revealed ? secrets.number : `•••• •••• •••• ${card.last4 || '••••'}`}
			</div>
			<div className='pb'>
				<div>
					<small>Владелец</small>
					{revealed ? secrets.holder.toUpperCase() : '••••••••'}
				</div>
				<div>
					<small>Срок</small>
					{revealed ? secrets.expiry : '••/••'}
				</div>
				<div className='card-cvv'>
					<small>CVV</small>
					{revealed ? secrets.cvv : '•••'}
				</div>
				<b>{card.currency}</b>
			</div>
			{card.status === 'blocked' && (
				<span className='blocked-stamp'>ЗАБЛОКИРОВАНА</span>
			)}
		</div>
	)
}

function Icon({ name }) {
	const paths = {
		card: (
			<>
				<rect x='2' y='4' width='20' height='16' rx='3' />
				<path d='M2 10h20M6 16h4' />
			</>
		),
		plus: (
			<>
				<path d='M12 5v14M5 12h14' />
			</>
		),
		lock: (
			<>
				<rect x='4' y='10' width='16' height='11' rx='2' />
				<path d='M8 10V7a4 4 0 1 1 8 0v3' />
			</>
		),
		arrow: (
			<>
				<path d='M5 12h14M13 6l6 6-6 6' />
			</>
		),
		close: (
			<>
				<path d='m18 6-12 12M6 6l12 12' />
			</>
		),
		more: (
			<>
				<circle cx='5' cy='12' r='1' />
				<circle cx='12' cy='12' r='1' />
				<circle cx='19' cy='12' r='1' />
			</>
		),
	}
	return (
		<svg
			viewBox='0 0 24 24'
			fill='none'
			stroke='currentColor'
			strokeWidth='1.7'
			strokeLinecap='round'
			strokeLinejoin='round'
			aria-hidden='true'
		>
			{paths[name]}
		</svg>
	)
}

export default function Cabinet() {
	const { user } = useAuth()
	const [cards, setCards] = useState([])
	const [loading, setLoading] = useState(true)
	const [pageError, setPageError] = useState('')
	const [revealedCards, setRevealedCards] = useState({})
	const [modal, setModal] = useState(false)
	const [holder, setHolder] = useState(user.fullName || '')
	const [currency, setCurrency] = useState('USD')
	const [confirmId, setConfirmId] = useState(null)
	const [openMenuCardId, setOpenMenuCardId] = useState(null)
	const [passwordCardId, setPasswordCardId] = useState(null)
	const [password, setPassword] = useState('')
	const [showPassword, setShowPassword] = useState(false)
	const [passwordError, setPasswordError] = useState('')
	const [passwordBusy, setPasswordBusy] = useState(false)
	const [moneyModal, setMoneyModal] = useState(null)
	const [moneyAmount, setMoneyAmount] = useState('')
	const [moneyRecipient, setMoneyRecipient] = useState('')
	const [moneyBusy, setMoneyBusy] = useState(false)
	const [moneyError, setMoneyError] = useState('')
	const [moneyKey, setMoneyKey] = useState('')
	const [historyModal, setHistoryModal] = useState(null)
	const [historyItems, setHistoryItems] = useState([])
	const [historyTotal, setHistoryTotal] = useState(0)
	const [historyType, setHistoryType] = useState('')
	const [historyStatus, setHistoryStatus] = useState('')
	const [historyOffset, setHistoryOffset] = useState(0)
	const historyLimit = 10
	const [historyLoading, setHistoryLoading] = useState(false)
	const [historyError, setHistoryError] = useState('')

	const notify = (message, type = 'success', details = null) => {
		window.dispatchEvent(
			new CustomEvent('virtual-card:notification', {
				detail: { message, type, details },
			}),
		)
	}

	const openHistory = card => {
		setOpenMenuCardId(null)
		setHistoryModal(card)
		setHistoryItems([])
		setHistoryTotal(0)
		setHistoryType('')
		setHistoryStatus('')
		setHistoryOffset(0)
		setHistoryError('')
	}

	useEffect(() => {
		if (!historyModal) return undefined
		let cancelled = false
		setHistoryLoading(true)
		setHistoryError('')
		getCardHistory(historyModal.id, {
			limit: historyLimit,
			offset: historyOffset,
			type: historyType || undefined,
			status: historyStatus || undefined,
		})
			.then(result => {
				if (cancelled) return
				setHistoryItems(result.transactions)
				setHistoryTotal(result.total)
			})
			.catch(error => {
				if (!cancelled)
					setHistoryError(
						error.message || 'Не удалось загрузить историю операций',
					)
			})
			.finally(() => {
				if (!cancelled) setHistoryLoading(false)
			})
		return () => {
			cancelled = true
		}
	}, [historyModal?.id, historyType, historyStatus, historyOffset])

	const formatHistoryDate = value =>
		value
			? new Intl.DateTimeFormat('ru-RU', {
					dateStyle: 'medium',
					timeStyle: 'short',
				}).format(new Date(value))
			: 'Дата не указана'

	useEffect(() => {
		document.title = 'Личный кабинет — Виртуальные карты'
	}, [])

	useEffect(() => {
		let cancelled = false
		setLoading(true)
		getCards()
			.then(items => {
				if (!cancelled) setCards(items)
			})
			.catch(error => {
				if (!cancelled)
					setPageError(error.message || 'Не удалось загрузить карты')
			})
			.finally(() => {
				if (!cancelled) setLoading(false)
			})
		return () => {
			cancelled = true
		}
	}, [])

	const showCardPasswordForm = cardId => {
		setPasswordCardId(cardId)
		setPassword('')
		setShowPassword(false)
		setPasswordError('')
	}

	const verifyCardPassword = async event => {
		event.preventDefault()
		if (!passwordCardId) return
		setPasswordBusy(true)
		setPasswordError('')
		try {
			const secrets = await revealCard(passwordCardId, password)
			setRevealedCards(current => ({ ...current, [passwordCardId]: secrets }))
			setPasswordCardId(null)
			setPassword('')
			notify('Данные карты успешно открыты')
		} catch (error) {
			notify(error.message || 'Не удалось показать данные', 'error')
			setPasswordError(error.message || 'Не удалось проверить пароль')
		} finally {
			setPasswordBusy(false)
		}
	}

	const issue = async event => {
		event.preventDefault()
		const name = holder.trim()
		if (!name) return
		try {
			const card = await createCard({ holderName: name, currency })
			setCards(current => [card, ...current])
			setModal(false)
			setPageError('')
			notify('Виртуальная карта успешно выпущена')
		} catch (error) {
			notify(error.message || 'Не удалось выпустить карту', 'error')
			setPageError(error.message || 'Не удалось выпустить карту')
		}
	}

	const openMoneyModal = (card, operation) => {
		setMoneyKey(crypto.randomUUID())
		setMoneyModal({ card, operation })
		setMoneyAmount('')
		setMoneyRecipient('')
		setMoneyError('')
	}

	const submitMoneyOperation = async event => {
		event.preventDefault()
		if (!moneyModal) return
		setMoneyBusy(true)
		setMoneyError('')
		try {
			const { card, operation } = moneyModal
			const updated =
				operation === 'top-up'
					? await topUpCard(card.id, moneyAmount, moneyKey)
					: await payByCard(card.id, moneyAmount, moneyRecipient, moneyKey)
			setCards(current =>
				current.map(item => (item.id === card.id ? updated : item)),
			)
			setMoneyModal(null)
			setPageError('')
			notify(
				operation === 'top-up'
					? 'Карта успешно пополнена'
					: 'Оплата успешно выполнена',
				'success',
				{
					operation: operation === 'top-up' ? 'top-up' : 'payment',
					amountMinor: Math.round(Number(moneyAmount) * 100),
					currency: card.currency,
					cardLast4: card.last4,
					balanceAfter: updated.balance,
					recipient: moneyRecipient.trim(),
					cardId: card.id,
				},
			)
		} catch (error) {
			notify(error.message || 'Не удалось выполнить операцию', 'error')
			setMoneyError(error.message || 'Не удалось выполнить операцию')
		} finally {
			setMoneyBusy(false)
		}
	}

	const formatBalance = card =>
		new Intl.NumberFormat('ru-RU', {
			style: 'currency',
			currency: card.currency,
		}).format((card.balance || 0) / 100)

	const toggleCard = async card => {
		try {
			const updated =
				card.status === 'active'
					? await blockCard(card.id)
					: await unblockCard(card.id)
			setCards(current =>
				current.map(item => (item.id === card.id ? updated : item)),
			)
			setRevealedCards(current => {
				const next = { ...current }
				delete next[card.id]
				return next
			})
			setConfirmId(null)
			setOpenMenuCardId(null)
			setPageError('')
			notify(
				card.status === 'active'
					? 'Карта заблокирована'
					: 'Карта разблокирована',
			)
		} catch (error) {
			notify(error.message || 'Не удалось изменить статус карты', 'error')
			setPageError(error.message || 'Не удалось изменить статус карты')
		}
	}

	const activeCards = cards.filter(card => card.status === 'active')
	const blockedCards = cards.filter(card => card.status === 'blocked')
	const renderCard = card => (
		<article className='managed-card' key={card.id}>
			<CardVisual
				card={card}
				revealed={Boolean(revealedCards[card.id])}
				secrets={revealedCards[card.id]}
			/>
			<div className='managed-card-info'>
				<div className='managed-card-title'>
					<b>
						{brandName()} · {card.currency}
					</b>
					<span className={`status-pill ${card.status}`}>
						{card.status === 'active' ? '● Активна' : '● Заблокирована'}
					</span>
				</div>
				<div className='managed-card-balance'>
					<span>Баланс карты</span>
					<strong>{formatBalance(card)}</strong>
				</div>
				<div className='managed-card-actions'>
					{card.status === 'active' ? (
						<>
							<div className='card-primary-actions'>
								<button
									type='button'
									className='text-action'
									onClick={() => openMoneyModal(card, 'top-up')}
								>
									Пополнить
								</button>
								<button
									type='button'
									className='text-action'
									onClick={() => openMoneyModal(card, 'pay')}
								>
									Оплатить
								</button>
							</div>
							<div
								className='card-menu-wrap'
								onMouseLeave={() => setOpenMenuCardId(null)}
							>
								<button
									type='button'
									className='card-menu-trigger'
									aria-label='Действия с картой'
									aria-expanded={openMenuCardId === card.id}
									onClick={() =>
										setOpenMenuCardId(current =>
											current === card.id ? null : card.id,
										)
									}
								>
									<Icon name='more' />
								</button>
								{openMenuCardId === card.id && (
									<div className='card-menu'>
										{confirmId === card.id ? (
											<>
												<button
													type='button'
													className='danger'
													onClick={() => {
														toggleCard(card)
														setOpenMenuCardId(null)
													}}
												>
													Подтвердить блокировку
												</button>
												<button
													type='button'
													onClick={() => setConfirmId(null)}
												>
													Отмена
												</button>
											</>
										) : (
											<>
												<button type='button' onClick={() => openHistory(card)}>
													<Icon name='card' />
													История операций
												</button>
												{Boolean(revealedCards[card.id]) ? (
													<button
														type='button'
														onClick={() => {
															setRevealedCards(current => {
																const next = { ...current }
																delete next[card.id]
																return next
															})
															setOpenMenuCardId(null)
														}}
													>
														<Icon name='lock' />
														Скрыть данные
													</button>
												) : (
													<button
														type='button'
														onClick={() => {
															showCardPasswordForm(card.id)
															setOpenMenuCardId(null)
														}}
													>
														<Icon name='lock' />
														Показать данные
													</button>
												)}
												<button
													type='button'
													className='danger'
													onClick={() => {
														setRevealedCards(current => {
															const next = { ...current }
															delete next[card.id]
															return next
														})
														setConfirmId(card.id)
													}}
												>
													<Icon name='lock' />
													Заблокировать
												</button>
											</>
										)}
									</div>
								)}
							</div>
						</>
					) : (
						<button
							type='button'
							className='text-action'
							onClick={() => toggleCard(card)}
						>
							Разблокировать
						</button>
					)}
				</div>
			</div>
		</article>
	)

	return (
		<main id='main' className='cab wrap cabinet-page' tabIndex='-1'>
			<div className='cabinet-heading'>
				<div>
					<div className='cabinet-eyebrow'>ПРОСТОЕ УПРАВЛЕНИЕ ФИНАНСАМИ</div>
					<h1>Личный кабинет</h1>
					<p className='sub'>
						Здравствуйте, {user.fullName}. Здесь собраны ваши виртуальные карты.
					</p>
				</div>
				<div className='profile-chip'>
					<span className='profile-avatar'>
						{(user.fullName || 'П').trim().charAt(0).toUpperCase()}
					</span>
					<span>
						<b>{user.fullName}</b>
						<small>{user.email || user.phone}</small>
					</span>
				</div>
			</div>

			<section className='cabinet-cards-section'>
				<div className='cabinet-section-head'>
					<div>
						<div className='cabinet-eyebrow'>ВАШИ ПЛАТЁЖНЫЕ СРЕДСТВА</div>
						<h2>Мои карты</h2>
						<p>Выпускайте новые карты и управляйте их статусом.</p>
					</div>
					<button
						className='btn cabinet-primary'
						type='button'
						onClick={() => {
							setHolder(user.fullName || '')
							setModal(true)
						}}
					>
						<Icon name='plus' /> Выпустить карту
					</button>
				</div>
				{pageError && (
					<p className='password-error' role='alert'>
						{pageError}
					</p>
				)}
				{loading ? (
					<div className='cabinet-empty'>Загрузка карт…</div>
				) : cards.length === 0 ? (
					<div className='cabinet-empty'>
						<div className='empty-illustration'>
							<Icon name='card' />
						</div>
						<h3>У вас пока нет виртуальных карт</h3>
						<p>Выпустите первую карту — это займёт всего несколько секунд.</p>
					</div>
				) : (
					<div className='cabinet-card-groups'>
						{activeCards.length > 0 && (
							<div className='cabinet-card-grid'>
								{activeCards.map(renderCard)}
							</div>
						)}
						{blockedCards.length > 0 && (
							<details className='blocked-cards-dropdown'>
								<summary>
									<span>Заблокированные карты</span>
									<span className='blocked-count'>{blockedCards.length}</span>
									<span className='dropdown-chevron'>
										<Icon name='arrow' />
									</span>
								</summary>
								<div className='cabinet-card-grid'>
									{blockedCards.map(renderCard)}
								</div>
							</details>
						)}
					</div>
				)}
			</section>

			{historyModal && (
				<div
					className='cabinet-modal-backdrop'
					role='presentation'
					onMouseDown={event => {
						if (event.target === event.currentTarget) setHistoryModal(null)
					}}
				>
					<section
						className='cabinet-modal history-modal'
						role='dialog'
						aria-modal='true'
						aria-labelledby='history-title'
					>
						<div className='modal-head'>
							<div>
								<div className='cabinet-eyebrow'>ОПЕРАЦИИ ПО КАРТЕ</div>
								<h2 id='history-title'>История операций</h2>
								<p className='history-card-caption'>
									•••• {historyModal.last4} · {historyModal.currency}
								</p>
							</div>
							<button
								type='button'
								className='modal-close'
								onClick={() => setHistoryModal(null)}
								aria-label='Закрыть'
							>
								<Icon name='close' />
							</button>
						</div>
						<div className='history-filters'>
							<label>
								<span>Тип операции</span>
								<select
									value={historyType}
									onChange={event => {
										setHistoryType(event.target.value)
										setHistoryOffset(0)
									}}
								>
									<option value=''>Все операции</option>
									<option value='TOPUP'>Пополнения</option>
									<option value='PAYMENT'>Оплаты</option>
									<option value='REFUND'>Возвраты</option>
								</select>
							</label>
							<label>
								<span>Статус</span>
								<select
									value={historyStatus}
									onChange={event => {
										setHistoryStatus(event.target.value)
										setHistoryOffset(0)
									}}
								>
									<option value=''>Все статусы</option>
									<option value='COMPLETED'>Выполнено</option>
									<option value='DECLINED'>Отклонено</option>
									<option value='CANCELLED'>Отменено</option>
								</select>
							</label>
						</div>
						{historyError ? (
							<div className='history-state history-error' role='alert'>
								{historyError}
							</div>
						) : historyLoading ? (
							<div className='history-state'>Загружаем историю…</div>
						) : historyItems.length === 0 ? (
							<div className='history-state'>
								<div className='history-empty-icon'>
									<Icon name='card' />
								</div>
								<b>Операций не найдено</b>
								<span>
									{historyType || historyStatus
										? 'Попробуй изменить параметры фильтрации.'
										: 'Пополнения и оплаты по этой карте появятся здесь.'}
								</span>
							</div>
						) : (
							<>
								<div className='history-results-caption'>
									Показано {historyOffset + 1}–
									{Math.min(historyOffset + historyItems.length, historyTotal)}{' '}
									из {historyTotal}
								</div>
								<div className='history-list'>
									{historyItems.map(item => {
										const isIncoming = ['TOPUP', 'TOP_UP', 'REFUND'].includes(
											item.type,
										)
										const operationTitle =
											{
												TOPUP: 'Пополнение карты',
												TOP_UP: 'Пополнение карты',
												PAYMENT: item.merchant || 'Оплата картой',
												REFUND: item.merchant
													? `Возврат · ${item.merchant}`
													: 'Возврат средств',
												FEE: 'Комиссия',
											}[item.type] || 'Операция по карте'
										const statusLabels = {
											PENDING: 'В обработке',
											COMPLETED: 'Выполнено',
											DECLINED: item.declineMessage || 'Отклонено',
											CANCELLED: 'Отменено',
										}
										const statusClass = (item.status || '').toLowerCase()
										const amount = new Intl.NumberFormat('ru-RU', {
											style: 'currency',
											currency: item.currency,
										}).format((item.amount || 0) / 100)
										return (
											<article className='history-item' key={item.id}>
												<div
													className={`history-operation-icon ${isIncoming ? 'incoming' : 'outgoing'}`}
												>
													<Icon name={isIncoming ? 'plus' : 'arrow'} />
												</div>
												<div className='history-operation-main'>
													<b>{operationTitle}</b>
													<small>{formatHistoryDate(item.createdAt)}</small>
													<span className={`history-status ${statusClass}`}>
														{statusLabels[item.status] || item.status}
													</span>
												</div>
												<strong
													className={
														isIncoming
															? 'history-amount incoming'
															: 'history-amount'
													}
												>
													{isIncoming ? '+' : '−'}
													{amount}
												</strong>
											</article>
										)
									})}
								</div>
								{historyTotal > historyLimit && (
									<div className='history-pagination'>
										<button
											type='button'
											className='btn g'
											disabled={historyOffset === 0 || historyLoading}
											onClick={() =>
												setHistoryOffset(value =>
													Math.max(0, value - historyLimit),
												)
											}
										>
											Назад
										</button>
										<span>
											Страница {Math.floor(historyOffset / historyLimit) + 1} из{' '}
											{Math.ceil(historyTotal / historyLimit)}
										</span>
										<button
											type='button'
											className='btn g'
											disabled={
												historyOffset + historyLimit >= historyTotal ||
												historyLoading
											}
											onClick={() =>
												setHistoryOffset(value => value + historyLimit)
											}
										>
											Вперёд
										</button>
									</div>
								)}
							</>
						)}
					</section>
				</div>
			)}

			{passwordCardId && (
				<div
					className='cabinet-modal-backdrop'
					role='presentation'
					onMouseDown={event => {
						if (event.target === event.currentTarget) setPasswordCardId(null)
					}}
				>
					<section
						className='cabinet-modal password-modal'
						role='dialog'
						aria-modal='true'
						aria-labelledby='password-title'
					>
						<div className='modal-head'>
							<div>
								<div className='cabinet-eyebrow'>ПОДТВЕРЖДЕНИЕ ЛИЧНОСТИ</div>
								<h2 id='password-title'>Показать данные карты</h2>
							</div>
							<button
								type='button'
								className='modal-close'
								onClick={() => setPasswordCardId(null)}
								aria-label='Закрыть'
							>
								<Icon name='close' />
							</button>
						</div>
						<p className='modal-description'>
							Введите пароль от аккаунта, чтобы временно показать номер карты и
							остальные данные.
						</p>
						<form className='issue-form' onSubmit={verifyCardPassword}>
							<label>
								Пароль
								<span className='password-input-wrap'>
									<input
										type={showPassword ? 'text' : 'password'}
										value={password}
										onChange={event => setPassword(event.target.value)}
										autoComplete='current-password'
										autoFocus
										required
									/>
									<button
										type='button'
										className='password-visibility'
										onClick={() => setShowPassword(value => !value)}
										aria-label={
											showPassword ? 'Скрыть пароль' : 'Показать пароль'
										}
									>
										{showPassword ? 'Скрыть' : 'Показать'}
									</button>
								</span>
							</label>
							{passwordError && (
								<p className='password-error' role='alert'>
									{passwordError}
								</p>
							)}
							<div className='modal-actions'>
								<button
									type='button'
									className='btn g'
									onClick={() => setPasswordCardId(null)}
								>
									Отмена
								</button>
								<button type='submit' className='btn' disabled={passwordBusy}>
									{passwordBusy ? 'Проверка…' : 'Показать данные'}
								</button>
							</div>
						</form>
					</section>
				</div>
			)}

			{moneyModal && (
				<div
					className='cabinet-modal-backdrop'
					role='presentation'
					onMouseDown={event => {
						if (event.target === event.currentTarget) setMoneyModal(null)
					}}
				>
					<section
						className='cabinet-modal'
						role='dialog'
						aria-modal='true'
						aria-labelledby='money-title'
					>
						<div className='modal-head'>
							<div>
								<div className='cabinet-eyebrow'>
									{moneyModal.operation === 'top-up'
										? 'ПОПОЛНЕНИЕ КАРТЫ'
										: 'ОПЛАТА КАРТОЙ'}
								</div>
								<h2 id='money-title'>
									{moneyModal.operation === 'top-up'
										? 'Пополнить баланс'
										: 'Новая оплата'}
								</h2>
							</div>
							<button
								type='button'
								className='modal-close'
								onClick={() => setMoneyModal(null)}
								aria-label='Закрыть'
							>
								<Icon name='close' />
							</button>
						</div>
						<p className='modal-description'>
							Текущий баланс: <b>{formatBalance(moneyModal.card)}</b>
						</p>
						<form className='issue-form' onSubmit={submitMoneyOperation}>
							{moneyModal.operation === 'pay' && (
								<label>
									Получатель платежа
									<input
										value={moneyRecipient}
										onChange={event => setMoneyRecipient(event.target.value)}
										maxLength={100}
										placeholder='Название магазина или услуги'
										required
									/>
								</label>
							)}
							<label>
								Сумма ({moneyModal.card.currency})
								<input
									type='number'
									min='1'
									step='1'
									max='99999999'
									value={moneyAmount}
									onChange={event => setMoneyAmount(event.target.value)}
									placeholder='Например, 25'
									required
								/>
							</label>
							{moneyError && (
								<p className='password-error' role='alert'>
									{moneyError}
								</p>
							)}
							<div className='modal-actions'>
								<button
									type='button'
									className='btn g'
									onClick={() => setMoneyModal(null)}
								>
									Отмена
								</button>
								<button type='submit' className='btn' disabled={moneyBusy}>
									{moneyBusy
										? 'Обработка…'
										: moneyModal.operation === 'top-up'
											? 'Пополнить'
											: 'Оплатить'}
								</button>
							</div>
						</form>
					</section>
				</div>
			)}

			{modal && (
				<div
					className='cabinet-modal-backdrop'
					role='presentation'
					onMouseDown={event => {
						if (event.target === event.currentTarget) setModal(false)
					}}
				>
					<section
						className='cabinet-modal'
						role='dialog'
						aria-modal='true'
						aria-labelledby='issue-title'
					>
						<div className='modal-head'>
							<div>
								<div className='cabinet-eyebrow'>НОВАЯ КАРТА</div>
								<h2 id='issue-title'>Выпуск виртуальной карты</h2>
							</div>
							<button
								type='button'
								className='modal-close'
								onClick={() => setModal(false)}
								aria-label='Закрыть'
							>
								<Icon name='close' />
							</button>
						</div>
						<p className='modal-description'>
							Укажите параметры карты. После выпуска она появится в списке ваших
							карт.
						</p>
						<form onSubmit={issue} className='issue-form'>
							<label>
								Имя держателя
								<input
									value={holder}
									onChange={event => setHolder(event.target.value)}
									required
									maxLength={60}
									placeholder='Имя Фамилия'
								/>
							</label>
							<label>
								Валюта
								<select
									value={currency}
									onChange={event => setCurrency(event.target.value)}
								>
									<option value='USD'>USD</option>
									<option value='EUR'>EUR</option>
								</select>
							</label>
							<div className='modal-actions'>
								<button
									type='button'
									className='btn g'
									onClick={() => setModal(false)}
								>
									Отмена
								</button>
								<button type='submit' className='btn'>
									Выпустить карту <Icon name='arrow' />
								</button>
							</div>
						</form>
					</section>
				</div>
			)}
		</main>
	)
}
