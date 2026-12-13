// Network_game.js - Sincronización de múltiples jugadores, animaciones, daño y chat
window.RemotePlayers = window.RemotePlayers || {};
let lastTransformSentTime = 0;
const TRANSFORM_SEND_INTERVAL_MS = 50; // ~20 Hz

function getLocalPlayerId() {
    if (window.Network && window.Network.myPeerId) {
        return window.Network.myPeerId;
    }
    return (typeof playerMesh !== "undefined" && playerMesh && playerMesh.uuid)
        ? playerMesh.uuid
        : "local_player";
}

function getLocalPlayerInfo() {
    return {
        peerId: getLocalPlayerId(),
        skin: localStorage.getItem("selectedSkin") || window.currentCharacter || "Kai",
        name: (document.getElementById("usernameInput")?.value || "").trim() || window.playerUsername || "Jugador",
        health: (typeof playerMesh !== "undefined" && playerMesh?.userData?.health != null)
            ? playerMesh.userData.health
            : (typeof PLAYER_MAX_HEALTH !== "undefined" ? PLAYER_MAX_HEALTH : 600)
    };
}

window.setupNetworkCallbacks = function(connectedPeerId = null) {
    if (!window.Network || !window.Network.isConnected) return;

    window.isGameStarted = true;
    const info = getLocalPlayerInfo();

    window.Network.enviarDatos({
        type: "INIT_PLAYER",
        peerId: info.peerId,
        skin: info.skin,
        name: info.name,
        health: info.health
    }, connectedPeerId);
};

window.onRemotePlayerDisconnected = function(peerId = null) {
    if (peerId && window.RemotePlayers[peerId]) {
        const group = window.RemotePlayers[peerId];
        if (window.scene) {
            window.scene.remove(group);
        }
        if (typeof unregisterAttackableEntity === "function") {
            unregisterAttackableEntity(group);
        }
        delete window.RemotePlayers[peerId];
        return;
    }

    // Fallback si se desconecta todo
    Object.keys(window.RemotePlayers).forEach((id) => {
        const group = window.RemotePlayers[id];
        if (window.scene && group) window.scene.remove(group);
        if (typeof unregisterAttackableEntity === "function" && group) {
            unregisterAttackableEntity(group);
        }
        delete window.RemotePlayers[id];
    });
};

window.handleNetworkData = function(data) {
    if (!data || !data.type) return;

    const remoteId = data.peerId || data.senderId;
    const myId = getLocalPlayerId();
    if (!remoteId || remoteId === myId) return;

    switch (data.type) {
        case "INIT_PLAYER": {
            createRemotePlayer(remoteId, data.skin, data.name, data.health);
            const myInfo = getLocalPlayerInfo();
            window.Network.enviarDatos({
                type: "SYNC_RESPONSE",
                peerId: myInfo.peerId,
                skin: myInfo.skin,
                name: myInfo.name,
                health: myInfo.health
            }, remoteId);
            break;
        }

        case "SYNC_RESPONSE": {
            createRemotePlayer(remoteId, data.skin, data.name, data.health);
            break;
        }

        case "UPDATE_TRANSFORM": {
            updateRemotePlayerTransform(remoteId, data);
            break;
        }

        case "DAMAGE_NPC": {
            if (typeof window.receiveDamage === "function") {
                window.receiveDamage(data.amount, data.attackerPos, false, data.isFinisher);
            }
            break;
        }

        case "DAMAGE_PLAYER": {
            // Solo aplicamos el daño en el cliente que es el objetivo real (targetId)
            if (data.targetId && data.targetId === myId) {
                if (typeof window.receivePlayerDamage === "function") {
                    window.receivePlayerDamage(
                        data.amount,
                        data.attackerPos,
                        true,
                        data.isFinisher,
                        window.scene,
                        (typeof playerMesh !== "undefined" ? playerMesh : null),
                        true // fromNetwork = true para no reenviar en bucle
                    );
                }
            } else if (data.targetId && window.RemotePlayers[data.targetId]) {
                // Visualizar daño en otro jugador remoto si el host retransmitió
                const targetGroup = window.RemotePlayers[data.targetId];
                if (typeof window.applyRemoteVisualHit === "function") {
                    window.applyRemoteVisualHit(targetGroup, data.amount, data.attackerPos, data.isFinisher);
                }
            }
            break;
        }

        case "PLAYER_ATTACK_ANIM": {
            const rival = window.RemotePlayers[remoteId];
            if (rival && typeof window.triggerHitAnimation === "function") {
                window.triggerHitAnimation(rival);
            }
            if (typeof window.registerRemoteAttackForClash === "function" && data.pos) {
                window.registerRemoteAttackForClash(
                    remoteId,
                    data.pos,
                    data.reach || 1.3,
                    data.timestamp || performance.now()
                );
            }
            break;
        }

        case "CHAT_MESSAGE": {
            if (typeof window.receiveNetworkChatMessage === "function") {
                window.receiveNetworkChatMessage(data.sender || "Jugador", data.text || "");
            }
            break;
        }
    }
};

