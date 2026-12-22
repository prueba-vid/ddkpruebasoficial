// --- SISTEMA DE ANIMACIONES DEL JUGADOR (ani.js - Estado aislado por jugador + soporte remoto) ---

let dashWaveMesh = null;
let dashWaveMaterial = null;
let dashWaveTimer = 0;
const DASH_WAVE_DURATION = 0.15;

function easeOutCubic(x) {
    return 1 - Math.pow(1 - x, 3);
}

function easeInOutSinusoidal(x) {
    return -(Math.cos(Math.PI * x) - 1) / 2;
}

function getAnimState(playerGroup) {
    if (!playerGroup.userData.animState) {
        playerGroup.userData.animState = {
            aniTime: 0,
            isAttackingAnim: false,
            attackAnimTimer: 0,
            totalAttackDuration: 0,
            currentAttackType: null,
            comboStep: 0,
            comboResetTimer: 0,
            wasDashingLastFrame: false,
            wasBlockingLastFrame: false
        };
    }
    return playerGroup.userData.animState;
}

function initPlayerParts(playerGroup) {
    if (!playerGroup || !playerGroup.children || !playerGroup.children[0]) return null;
    const body = playerGroup.children[0];

    playerGroup.userData.parts = {
        body: body,
        leftArm: body.children?.find(c => c.position.x < 0 && c.type === "Group"),
        rightArm: body.children?.find(c => c.position.x > 0 && c.type === "Group"),
        leftLeg: body.children?.find(c => c.position.x < 0 && c.position.y < 0 && c.type === "Group"),
        rightLeg: body.children?.find(c => c.position.x > 0 && c.position.y < 0 && c.type === "Group")
    };
    return playerGroup.userData.parts;
}

function initDashWave(scene) {
    if (dashWaveMesh || !scene) return;

    const geometry = new THREE.RingGeometry(0.2, 0.7, 16);
    dashWaveMaterial = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0
    });

    dashWaveMesh = new THREE.Mesh(geometry, dashWaveMaterial);
    dashWaveMesh.visible = false;
    scene.add(dashWaveMesh);
}

function triggerDashWave(playerGroup, scene) {
    if (!scene) return;
    if (!dashWaveMesh) initDashWave(scene);
    if (!dashWaveMesh) return;

    dashWaveMesh.position.copy(playerGroup.position);
    dashWaveMesh.position.y += 0.4;
    dashWaveMesh.rotation.copy(playerGroup.rotation);
    dashWaveMesh.rotation.x = Math.PI / 2;

    dashWaveMesh.scale.set(1, 1, 1);
    dashWaveMaterial.opacity = 0.8;
    dashWaveMesh.visible = true;
    dashWaveTimer = DASH_WAVE_DURATION;
}

function updateDashWave(delta) {
    if (!dashWaveMesh || !dashWaveMesh.visible) return;

    dashWaveTimer -= delta;

    if (dashWaveTimer <= 0) {
        dashWaveMesh.visible = false;
    } else {
        const progress = 1.0 - (dashWaveTimer / DASH_WAVE_DURATION);
        const scale = 1 + progress * 2.5;
        dashWaveMesh.scale.set(scale, scale, scale);
        dashWaveMaterial.opacity = (1 - progress) * 0.7;
    }
}

function animateBlock(playerGroup, delta) {
    const state = getAnimState(playerGroup);
    if (state.isAttackingAnim) return;

    const parts = playerGroup.userData.parts || initPlayerParts(playerGroup);
    if (!parts || !parts.body) return;

    const { body, leftArm, rightArm } = parts;
    const lerpSpeed = Math.min(1, delta * 18);

    body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, -0.12, lerpSpeed);
    body.position.y = THREE.MathUtils.lerp(body.position.y, 0.70, lerpSpeed);

    if (leftArm) {
        leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -1.45, lerpSpeed);
        leftArm.rotation.z = THREE.MathUtils.lerp(leftArm.rotation.z, 0.45, lerpSpeed);
        leftArm.position.set(-0.12, 0.22, 0.18);
    }
    if (rightArm) {
        rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -1.45, lerpSpeed);
        rightArm.rotation.z = THREE.MathUtils.lerp(rightArm.rotation.z, -0.45, lerpSpeed);
        rightArm.position.set(0.12, 0.22, 0.18);
    }
}

