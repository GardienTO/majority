import { Jeu } from '../jeu/client.js';
import { page } from './common.js';

page(false, (d, p) => new Jeu(p.moi));
