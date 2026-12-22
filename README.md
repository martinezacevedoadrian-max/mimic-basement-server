# MIMIC BASEMENT — Multiplayer starter

This package keeps the original browser game and adds a room-code multiplayer server. The server supports rooms for **Co-op**, **Survival**, and **Versus**, room codes, player presence, and network player-position updates.

## Run it locally

1. Install Node.js (18 or newer).
2. Open a terminal in this folder.
3. Run `npm install`.
4. Run `npm start`.
5. Open `http://localhost:3000` in two browser tabs/devices.
6. In one, choose a mode and click **Create room**. In the other, enter the displayed code and click **Join room**.

For a friend on another network, deploy this Node app to a host that supports long-running Node.js processes and WebSockets, then both players visit that deployed address. Static-only hosting such as GitHub Pages cannot run this Socket.IO server by itself.

## Current multiplayer scope

This is an initial multiplayer foundation, not a finished competitive game. It implements room creation/joining, up to 8 players, mode selection, player presence, player position relay, and host-to-guest world snapshots. The original game's enemy AI and collision/combat are still local game logic; the Versus mode currently assigns a mimic role in the room roster but does **not yet** turn that player into a fully playable mimic with synchronized attacks. Fuse collection and all game outcomes are not yet fully authoritative/shared across clients. Those are the next gameplay-networking tasks.

## Room security / hosting notes

Room codes are random six-character codes. The server is a small prototype and has no accounts, moderation, persistence, or anti-cheat. Use HTTPS when deployed publicly.

## Remote player characters

Remote players now appear in the first-person maze as shaded, 3D-style character billboards, with a distinct red-eyed creature for the mimic role. Their positions are depth-clipped against the maze walls and their names appear above them. These are sprite-based 2.5D characters (not animated skeletal 3D meshes); the original game renderer is a 2D raycaster.
