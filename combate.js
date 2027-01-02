// combate.js - Lógica de combate, daño sincronizado a jugadores, choques precisos y carga de ultimate local

const attackableEntities = new Set();

function registerAttackableEntity(entity) {
    if (entity) attackableEntities.add(entity);
}

function unregisterAttackableEntity(entity) {
    if (entity) attackableEntities.delete(entity);
}

const _playerPos = new THREE.Vector3();
const _enemyPos = new THREE.Vector3();
const _playerForward = new THREE.Vector3();
const _toEnemy = new THREE.Vector3();
const _dirToEnemy = new THREE.Vector3();
const _scaleVec = new THREE.Vector3();

const activeAttacks = new Map();
const CLASH_WINDOW_MS = 75;

function isEntityStunned(entity) {
    if (!entity) return false;
    if (typeof window.isPlayerStunned === "function" && (entity.userData?.isLocalPlayer || entity === window.playerGroup)) {
        if (window.isPlayerStunned(entity)) return true;
    }
    const stunUntil = entity.userData?.stunUntil || 0;
    if (stunUntil > 0 && performance.now() < stunUntil) {
        return true;
    }
    if (entity.userData) {
        entity.userData.isStunned = false;
        entity.userData.stunUntil = 0;
    }
    return false;
}
window.isEntityStunned = isEntityStunned;

function isEntityRagdolled(entity) {
    if (!entity) return false;
    return Boolean(entity.userData && (entity.userData.isDown || entity.userData.isRagdoll));
}
window.isEntityRagdolled = isEntityRagdolled;

function isEntityBlocking(entity) {
    if (!entity) return false;
    if (isEntityStunned(entity) || isEntityRagdolled(entity)) return false;
    if (entity.userData && entity.userData.isLocalPlayer) {
        if (typeof activeActions !== "undefined" && typeof ACTIONS !== "undefined" && (activeActions & ACTIONS.BLOQUEAR)) {
            return true;
        }
    }
    return Boolean(entity.userData && entity.userData.isBlocking);
}

function getActorId(group) {
    if (group && group.userData && group.userData.isLocalPlayer && window.Network && window.Network.myPeerId) {
        return window.Network.myPeerId;
    }
    return (group && (group.userData?.peerId || group.uuid)) || "local_player";
}

function registerRemoteAttackForClash(remoteId, posObj, reachRadius = 1.3, timestamp = null) {
    if (!remoteId || !posObj) return;
    const now = performance.now();
    activeAttacks.set(remoteId, {
        position: new THREE.Vector3(posObj.x, posObj.y, posObj.z),
        time: typeof timestamp === "number" ? Math.min(now, timestamp) : now,
        radius: reachRadius,
        parried: false
    });
}
window.registerRemoteAttackForClash = registerRemoteAttackForClash;

function registerAndCheckClash(attackerGroup, reachRadius = 1.3) {
    if (!attackerGroup) return false;

    const now = performance.now();
    const attackerId = getActorId(attackerGroup);
    attackerGroup.getWorldPosition(_playerPos);

    for (const [id, attack] of activeAttacks.entries()) {
        if (now - attack.time > CLASH_WINDOW_MS * 3) {
            activeAttacks.delete(id);
        }
    }

    let isClashed = false;

    for (const [id, attack] of activeAttacks.entries()) {
        if (id !== attackerId && !attack.parried) {
            const timeDiff = Math.abs(now - attack.time);
            if (timeDiff <= CLASH_WINDOW_MS) {
                const distSq = _playerPos.distanceToSquared(attack.position);
                const maxClashDist = reachRadius + attack.radius;

                if (distSq <= maxClashDist * maxClashDist) {
                    isClashed = true;
                    attack.parried = true;
                    spawnClashEffect(_playerPos, attack.position);
                    break;
                }
            }
        }
    }

    activeAttacks.set(attackerId, {
        position: _playerPos.clone(),
        time: now,
        radius: reachRadius,
        parried: isClashed
    });

    return isClashed;
}

