// Network_npc.js - Sincronización P2P del NPC (Dummy)
window.NetworkNPC = window.NetworkNPC || {};

const NPC_NET_SEND_INTERVAL_MS = 50; // ~20 Hz para estado continuo
let lastNpcStateSentTime = 0;

function isNpcNetConnected() {
    return Boolean(window.Network && window.Network.isConnected && typeof window.Network.enviarDatos === "function");
}

function getNpcSenderId() {
    if (window.Network && window.Network.myPeerId) return window.Network.myPeerId;
    if (window.playerGroup && window.playerGroup.uuid) return window.playerGroup.uuid;
    return "local_player";
}

window.broadcastNpcState = function(payload = {}) {
    if (!isNpcNetConnected()) return;

    const now = performance.now();
    const force = Boolean(payload.force);
    if (!force && now - lastNpcStateSentTime < NPC_NET_SEND_INTERVAL_MS) return;
    lastNpcStateSentTime = now;

    window.Network.enviarDatos({
        type: "NPC_STATE",
        peerId: getNpcSenderId(),
        x: payload.x ?? 0,
        y: payload.y ?? 0,
        z: payload.z ?? 0,
        rotY: payload.rotY ?? 0,
        health: payload.health ?? 600,
        maxHealth: payload.maxHealth ?? 600,
        isDown: Boolean(payload.isDown),
        isDead: Boolean(payload.isDead)
    });
};

window.broadcastNpcRagdoll = function(payload = {}) {
    if (!isNpcNetConnected()) return;
    window.Network.enviarDatos({
        type: "NPC_RAGDOLL",
        peerId: getNpcSenderId(),
        pos: payload.pos || { x: 0, y: 0, z: 0 },
        dir: payload.dir || { x: 0, z: 1 },
        isDown: Boolean(payload.isDown),
        durationMs: payload.durationMs ?? 1000
    });
};

window.broadcastNpcRespawn = function(payload = {}) {
    if (!isNpcNetConnected()) return;
    window.Network.enviarDatos({
        type: "NPC_RESPAWN",
        peerId: getNpcSenderId(),
        x: payload.x ?? 0,
        y: payload.y ?? 0,
        z: payload.z ?? 0,
        health: payload.health ?? 600,
        maxHealth: payload.maxHealth ?? 600
    });
};

window.broadcastNpcDeath = function(respawnDelayMs = 2000) {
    if (!isNpcNetConnected()) return;
    window.Network.enviarDatos({
        type: "NPC_DEATH",
        peerId: getNpcSenderId(),
        respawnDelayMs
    });
};

window.atacarNPCYNotificar = function(montoDano, posicionAtacante, esFinisher, isPhysicalHit = true) {
    if (typeof window.receiveDamage === "function") {
        window.receiveDamage(montoDano, posicionAtacante, isPhysicalHit, esFinisher);
    }

    if (isNpcNetConnected()) {
        window.Network.enviarDatos({
            type: "DAMAGE_NPC",
            peerId: getNpcSenderId(),
            amount: montoDano,
            attackerPos: posicionAtacante,
            isFinisher: Boolean(esFinisher),
            isPhysicalHit: Boolean(isPhysicalHit)
        });
    }
};

window.handleNetworkNpcData = function(data) {
    if (!data || !data.type) return false;

    const myId = window.Network && window.Network.myPeerId ? window.Network.myPeerId : null;
    if (data.peerId && myId && data.peerId === myId) return true;

    switch (data.type) {
        case "DAMAGE_NPC": {
            if (typeof window.receiveDamage === "function") {
                const pos = data.attackerPos ? new THREE.Vector3(data.attackerPos.x, data.attackerPos.y, data.attackerPos.z) : null;
                window.receiveDamage(data.amount, pos, Boolean(data.isPhysicalHit), data.isFinisher);
            }
            return true;
        }

        case "NPC_STATE": {
            if (typeof window.applyRemoteNpcState === "function") {
                window.applyRemoteNpcState(data);
            }
            return true;
        }

        case "NPC_RAGDOLL": {
            if (typeof window.applyRemoteNpcRagdoll === "function") {
                window.applyRemoteNpcRagdoll(data);
            }
            return true;
        }

        case "NPC_RESPAWN": {
            if (typeof window.applyRemoteNpcRespawn === "function") {
                window.applyRemoteNpcRespawn(data);
            }
            return true;
        }

        case "NPC_DEATH": {
            if (typeof window.applyRemoteNpcDeath === "function") {
                window.applyRemoteNpcDeath(data);
            }
            return true;
        }

        default:
            return false;
    }
};

