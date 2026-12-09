import guarantee from '../assets/features/guarantee.webp'
import issue from '../assets/features/issue.webp'
import topup from '../assets/features/topup.webp'
import cabinet from '../assets/features/cabinet.webp'

export const FEATURES = [
	{
		tag: '01 · Безопасность',
		icon: 'shield',
		title: 'Гарантия оплаты',
		text: 'Поможем провести платёж или вернём деньги.',
		art: guarantee,
	},
	{
		tag: '02 · Скорость',
		icon: 'bolt',
		title: 'Быстрый выпуск',
		text: 'Карта готова через пару минут после регистрации.',
		art: issue,
	},
	{
		tag: '03 · Удобство',
		icon: 'swap',
		title: 'Пополнение в рублях',
		text: 'Пополняйте баланс в рублях. Конвертация по выгодному курсу.',
		art: topup,
	},
	{
		tag: '04 · Контроль',
		icon: 'screen',
		title: 'Управление в кабинете',
		text: 'Реквизиты, блокировка, история и уведомления.',
		art: cabinet,
	},
]