function spawnClashEffect(posA, posB) {
    const midPoint = new THREE.Vector3().addVectors(posA, posB).multiplyScalar(0.5);
    midPoint.y += 0.8;

    const activeScene = window.scene || (typeof playerGroup !== "undefined" ? playerGroup?.parent : null);
    if (!activeScene) return;

    const flashGeo = new THREE.SphereGeometry(0.35, 16, 16);
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffff00, transparent: true, opacity: 1.0 });
    const flashMesh = new THREE.Mesh(flashGeo, flashMat);
    flashMesh.position.copy(midPoint);
    activeScene.add(flashMesh);

    let scale = 1.0;
    const fadeInterval = setInterval(() => {
        scale += 0.15;
        flashMesh.scale.set(scale, scale, scale);
        flashMat.opacity -= 0.15;

        if (flashMat.opacity <= 0) {
            clearInterval(fadeInterval);
            activeScene.remove(flashMesh);
            flashGeo.dispose();
            flashMat.dispose();
        }
    }, 16);
}

const characterSkillHandlers = {
    Arisa: {
        skills: {
            1: (p, s, act) => typeof useArisaAct1 === "function" && useArisaAct1(p, s, act, "Arisa"),
            2: (p, s, act) => typeof useArisaAct2 === "function" && useArisaAct2(p, s, act, "Arisa"),
            3: (p, s, act) => typeof useArisaAct3 === "function" && useArisaAct3(p, s, act, "Arisa"),
            4: (p, s, act, isPressing) => {
                if (isPressing) {
                    if (typeof holdArisaAct4 === "function") holdArisaAct4(p, s, act, "Arisa");
                } else {
                    if (typeof releaseArisaAct4 === "function") releaseArisaAct4(p, s, act, "Arisa");
                }
            }
        },
        special: (p, s, act) => typeof useArisaSpecial === "function" && useArisaSpecial(p, act, "Arisa")
    },
    Ryu: {
        skills: {
            1: (p, s, act) => typeof useRyuAct1 === "function" && useRyuAct1(p, s, act, "Ryu"),
            2: (p, s, act) => typeof useRyuAct2 === "function" && useRyuAct2(p, s, act, "Ryu"),
            3: (p, s, act) => typeof useRyuAct3 === "function" && useRyuAct3(p, s, act, "Ryu"),
            4: (p, s, act) => typeof useRyuAct4 === "function" && useRyuAct4(p, s, act, "Ryu")
        },
        special: (p, s, act) => typeof useRyuSpecial === "function" && useRyuSpecial(p, act, "Ryu")
    },
    Kai: {
        skills: {
            1: (p, s, act) => typeof useKaiAct1 === "function" && useKaiAct1(p, s, act, "Kai"),
            2: (p, s, act) => typeof useKaiAct2 === "function" && useKaiAct2(p, s, act, "Kai"),
            3: (p, s, act) => typeof useKaiAct3 === "function" && useKaiAct3(p, s, act, "Kai"),
            4: (p, s, act) => typeof useKaiAct4 === "function" && useKaiAct4(p, s, act, "Kai")
        },
        special: (p, s, act) => typeof useKaiSpecial === "function" && useKaiSpecial(p, act, "Kai")
    }
};

function getActiveCharacterName() {
    if (typeof window.currentCharacter !== "undefined" && window.currentCharacter) {
        if (window.currentCharacter === "Elegancia") {
            window.currentCharacter = "Kai";
        }
        return window.currentCharacter;
    }

    const savedSkin = (localStorage.getItem("selectedSkin") || "").toLowerCase();
    if (savedSkin.includes("arisa")) return "Arisa";
    if (savedSkin.includes("ryu")) return "Ryu";

    return "Kai";
}

