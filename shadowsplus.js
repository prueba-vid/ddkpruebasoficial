// js/shadowsplus.js

(function() {
    let shadowPlusActive = false;
    let targetScene = null;
    let targetRenderer = null;
    let targetDirLight = null;
    let targetPlayerGroup = null;

    function shouldIgnoreMesh(mesh) {
        if (!mesh || !mesh.isMesh) return true;
        if (mesh.name === 'nameTagSprite' || mesh.name === 'healthBar') return true;

        if (window.currentCharacter === 'Arisa' && (mesh.name === 'playerGroup' || (mesh.name && mesh.name.toLowerCase().includes('arisa')))) {
            return true;
        }

        if (mesh.material) {
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            if (mats.some(m => m.transparent && m.opacity < 0.8)) return true;
        }

        return false;
    }

    function setupMeshShadow(mesh) {
        if (shouldIgnoreMesh(mesh)) {
            mesh.castShadow = false;
            mesh.receiveShadow = false;
            return;
        }

        mesh.castShadow = shadowPlusActive;
        mesh.receiveShadow = shadowPlusActive;
    }

    window.setupShadowsPlus = function(renderer, dirLight, map, playerGroup, scene) {
        targetRenderer = renderer;
        targetScene = scene;
        targetDirLight = dirLight;
        targetPlayerGroup = playerGroup;

        if (dirLight && !dirLight.target) {
            dirLight.target = new THREE.Object3D();
            if (scene) scene.add(dirLight.target);
        }

        const originalAdd = scene.add;
        scene.add = function(...objects) {
            originalAdd.apply(this, objects);
            if (shadowPlusActive) {
                for (let i = 0; i < objects.length; i++) {
                    objects[i].traverse(child => {
                        if (child.isMesh) setupMeshShadow(child);
                    });
                }
            }
        };

        if (window.GameConfig && window.GameConfig.shadowsPlusEnabled) {
            window.applyShadowsPlusSettings(true);
        }
    };

    window.applyShadowsPlusSettings = function(enable) {
        shadowPlusActive = !!enable;
        if (window.GameConfig) {
            window.GameConfig.shadowsPlusEnabled = shadowPlusActive;
            if (shadowPlusActive) window.GameConfig.shadowsEnabled = false;
        }

        if (!targetRenderer || !targetScene) return;

        targetRenderer.shadowMap.enabled = shadowPlusActive;
        targetRenderer.shadowMap.type = THREE.PCFShadowMap;

        if (targetDirLight) {
            targetDirLight.castShadow = shadowPlusActive;
            targetDirLight.shadow.mapSize.width = 1024;
            targetDirLight.shadow.mapSize.height = 1024;
            targetDirLight.shadow.bias = -0.0005;

            const radius = 30;
            const cam = targetDirLight.shadow.camera;
            cam.near = 0.5;
            cam.far = 100;
            cam.left = -radius;
            cam.right = radius;
            cam.top = radius;
            cam.bottom = -radius;
            cam.updateProjectionMatrix();

            const currentPlayer = window.playerGroup || targetPlayerGroup;
            if (currentPlayer && typeof window.updatePlayerShadowRadius === 'function') {
                window.updatePlayerShadowRadius(currentPlayer.position, true);
            }
        }

        targetScene.traverse(obj => {
            if (obj.isMesh) {
                setupMeshShadow(obj);
                if (obj.material) {
                    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
                    mats.forEach(m => { m.needsUpdate = true; });
                }
            }
        });
    };
})();

