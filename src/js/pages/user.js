import { page, remplir } from './common.js';
import { statistiques } from './statistiques.js';

page(true, d => remplir(...statistiques(d)));
