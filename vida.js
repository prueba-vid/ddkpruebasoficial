// vida.js - Sistema de Barra de Vida GUI (inyecta su propio CSS)

(function () {
    const style = document.createElement('style');
    style.textContent = `
        #player-hud-health-container {
            position: absolute;
            top: 20px;
            right: 80px;
            width: 160px;
            height: 22px;
            background: rgba(0, 0, 0, 0.65);
            border: 2px solid rgba(255, 255, 255, 0.6);
            border-radius: 12px;
            overflow: hidden;
            z-index: 15;
            box-shadow: 0 0 8px rgba(0, 0, 0, 0.5);
            pointer-events: none;
            display: flex;
            align-items: center;
            justify-content: center;
            touch-action: none;
        }

        #player-hud-health-fill {
            position: absolute;
            top: 0;
            left: 0;
            height: 100%;
            width: 100%;
            background-color: #32cd32;
            transition: width 0.2s ease-out, background-color 0.3s ease;
            border-radius: 10px 0 0 10px;
        }

        #player-hud-health-text {
            position: relative;
            z-index: 2;
            color: #ffffff;
            font-family: sans-serif;
            font-size: 11px;
            font-weight: bold;
            letter-spacing: 1px;
            text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.9);
        }
    `;
    document.head.appendChild(style);

    let hudFill = null;
    let hudText = null;

    function createHUD() {
        if (document.getElementById('player-hud-health-container')) {
            hudFill = document.getElementById('player-hud-health-fill');
            hudText = document.getElementById('player-hud-health-text');
            return;
        }

        const container = document.createElement('div');
        container.id = 'player-hud-health-container';

        hudFill = document.createElement('div');
        hudFill.id = 'player-hud-health-fill';

        hudText = document.createElement('span');
        hudText.id = 'player-hud-health-text';

        const maxHp = typeof PLAYER_MAX_HEALTH !== 'undefined' ? PLAYER_MAX_HEALTH : 600;
        const currentHp = (window.playerGroup && typeof window.playerGroup.userData?.health === 'number')
            ? window.playerGroup.userData.health
            : maxHp;

        hudText.textContent = `${Math.ceil(currentHp)} / ${maxHp}`;

        container.appendChild(hudFill);
        container.appendChild(hudText);
        document.body.appendChild(container);
    }

    window.updatePlayerHUDHealth = function (explicitHp = null, explicitMaxHp = null) {
        if (!hudFill || !hudText) createHUD();
        if (!hudFill || !hudText) return;

        const maxHp = explicitMaxHp
            || window.playerGroup?.userData?.maxHealth
            || (typeof PLAYER_MAX_HEALTH !== 'undefined' ? PLAYER_MAX_HEALTH : 600);

        const currentHp = (typeof explicitHp === 'number')
            ? explicitHp
            : (typeof window.playerGroup?.userData?.health === 'number'
                ? window.playerGroup.userData.health
                : (typeof playerHealth !== 'undefined' ? playerHealth : maxHp));

        const pct = Math.max(0, Math.min(1, currentHp / maxHp));

        hudFill.style.width = `${pct * 100}%`;
        hudText.textContent = `${Math.ceil(currentHp)} / ${maxHp}`;

        if (pct > 0.50) {
            hudFill.style.backgroundColor = '#32cd32';
        } else if (pct > 0.25) {
            hudFill.style.backgroundColor = '#e6c642';
        } else {
            hudFill.style.backgroundColor = '#d9534f';
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            createHUD();
            window.updatePlayerHUDHealth();
        });
    } else {
        createHUD();
        window.updatePlayerHUDHealth();
    }
})();

