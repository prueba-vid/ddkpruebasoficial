// Network_game.js - Sincronización de múltiples jugadores a 33 Hz con interpolación fluida
window.RemotePlayers = window.RemotePlayers || {};
let lastTransformSentTime = 0;
const TRANSFORM_SEND_INTERVAL_MS = 30; // ~33.3 Hz

function getLocalPlayerGroup() {
    if (window.playerGroup) return window.playerGroup;
    if (typeof playerGroup !== "undefined" && playerGroup) return playerGroup;
    return null;
}

function getLocalBlockingState(localGroup) {
    const bitActive = (typeof window.activeActions !== "undefined" && typeof window.ACTIONS !== "undefined")
        ? Boolean(window.activeActions & window.ACTIONS.BLOQUEAR)
        : false;
    if (localGroup && localGroup.userData) {
        localGroup.userData.isBlocking = bitActive;
    }
    return bitActive;
}

function getLocalPlayerId() {
    if (window.Network && window.Network.myPeerId) {
        return window.Network.myPeerId;
    }
    const lg = getLocalPlayerGroup();
    return (lg && lg.uuid) ? lg.uuid : "local_player";
}

function getLocalPlayerInfo() {
    const lg = getLocalPlayerGroup();
    return {
        peerId: getLocalPlayerId(),
        skin: localStorage.getItem("selectedSkin") || window.currentCharacter || "Kai",
        name: (document.getElementById("usernameInput")?.value || "").trim() || window.playerUsername || "Jugador",
        health: (lg && typeof lg.userData?.health === "number")
            ? lg.userData.health
            : (typeof PLAYER_MAX_HEALTH !== "undefined" ? PLAYER_MAX_HEALTH : 600),
        isBlocking: getLocalBlockingState(lg)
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
        health: info.health,
        isBlocking: info.isBlocking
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
            const rem = createRemotePlayer(remoteId, data.skin, data.name, data.health);
            if (rem && typeof data.isBlocking === "boolean") {
                rem.userData.isBlocking = data.isBlocking;
            }
            const myInfo = getLocalPlayerInfo();
            window.Network.enviarDatos({
                type: "SYNC_RESPONSE",
                peerId: myInfo.peerId,
                skin: myInfo.skin,
                name: myInfo.name,
                health: myInfo.health,
                isBlocking: myInfo.isBlocking
            }, remoteId);
            break;
        }

        case "SYNC_RESPONSE": {
            const rem = createRemotePlayer(remoteId, data.skin, data.name, data.health);
            if (rem && typeof data.isBlocking === "boolean") {
                rem.userData.isBlocking = data.isBlocking;
            }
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
            const localGroup = getLocalPlayerGroup();
            if (data.targetId && data.targetId === myId) {
                if (typeof window.receivePlayerDamage === "function") {
                    window.receivePlayerDamage(
                        data.amount,
                        data.attackerPos,
                        true,
                        data.isFinisher,
                        window.scene,
                        localGroup,
                        true
                    );
                }
            } else if (data.targetId && window.RemotePlayers[data.targetId]) {
                const targetGroup = window.RemotePlayers[data.targetId];
                if (typeof window.applyRemoteVisualHit === "function") {
                    window.applyRemoteVisualHit(targetGroup, data.amount, data.attackerPos, data.isFinisher);
                }
            }
            break;
        }

        case "PLAYER_ATTACK_ANIM": {
            const rival = window.RemotePlayers[remoteId];
            if (rival && !rival.userData?.isBlocking && typeof window.triggerHitAnimation === "function") {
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
    remoteGroup.userData.isBlocking = false;
    remoteGroup.userData.maxHealth = maxHp;
    remoteGroup.userData.health = hpVal;

    // Estados objetivo y de movimiento para interpolación en animate()
    remoteGroup.userData.targetPos = remoteGroup.position.clone();
    remoteGroup.userData.targetRotY = 0;
    remoteGroup.userData.hasInitialTransform = false;
    remoteGroup.userData.netState = {
        isMoving: false,
        isDashing: false,
        isGrounded: true
    };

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

    if (!rival.userData.targetPos) {
        rival.userData.targetPos = new THREE.Vector3(data.x, data.y, data.z);
    }

    // Si es el primer paquete recibido, posicionarlo directamente sin arrastrarlo desde el origen
    if (!rival.userData.hasInitialTransform) {
        rival.position.set(data.x, data.y, data.z);
        rival.rotation.y = data.rotY;
        rival.userData.targetPos.set(data.x, data.y, data.z);
        rival.userData.targetRotY = data.rotY;
        rival.userData.hasInitialTransform = true;
    }

    const prevTarget = rival.userData.targetPos;
    const dx = data.x - prevTarget.x;
    const dz = data.z - prevTarget.z;
    const dt = TRANSFORM_SEND_INTERVAL_MS / 1000;
    const horizontalSpeed = Math.hypot(dx, dz) / dt;

    // Guardar destino para interpolar suavemente en el bucle animate
    rival.userData.targetPos.set(data.x, data.y, data.z);
    rival.userData.targetRotY = data.rotY;

    if (typeof data.isBlocking === "boolean") {
        rival.userData.isBlocking = data.isBlocking;
    }

    if (data.name && rival.userData.username !== data.name) {
        rival.userData.username = data.name;
    }

    if (data.health != null) {
        rival.userData.health = data.health;
        if (typeof window.updateSpecificPlayerHealthBar === "function") {
            window.updateSpecificPlayerHealthBar(rival);
        }
    }

    rival.userData.netState = {
        isMoving: horizontalSpeed > 0.25,
        isDashing: horizontalSpeed > 14.0,
        isGrounded: data.y <= 0.15
    };
}

// Llamada en cada frame desde animate() en game.js
window.updateRemotePlayersInterpolation = function(delta) {
    if (!window.RemotePlayers || typeof window.RemotePlayers !== "object") return;

    // Factor exponencial independiente de los FPS (~33 Hz -> suavizado rápido sin lag perceptible)
    const posAlpha = 1 - Math.exp(-24 * delta);
    const rotAlpha = 1 - Math.exp(-26 * delta);

    Object.values(window.RemotePlayers).forEach((rival) => {
        if (!rival || !rival.userData || !rival.userData.targetPos) return;

        const targetPos = rival.userData.targetPos;

        // Si hubo un teletransporte real muy lejano (ej. respawn), saltar directo
        if (rival.position.distanceToSquared(targetPos) > 64) {
            rival.position.copy(targetPos);
            rival.rotation.y = rival.userData.targetRotY || 0;
        } else {
            rival.position.lerp(targetPos, posAlpha);

            // Interpolación angular por el camino más corto (-PI a PI)
            const targetRot = rival.userData.targetRotY || 0;
            let diff = targetRot - rival.rotation.y;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            rival.rotation.y += diff * rotAlpha;
        }

        const state = rival.userData.netState || { isMoving: false, isDashing: false, isGrounded: true };
        const distRemaining = Math.hypot(
            targetPos.x - rival.position.x,
            targetPos.z - rival.position.z
        );
        const visuallyMoving = state.isMoving || distRemaining > 0.04;
        const isBlocking = Boolean(rival.userData.isBlocking);

        if (typeof window.updateRemotePlayerAnimation === "function") {
            window.updateRemotePlayerAnimation(
                rival,
                visuallyMoving,
                state.isDashing,
                isBlocking,
                state.isGrounded,
                window.scene,
                delta
            );
        }
    });
};

window.broadcastLocalTransform = function(group) {
    const activeGroup = group || getLocalPlayerGroup();
    if (!window.Network || !window.Network.isConnected || !activeGroup) return;

    const now = performance.now();
    if (now - lastTransformSentTime < TRANSFORM_SEND_INTERVAL_MS) return;
    lastTransformSentTime = now;

    const info = getLocalPlayerInfo();

    window.Network.enviarDatos({
        type: "UPDATE_TRANSFORM",
        peerId: info.peerId,
        x: activeGroup.position.x,
        y: activeGroup.position.y,
        z: activeGroup.position.z,
        rotY: activeGroup.rotation.y,
        name: info.name,
        skin: info.skin,
        health: info.health,
        isBlocking: info.isBlocking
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

