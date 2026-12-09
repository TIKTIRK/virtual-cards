const ITEMS = [
	{
		icon: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z',
		fill: true,
		title: 'Нейросети',
		sub: 'Подписка',
		sum: '−$20.00',
	},
	{
		icon: 'M8 5v14l11-7z',
		fill: true,
		title: 'Стриминг',
		sub: 'Ежемесячный платёж',
		sum: '−$9.99',
	},
	{
		icon: 'M21 3L3 10.5l6.5 2.5L12 20z',
		fill: false,
		title: 'Поездки',
		sub: 'Бронирование',
		sum: '−$142.00',
	},
]

// Декоративная «лента платежей» под кнопками в первом экране.
// Суммы демонстрационные, скрыта от скринридеров.
export default function PayFeed() {
	return (
		<ul className='pfeed' aria-hidden='true'>
			{ITEMS.map((it, i) => (
				<li key={it.title} style={{ '--i': i }}>
					<span className='pf-ic'>
						<svg
							viewBox='0 0 24 24'
							fill={it.fill ? 'currentColor' : 'none'}
							stroke='currentColor'
							strokeWidth='2'
							strokeLinejoin='round'
						>
							<path d={it.icon} />
						</svg>
					</span>
					<span className='pf-tx'>
						<b>{it.title}</b>
						<small>{it.sub}</small>
					</span>
					<span className='pf-sum'>{it.sum}</span>
					<span className='pf-ok'>
						<svg
							viewBox='0 0 24 24'
							fill='none'
							stroke='currentColor'
							strokeWidth='3'
							strokeLinecap='round'
							strokeLinejoin='round'
						>
							<path d='M5 12.5l4.5 4.5L19 7.5' />
						</svg>
					</span>
				</li>
			))}
		</ul>
	)
}
