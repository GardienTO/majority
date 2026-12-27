// Chaque joueur voit les réponses dans son ordre ; renvoie la réponse affichée à chaque place
export function melanger(graine, n) {
	const ordre = [];
	for (let i = 0; i < n; i++) {
		graine = graine * 16807 % 2147483647;
		ordre.splice((graine & 0x3FFFFFFF) % (ordre.length + 1), 0, i);
	}
	return ordre;
}
