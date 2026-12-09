
import { Link } from 'react-router-dom'
import Globe from '../../components/Globe/Globe.jsx'
import PayFeed from '../../components/PayFeed/PayFeed.jsx'
import VirtualCard from '../../components/VirtualCard/VirtualCard.jsx'
import { useAuth } from '../../auth.jsx'

export default function Hero() {
	const { user } = useAuth()

	return (
		<section className='hero'>
			<Globe />
			<Globe side='left' />

			<div className='wrap hin'>
				<div>
					<h1>
						Платите за границей как дома с картой{' '}
						<span className='blue-text'>
							зарубежного банка
						</span>
					</h1>

					<p className='lead'>
						Виртуальная карта за 2 минуты. Пополняйте карту в рублях и оплачивайте поддерживаемые сервисы и покупки за границей
					</p>

					<div className='cta'>
						<Link
							className='btn'
							to={user ? '/cabinet' : '/register'}
						>
							Выпустить карту
						</Link>

						<Link className='btn g' to='/#services'>
							Проверить сервис
						</Link>
					</div>
				</div>

				<div className='vis'>
					<VirtualCard />
					<PayFeed />
				</div>
			</div>
		</section>
	)
}
