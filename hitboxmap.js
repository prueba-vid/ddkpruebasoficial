// --- js/Hitboxmap.js ---

const GROUND_Y = 0;
const DUMMIES_LIST = [];
const STEP_HEIGHT = 0.5; // Altura máxima que el jugador sube automáticamente como escalón

const fallbackPlayerBox = typeof THREE !== 'undefined' && THREE.Box3 ? new THREE.Box3() : null;

function applyMapBounds(playerGroup, isGrounded) {
    if (!playerGroup) return;

    const colliders = window.mapColliders;
    const playerBox = typeof playerBoxTemp !== 'undefined' && playerBoxTemp ? playerBoxTemp : fallbackPlayerBox;

    // 1. Resolver colisiones contra obstáculos (X, Y, Z)
    if (colliders && colliders.length > 0 && playerBox && typeof getPlayerHitboxBounds === 'function') {
        getPlayerHitboxBounds(playerGroup, playerBox);

        for (let i = 0; i < colliders.length; i++) {
            const obstacleBox = colliders[i];
            if (!obstacleBox) continue;

            if (playerBox.intersectsBox(obstacleBox)) {
                // Penetración en cada eje
                const overlapXMin = playerBox.max.x - obstacleBox.min.x;
                const overlapXMax = obstacleBox.max.x - playerBox.min.x;
                const overlapZMin = playerBox.max.z - obstacleBox.min.z;
                const overlapZMax = obstacleBox.max.z - playerBox.min.z;

                const overlapX = overlapXMin < overlapXMax ? -overlapXMin : overlapXMax;
                const overlapZ = overlapZMin < overlapZMax ? -overlapZMin : overlapZMax;

                // Margen inferior del jugador respecto al techo del obstáculo
                const playerFeetY = playerBox.min.y;
                const obstacleTopY = obstacleBox.max.y;
                const heightDifference = obstacleTopY - playerFeetY;

                // Si los pies del jugador están cerca de la superficie del objeto (o cayendo sobre él)
                if (heightDifference > 0 && heightDifference <= STEP_HEIGHT) {
                    // Lo posicionamos exactamente encima del banco/plataforma
                    const yDiff = obstacleTopY - playerFeetY;
                    playerGroup.position.y += yDiff;

                    // Actualizamos la caja localmente en Y
                    playerBox.min.y += yDiff;
                    playerBox.max.y += yDiff;
                } else {
                    // Colisión lateral (muros, obstáculos altos)
                    const pushX = Math.abs(overlapX) < Math.abs(overlapZ);

                    if (pushX) {
                        playerGroup.position.x += overlapX;
                        playerBox.min.x += overlapX;
                        playerBox.max.x += overlapX;
                    } else {
                        playerGroup.position.z += overlapZ;
                        playerBox.min.z += overlapZ;
                        playerBox.max.z += overlapZ;
                    }
                }
            }
        }
    }

    // 2 y 3. Respawn y límites del suelo base (orden corregido para que posY < -10 sí se ejecute)
    const posY = playerGroup.position.y;
    if (posY < -10) {
        const respawnX = Math.abs(playerGroup.position.x - 150) < 50 ? 150 : 0;
        playerGroup.position.set(respawnX, 1, 0);
        return;
    }

    if (posY < GROUND_Y) {
        playerGroup.position.y = GROUND_Y;
    }
}

function registerDummy(dummyObj) {
    if (!dummyObj) return;
    DUMMIES_LIST.push(dummyObj);
}

function updateDummyBounds() {
    for (let i = 0; i < DUMMIES_LIST.length; i++) {
        const obj = DUMMIES_LIST[i];
        if (!obj || !obj.position) continue;

        if (obj.position.y < -10) {
            const respawnX = Math.abs(obj.position.x - 150) < 50 ? 150 : 0;
            obj.position.set(respawnX, 1, 0);
            continue;
        }

        if (obj.position.y < GROUND_Y) {
            obj.position.y = GROUND_Y;
        }
    }
}

