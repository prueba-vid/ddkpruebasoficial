// Network_game.js
window.RemotePlayers = {};
let lastTransformSentTime = 0;
const TRANSFORM_SEND_INTERVAL_MS = 50; // ~20 Hz para no saturar el canal

window.setupNetworkCallbacks = function() {
    if (!window.Network || !window.Network.isConnected) return;

    window.isGameStarted = true;

    window.Network.enviarDatos({
        type: 'INIT_PLAYER',
        skin: localStorage.getItem('selectedSkin') || window.currentCharacter || 'Kai',
        name: window.playerUsername || 'Jugador'
    });
};

window.onRemotePlayerDisconnected = function() {
    if (window.scene && window.RemotePlayers['rival']) {
        window.scene.remove(window.RemotePlayers['rival']);
    }
    delete window.RemotePlayers['rival'];
};

window.handleNetworkData = function(data) {
    if (!data || !data.type) return;

    switch (data.type) {
        case 'INIT_PLAYER':
            createRemotePlayer(data.skin, data.name);
            window.Network.enviarDatos({
                type: 'SYNC_RESPONSE',
                skin: localStorage.getItem('selectedSkin') || window.currentCharacter || 'Kai',
                name: window.playerUsername || 'Jugador'
            });
            break;

        case 'SYNC_RESPONSE':
            createRemotePlayer(data.skin, data.name);
            break;

        case 'UPDATE_TRANSFORM':
            updateRemotePlayerTransform(data);
            break;

        case 'DAMAGE_NPC':
            if (typeof window.receiveDamage === 'function') {
                window.receiveDamage(data.amount, data.attackerPos, false, data.isFinisher);
            }
            break;

        case 'SPAWN_HITBOX':
            if (typeof window.spawnAttackHitbox === 'function' && data.pos) {
                window.spawnAttackHitbox(data.pos, data.rotY, data.width, data.height, data.reach, data.duration);
            }
            break;

        case 'PLAYER_ATTACK_ANIM':
            if (window.RemotePlayers['rival'] && typeof window.triggerHitAnimation === 'function') {
                window.triggerHitAnimation(window.RemotePlayers['rival']);
            }
            break;
    }
};

function createRemotePlayer(skinName, username) {
    if (!window.scene) return;

    if (window.RemotePlayers['rival']) {
        window.scene.remove(window.RemotePlayers['rival']);
    }

    let remoteData;
    const name = (skinName || 'Kai').toLowerCase();

    if (name.includes('arisa') && typeof createArisaSkin === 'function') remoteData = createArisaSkin();
    else if (name.includes('itsuki') && typeof createItsukiSkin === 'function') remoteData = createItsukiSkin();
    else if (name.includes('ryu') && typeof createRyuSkin === 'function') remoteData = createRyuSkin();
    else if (typeof createKaiSkin === 'function') remoteData = createKaiSkin();
    else remoteData = { playerGroup: new THREE.Group() };

    const remoteGroup = remoteData.playerGroup;
    remoteGroup.position.set(0, 1, 0);
    remoteGroup.userData.isPlayer = true;
    remoteGroup.userData.isRemotePlayer = true;
    window.scene.add(remoteGroup);

    if (typeof NameTagSystem !== 'undefined' && NameTagSystem.attachToPlayer) {
        NameTagSystem.attachToPlayer(remoteGroup, username || "Rival", 2.2);
    }

    window.RemotePlayers['rival'] = remoteGroup;
}

function updateRemotePlayerTransform(data) {
    let rival = window.RemotePlayers['rival'];
    if (!rival) {
        createRemotePlayer(data.skin || 'Kai', data.name || 'Rival');
        rival = window.RemotePlayers['rival'];
    }
    if (rival) {
        rival.position.set(data.x, data.y, data.z);
        rival.rotation.y = data.rotY;
    }
}

window.broadcastLocalTransform = function(playerGroup) {
    if (!window.Network || !window.Network.isConnected || !playerGroup) return;

    const now = performance.now();
    if (now - lastTransformSentTime < TRANSFORM_SEND_INTERVAL_MS) return;
    lastTransformSentTime = now;

    window.Network.enviarDatos({
        type: 'UPDATE_TRANSFORM',
        x: playerGroup.position.x,
        y: playerGroup.position.y,
        z: playerGroup.position.z,
        rotY: playerGroup.rotation.y,
        name: window.playerUsername || 'Jugador',
        skin: localStorage.getItem('selectedSkin') || window.currentCharacter || 'Kai'
    });
};

window.atacarNPCYNotificar = function(montoDano, posicionAtacante, esFinisher) {
    if (typeof window.receiveDamage === 'function') {
        window.receiveDamage(montoDano, posicionAtacante, false, esFinisher);
    }

    if (window.Network && window.Network.isConnected) {
        window.Network.enviarDatos({
            type: 'DAMAGE_NPC',
            amount: montoDano,
            attackerPos: posicionAtacante,
            isFinisher: esFinisher || false
        });
    }
};

