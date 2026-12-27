-- Schéma de Majority. Appliqué par « npm run db:sync » ; tout est « IF NOT EXISTS », une base existante ne perd rien.

CREATE TABLE IF NOT EXISTS schema_sync (
	id INTEGER PRIMARY KEY,
	empreinte TEXT NOT NULL,
	le TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS joueurs (
	id SERIAL PRIMARY KEY,
	etwin_id UUID UNIQUE,
	pseudo TEXT NOT NULL,
	victoires INTEGER NOT NULL DEFAULT 0,    -- points du classement général
	parties INTEGER NOT NULL DEFAULT 0,
	cree TIMESTAMPTZ NOT NULL DEFAULT now(),
	banni BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE UNIQUE INDEX IF NOT EXISTS joueurs_pseudo ON joueurs (LOWER(pseudo));
CREATE INDEX IF NOT EXISTS joueurs_classement ON joueurs (victoires DESC, parties, id) WHERE parties > 0;

CREATE TABLE IF NOT EXISTS sessions (
	id TEXT PRIMARY KEY,
	joueur INTEGER REFERENCES joueurs (id) ON DELETE CASCADE,
	donnees JSONB NOT NULL DEFAULT '{}',
	expire TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expire ON sessions (expire);

-- Compteurs de la page « Mes Stats », avec les noms d'origine (good, bad, unani1…)
CREATE TABLE IF NOT EXISTS stats (
	joueur INTEGER NOT NULL REFERENCES joueurs (id) ON DELETE CASCADE,
	stat TEXT NOT NULL,
	nombre INTEGER NOT NULL,
	PRIMARY KEY (joueur, stat)
);

-- Les ids se suivent de 1 à N : une question se tire avec un nombre au hasard
CREATE TABLE IF NOT EXISTS questions (
	id INTEGER PRIMARY KEY,
	question TEXT NOT NULL,
	reponse TEXT NOT NULL,
	genre TEXT NOT NULL,                     -- ce que la question attend : personne, lieu, nombre…
	etiquettes TEXT[] NOT NULL,
	active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS parties (
	id SERIAL PRIMARY KEY,
	debut TIMESTAMPTZ NOT NULL DEFAULT now(),
	fin TIMESTAMPTZ,
	etat TEXT NOT NULL DEFAULT 'cours',      -- cours, finie, annulee
	humains INTEGER NOT NULL,
	questions INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS parties_etat ON parties (etat);

CREATE TABLE IF NOT EXISTS participations (
	partie INTEGER NOT NULL REFERENCES parties (id) ON DELETE CASCADE,
	joueur INTEGER NOT NULL REFERENCES joueurs (id) ON DELETE CASCADE,
	victoire BOOLEAN NOT NULL DEFAULT FALSE,
	vue BOOLEAN NOT NULL DEFAULT FALSE,      -- le joueur sait comment elle s'est terminée
	PRIMARY KEY (partie, joueur)
);
CREATE INDEX IF NOT EXISTS participations_joueur ON participations (joueur, partie DESC);

-- Questions sur lesquelles les joueurs ont le plus ri
CREATE TABLE IF NOT EXISTS betisier (
	id SERIAL PRIMARY KEY,
	question TEXT NOT NULL,
	reponses TEXT[] NOT NULL,
	votes INTEGER[] NOT NULL,
	rires INTEGER,                           -- inconnu pour les archives
	archive BOOLEAN NOT NULL DEFAULT FALSE,  -- sauvé du site d'origine
	le DATE NOT NULL DEFAULT CURRENT_DATE
);
CREATE INDEX IF NOT EXISTS betisier_ordre ON betisier (archive, le DESC, id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS betisier_archives ON betisier (question, reponses) WHERE archive;

-- Questions posées à l'époque avec leurs trois réponses : parties filmées et bêtisier
CREATE TABLE IF NOT EXISTS tirages (
	id SERIAL PRIMARY KEY,
	question TEXT NOT NULL,
	reponses TEXT[] NOT NULL,
	votes INTEGER[],                         -- connus pour le bêtisier seulement
	servi TIMESTAMPTZ,                       -- dernière fois posée ici
	UNIQUE (question, reponses)
);

-- Empreinte des données importées (questions, bêtisier, tirages)
CREATE TABLE IF NOT EXISTS donnees_sync (
	nom TEXT PRIMARY KEY,
	empreinte TEXT NOT NULL
);

-- Avatar (0 : étoile d'origine, sinon version de l'image), administration et forum
ALTER TABLE joueurs ADD COLUMN IF NOT EXISTS avatar INTEGER NOT NULL DEFAULT 0;
ALTER TABLE joueurs ADD COLUMN IF NOT EXISTS admin BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE joueurs ADD COLUMN IF NOT EXISTS visite TIMESTAMPTZ;
ALTER TABLE joueurs ADD COLUMN IF NOT EXISTS muet_jusqu TIMESTAMPTZ;
ALTER TABLE joueurs ADD COLUMN IF NOT EXISTS forum_lu INTEGER;       -- « Tout est lu » : dernier message à ce moment-là

CREATE TABLE IF NOT EXISTS avatars (
	joueur INTEGER PRIMARY KEY REFERENCES joueurs (id) ON DELETE CASCADE,
	image BYTEA NOT NULL                     -- JPEG de 110 x 110
);

CREATE TABLE IF NOT EXISTS forum_sujets (
	id SERIAL PRIMARY KEY,
	titre TEXT NOT NULL,
	joueur INTEGER REFERENCES joueurs (id) ON DELETE CASCADE,
	epingle BOOLEAN NOT NULL DEFAULT FALSE,
	ferme BOOLEAN NOT NULL DEFAULT FALSE,
	dernier TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS forum_sujets_ordre ON forum_sujets (epingle DESC, dernier DESC, id DESC);

CREATE TABLE IF NOT EXISTS forum_messages (
	id SERIAL PRIMARY KEY,
	sujet INTEGER NOT NULL REFERENCES forum_sujets (id) ON DELETE CASCADE,
	joueur INTEGER REFERENCES joueurs (id) ON DELETE CASCADE,
	texte TEXT NOT NULL,
	cree TIMESTAMPTZ NOT NULL DEFAULT now(),
	modifie TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS forum_messages_sujet ON forum_messages (sujet, id);
CREATE INDEX IF NOT EXISTS forum_messages_joueur ON forum_messages (joueur, id DESC);

CREATE TABLE IF NOT EXISTS forum_lectures (
	joueur INTEGER NOT NULL REFERENCES joueurs (id) ON DELETE CASCADE,
	sujet INTEGER NOT NULL REFERENCES forum_sujets (id) ON DELETE CASCADE,
	dernier INTEGER NOT NULL,                -- dernier message lu
	PRIMARY KEY (joueur, sujet)
);

-- Forum relié à celui d'Eternaltwin : ids là-bas, et nom de l'auteur, qui n'a peut-être jamais joué ici
ALTER TABLE forum_sujets
	ADD COLUMN IF NOT EXISTS auteur TEXT,
	ADD COLUMN IF NOT EXISTS etwin_id UUID UNIQUE,
	ADD COLUMN IF NOT EXISTS etwin_vu TEXT;  -- état dans la liste à la dernière lecture
ALTER TABLE forum_messages
	ADD COLUMN IF NOT EXISTS auteur TEXT,
	ADD COLUMN IF NOT EXISTS etwin_id UUID UNIQUE,
	ADD COLUMN IF NOT EXISTS etwin_version UUID;

-- Réglages changés dans l'administration ; absents : valeurs de .env
CREATE TABLE IF NOT EXISTS reglages (
	cle TEXT PRIMARY KEY,
	valeur TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS journal_admin (
	id SERIAL PRIMARY KEY,
	admin TEXT NOT NULL,
	action TEXT NOT NULL,
	cible INTEGER,
	nom_cible TEXT,
	le TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS journal_admin_cible ON journal_admin (cible, id DESC);

-- Rendez-vous : une date, et ceux qui comptent venir
CREATE TABLE IF NOT EXISTS rendezvous (
	id SERIAL PRIMARY KEY,
	joueur INTEGER REFERENCES joueurs (id) ON DELETE SET NULL,
	texte TEXT NOT NULL,
	etat TEXT NOT NULL,                      -- fixe, annule
	debut TIMESTAMPTZ NOT NULL,
	change TIMESTAMPTZ NOT NULL DEFAULT now(), -- création ou annulation : ce que signale la pastille du menu
	cree TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rendezvous_etat ON rendezvous (etat, debut);

CREATE TABLE IF NOT EXISTS rendezvous_inscrits (
	rendezvous INTEGER NOT NULL REFERENCES rendezvous (id) ON DELETE CASCADE,
	joueur INTEGER NOT NULL REFERENCES joueurs (id) ON DELETE CASCADE,
	le TIMESTAMPTZ NOT NULL DEFAULT now(),
	PRIMARY KEY (rendezvous, joueur)
);
CREATE INDEX IF NOT EXISTS rendezvous_inscrits_joueur ON rendezvous_inscrits (joueur);
ALTER TABLE joueurs ADD COLUMN IF NOT EXISTS rdv_vu TIMESTAMPTZ;     -- dernière visite de la page des rendez-vous

-- Première version, où l'on votait entre plusieurs dates : la plus demandée est gardée
DO $$ BEGIN
	IF to_regclass('rendezvous_voix') IS NOT NULL THEN
		UPDATE rendezvous r SET etat = CASE etat WHEN 'vote' THEN 'fixe' ELSE etat END, debut = (SELECT d.debut FROM rendezvous_dates d
			LEFT JOIN rendezvous_voix v ON v.date = d.id WHERE d.rendezvous = r.id GROUP BY d.id ORDER BY COUNT(v.joueur) DESC, d.debut LIMIT 1) WHERE debut IS NULL;
		INSERT INTO rendezvous_inscrits (rendezvous, joueur, le) SELECT r.id, v.joueur, v.le FROM rendezvous r JOIN rendezvous_dates d ON d.rendezvous = r.id AND d.debut = r.debut
			JOIN rendezvous_voix v ON v.date = d.id ON CONFLICT DO NOTHING;
		DROP TABLE rendezvous_voix, rendezvous_dates;
		ALTER TABLE rendezvous DROP COLUMN cloture;
		ALTER TABLE rendezvous ALTER COLUMN debut SET NOT NULL;
	END IF;
END $$;
