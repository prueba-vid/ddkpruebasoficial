// Network_game.js - Sincronización de múltiples jugadores y NPC a 33 Hz con interpolación fluida
window.RemotePlayers = window.RemotePlayers || {};
window.RemoteNPC = window.RemoteNPC || null;

let lastTransformSentTime = 0;
let lastNpcSyncSentTime = 0;
const TRANSFORM_SEND_INTERVAL_MS = 30; // ~33.3 Hz
const NPC_SYNC_SEND_INTERVAL_MS = 35; // ~28.5 Hz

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

function createRemoteNpcVisual(health = 600, maxHealth = 600) {
    if (!window.scene || typeof THREE === "undefined") return null;

    if (window.RemoteNPC && window.RemoteNPC.group) {
        return window.RemoteNPC;
    }

    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x00ff44, roughness: 0.6 });
    const redColor = new THREE.Color(0xff0000);
    const greenColor = new THREE.Color(0x00ff44);

    const addPart = (args, x, y, z) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(...args), mat);
        mesh.position.set(x, y, z);
        group.add(mesh);
    };

    addPart([0.16, 0.5, 0.16], -0.16, 0.25, 0);
    addPart([0.16, 0.5, 0.16], 0.16, 0.25, 0);
    addPart([0.48, 0.6, 0.24], 0, 0.8, 0);
    addPart([0.12, 0.55, 0.12], -0.32, 0.77, 0);
    addPart([0.12, 0.55, 0.12], 0.32, 0.77, 0);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 16), mat);
    head.position.set(0, 1.22, 0);
    group.add(head);

    const barGroup = new THREE.Group();
    const bgGeo = new THREE.PlaneGeometry(0.8, 0.1);
    const hpGeo = new THREE.PlaneGeometry(0.8, 0.1);
    hpGeo.translate(0.4, 0, 0);

    const bgMesh = new THREE.Mesh(
        bgGeo,
        new THREE.MeshBasicMaterial({ color: 0x333333, side: THREE.DoubleSide })
    );
    const hpMesh = new THREE.Mesh(
        hpGeo,
        new THREE.MeshBasicMaterial({ color: 0x00ff00, side: THREE.DoubleSide })
    );
    hpMesh.position.x = -0.4;
    barGroup.add(bgMesh);
    barGroup.add(hpMesh);
    barGroup.position.set(0, 1.6, 0);
    group.add(barGroup);

    group.name = "RemoteDummy";
    group.userData.isDummy = true;
    group.userData.isRemoteDummy = true;
    group.userData.isDown = false;
    group.userData.health = health;
    group.userData.maxHealth = maxHealth;

    window.scene.add(group);

    if (typeof registerAttackableEntity === "function") {
        registerAttackableEntity(group);
    }

    const npcState = {
        group,
        mat,
        redColor,
        greenColor,
        barGroup,
        hpMesh,
        health,
        maxHealth,
        isDead: false,
        isDown: false,
        targetPos: group.position.clone(),
        targetRotY: 0,
        hasInitialTransform: false,
        flashTimeoutId: null
    };

    window.RemoteNPC = npcState;
    updateRemoteNpcHealthVisual(health, maxHealth);
    return npcState;
}

function updateRemoteNpcHealthVisual(health, maxHealth = 600) {
    const npc = window.RemoteNPC;
    if (!npc || !npc.hpMesh) return;
    const safeMax = maxHealth > 0 ? maxHealth : 600;
    const pct = Math.max(0, Math.min(1, health / safeMax));
    npc.hpMesh.scale.x = pct;
    npc.hpMesh.material.color.setHex(pct < 0.35 ? 0xff0000 : 0x00ff00);
}

function destroyRemoteNpcVisual() {
    const npc = window.RemoteNPC;
    if (!npc) return;

    if (npc.flashTimeoutId) {
        clearTimeout(npc.flashTimeoutId);
        npc.flashTimeoutId = null;
    }

    if (npc.group) {
        if (typeof unregisterAttackableEntity === "function") {
            unregisterAttackableEntity(npc.group);
        }
        if (window.scene) {
            window.scene.remove(npc.group);
        }
        npc.group.traverse((child) => {
            if (child.isMesh) {
                if (child.geometry) child.geometry.dispose();
                if (child.material && child.material !== npc.mat) child.material.dispose();
            }
        });
    }

    if (npc.mat) npc.mat.dispose();
    window.RemoteNPC = null;
}