function animateMovement(playerGroup, speedFactor, isBlocking, delta) {
    const state = getAnimState(playerGroup);
    if (state.isAttackingAnim) return;

    const parts = playerGroup.userData.parts || initPlayerParts(playerGroup);
    if (!parts || !parts.body) return;

    const { body, leftArm, rightArm, leftLeg, rightLeg } = parts;
    if (!leftLeg || !rightLeg) return;

    const lerpSpeed = Math.min(1, delta * 15);

    if (!isBlocking) {
        body.position.y = THREE.MathUtils.lerp(body.position.y, 0.73 + Math.sin(state.aniTime * 2) * 0.02, lerpSpeed);
        body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, 0.08, lerpSpeed);
        body.rotation.z = THREE.MathUtils.lerp(body.rotation.z, Math.sin(state.aniTime) * 0.03, lerpSpeed);
    }

    state.aniTime += delta * speedFactor * 14;

    const legAngle = Math.sin(state.aniTime) * 0.7;
    const armAngle = Math.sin(state.aniTime) * 0.5;

    leftLeg.rotation.x = legAngle;
    rightLeg.rotation.x = -legAngle;
    leftLeg.position.set(-0.13, -0.26, 0);
    rightLeg.position.set(0.13, -0.26, 0);

    if (isBlocking) {
        animateBlock(playerGroup, delta);
    } else if (leftArm && rightArm) {
        leftArm.rotation.x = -0.5 - armAngle;
        rightArm.rotation.x = -0.5 + armAngle;
        leftArm.rotation.z = -0.25;
        rightArm.rotation.z = 0.25;
        leftArm.position.set(
            THREE.MathUtils.lerp(leftArm.position.x, -0.27, lerpSpeed),
            THREE.MathUtils.lerp(leftArm.position.y, 0.2, lerpSpeed),
            THREE.MathUtils.lerp(leftArm.position.z, 0, lerpSpeed)
        );
        rightArm.position.set(
            THREE.MathUtils.lerp(rightArm.position.x, 0.27, lerpSpeed),
            THREE.MathUtils.lerp(rightArm.position.y, 0.2, lerpSpeed),
            THREE.MathUtils.lerp(rightArm.position.z, 0, lerpSpeed)
        );
    }
}

function resetToIdle(playerGroup, isBlocking, delta) {
    const state = getAnimState(playerGroup);
    if (state.isAttackingAnim) return;

    const parts = playerGroup.userData.parts || initPlayerParts(playerGroup);
    if (!parts) return;

    const { body, leftArm, rightArm, leftLeg, rightLeg } = parts;
    const lerpSpeed = Math.min(1, delta * 12);

    if (leftLeg) {
        leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, 0, lerpSpeed);
        leftLeg.rotation.y = THREE.MathUtils.lerp(leftLeg.rotation.y, 0, lerpSpeed);
        leftLeg.rotation.z = THREE.MathUtils.lerp(leftLeg.rotation.z, 0, lerpSpeed);
        leftLeg.position.set(-0.13, -0.26, 0);
    }
    if (rightLeg) {
        rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 0, lerpSpeed);
        rightLeg.rotation.y = THREE.MathUtils.lerp(rightLeg.rotation.y, 0, lerpSpeed);
        rightLeg.rotation.z = THREE.MathUtils.lerp(rightLeg.rotation.z, 0, lerpSpeed);
        rightLeg.position.set(0.13, -0.26, 0);
    }

    if (isBlocking) {
        animateBlock(playerGroup, delta);
        return;
    }

    if (body) {
        body.position.y = THREE.MathUtils.lerp(body.position.y, 0.73, lerpSpeed);
        body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, 0, lerpSpeed);
        body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, 0, lerpSpeed);
        body.rotation.z = THREE.MathUtils.lerp(body.rotation.z, 0, lerpSpeed);
    }

    if (leftArm && rightArm) {
        leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -0.4, lerpSpeed);
        rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -0.4, lerpSpeed);
        leftArm.rotation.z = THREE.MathUtils.lerp(leftArm.rotation.z, -0.25, lerpSpeed);
        rightArm.rotation.z = THREE.MathUtils.lerp(rightArm.rotation.z, 0.25, lerpSpeed);
        leftArm.position.set(
            THREE.MathUtils.lerp(leftArm.position.x, -0.27, lerpSpeed),
            THREE.MathUtils.lerp(leftArm.position.y, 0.2, lerpSpeed),
            THREE.MathUtils.lerp(leftArm.position.z, 0, lerpSpeed)
        );
        rightArm.position.set(
            THREE.MathUtils.lerp(rightArm.position.x, 0.27, lerpSpeed),
            THREE.MathUtils.lerp(rightArm.position.y, 0.2, lerpSpeed),
            THREE.MathUtils.lerp(rightArm.position.z, 0, lerpSpeed)
        );
    }
}

