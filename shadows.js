// shadows.js

(function() {
    const SHADOW_CONFIG = {
        radius: 30,          // Radio de sombra alrededor del jugador
        moveThreshold: 0.15, // Distancia mínima para mover el centro de sombra al avanzar
        lightOffset: new THREE.Vector3(18, 28, 14) // Dirección fija de la luz respecto al objetivo
    };

    const _targetPos = new THREE.Vector3();
    const _lastFollowPos = new THREE.Vector3(Infinity, Infinity, Infinity);
    let _dirLight = null;
    let _scene = null;
    let _map = null;
    let _playerGroup = null;
    let _renderer = null;

    function configureShadowCamera(dirLight, radius) {
        if (!dirLight || !dirLight.shadow || !dirLight.shadow.camera) return;
        const cam = dirLight.shadow.camera;
        cam.near = 0.5;
        cam.far = 100;
        cam.left = -radius;
        cam.right = radius;
        cam.top = radius;
        cam.bottom = -radius;
        cam.updateProjectionMatrix();
    }

    function isMapObject(obj, map) {
        if (!obj || !map) return false;
        let curr = obj;
        while (curr) {
            if (curr === map) return true;
            curr = curr.parent;
        }
        return false;
    }

    window.updatePlayerShadowRadius = function(playerPos, force = false) {
        if (!_dirLight || !_dirLight.castShadow || !playerPos) return;

        if (!force && playerPos.distanceToSquared(_lastFollowPos) < SHADOW_CONFIG.moveThreshold * SHADOW_CONFIG.moveThreshold) {
            return;
        }

        _lastFollowPos.copy(playerPos);
        _targetPos.set(playerPos.x, 0, playerPos.z);

        if (_dirLight.target) {
            _dirLight.target.position.copy(_targetPos);
            _dirLight.target.updateMatrixWorld();
        }

        _dirLight.position.copy(_targetPos).add(SHADOW_CONFIG.lightOffset);
        _dirLight.updateMatrixWorld();
    };

    window.setShadowFollowRadius = function(newRadius) {
        if (typeof newRadius === 'number' && newRadius > 0) {
            SHADOW_CONFIG.radius = newRadius;
            configureShadowCamera(_dirLight, SHADOW_CONFIG.radius);
            const currentPlayer = window.playerGroup || _playerGroup;
            if (currentPlayer) {
                window.updatePlayerShadowRadius(currentPlayer.position, true);
            }
        }
    };

    window.setupShadows = function(renderer, dirLight, map, playerGroup, scene) {
        _renderer = renderer;
        _dirLight = dirLight;
        _map = map;
        _playerGroup = playerGroup;
        _scene = scene;

        const isEnabled = !!(window.GameConfig && window.GameConfig.shadowsEnabled);

        renderer.shadowMap.enabled = isEnabled;
        renderer.shadowMap.type = THREE.PCFShadowMap;

        if (dirLight) {
            if (!dirLight.target) {
                dirLight.target = new THREE.Object3D();
            }
            if (scene && !dirLight.target.parent) {
                scene.add(dirLight.target);
            }

            dirLight.castShadow = isEnabled;
            dirLight.shadow.mapSize.width = 1024;
            dirLight.shadow.mapSize.height = 1024;
            dirLight.shadow.bias = -0.0001;
            dirLight.shadow.normalBias = 0.05;

            configureShadowCamera(dirLight, SHADOW_CONFIG.radius);

            const initialPos = playerGroup ? playerGroup.position : _targetPos;
            window.updatePlayerShadowRadius(initialPos, true);
        }

        if (map) {
            map.receiveShadow = isEnabled;
            map.traverse(c => {
                if (c.isMesh) {
                    c.receiveShadow = isEnabled;
                    c.castShadow = false;
                }
            });
        }

        window.applyShadowsToGroup = group => {
            if (!group) return;
            const shadowsEnabled = !!(window.GameConfig && window.GameConfig.shadowsEnabled);
            group.traverse(c => {
                if (c.isMesh) {
                    c.castShadow = shadowsEnabled;
                    c.receiveShadow = false;
                }
            });
        };

        window.applyShadowSettings = enable => {
            const activeState = !!enable;
            if (window.GameConfig) window.GameConfig.shadowsEnabled = activeState;

            if (_renderer) _renderer.shadowMap.enabled = activeState;
            if (_dirLight) {
                _dirLight.castShadow = activeState;
                configureShadowCamera(_dirLight, SHADOW_CONFIG.radius);
                const currentPlayer = window.playerGroup || _playerGroup;
                if (currentPlayer) {
                    window.updatePlayerShadowRadius(currentPlayer.position, true);
                }
            }

            if (_scene) {
                _scene.traverse(c => {
                    if (c.isMesh) {
                        const fromMap = isMapObject(c, _map);
                        if (fromMap) {
                            c.receiveShadow = activeState;
                            c.castShadow = false;
                        } else {
                            c.castShadow = activeState;
                            c.receiveShadow = false;
                        }

                        if (c.material) {
                            const mats = Array.isArray(c.material) ? c.material : [c.material];
                            mats.forEach(m => { m.needsUpdate = true; });
                        }
                    }
                });
            }
        };

        if (playerGroup) {
            window.applyShadowsToGroup(playerGroup);
        }
    };
})();

