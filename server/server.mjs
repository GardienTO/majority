// Serveur HTTP, WebSocket et tâches régulières, sur une base déjà ouverte
import http from 'node:http';
import cookieParser from 'cookie-parser';
import { WebSocketServer } from 'ws';
import { BASE, HOST, ORIGIN, PORT, WSS_PORT } from './config.mjs';
import { createApp, playerOf } from './app.mjs';
import { pruneSessions } from './core/session.mjs';
import { isAdmin } from './game/players.mjs';
import { accueillir, fermerSalles, placeDe, reprendre } from './game/salles.mjs';
import { loadSettings, settings } from './game/settings.mjs';

const cookies = cookieParser();

// Sans SELF_URL (en local), la page doit venir de l'hôte demandé
const sameSite = ({ origin, host }) => ORIGIN ? origin === ORIGIN : !!origin && URL.parse(origin)?.host === host;

function openSocket(wss) {
	return async (req, socket, head) => {
		socket.on('error', () => { });
		try {
			await new Promise(r => cookies(req, null, r));
			const j = req.url === BASE + 'ws' && sameSite(req.headers) && await playerOf(req);
			if (!j || settings.ferme && !isAdmin(j) && !placeDe(j.id)) return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
			wss.handleUpgrade(req, socket, head, ws => {
				ws.on('error', () => { });
				ws.alive = true;
				ws.on('pong', () => ws.alive = true);
				accueillir(ws, j).catch(e => {
					console.error('Majority : accueil :', e);
					ws.close(1011);
				});
			});
		} catch (e) {
			console.error('Majority : WebSocket :', e.message);
			socket.destroy();
		}
	};
}

// Une liaison coupée sans prévenir (réseau perdu) garderait la place d'une autre
function checkSockets(wss) {
	for (const ws of wss.clients) {
		if (!ws.alive) ws.terminate();
		else {
			ws.alive = false;
			ws.ping();
		}
	}
}

// Chez Eternaltwin, le WebSocket a son propre port (WSS_PORT) ; ailleurs, c'est celui du site
export async function startServer(port = PORT, wssPort = port === PORT ? WSS_PORT : port) {
	await reprendre();
	await loadSettings();
	const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
	const listen = (server, p) => new Promise((ok, ko) => {
		server.on('upgrade', openSocket(wss));
		server.once('error', ko);
		server.listen(p, HOST, ok);
	});
	const servers = [http.createServer(createApp())];
	servers[0].keepAliveTimeout = 65000;
	await listen(servers[0], port);
	if (wssPort !== port) {
		servers.push(http.createServer((req, res) => res.writeHead(426).end()));
		await listen(servers[1], wssPort);
	}
	const tasks = [
		setInterval(checkSockets, 20000, wss),
		setInterval(() => pruneSessions().catch(e => console.error('Majority : tâche :', e)), 3600000),
	];
	return {
		port: servers[0].address().port,
		async close() {
			tasks.forEach(clearInterval);
			await fermerSalles();
			for (const c of wss.clients) c.close(1001);
			setTimeout(() => wss.clients.forEach(c => c.terminate()), 1000).unref();
			setTimeout(() => servers.forEach(s => s.closeAllConnections()), 5000).unref();
			await Promise.all(servers.map(s => new Promise(r => {
				s.close(r);
				s.closeIdleConnections();
			})));
		},
	};
}
