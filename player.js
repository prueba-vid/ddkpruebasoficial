// Player.js - Gestión de vida, daño, stun reiniciable, ragdoll, muerte/respawn y barras de vida individuales

let playerMesh = null;
const PLAYER_MAX_HEALTH = 600;
let playerHealthBarMesh = null;
let playerHpGreenMesh = null;

let playerLastDamageTime = 0;
const PLAYER_REGEN_DELAY = 15000;
const PLAYER_REGEN_RATE = 20;

let isPlayerKnockbacking = false;
let playerKnockbackStartPos = new THREE.Vector3();
let playerKnockbackTargetPos = new THREE.Vector3();
let playerKnockbackStartTime = 0;
let playerKnockbackDuration = 0;
let playerKnockbackOnComplete = null;

const playerVecScratch = new THREE.Vector3();

const basePlayerMaterial = new THREE.MeshStandardMaterial({ color: 0x0088ff, roughness: 0.6 });
const playerRedDamageColor = new THREE.Color(0xff0000);
const playerOriginalColor = new THREE.Color(0x0088ff);
const playerBarBgMaterial = new THREE.MeshBasicMaterial({ color: 0x333333, side: THREE.DoubleSide });
const playerBarHpMaterial = new THREE.MeshBasicMaterial({ color: 0x00ff00, side: THREE.DoubleSide });

let playerDamageTimeoutId = null;

const STUN_DURATION_MS = 1000;
const stunTimersByEntity = new WeakMap();

function getLocalGroup() {
    if (window.playerGroup) return window.playerGroup;
    if (typeof playerGroup !== 'undefined' && playerGroup) return playerGroup;
    return playerMesh;
}

function isPlayerStunned(target = null) {
    const entity = target || getLocalGroup();
    if (!entity || !entity.userData) return false;
    const now = performance.now();
    if (entity.userData.stunUntil && now < entity.userData.stunUntil) {
        entity.userData.isStunned = true;
        return true;
    }
    entity.userData.isStunned = false;
    entity.userData.stunUntil = 0;
    return false;
}
window.isPlayerStunned = isPlayerStunned;

function clearPlayerStun(target = null) {
    const entity = target || getLocalGroup();
    if (!entity) return;
    const prevTimer = stunTimersByEntity.get(entity);
    if (prevTimer) {
        clearTimeout(prevTimer);
        stunTimersByEntity.delete(entity);
    }
    if (entity.userData) {
        entity.userData.isStunned = false;
        entity.userData.stunUntil = 0;
    }
}
window.clearPlayerStun = clearPlayerStun;

function applyPlayerStun(target = null, durationMs = STUN_DURATION_MS) {
    const entity = target || getLocalGroup();
    if (!entity) return;
    if (!entity.userData) entity.userData = {};

    const prevTimer = stunTimersByEntity.get(entity);
    if (prevTimer) {
        clearTimeout(prevTimer);
        stunTimersByEntity.delete(entity);
    }

    const duration = Math.max(0, Number(durationMs) || STUN_DURATION_MS);
    const now = performance.now();
    entity.userData.isStunned = true;
    entity.userData.stunUntil = now + duration;
    entity.userData.isBlocking = false;

    const isLocal = (entity === getLocalGroup() || entity === playerMesh || entity.userData?.isLocalPlayer);
    if (isLocal) {
        window.isDashing = false;
        window.dashTimer = 0;
        if (typeof window.setAction === "function" && typeof window.ACTIONS !== "undefined") {
            window.setAction(window.ACTIONS.BLOQUEAR, false);
            window.setAction(window.ACTIONS.GOLPEAR, false);
            window.setAction(window.ACTIONS.DASH, false);
        }
    }

    const timerId = setTimeout(() => {
        stunTimersByEntity.delete(entity);
        if (!entity || !entity.userData) return;
        if (performance.now() >= (entity.userData.stunUntil || 0)) {
            entity.userData.isStunned = false;
            entity.userData.stunUntil = 0;
        }
    }, duration);

    stunTimersByEntity.set(entity, timerId);
}
window.applyPlayerStun = applyPlayerStun;

