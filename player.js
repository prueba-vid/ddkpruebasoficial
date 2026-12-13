// Player.js - Gestión de vida, daño, muerte/respawn y barras de vida individuales (local y remotos)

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

    if (targetGroup === playerMesh && playerHpGreenMesh) {
        playerHpGreenMesh.scale.x = pct;
        playerHpGreenMesh.material.color.setHex(pct < 0.35 ? 0xff0000 : 0x00ff00);
    }

    if (targetGroup.userData?.isLocalPlayer && typeof window.updatePlayerHUDHealth === "function") {
        window.updatePlayerHUDHealth(currentHp, maxHp);
    }
};

function createPlayerHealthBar() {
    const group = createHealthBarGroup(PLAYER_MAX_HEALTH, PLAYER_MAX_HEALTH);
    playerHpGreenMesh = group.userData.hpFillMesh;
    return group;
}

function updatePlayerHealthBarVisual(target = playerMesh) {
    if (!target) return;
    window.updateSpecificPlayerHealthBar(target);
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
    if (!playerMesh) return;

    playerKnockbackStartPos.copy(playerMesh.position);
    playerKnockbackTargetPos.copy(playerMesh.position).addScaledVector(directionVector, totalDistance);

    if (typeof clampToMapBounds === "function") {
        clampToMapBounds(playerKnockbackTargetPos);
    }

    playerKnockbackStartTime = performance.now();
    playerKnockbackDuration = durationMs;
    playerKnockbackOnComplete = onComplete;
    isPlayerKnockbacking = true;
}

function applyPlayerRagdoll(targetEntity, pushDirection, delayMs = 200) {
    const target = targetEntity || playerMesh;
    if (!target || target.userData.isDown) return;

    target.userData.isDown = true;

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
    playerMesh.userData.maxHealth = PLAYER_MAX_HEALTH;
    playerMesh.userData.health = PLAYER_MAX_HEALTH;
    playerMesh.userData.material = instanceMaterial;

    scene.add(playerMesh);
    playerLastDamageTime = performance.now();

    updatePlayerHealthBarVisual(playerMesh);
}

function cleanPlayer(scene) {
    if (playerMesh) {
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
    const mat = target.userData?.material;
    if (mat && mat.color) {
        mat.color.copy(playerRedDamageColor);
        setTimeout(() => {
            if (target && (target.userData?.health ?? 1) > 0 && mat.color) {
                mat.color.copy(playerOriginalColor);
            }
        }, 150);
        return;
    }

    target.traverse((child) => {
        if (child.isMesh && child.material && child.material.color && child.name !== "playerHealthGreen") {
            const orig = child.userData._origColor || child.material.color.getHex();
            child.userData._origColor = orig;
            child.material.color.setHex(0xff0000);
            setTimeout(() => {
                if (child && child.material && child.material.color) {
                    child.material.color.setHex(orig);
                }
            }, 150);
        }
    });
}

window.applyRemoteVisualHit = function(remoteGroup, amount, attackerPosition, isFinisher = false) {
    if (!remoteGroup) return;
    const maxHp = remoteGroup.userData.maxHealth || PLAYER_MAX_HEALTH;
    remoteGroup.userData.health = Math.max(0, (remoteGroup.userData.health ?? maxHp) - amount);
    window.updateSpecificPlayerHealthBar(remoteGroup);
    flashEntityRed(remoteGroup);

    if (isFinisher && attackerPosition) {
        playerVecScratch.subVectors(remoteGroup.position, attackerPosition);
        playerVecScratch.y = 0;
        if (playerVecScratch.lengthSq() > 0.0001) {
            playerVecScratch.normalize();
            applyPlayerRagdoll(remoteGroup, playerVecScratch, 150);
        }
    }

    if (remoteGroup.userData.health <= 0) {
        remoteGroup.visible = false;
        setTimeout(() => {
            if (remoteGroup) {
                remoteGroup.userData.health = maxHp;
                remoteGroup.userData.isDown = false;
                remoteGroup.rotation.set(0, 0, 0);
                remoteGroup.position.set(0, 1, 0);
                remoteGroup.visible = true;
                window.updateSpecificPlayerHealthBar(remoteGroup);
            }
        }, 2000);
    }
};

function receivePlayerDamage(amount, attackerPosition, isPhysicalHit = true, isFinisher = false, scene = null, targetEntity = null, fromNetwork = false) {
    const target = targetEntity || playerMesh;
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

    const maxHp = target.userData.maxHealth || PLAYER_MAX_HEALTH;
    target.userData.health = Math.max(0, (target.userData.health ?? maxHp) - amount);

    if (target === playerMesh || target.userData.isLocalPlayer) {
        playerLastDamageTime = performance.now();
    }

    if (isPhysicalHit && attackerPosition && (target === playerMesh || target.userData.isLocalPlayer)) {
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
            isFinisher: isFinisher
        });
    }

    if (target.userData.health <= 0) {
        const activeScene = scene || window.scene;
        if (target === playerMesh || target.userData.isLocalPlayer) {
            cleanPlayer(activeScene);
            setTimeout(() => {
                if (activeScene) {
                    spawnPlayer(activeScene, true);
                    if (window.Network && window.Network.isConnected && typeof window.setupNetworkCallbacks === "function") {
                        window.setupNetworkCallbacks();
                    }
                }
            }, 2000);
        } else {
            window.applyRemoteVisualHit(target, 0, attackerPosition, isFinisher);
        }
    }
}
window.receivePlayerDamage = receivePlayerDamage;

function updatePlayerRegen(deltaTime) {
    if (isPlayerKnockbacking && playerMesh) {
        const elapsed = performance.now() - playerKnockbackStartTime;
        const progress = Math.min(elapsed / playerKnockbackDuration, 1);

        playerMesh.position.lerpVectors(playerKnockbackStartPos, playerKnockbackTargetPos, progress);

        if (typeof clampToMapBounds === "function") {
            clampToMapBounds(playerMesh.position);
        }

        if (progress >= 1) {
            isPlayerKnockbacking = false;
            if (typeof playerKnockbackOnComplete === "function") {
                playerKnockbackOnComplete();
            }
        }
    }

    if (!playerMesh || playerMesh.userData.health <= 0 || playerMesh.userData.health >= PLAYER_MAX_HEALTH) return;

    const currentTime = performance.now();
    if (currentTime - playerLastDamageTime >= PLAYER_REGEN_DELAY) {
        playerMesh.userData.health = Math.min(PLAYER_MAX_HEALTH, playerMesh.userData.health + PLAYER_REGEN_RATE * deltaTime);
        updatePlayerHealthBarVisual(playerMesh);
    }
}