function checkHitArea(playerGroup, scene, map, grid, maxRadius = 1.1, maxAngleDegrees = 95, isFinisher = false) {
    if (!playerGroup) return false;
    if (isEntityStunned(playerGroup) || isEntityRagdolled(playerGroup)) return false;
    if (isEntityBlocking(playerGroup)) return false;

    const isClashed = registerAndCheckClash(playerGroup, maxRadius);
    if (isClashed) {
        return false;
    }

    playerGroup.getWorldPosition(_playerPos);
    playerGroup.getWorldDirection(_playerForward);
    _playerForward.y = 0;
    if (_playerForward.lengthSq() > 0.0001) {
        _playerForward.normalize();
    } else {
        _playerForward.set(Math.sin(playerGroup.rotation.y), 0, Math.cos(playerGroup.rotation.y)).normalize();
    }

    const maxHalfAngleRad = ((maxAngleDegrees / 2) * Math.PI) / 180;
    let hitConfirmed = false;

    let targets = [];
    if (attackableEntities.size > 0) {
        targets = Array.from(attackableEntities);
    } else {
        const activeScene = scene || window.scene || playerGroup.parent;
        if (activeScene) {
            activeScene.traverse(obj => {
                if (obj.userData?.isDummy || obj.name === "Dummy" || obj.isDummy || obj.userData?.isRemotePlayer) {
                    targets.push(obj);
                }
            });
        }
    }

    if (window.dummyMesh && !targets.includes(window.dummyMesh)) {
        targets.push(window.dummyMesh);
    }

    if (window.RemotePlayers && typeof window.RemotePlayers === "object") {
        Object.values(window.RemotePlayers).forEach((remGroup) => {
            if (remGroup && !targets.includes(remGroup)) {
                targets.push(remGroup);
            }
        });
    }

    const damageAmount = (typeof consumeHitDamage === "function") ? consumeHitDamage() : 25;

    for (let i = 0; i < targets.length; i++) {
        const obj = targets[i];
        if (!obj || obj === playerGroup || obj.userData?.isLocalPlayer || !obj.visible) continue;

        obj.getWorldPosition(_enemyPos);
        _toEnemy.subVectors(_enemyPos, _playerPos);
        _toEnemy.y = 0;

        const rawDistance = _toEnemy.length();

        let objectRadius = 0.45;
        if (obj.geometry) {
            if (!obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere();
            obj.getWorldScale(_scaleVec);
            const maxScale = Math.max(_scaleVec.x, _scaleVec.y, _scaleVec.z);
            objectRadius = (obj.geometry.boundingSphere?.radius || 0.45) * maxScale;
        }

        const surfaceDistance = Math.max(0, rawDistance - objectRadius);

        if (rawDistance > 0.05 && surfaceDistance <= maxRadius) {
            _dirToEnemy.copy(_toEnemy).normalize();
            const angleBetween = _playerForward.angleTo(_dirToEnemy);

            if (angleBetween <= maxHalfAngleRad) {
                if (obj.userData?.isDummy || obj.name === "Dummy" || obj.isDummy) {
                    const attackerPayload = { x: _playerPos.x, y: _playerPos.y, z: _playerPos.z };
                    if (typeof window.atacarNPCYNotificar === "function") {
                        window.atacarNPCYNotificar(damageAmount, attackerPayload, isFinisher, true);
                    } else if (typeof receiveDamage === "function") {
                        receiveDamage(damageAmount, _playerPos, true, isFinisher);
                    }
                    hitConfirmed = true;
                } else if (obj.userData?.isRemotePlayer) {
                    if (isEntityBlocking(obj)) {
                        continue;
                    }

                    const targetPeerId = obj.userData.peerId || obj.uuid;

                    if (typeof window.applyRemoteVisualHit === "function") {
                        window.applyRemoteVisualHit(obj, damageAmount, _playerPos, isFinisher);
                    }

                    if (window.Network && window.Network.isConnected && targetPeerId) {
                        window.Network.enviarDatos({
                            type: "DAMAGE_PLAYER",
                            targetId: targetPeerId,
                            amount: damageAmount,
                            attackerPos: { x: _playerPos.x, y: _playerPos.y, z: _playerPos.z },
                            isFinisher: isFinisher,
                            stunDurationMs: 1000
                        });
                    }
                    hitConfirmed = true;
                } else if (typeof onEntityHit === "function") {
                    if (!isEntityBlocking(obj)) {
                        onEntityHit(obj, _enemyPos, isFinisher);
                        hitConfirmed = true;
                    }
                }

                if (isFinisher && typeof applyRagdoll === "function" && (obj.userData?.isDummy || obj.isDummy)) {
                    applyRagdoll(obj, _playerForward);
                }
            }
        }
    }

    if (hitConfirmed && playerGroup.userData?.isLocalPlayer) {
        if (typeof addUltiCharge === "function") {
            addUltiCharge(4.5);
        }
        // Solo avanzar en golpes 1, 2 y 3 (nunca en el golpe básico 4 / finisher) y si no está bloqueado
        if (!isFinisher && !isEntityBlocking(playerGroup) && typeof window.queueHitAdvance === "function") {
            const stepDistance = Math.max(0.55, maxRadius * 0.72);
            window.queueHitAdvance(playerGroup, _playerForward, stepDistance, 0.16);
        }
    }

    return hitConfirmed;
}

function triggerAttack(playerGroup, scene, map, grid, combatState) {
    if (!combatState || !playerGroup) return;

    if (isEntityStunned(playerGroup) || isEntityRagdolled(playerGroup)) return;
    if (isEntityBlocking(playerGroup)) return;

    const baseCooldown = combatState.HIT_COOLDOWN || 300;
    const finisherCooldown = combatState.FINISHER_COOLDOWN || 1500;
    const comboWindow = combatState.COMBO_WINDOW || 1200;

    if (!combatState.canHit) {
        const currentDelay = combatState._isLastHitFinisher ? finisherCooldown : baseCooldown;
        if (!combatState._lastHitTime || (performance.now() - combatState._lastHitTime > currentDelay + 200)) {
            combatState.canHit = true;
            if (typeof setAction === "function" && typeof ACTIONS !== "undefined") setAction(ACTIONS.GOLPEAR, false);
        } else {
            return;
        }
    }

    if (combatState._cooldownTimer) {
        clearTimeout(combatState._cooldownTimer);
        combatState._cooldownTimer = null;
    }

    const now = performance.now();
    if (!combatState.comboCount || (now - (combatState._lastSwingTime || 0) > comboWindow)) {
        combatState.comboCount = 1;
    } else {
        combatState.comboCount++;
    }

    const isFinisher = (combatState.comboCount >= 4);
    if (isFinisher) {
        combatState.comboCount = 0;
    }

    combatState.canHit = false;
    combatState._lastHitTime = now;
    combatState._lastSwingTime = now;

    if (typeof setAction === "function" && typeof ACTIONS !== "undefined") setAction(ACTIONS.GOLPEAR, true);
    if (typeof triggerHitAnimation === "function") triggerHitAnimation(playerGroup);

    if (window.Network && window.Network.isConnected) {
        playerGroup.getWorldPosition(_playerPos);
        window.Network.enviarDatos({
            type: "PLAYER_ATTACK_ANIM",
            peerId: window.Network.myPeerId || playerGroup.uuid,
            pos: { x: _playerPos.x, y: _playerPos.y, z: _playerPos.z },
            reach: 1.1,
            isFinisher: isFinisher,
            timestamp: now
        });
    }

    checkHitArea(playerGroup, scene, map, grid, 1.1, 95, isFinisher);

    combatState._isLastHitFinisher = isFinisher;
    const effectiveCooldown = isFinisher ? finisherCooldown : baseCooldown;

    combatState._cooldownTimer = setTimeout(() => {
        combatState.canHit = true;
        combatState._isLastHitFinisher = false;
        combatState._cooldownTimer = null;
        if (typeof setAction === "function" && typeof ACTIONS !== "undefined") setAction(ACTIONS.GOLPEAR, false);
    }, effectiveCooldown);
}

function executeCharacterSkill(skillIndex, isPressing, playerGroup, scene) {
    if (isEntityStunned(playerGroup) || isEntityRagdolled(playerGroup)) return;
    const charName = getActiveCharacterName();
    const handler = characterSkillHandlers[charName];
    if (handler && handler.skills && handler.skills[skillIndex]) {
        handler.skills[skillIndex](playerGroup, scene || window.scene, typeof activeActions !== "undefined" ? activeActions : null, isPressing);
    }
}

function executeCharacterSpecial(playerGroup, scene) {
    if (isEntityStunned(playerGroup) || isEntityRagdolled(playerGroup)) return;
    const activeScene = scene || window.scene || (typeof window.scene !== "undefined" ? window.scene : playerGroup?.parent);
    const charName = getActiveCharacterName();
    const handler = characterSkillHandlers[charName];

    if (handler && handler.special) {
        handler.special(playerGroup, activeScene, typeof activeActions !== "undefined" ? activeActions : null);
    }
}