function isTargetBlocking(target) {
    if (!target) return false;
    if (isPlayerStunned(target) || target.userData?.isDown || target.userData?.isRagdoll) return false;
    const localGroup = getLocalGroup();
    const isLocal = (target === localGroup || target === playerMesh || target.userData?.isLocalPlayer);
    if (isLocal && typeof window.activeActions !== "undefined" && typeof window.ACTIONS !== "undefined") {
        const active = Boolean(window.activeActions & window.ACTIONS.BLOQUEAR);
        if (target.userData) target.userData.isBlocking = active;
        return active;
    }
    return Boolean(target.userData && target.userData.isBlocking);
}

function createHealthBarGroup(initialHp = PLAYER_MAX_HEALTH, maxHp = PLAYER_MAX_HEALTH) {
    const group = new THREE.Group();

    const bgGeo = new THREE.PlaneGeometry(0.8, 0.1);
    group.add(new THREE.Mesh(bgGeo, playerBarBgMaterial));

    const hpGeo = new THREE.PlaneGeometry(0.8, 0.1);
    hpGeo.translate(0.4, 0, 0);

    const hpMat = playerBarHpMaterial.clone();
    const hpMesh = new THREE.Mesh(hpGeo, hpMat);
    hpMesh.position.x = -0.4;
    hpMesh.name = "playerHealthGreen";

    const pct = Math.max(0, Math.min(1, initialHp / maxHp));
    hpMesh.scale.x = pct;
    hpMesh.material.color.setHex(pct < 0.35 ? 0xff0000 : 0x00ff00);

    group.add(hpMesh);
    group.position.set(0, 1.6, 0);
    group.userData.hpFillMesh = hpMesh;
    return group;
}

window.attachHealthBarToGroup = function(group, initialHp = PLAYER_MAX_HEALTH, maxHp = PLAYER_MAX_HEALTH) {
    if (!group) return;
    if (group.userData.hpBarGroup) {
        group.remove(group.userData.hpBarGroup);
    }
    const bar = createHealthBarGroup(initialHp, maxHp);
    group.add(bar);
    group.userData.hpBarGroup = bar;
    group.userData.hpFillMesh = bar.userData.hpFillMesh;
};

window.updateSpecificPlayerHealthBar = function(targetGroup) {
    if (!targetGroup) return;
    const maxHp = targetGroup.userData?.maxHealth || PLAYER_MAX_HEALTH;
    const currentHp = Math.max(0, targetGroup.userData?.health ?? maxHp);
    const pct = Math.max(0, Math.min(1, currentHp / maxHp));

    if (targetGroup.userData?.hpFillMesh) {
        targetGroup.userData.hpFillMesh.scale.x = pct;
        targetGroup.userData.hpFillMesh.material.color.setHex(pct < 0.35 ? 0xff0000 : 0x00ff00);
    }

    const localGroup = getLocalGroup();
    if (targetGroup === localGroup || targetGroup.userData?.isLocalPlayer) {
        if (playerHpGreenMesh) {
            playerHpGreenMesh.scale.x = pct;
            playerHpGreenMesh.material.color.setHex(pct < 0.35 ? 0xff0000 : 0x00ff00);
        }
        if (typeof window.updatePlayerHUDHealth === "function") {
            window.updatePlayerHUDHealth(currentHp, maxHp);
        }
    }
};

function createPlayerHealthBar() {
    const group = createHealthBarGroup(PLAYER_MAX_HEALTH, PLAYER_MAX_HEALTH);
    playerHpGreenMesh = group.userData.hpFillMesh;
    return group;
}

function updatePlayerHealthBarVisual(target = null) {
    const t = target || getLocalGroup();
    if (!t) return;
    window.updateSpecificPlayerHealthBar(t);
}

function updatePlayerHealthBarRotation(camera) {
    if (!camera) return;
    if (playerHealthBarMesh && playerHealthBarMesh.visible) {
        playerHealthBarMesh.lookAt(camera.position);
    }
    if (window.RemotePlayers && typeof window.RemotePlayers === "object") {
        Object.values(window.RemotePlayers).forEach((rem) => {
            if (rem?.userData?.hpBarGroup && rem.userData.hpBarGroup.visible) {
                rem.userData.hpBarGroup.lookAt(camera.position);
            }
        });
    }
}

