// Bulles d'aide de Muxxu : elles suivent la souris
import { creer } from '../pages/common.js';

let ouverte = null;
function fermer() {
	ouverte?.remove();
	ouverte = null;
}
function placer(x, y) {
	const l = document.documentElement.clientWidth;
	ouverte.style.left = Math.max(4, Math.min(x, l - ouverte.offsetWidth - 4)) + scrollX + 'px';
	ouverte.style.top = y + 16 + scrollY + 'px';
}

export function bulle(e, texte, titre) {
	e.setAttribute('aria-description', texte);
	const ouvrir = (x, y) => {
		fermer();
		ouverte = creer('div', { className: 'bulle' }, titre ? creer('strong', { textContent: titre }) : null, creer('div', { textContent: texte }));
		document.body.append(ouverte);
		placer(x, y);
	};
	e.addEventListener('pointerenter', v => v.pointerType === 'mouse' && ouvrir(v.clientX, v.clientY));
	e.addEventListener('pointermove', v => v.pointerType === 'mouse' && ouverte && placer(v.clientX, v.clientY));
	for (const nom of ['pointerleave', 'click']) e.addEventListener(nom, fermer);
}
