import Reveal from '../../components/Reveal/Reveal.jsx'
import register from '../../assets/steps/register.webp'
import card from '../../assets/steps/card.webp'
import pay from '../../assets/steps/pay.webp'

const STEPS = [
	{ text: 'Зарегистрируйтесь по почте или телефону', art: register },
	{ text: 'Выпустите виртуальную карту и пополните баланс', art: card },
	{ text: 'Оплачивайте сервисы и поездки по реквизитам', art: pay },
]

export default function HowItWorks() {
	return (
		<section className='sec' id='how'>
			<div className='wrap'>
				<Reveal>
					<h2>Откройте карту за <span className="blue-text">три шага</span></h2>
					<ol className='steps'>
						{STEPS.map((s, i) => (
							<li key={s.text}>
								<div className='step-body'>
									<span className='step-n'>Шаг {i + 1}</span>
									<h3>{s.text}</h3>
								</div>
								<img
									className='step-art'
									src={s.art}
									alt=''
									aria-hidden='true'
									loading='lazy'
									decoding='async'
									draggable='false'
								/>
							</li>
						))}
					</ol>
				</Reveal>
			</div>
		</section>
	)
}