function applyPlayerKnockback(directionVector, totalDistance = 0.5, durationMs = 100, onComplete = null) {
    const localGroup = getLocalGroup();
    if (!localGroup) return;

    playerKnockbackStartPos.copy(localGroup.position);
    playerKnockbackTargetPos.copy(localGroup.position).addScaledVector(directionVector, totalDistance);

    if (typeof clampToMapBounds === "function") {
        clampToMapBounds(playerKnockbackTargetPos);
    }

    playerKnockbackStartTime = performance.now();
    playerKnockbackDuration = durationMs;
    playerKnockbackOnComplete = onComplete;
    isPlayerKnockbacking = true;
}

function applyPlayerRagdoll(targetEntity, pushDirection, delayMs = 200) {
    const target = targetEntity || getLocalGroup();
    if (!target || target.userData.isDown || target.userData.isRagdoll) return;

    target.userData.isDown = true;
    target.userData.isRagdoll = true;

    const isLocal = (target === getLocalGroup() || target === playerMesh || target.userData?.isLocalPlayer);
    if (isLocal) {
        window.isDashing = false;
        window.dashTimer = 0;
        window.velocityY = 0;
    }

    setTimeout(() => {
        if (!target) return;

        const angle = Math.atan2(pushDirection.x, pushDirection.z);

        target.rotation.set(0, angle, 0);
        target.rotateX(-Math.PI / 2);
        target.position.y = 0.15;

        const barGroup = target.userData?.hpBarGroup || (target === playerMesh ? playerHealthBarMesh : null);
        if (barGroup) barGroup.visible = false;

        setTimeout(() => {
            if (target && (target.userData.health ?? PLAYER_MAX_HEALTH) > 0) {
                target.rotation.set(0, angle, 0);
                target.position.y = 0;
                target.userData.isDown = false;
                target.userData.isRagdoll = false;

                if (barGroup && target.userData.isRemotePlayer) {
                    barGroup.visible = true;
                }
            }
        }, 1000);
    }, delayMs);
}

function spawnPlayer(scene, isLocalPlayer = true) {
    cleanPlayer(scene);

    playerMesh = new THREE.Group();
    const instanceMaterial = basePlayerMaterial.clone();

    const addPlayerPart = (geoArgs, x, y, z) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(...geoArgs), instanceMaterial);
        mesh.position.set(x, y, z);
        playerMesh.add(mesh);
    };

    addPlayerPart([0.16, 0.5, 0.16], -0.16, 0.25, 0);
    addPlayerPart([0.16, 0.5, 0.16], 0.16, 0.25, 0);
    addPlayerPart([0.48, 0.6, 0.24], 0, 0.8, 0);
    addPlayerPart([0.12, 0.55, 0.12], -0.32, 0.77, 0);
    addPlayerPart([0.12, 0.55, 0.12], 0.32, 0.77, 0);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 16), instanceMaterial);
    head.position.set(0, 1.22, 0);
    playerMesh.add(head);

    playerHealthBarMesh = createPlayerHealthBar();
    playerMesh.add(playerHealthBarMesh);
    playerMesh.userData.hpBarGroup = playerHealthBarMesh;
    playerMesh.userData.hpFillMesh = playerHpGreenMesh;

    if (isLocalPlayer) {
        playerHealthBarMesh.visible = false;
    }

    playerMesh.position.set(0, 0, 0);
    playerMesh.name = isLocalPlayer ? "LocalPlayer" : "RemotePlayer";
    playerMesh.uuid = isLocalPlayer ? "local_player" : ("remote_" + Math.random().toString(36).substr(2, 9));
    playerMesh.userData.isPlayer = true;
    playerMesh.userData.isLocalPlayer = isLocalPlayer;
    playerMesh.userData.isRemotePlayer = !isLocalPlayer;
    playerMesh.userData.isDown = false;
    playerMesh.userData.isRagdoll = false;
    playerMesh.userData.isStunned = false;
    playerMesh.userData.stunUntil = 0;
    playerMesh.userData.isBlocking = false;
    playerMesh.userData.maxHealth = PLAYER_MAX_HEALTH;
    playerMesh.userData.health = PLAYER_MAX_HEALTH;
    playerMesh.userData.material = instanceMaterial;

    if (scene) scene.add(playerMesh);
    playerLastDamageTime = performance.now();

    updatePlayerHealthBarVisual(playerMesh);
}

