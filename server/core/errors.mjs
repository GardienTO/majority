// Refus normal, montré au joueur
export class HttpError extends Error {
	constructor(message, status = 400) {
		super(message);
		this.status = status;
	}
}