function animateJump(playerGroup, isBlocking, delta) {
    const state = getAnimState(playerGroup);
    if (state.isAttackingAnim) return;

    const parts = playerGroup.userData.parts || initPlayerParts(playerGroup);
    if (!parts) return;

    const { body, leftArm, rightArm, leftLeg, rightLeg } = parts;
    const lerpSpeed = Math.min(1, delta * 15);

    if (body) {
        body.position.y = THREE.MathUtils.lerp(body.position.y, 0.73, lerpSpeed);
        body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, 0.2, lerpSpeed);
    }

    if (leftLeg) {
        leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, 0.6, lerpSpeed);
        leftLeg.position.z = THREE.MathUtils.lerp(leftLeg.position.z, -0.05, lerpSpeed);
    }
    if (rightLeg) {
        rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, -0.4, lerpSpeed);
        rightLeg.position.z = THREE.MathUtils.lerp(rightLeg.position.z, 0.08, lerpSpeed);
    }

    if (isBlocking) {
        animateBlock(playerGroup, delta);
    } else if (leftArm && rightArm) {
        leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -1.3, lerpSpeed);
        rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -1.3, lerpSpeed);
        leftArm.rotation.z = THREE.MathUtils.lerp(leftArm.rotation.z, -0.4, lerpSpeed);
        rightArm.rotation.z = THREE.MathUtils.lerp(rightArm.rotation.z, 0.4, lerpSpeed);
        leftArm.position.set(
            THREE.MathUtils.lerp(leftArm.position.x, -0.27, lerpSpeed),
            THREE.MathUtils.lerp(leftArm.position.y, 0.2, lerpSpeed),
            THREE.MathUtils.lerp(leftArm.position.z, 0, lerpSpeed)
        );
        rightArm.position.set(
            THREE.MathUtils.lerp(rightArm.position.x, 0.27, lerpSpeed),
            THREE.MathUtils.lerp(rightArm.position.y, 0.2, lerpSpeed),
            THREE.MathUtils.lerp(rightArm.position.z, 0, lerpSpeed)
        );
    }
}

function animateDash(playerGroup, delta) {
    const parts = playerGroup.userData.parts || initPlayerParts(playerGroup);
    if (!parts || !parts.body) return;

    const { body, leftArm, rightArm, leftLeg, rightLeg } = parts;
    const lerpSpeed = Math.min(1, delta * 25);

    body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, 0.7, lerpSpeed);
    body.position.y = THREE.MathUtils.lerp(body.position.y, 0.5, lerpSpeed);

    if (leftArm) {
        leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, 1.4, lerpSpeed);
        leftArm.rotation.z = THREE.MathUtils.lerp(leftArm.rotation.z, -0.2, lerpSpeed);
    }
    if (rightArm) {
        rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, 1.4, lerpSpeed);
        rightArm.rotation.z = THREE.MathUtils.lerp(rightArm.rotation.z, 0.2, lerpSpeed);
    }

    if (leftLeg) leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, -1.1, lerpSpeed);
    if (rightLeg) rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, 1.1, lerpSpeed);
}