function syncRemoteNpcState(data) {
    const localDummyExists = typeof dummyMesh !== "undefined" && Boolean(dummyMesh);
    if (localDummyExists && data.isAuthority) return;

    const maxHp = data.maxHealth || 600;
    const hp = typeof data.health === "number" ? data.health : maxHp;

    if (data.isDead || hp <= 0) {
        if (window.RemoteNPC && window.RemoteNPC.group) {
            window.RemoteNPC.group.visible = false;
            window.RemoteNPC.isDead = true;
            window.RemoteNPC.health = 0;
            updateRemoteNpcHealthVisual(0, maxHp);
        }
        return;
    }

    const npc = createRemoteNpcVisual(hp, maxHp);
    if (!npc || !npc.group) return;

    npc.isDead = false;
    npc.health = hp;
    npc.maxHealth = maxHp;
    npc.isDown = Boolean(data.isDown);
    npc.group.visible = true;
    npc.group.userData.isDown = npc.isDown;
    npc.group.userData.health = hp;
    npc.group.userData.maxHealth = maxHp;

    if (npc.barGroup) {
        npc.barGroup.visible = !npc.isDown;
    }

    const pos = data.pos || { x: data.x || 0, y: data.y || 0, z: data.z || 0 };
    const rotY = typeof data.rotY === "number" ? data.rotY : 0;

    if (!npc.hasInitialTransform) {
        npc.group.position.set(pos.x, pos.y, pos.z);
        npc.group.rotation.set(0, rotY, 0);
        if (npc.isDown) npc.group.rotateX(-Math.PI / 2);
        npc.targetPos.set(pos.x, pos.y, pos.z);
        npc.targetRotY = rotY;
        npc.hasInitialTransform = true;
    } else {
        npc.targetPos.set(pos.x, pos.y, pos.z);
        npc.targetRotY = rotY;
    }

    updateRemoteNpcHealthVisual(hp, maxHp);
}

window.broadcastNpcState = function(npcPayload = {}) {
    if (!window.Network || !window.Network.isConnected) return;

    const now = performance.now();
    const forceSend = Boolean(npcPayload.force);
    if (!forceSend && now - lastNpcSyncSentTime < NPC_SYNC_SEND_INTERVAL_MS) return;
    lastNpcSyncSentTime = now;

    window.Network.enviarDatos({
        type: "NPC_STATE",
        isAuthority: true,
        x: npcPayload.x ?? 0,
        y: npcPayload.y ?? 0,
        z: npcPayload.z ?? 0,
        rotY: npcPayload.rotY ?? 0,
        health: npcPayload.health ?? 600,
        maxHealth: npcPayload.maxHealth ?? 600,
        isDown: Boolean(npcPayload.isDown),
        isDead: Boolean(npcPayload.isDead)
    });
};

window.broadcastNpcRagdoll = function(ragdollPayload = {}) {
    if (!window.Network || !window.Network.isConnected) return;
    window.Network.enviarDatos({
        type: "NPC_RAGDOLL",
        pos: ragdollPayload.pos || { x: 0, y: 0, z: 0 },
        dir: ragdollPayload.dir || { x: 0, z: 1 },
        isDown: Boolean(ragdollPayload.isDown),
        durationMs: ragdollPayload.durationMs || 1000
    });
};

window.broadcastNpcDeath = function(respawnDelayMs = 2000) {
    if (!window.Network || !window.Network.isConnected) return;
    lastNpcSyncSentTime = performance.now();
    window.Network.enviarDatos({
        type: "NPC_DEATH",
        respawnDelayMs
    });
};