function cleanPlayer(scene) {
    if (playerMesh) {
        clearPlayerStun(playerMesh);
        if (playerDamageTimeoutId) clearTimeout(playerDamageTimeoutId);
        if (scene) scene.remove(playerMesh);

        playerMesh.traverse((child) => {
            if (child.isMesh) {
                child.geometry.dispose();
                if (child.material) child.material.dispose();
            }
        });

        if (playerHpGreenMesh) {
            playerHpGreenMesh.material.dispose();
            playerHpGreenMesh = null;
        }

        playerMesh = null;
        playerHealthBarMesh = null;
        isPlayerKnockbacking = false;
    }
}

function flashEntityRed(target) {
    if (!target) return;

    if (!target.userData._hasUniqueMaterials) {
        target.traverse((child) => {
            if (child.isMesh && child.material && child.name !== "playerHealthGreen") {
                child.material = child.material.clone();
                if (child.material.color) {
                    child.userData._origColorHex = child.material.color.getHex();
                }
            }
        });
        target.userData._hasUniqueMaterials = true;
    }

    target.traverse((child) => {
        if (child.isMesh && child.material && child.material.color && child.name !== "playerHealthGreen") {
            const origHex = child.userData._origColorHex ?? child.material.color.getHex();
            child.material.color.setHex(0xff0000);

            if (child.userData._flashTimeout) {
                clearTimeout(child.userData._flashTimeout);
            }
            child.userData._flashTimeout = setTimeout(() => {
                if (child && child.material && child.material.color) {
                    child.material.color.setHex(origHex);
                }
            }, 150);
        }
    });
}

window.applyRemoteVisualHit = function(remoteGroup, amount, attackerPosition, isFinisher = false, isPhysicalHit = true) {
    if (!remoteGroup) return;
    if (isPhysicalHit && isTargetBlocking(remoteGroup)) {
        return;
    }

    const maxHp = remoteGroup.userData.maxHealth || PLAYER_MAX_HEALTH;
    remoteGroup.userData.health = Math.max(0, (remoteGroup.userData.health ?? maxHp) - amount);
    window.updateSpecificPlayerHealthBar(remoteGroup);
    flashEntityRed(remoteGroup);

    if (isPhysicalHit) {
        applyPlayerStun(remoteGroup, STUN_DURATION_MS);
    }

    if (isFinisher && attackerPosition) {
        playerVecScratch.subVectors(remoteGroup.position, attackerPosition);
        playerVecScratch.y = 0;
        if (playerVecScratch.lengthSq() > 0.0001) {
            playerVecScratch.normalize();
            applyPlayerRagdoll(remoteGroup, playerVecScratch, 150);
        }
    }

    if (remoteGroup.userData.health <= 0) {
        clearPlayerStun(remoteGroup);
        remoteGroup.visible = false;
        setTimeout(() => {
            if (remoteGroup) {
                remoteGroup.userData.health = maxHp;
                remoteGroup.userData.isDown = false;
                remoteGroup.userData.isRagdoll = false;
                remoteGroup.userData.isBlocking = false;
                remoteGroup.rotation.set(0, 0, 0);
                remoteGroup.position.set(0, 1, 0);
                remoteGroup.visible = true;
                window.updateSpecificPlayerHealthBar(remoteGroup);
            }
        }, 2000);
    }
};