function triggerHitAnimation(playerGroup) {
    if (!playerGroup) return;
    if (playerGroup.userData && playerGroup.userData.isBlocking) return;
    const state = getAnimState(playerGroup);

    state.isAttackingAnim = true;
    state.attackAnimTimer = 0.22;
    state.totalAttackDuration = 0.22;

    state.comboResetTimer = 0.9;
    state.comboStep = (state.comboStep % 4) + 1;
    state.currentAttackType = `HIT${state.comboStep}`;
}
window.triggerHitAnimation = triggerHitAnimation;

function triggerSkillAnimation(playerGroup, skillType) {
    if (!playerGroup) return;
    const state = getAnimState(playerGroup);

    state.isAttackingAnim = true;
    state.currentAttackType = skillType;

    switch (skillType) {
        case "ACT1": state.attackAnimTimer = state.totalAttackDuration = 0.28; break;
        case "ACT2": state.attackAnimTimer = state.totalAttackDuration = 0.32; break;
        case "ACT3": state.attackAnimTimer = state.totalAttackDuration = 0.40; break;
        case "ACT4": state.attackAnimTimer = state.totalAttackDuration = 0.35; break;
        default: state.attackAnimTimer = state.totalAttackDuration = 0.30; break;
    }
}
window.triggerSkillAnimation = triggerSkillAnimation;

function processAttackDynamics(playerGroup, delta) {
    const state = getAnimState(playerGroup);
    const parts = playerGroup.userData.parts || initPlayerParts(playerGroup);
    if (!parts || !parts.body) return;

    const { body, leftArm, rightArm, leftLeg } = parts;
    const duration = Math.max(0.01, state.totalAttackDuration);
    const linearProgress = 1.0 - Math.max(0, state.attackAnimTimer / duration);

    let extension = 0;
    if (linearProgress < 0.3) {
        extension = easeOutCubic(linearProgress / 0.3);
    } else {
        extension = easeInOutSinusoidal(1.0 - ((linearProgress - 0.3) / 0.7));
    }

    const lerpSpeed = Math.min(1, delta * 25);

    switch (state.currentAttackType) {
        case "HIT1":
            body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, 0.35 * extension, lerpSpeed);
            if (rightArm) {
                rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -1.8 * extension, lerpSpeed);
                rightArm.rotation.z = THREE.MathUtils.lerp(rightArm.rotation.z, -0.1 * extension, lerpSpeed);
                rightArm.position.z = THREE.MathUtils.lerp(rightArm.position.z, 0.4 * extension, lerpSpeed);
            }
            if (leftArm) {
                leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -0.7, lerpSpeed);
            }
            break;

        case "HIT2":
            body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, -0.45 * extension, lerpSpeed);
            if (leftArm) {
                leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -1.85 * extension, lerpSpeed);
                leftArm.rotation.z = THREE.MathUtils.lerp(leftArm.rotation.z, 0.1 * extension, lerpSpeed);
                leftArm.position.z = THREE.MathUtils.lerp(leftArm.position.z, 0.45 * extension, lerpSpeed);
            }
            if (rightArm) {
                rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -0.4, lerpSpeed);
            }
            break;

        case "HIT3":
            body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, 0.4 * extension, lerpSpeed);
            body.rotation.z = THREE.MathUtils.lerp(body.rotation.z, -0.2 * extension, lerpSpeed);
            if (rightArm) {
                rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -2.2 * extension, lerpSpeed);
                rightArm.rotation.z = THREE.MathUtils.lerp(rightArm.rotation.z, -0.35 * extension, lerpSpeed);
                rightArm.position.z = THREE.MathUtils.lerp(rightArm.position.z, 0.3 * extension, lerpSpeed);
            }
            break;

        case "HIT4":
            body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, -0.65 * extension, lerpSpeed);
            body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, 0.2 * extension, lerpSpeed);
            if (leftArm) {
                leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -2.2 * extension, lerpSpeed);
                leftArm.rotation.z = THREE.MathUtils.lerp(leftArm.rotation.z, 0.25 * extension, lerpSpeed);
                leftArm.position.z = THREE.MathUtils.lerp(leftArm.position.z, 0.5 * extension, lerpSpeed);
            }
            if (rightArm) {
                rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -0.3, lerpSpeed);
                rightArm.rotation.z = THREE.MathUtils.lerp(rightArm.rotation.z, 0.5, lerpSpeed);
            }
            break;

        case "ACT1":
            if (rightArm) {
                rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -1.8 * extension, lerpSpeed);
                rightArm.position.z = THREE.MathUtils.lerp(rightArm.position.z, 0.35 * extension, lerpSpeed);
            }
            break;

        case "ACT2":
            if (leftArm) {
                leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -1.4 * extension, lerpSpeed);
                leftArm.rotation.z = THREE.MathUtils.lerp(leftArm.rotation.z, 0.6 * extension, lerpSpeed);
                leftArm.position.z = THREE.MathUtils.lerp(leftArm.position.z, 0.25 * extension, lerpSpeed);
            }
            break;

        case "ACT3":
            if (leftArm && rightArm) {
                leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -1.5 * extension, lerpSpeed);
                rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, -1.5 * extension, lerpSpeed);
                leftArm.position.z = THREE.MathUtils.lerp(leftArm.position.z, 0.35 * extension, lerpSpeed);
                rightArm.position.z = THREE.MathUtils.lerp(rightArm.position.z, 0.35 * extension, lerpSpeed);
            }
            break;

        case "ACT4":
            if (leftLeg) leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, -0.9 * extension, lerpSpeed);
            if (leftArm && rightArm) {
                leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, 0.6 * extension, lerpSpeed);
                rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, 0.6 * extension, lerpSpeed);
            }
            break;
    }
}