function createRemotePlayer(peerId, skinName, username, initialHealth = null) {
    if (!window.scene || !peerId) return;

    const maxHp = typeof PLAYER_MAX_HEALTH !== "undefined" ? PLAYER_MAX_HEALTH : 600;
    const hpVal = initialHealth != null ? initialHealth : maxHp;

    // Si ya existe el jugador remoto, actualizar solo metadata sin destruir ni parpadear
    if (window.RemotePlayers[peerId]) {
        const existing = window.RemotePlayers[peerId];
        if (username) existing.userData.username = username;
        if (initialHealth != null) {
            existing.userData.health = hpVal;
            if (typeof window.updateSpecificPlayerHealthBar === "function") {
                window.updateSpecificPlayerHealthBar(existing);
            }
        }
        return existing;
    }

    let remoteData;
    const name = (skinName || "Kai").toLowerCase();

    if (name.includes("arisa") && typeof createArisaSkin === "function") remoteData = createArisaSkin();
    else if (name.includes("itsuki") && typeof createItsukiSkin === "function") remoteData = createItsukiSkin();
    else if (name.includes("ryu") && typeof createRyuSkin === "function") remoteData = createRyuSkin();
    else if (typeof createKaiSkin === "function") remoteData = createKaiSkin();
    else remoteData = { playerGroup: new THREE.Group() };

    const remoteGroup = remoteData.playerGroup;
    remoteGroup.position.set(0, 1, 0);
    remoteGroup.name = "RemotePlayer_" + peerId;
    remoteGroup.uuid = peerId;
    remoteGroup.userData.peerId = peerId;
    remoteGroup.userData.username = username || "Rival";
    remoteGroup.userData.isPlayer = true;
    remoteGroup.userData.isLocalPlayer = false;
    remoteGroup.userData.isRemotePlayer = true;
    remoteGroup.userData.isDown = false;
    remoteGroup.userData.maxHealth = maxHp;
    remoteGroup.userData.health = hpVal;
    remoteGroup.userData.lastPos = remoteGroup.position.clone();

    // Barra de vida individual para este jugador remoto
    if (typeof window.attachHealthBarToGroup === "function") {
        window.attachHealthBarToGroup(remoteGroup, hpVal, maxHp);
    }

    if (typeof initPlayerParts === "function") {
        initPlayerParts(remoteGroup);
    }

    window.scene.add(remoteGroup);

    if (typeof registerAttackableEntity === "function") {
        registerAttackableEntity(remoteGroup);
    }

    if (typeof NameTagSystem !== "undefined" && NameTagSystem.attachToPlayer) {
        NameTagSystem.attachToPlayer(remoteGroup, username || "Rival", 2.2);
    }

    window.RemotePlayers[peerId] = remoteGroup;
    return remoteGroup;
}

function updateRemotePlayerTransform(peerId, data) {
    let rival = window.RemotePlayers[peerId];
    if (!rival) {
        rival = createRemotePlayer(peerId, data.skin || "Kai", data.name || "Rival", data.health);
    }
    if (!rival) return;

    const prevPos = rival.userData.lastPos || rival.position.clone();
    const dx = data.x - prevPos.x;
    const dz = data.z - prevPos.z;
    const horizontalSpeed = Math.hypot(dx, dz) / (TRANSFORM_SEND_INTERVAL_MS / 1000);

    rival.position.set(data.x, data.y, data.z);
    rival.rotation.y = data.rotY;

    if (!rival.userData.lastPos) {
        rival.userData.lastPos = new THREE.Vector3();
    }
    rival.userData.lastPos.set(data.x, data.y, data.z);

    if (data.name && rival.userData.username !== data.name) {
        rival.userData.username = data.name;
    }

    if (data.health != null) {
        rival.userData.health = data.health;
        if (typeof window.updateSpecificPlayerHealthBar === "function") {
            window.updateSpecificPlayerHealthBar(rival);
        }
    }

    // Actualizar animaciones del jugador remoto por red
    const dt = TRANSFORM_SEND_INTERVAL_MS / 1000;
    const isMoving = horizontalSpeed > 0.25;
    const isDashing = horizontalSpeed > 14.0;
    const isGrounded = data.y <= 0.15;

    if (typeof window.updateRemotePlayerAnimation === "function") {
        window.updateRemotePlayerAnimation(rival, isMoving, isDashing, false, isGrounded, window.scene, dt);
    }
}

window.broadcastLocalTransform = function(playerGroup) {
    if (!window.Network || !window.Network.isConnected || !playerGroup) return;

    const now = performance.now();
    if (now - lastTransformSentTime < TRANSFORM_SEND_INTERVAL_MS) return;
    lastTransformSentTime = now;

    const info = getLocalPlayerInfo();

    window.Network.enviarDatos({
        type: "UPDATE_TRANSFORM",
        peerId: info.peerId,
        x: playerGroup.position.x,
        y: playerGroup.position.y,
        z: playerGroup.position.z,
        rotY: playerGroup.rotation.y,
        name: info.name,
        skin: info.skin,
        health: info.health
    });
};

window.atacarNPCYNotificar = function(montoDano, posicionAtacante, esFinisher) {
    if (typeof window.receiveDamage === "function") {
        window.receiveDamage(montoDano, posicionAtacante, false, esFinisher);
    }

    if (window.Network && window.Network.isConnected) {
        window.Network.enviarDatos({
            type: "DAMAGE_NPC",
            amount: montoDano,
            attackerPos: posicionAtacante,
            isFinisher: esFinisher || false
        });
    }
};