function receivePlayerDamage(amount, attackerPosition, isPhysicalHit = true, isFinisher = false, scene = null, targetEntity = null, fromNetwork = false) {
    const localGroup = getLocalGroup();
    const target = targetEntity || localGroup;
    if (!target) return;

    if (!fromNetwork && attackerPosition && target.position.distanceToSquared(attackerPosition) < 0.001) {
        return;
    }

    if (target.userData && target.userData.isDummy) {
        if (typeof receiveDamage === "function") {
            receiveDamage(amount, attackerPosition, isPhysicalHit, isFinisher, scene);
        }
        return;
    }

    if (target.userData.isDown && isPhysicalHit) {
        return;
    }

    if (isPhysicalHit && isTargetBlocking(target)) {
        return;
    }

    const maxHp = target.userData.maxHealth || PLAYER_MAX_HEALTH;
    target.userData.health = Math.max(0, (target.userData.health ?? maxHp) - amount);

    const isLocal = (target === localGroup || target === playerMesh || target.userData?.isLocalPlayer);

    if (isLocal) {
        playerLastDamageTime = performance.now();
    }

    if (isPhysicalHit) {
        applyPlayerStun(target, STUN_DURATION_MS);
    }

    if (isPhysicalHit && attackerPosition && isLocal) {
        playerVecScratch.subVectors(target.position, attackerPosition);
        playerVecScratch.y = 0;
        if (playerVecScratch.lengthSq() > 0.0001) {
            playerVecScratch.normalize();
            if (isFinisher) {
                applyPlayerKnockback(playerVecScratch, 2.0, 200);
                applyPlayerRagdoll(target, playerVecScratch, 200);
            } else {
                applyPlayerKnockback(playerVecScratch, 0.45, 110);
            }
        }
    }

    updatePlayerHealthBarVisual(target);
    flashEntityRed(target);

    if (!fromNetwork && target.userData.isRemotePlayer && window.Network && window.Network.isConnected) {
        const targetPeerId = target.userData.peerId || target.uuid;
        window.Network.enviarDatos({
            type: "DAMAGE_PLAYER",
            targetId: targetPeerId,
            amount: amount,
            attackerPos: attackerPosition ? { x: attackerPosition.x, y: attackerPosition.y, z: attackerPosition.z } : null,
            isFinisher: isFinisher,
            stunDurationMs: STUN_DURATION_MS
        });
    }

    if (target.userData.health <= 0) {
        clearPlayerStun(target);
        const activeScene = scene || window.scene;
        if (isLocal) {
            target.visible = false;
            setTimeout(() => {
                if (target) {
                    target.userData.health = maxHp;
                    target.userData.isDown = false;
                    target.userData.isRagdoll = false;
                    target.userData.isBlocking = false;
                    target.rotation.set(0, 0, 0);
                    target.position.set(0, 1, 0);
                    target.visible = true;
                    updatePlayerHealthBarVisual(target);
                    if (window.Network && window.Network.isConnected && typeof window.setupNetworkCallbacks === "function") {
                        window.setupNetworkCallbacks();
                    }
                }
            }, 2000);
        } else {
            window.applyRemoteVisualHit(target, 0, attackerPosition, isFinisher, false);
        }
    }
}
window.receivePlayerDamage = receivePlayerDamage;

function updatePlayerRegen(deltaTime) {
    const localGroup = getLocalGroup();
    if (isPlayerKnockbacking && localGroup) {
        const elapsed = performance.now() - playerKnockbackStartTime;
        const progress = Math.min(elapsed / playerKnockbackDuration, 1);

        localGroup.position.lerpVectors(playerKnockbackStartPos, playerKnockbackTargetPos, progress);

        if (typeof clampToMapBounds === "function") {
            clampToMapBounds(localGroup.position);
        }

        if (progress >= 1) {
            isPlayerKnockbacking = false;
            if (typeof playerKnockbackOnComplete === "function") {
                playerKnockbackOnComplete();
            }
        }
    }

    if (!localGroup) return;
    const maxHp = localGroup.userData?.maxHealth || PLAYER_MAX_HEALTH;
    const currentHp = localGroup.userData?.health ?? maxHp;
    if (currentHp <= 0 || currentHp >= maxHp) return;

    const currentTime = performance.now();
    if (currentTime - playerLastDamageTime >= PLAYER_REGEN_DELAY) {
        localGroup.userData.health = Math.min(maxHp, currentHp + PLAYER_REGEN_RATE * deltaTime);
        updatePlayerHealthBarVisual(localGroup);
    }
}