function updatePlayerAnimations(playerGroup, isMoving, isDashing, isBlocking, isGrounded, scene, delta, isRemote = false) {
    if (!playerGroup) return;
    const state = getAnimState(playerGroup);

    // Fuente de verdad del frame actual (evita que userData.isBlocking quede pegado en true)
    const blockingActive = Boolean(isBlocking);
    if (playerGroup.userData) {
        playerGroup.userData.isBlocking = blockingActive;
    }

    if (blockingActive && state.isAttackingAnim) {
        state.isAttackingAnim = false;
        state.currentAttackType = null;
    }

    if (!blockingActive && state.wasBlockingLastFrame) {
        const parts = playerGroup.userData.parts || initPlayerParts(playerGroup);
        if (parts) {
            if (parts.leftArm) parts.leftArm.position.z = 0;
            if (parts.rightArm) parts.rightArm.position.z = 0;
        }
    }
    state.wasBlockingLastFrame = blockingActive;

    if (!isRemote) {
        updateDashWave(delta);
        if (isDashing && !state.wasDashingLastFrame) {
            triggerDashWave(playerGroup, scene);
        }
    }
    state.wasDashingLastFrame = isDashing;

    if (state.comboResetTimer > 0) {
        state.comboResetTimer -= delta;
        if (state.comboResetTimer <= 0) state.comboStep = 0;
    }

    if (state.isAttackingAnim) {
        state.attackAnimTimer -= delta;
        processAttackDynamics(playerGroup, delta);

        if (state.attackAnimTimer <= 0) {
            state.isAttackingAnim = false;
            state.currentAttackType = null;
        }
    }

    if (isDashing) {
        animateDash(playerGroup, delta);
        return;
    } else {
        playerGroup.rotation.x = THREE.MathUtils.lerp(playerGroup.rotation.x, 0, Math.min(1, delta * 15));
    }

    if (!isGrounded) {
        animateJump(playerGroup, blockingActive, delta);
    } else if (isMoving) {
        animateMovement(playerGroup, 1.0, blockingActive, delta);
    } else {
        resetToIdle(playerGroup, blockingActive, delta);
    }
}

window.updateRemotePlayerAnimation = function(remoteGroup, isMoving, isDashing, isBlocking, isGrounded, scene, delta) {
    if (remoteGroup && remoteGroup.userData) {
        remoteGroup.userData.isBlocking = Boolean(isBlocking);
    }
    updatePlayerAnimations(remoteGroup, isMoving, isDashing, isBlocking, isGrounded, scene, delta, true);
};

