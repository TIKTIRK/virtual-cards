import Reveal from '../../components/Reveal/Reveal.jsx'
import { FEATURES } from '../../data/features.js'
import { ICONS } from '../../data/illustrations.js'

export default function Features() {
	return (
		<section className='sec feat'>
			<div className='wrap'>
				<Reveal>
					<h2>Всё для удобных платежей</h2>
					<div className='bento'>
						{FEATURES.map(f => (
							<article className='bc' key={f.title}>
								<div className='bt'>
									<span className='tag'>
										{/* статичные SVG из репозитория, пользовательского ввода тут нет */}
										<i aria-hidden='true' dangerouslySetInnerHTML={{ __html: ICONS[f.icon] }} />
										{f.tag}
									</span>
									<h3>{f.title}</h3>
									<p>{f.text}</p>
								</div>
								<div className='art' aria-hidden='true'>
									<img src={f.art} alt='' loading='lazy' decoding='async' draggable='false' />
								</div>
							</article>
						))}
					</div>
				</Reveal>
			</div>
		</section>
	)
}
