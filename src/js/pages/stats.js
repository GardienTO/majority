import { page, remplir } from './common.js';
import { statistiques } from './statistiques.js';

page(false, d => remplir(...statistiques(d, new URLSearchParams(location.search).has('fin'))));