window.broadcastNpcRespawn = function(respawnPayload = {}) {
    if (!window.Network || !window.Network.isConnected) return;
    lastNpcSyncSentTime = performance.now();
    window.Network.enviarDatos({
        type: "NPC_RESPAWN",
        x: respawnPayload.x ?? 0,
        y: respawnPayload.y ?? 0,
        z: respawnPayload.z ?? 0,
        health: respawnPayload.health ?? 600,
        maxHealth: respawnPayload.maxHealth ?? 600
    });
};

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

    if (typeof window.getLocalNpcSnapshot === "function") {
        const snap = window.getLocalNpcSnapshot();
        if (snap) {
            window.Network.enviarDatos({
                type: "NPC_STATE",
                isAuthority: true,
                x: snap.x,
                y: snap.y,
                z: snap.z,
                rotY: snap.rotY,
                health: snap.health,
                maxHealth: snap.maxHealth,
                isDown: snap.isDown,
                isDead: snap.isDead
            }, connectedPeerId);
        }
    }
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
        if (Object.keys(window.RemotePlayers).length === 0) {
            destroyRemoteNpcVisual();
        }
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
    destroyRemoteNpcVisual();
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

            if (typeof window.getLocalNpcSnapshot === "function") {
                const snap = window.getLocalNpcSnapshot();
                if (snap) {
                    window.Network.enviarDatos({
                        type: "NPC_STATE",
                        isAuthority: true,
                        x: snap.x,
                        y: snap.y,
                        z: snap.z,
                        rotY: snap.rotY,
                        health: snap.health,
                        maxHealth: snap.maxHealth,
                        isDown: snap.isDown,
                        isDead: snap.isDead
                    }, remoteId);
                }
            }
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

        case "NPC_STATE": {
            syncRemoteNpcState(data);
            break;
        }

        case "NPC_RAGDOLL": {
            const npc = window.RemoteNPC;
            if (npc && npc.group && !npc.isDead) {
                npc.isDown = Boolean(data.isDown);
                npc.group.userData.isDown = npc.isDown;
                if (data.pos) {
                    npc.group.position.set(data.pos.x, data.pos.y, data.pos.z);
                    npc.targetPos.set(data.pos.x, data.pos.y, data.pos.z);
                }
                const dx = data.dir?.x ?? 0;
                const dz = data.dir?.z ?? 1;
                const angle = Math.atan2(dx, dz);
                npc.targetRotY = angle;
                npc.group.rotation.set(0, angle, 0);
                if (npc.isDown) {
                    npc.group.rotateX(-Math.PI / 2);
                    if (npc.barGroup) npc.barGroup.visible = false;
                } else {
                    if (npc.barGroup) npc.barGroup.visible = true;
                }
            }
            break;
        }

        case "NPC_DEATH": {
            if (window.RemoteNPC && window.RemoteNPC.group) {
                window.RemoteNPC.isDead = true;
                window.RemoteNPC.health = 0;
                window.RemoteNPC.group.visible = false;
                updateRemoteNpcHealthVisual(0, window.RemoteNPC.maxHealth || 600);
            }
            break;
        }

        case "NPC_RESPAWN": {
            const maxHp = data.maxHealth || 600;
            const hp = data.health ?? maxHp;
            const npc = createRemoteNpcVisual(hp, maxHp);
            if (npc && npc.group) {
                npc.isDead = false;
                npc.isDown = false;
                npc.health = hp;
                npc.maxHealth = maxHp;
                npc.group.visible = true;
                npc.group.rotation.set(0, 0, 0);
                npc.group.position.set(data.x ?? 0, data.y ?? 0, data.z ?? 0);
                npc.targetPos.set(data.x ?? 0, data.y ?? 0, data.z ?? 0);
                npc.targetRotY = 0;
                npc.hasInitialTransform = true;
                if (npc.barGroup) npc.barGroup.visible = true;
                updateRemoteNpcHealthVisual(hp, maxHp);
            }
            break;
        }

        case "DAMAGE_NPC": {
            if (typeof window.receiveDamage === "function") {
                window.receiveDamage(data.amount, data.attackerPos, false, data.isFinisher);
            }
            if (window.RemoteNPC && window.RemoteNPC.group && !window.RemoteNPC.isDead) {
                const npc = window.RemoteNPC;
                const maxHp = npc.maxHealth || 600;
                npc.health = Math.max(0, (npc.health ?? maxHp) - (Number(data.amount) || 0));
                npc.group.userData.health = npc.health;
                updateRemoteNpcHealthVisual(npc.health, maxHp);
                if (npc.mat) {
                    npc.mat.color.copy(npc.redColor);
                    if (npc.flashTimeoutId) clearTimeout(npc.flashTimeoutId);
                    npc.flashTimeoutId = setTimeout(() => {
                        npc.flashTimeoutId = null;
                        if (npc.mat && !npc.isDead) {
                            npc.mat.color.copy(npc.greenColor);
                        }
                    }, 150);
                }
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

window.updateRemotePlayersInterpolation = function(delta) {
    const posAlpha = 1 - Math.exp(-24 * delta);
    const rotAlpha = 1 - Math.exp(-26 * delta);

    if (window.RemotePlayers && typeof window.RemotePlayers === "object") {
        Object.values(window.RemotePlayers).forEach((rival) => {
            if (!rival || !rival.userData || !rival.userData.targetPos) return;

            const targetPos = rival.userData.targetPos;

            if (rival.position.distanceToSquared(targetPos) > 64) {
                rival.position.copy(targetPos);
                rival.rotation.y = rival.userData.targetRotY || 0;
            } else {
                rival.position.lerp(targetPos, posAlpha);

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
    }

    const npc = window.RemoteNPC;
    if (npc && npc.group && !npc.isDead && npc.targetPos) {
        if (npc.group.position.distanceToSquared(npc.targetPos) > 64) {
            npc.group.position.copy(npc.targetPos);
        } else {
            npc.group.position.lerp(npc.targetPos, posAlpha);
        }
        if (npc.barGroup && window.camera) {
            npc.barGroup.lookAt(window.camera.position);
        }
    }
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
