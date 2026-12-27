// Construction du site : src/*.html -> public/, avec src/public/ copié tel quel
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

const src = path.resolve(import.meta.dirname, 'src');
const pages = Object.fromEntries(fs.readdirSync(src).filter(f => f.endsWith('.html')).map(f => [f.slice(0, -5), path.join(src, f)]));

const MENU = [['menu_play.png', 'play', 'Jouer !'], ['menu_stats.png', 'stats', 'Mes Stats'], ['menu_ranks.png', 'ranks', 'Classement'], ['menu_lol.png', 'bestof', 'Bêtisier'], ['timer.gif', 'rendez-vous', 'Rendez-vous'], ['menu_forum.png', 'forum', 'Forum']];

// Chaque page ne contient que son titre (1re ligne, en commentaire) et son contenu
const CADRE = {
	name: 'cadre',
	transformIndexHtml: {
		order: 'pre',
		handler(html, { path: p }) {
			const nom = path.basename(p, '.html');
			const titre = /^<!--\s*(.*?)\s*-->/.exec(html)[1];
			const menu = MENU.map(([image, page, texte]) => `<li><a href="${page}"${page === nom ? ' aria-current="page"' : ''}><img src="img/${image}" alt="" width="16" height="16"> ${texte}${page === 'rendez-vous' ? '<!--rdv-->' : ''}</a></li>`).join('\n');
			return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="darkreader-lock">
<meta name="color-scheme" content="only light">
<title>${titre}</title>
<meta name="description" content="Majority, le jeu de Motion Twin où la majorité a toujours raison.">
<link rel="icon" href="favicon.ico">
<link rel="stylesheet" href="./css/site.css">
</head>
<body data-page="${nom}">
<div class="barre"><div>
<a class="minilogo" href="./"><img src="img/design/minilogo.png" alt="Muxxu" width="51" height="15"></a>
<ul id="moi">
<!--moi-->
</ul>
</div></div>
<div class="tete">
<header>
<a class="logo" href="./"><img src="img/logo_twinoid.png" alt="Majority" width="611" height="150"></a>
<nav><ul>
${menu}
</ul></nav>
</header>
<main>
<div class="contenu">
<!--annonce-->${html.replace(/^<!--.*?-->\s*/, '')}
</div>
</main>
</div>
<footer>
<a href="forum?t=-1">Règlement</a> · &copy; 2010 <a href="https://motion-twin.com/" target="_blank" rel="noopener"><img src="img/design/logo_mt.gif" alt="Motion Twin" width="113" height="14"></a>
<div>Portage HTML5 non officiel et non commercial de Majority. Questions : Studio Quiz, <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/deed.fr">CC BY-NC-SA 4.0</a>.</div>
</footer>
<script type="module" src="./js/pages/${nom}.js"></script>
</body>
</html>`;
		},
	},
};

export default defineConfig({
	plugins: [CADRE],
	root: src,
	publicDir: path.join(src, 'public'),
	base: './',
	build: {
		outDir: path.resolve(import.meta.dirname, 'public'),
		emptyOutDir: true,
		target: 'es2022',
		assetsInlineLimit: 0,
		modulePreload: { polyfill: false },
		rollupOptions: { input: pages },
	},
	logLevel: 'warn',
});
